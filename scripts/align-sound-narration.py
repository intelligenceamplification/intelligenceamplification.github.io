"""Align approved Sound speech to article words, then assemble a static recording.

Original Sound WAV/.dat files and transfer receipts remain outside the website.
Requires stable-ts, faster-whisper, torchaudio 2.8, num2words, numpy and ffmpeg. Never estimates word timings
from character length. Run with --takes /private/path/takes.json --input HTML.
"""
import argparse, hashlib, importlib.util, json, math, os, re, subprocess, wave
from difflib import SequenceMatcher
from pathlib import Path
import numpy as np
import stable_whisper
import torch, torchaudio
from num2words import num2words

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('iam_narration',ROOT/'scripts/generate-narration.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)

def normalized(text):
    text=text.lower().replace('&','and').replace('%','percent')
    text=re.sub(r'\$([\d,.]+)',r'\1 dollars',text)
    text=re.sub(r'\d+(?:,\d{3})*(?:\.\d+)?',
                lambda m:num2words(m.group().replace(',','')),text)
    return re.sub(r'[^a-z0-9]', '', text)

def read_wav(path):
    with wave.open(str(path),'rb') as f:
        assert f.getsampwidth()==2, 'Expected original PCM16 WAV'
        rate=f.getframerate();channels=f.getnchannels()
        samples=np.frombuffer(f.readframes(f.getnframes()),dtype='<i2').astype(np.float32)/32768
    return samples.reshape(-1,channels).mean(axis=1),rate

def write_wav(path,pcm,rate):
    with wave.open(str(path),'wb') as f:
        f.setnchannels(1);f.setsampwidth(2);f.setframerate(rate)
        f.writeframes((np.clip(pcm,-1,1)*32767).astype('<i2').tobytes())

def normalize_master(source,target):
    """Normalize a copy to podcast loudness without changing playback timing."""
    setting='loudnorm=I=-16:TP=-1.5:LRA=11'
    measured=subprocess.run(['ffmpeg','-hide_banner','-i',str(source),'-af',setting+':print_format=json','-f','null','-'],capture_output=True,text=True,check=True)
    stats=json.loads(re.findall(r'\{[^{}]+\}',measured.stderr,re.S)[-1])
    params=setting+':measured_I='+stats['input_i']+':measured_LRA='+stats['input_lra']+':measured_TP='+stats['input_tp']+':measured_thresh='+stats['input_thresh']+':offset='+stats['target_offset']+':linear=true'
    # Leave additional sample headroom for MP3 encoder overshoot. Compensate
    # limiter latency so all acoustic word intervals stay on the same clock.
    params+=',alimiter=limit=0.6:attack=5:release=50:level=false:latency=true'
    subprocess.run(['ffmpeg','-v','error','-y','-i',str(source),'-af',params,'-ar','48000','-ac','1','-c:a','pcm_s16le',str(target)],check=True)
    return stats

def edit_blocks(pcm,rate,words):
    """Join complete article blocks at natural pauses; retain interior phrasing."""
    pieces=[];timed=[];offset=0
    groups=[]
    for w in words:
        if not groups or groups[-1][0]['block']!=w['block']:groups.append([])
        groups[-1].append(w)
    for i,group in enumerate(groups):
        first,last=group[0]['start'],group[-1]['end']
        start=max(0,first-.2);end=min(len(pcm)/rate,last+.25)
        if i:start=max(start,(groups[i-1][-1]['end']+first)/2)
        if i+1<len(groups):end=min(end,(last+groups[i+1][0]['start'])/2)
        a=math.floor(start*rate);b=math.ceil(end*rate);start=a/rate
        if pieces:
            silence=np.zeros(round(rate*.5),dtype=np.float32)
            pieces.append(silence);offset+=len(silence)/rate
        pieces.append(pcm[a:b])
        timed.extend({**w,'start':offset+w['start']-start,'end':offset+w['end']-start} for w in group)
        offset+=(b-a)/rate
    return np.concatenate(pieces),timed

def spoken_form(word):
    word=word.lower().replace('&','and')
    if word=='dr.':word='doctor'
    def number(m):
        value=m.group().replace(',','')
        if re.fullmatch(r'20\d\d',value):
            return 'twenty '+num2words(int(value[-2:]))
        return num2words(value)
    word=re.sub(r'\d+(?:,\d{3})*(?:\.\d+)?',number,word)
    return re.sub(r'[^a-z]', '',word)

class AcousticAligner:
    def __init__(self):
        self.bundle=torchaudio.pipelines.MMS_FA
        self.device='mps' if torch.backends.mps.is_available() else 'cpu'
        self.model=self.bundle.get_model(with_star=False).to(self.device).eval()
        self.tokenizer=self.bundle.get_tokenizer();self.aligner=self.bundle.get_aligner()

    def align(self,path,local):
        pcm,sr=read_wav(path)
        waveform=torchaudio.functional.resample(torch.from_numpy(pcm)[None],sr,16000)
        with torch.inference_mode():emission,_=self.model(waveform.to(self.device))
        targets=[spoken_form(w['text']) for w in local]
        assert all(targets), 'Empty acoustic token'
        spans=self.aligner(emission[0].cpu(),self.tokenizer(targets))
        ratio=(waveform.shape[-1]/16000)/emission.shape[1]
        for w,span in zip(local,spans):
            assert span
            w['start']=span[0].start*ratio;w['end']=span[-1].end*ratio
        return local

def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--takes',type=Path,required=True)
    cli.add_argument('--input',type=Path,required=True)
    cli.add_argument('--cache',type=Path,required=True)
    cli.add_argument('--edition',required=True)
    cli.add_argument('--check-only',action='store_true')
    cli.add_argument('--partial',action='store_true')
    args=cli.parse_args();private=args.takes.parent
    os.environ.setdefault('TORCH_HOME',str(args.cache/'torch'))
    parser=module.ArticleParser();parser.feed(args.input.read_text());blocks=parser.blocks
    takes=sorted(json.loads(args.takes.read_text()),key=lambda t:t['part'])
    model=stable_whisper.load_faster_whisper('small.en',device='cpu',compute_type='int8',cpu_threads=4,download_root=str(args.cache/'models'))
    acoustic=None
    assembled=[];words=[];reviews=[];offset=0;seen=[];rate=None
    for take in takes:
        index=take['part'];name=next(r['name'] for r in take['resources'] if r['mimeType']=='audio/wav')
        path=private/name
        if not path.exists() and args.partial:continue
        assert path.is_file(), f'Missing audio part {index}'
        expected=take['blocks'];assert all(blocks[b['block']]==b['text'] for b in expected)
        text='\n'.join(b['text'] for b in expected)
        # Cache by source audio and exact script, including repaired takes.
        key=hashlib.sha256(path.read_bytes()+text.encode()).hexdigest()[:16]
        asr_path=private/f'part-{index:02d}-{key}-asr.json'
        if asr_path.exists():asr=stable_whisper.WhisperResult(str(asr_path))
        else:
            asr=model.transcribe(str(path),language='en',verbose=None)
            asr.save_as_json(str(asr_path))
        similarity=SequenceMatcher(None,normalized(text),normalized(asr.text),autojunk=False).ratio()
        # Keep the article's exact visible tokens while deriving every interval
        # from the acoustic model's CTC path through the recorded waveform.
        local=[]
        for block in expected:
            for match in re.finditer(r'\S+',block['text']):
                local.append({'block':block['block'],'text':match.group(),'start':0,'end':0})
        acoustic_path=private/f'part-{index:02d}-{key}-acoustic.json'
        if acoustic_path.exists():local=json.loads(acoustic_path.read_text())
        else:
            if acoustic is None:acoustic=AcousticAligner()
            local=acoustic.align(path,local)
            acoustic_path.write_text(json.dumps(local,ensure_ascii=False,indent=2)+'\n')
        zero=[w['text'] for w in local if w['end']<=w['start']]
        assert not zero,(index,'Unspoken or unaligned words',zero)
        pcm,sr=read_wav(path)
        assert np.isfinite(pcm).all() and np.max(np.abs(pcm))>0
        if rate is None:rate=sr
        assert sr==rate
        # Exclude material outside the complete article blocks; preserve breaths
        # and all pauses inside each paragraph. Original files remain intact.
        chunk,local=edit_blocks(pcm,sr,local);start=0
        original_similarity=similarity
        if similarity<.97:
            checked_path=private/f'part-{index:02d}-{key}-edited.wav'
            checked_asr=private/f'part-{index:02d}-{key}-edited-asr.json'
            if checked_asr.exists():checked=stable_whisper.WhisperResult(str(checked_asr))
            else:
                write_wav(checked_path,chunk,sr)
                checked=model.transcribe(str(checked_path),language='en',verbose=None,condition_on_previous_text=False)
                checked.save_as_json(str(checked_asr))
            similarity=SequenceMatcher(None,normalized(text),normalized(checked.text),autojunk=False).ratio()
        review={'part':index,'similarity':round(similarity,4),'originalSimilarity':round(original_similarity,4),'zeroDurationWords':zero,'expected':text,'recognized':asr.text}
        reviews.append(review)
        (private/'alignment-review.json').write_text(json.dumps(reviews,ensure_ascii=False,indent=2)+'\n')
        assert similarity>=.94,(index,'Transcript coverage requires review',similarity)
        rms=float(np.sqrt(np.mean(chunk**2)))
        gain=min(10**(6/20),.1/max(rms,1e-8),.96/max(float(np.max(np.abs(chunk))),1e-8))
        chunk*=gain
        if assembled:
            gap=np.zeros(round(sr*.35),dtype=np.float32);assembled.append(gap);offset+=len(gap)/sr
        for w in local:words.append({**w,'start':round(offset+w['start']-start,4),'end':round(offset+w['end']-start,4)})
        assembled.append(chunk);offset+=len(chunk)/sr;seen.extend(b['block'] for b in expected)
        print(f'Checked Sound part {index}: {len(local)} words; ASR coverage {similarity:.3f}',flush=True)
    if args.partial:return
    assert seen==list(range(len(blocks))), 'Missing, duplicated, or reordered article blocks'
    assert len(words)==sum(len(b.split()) for b in blocks)
    assert all(0<=w['start']<w['end']<=offset for w in words)
    assert all(a['start']<=b['start'] for a,b in zip(words,words[1:]))
    if args.check_only:return
    output=ROOT/'intelligence/audio';output.mkdir(exist_ok=True)
    pcm=np.concatenate(assembled)
    wav=private/(args.edition+'-master.wav')
    write_wav(wav,pcm,rate)
    normalized_wav=private/(args.edition+'-normalized.wav')
    loudness=normalize_master(wav,normalized_wav)
    with wave.open(str(normalized_wav),'rb') as final:
        assert abs(final.getnframes()/final.getframerate()-offset)<.001,'Normalization changed duration'
    mp3=output/(args.edition+'.mp3')
    subprocess.run(['ffmpeg','-v','error','-y','-i',str(normalized_wav),'-codec:a','libmp3lame','-b:a','96k',str(mp3)],check=True)
    manifest={'voice':'iam-editorial','provider':'sound','audio':'audio/'+mp3.name,'duration':round(offset,4),'alignment':'mms-forced-alignment','alignmentModel':'MMS_FA; Whisper small.en transcript screening','textSha256':hashlib.sha256('\n'.join(blocks).encode()).hexdigest(),'blocks':blocks,'words':words}
    (output/(args.edition+'.json')).write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
    (private/'technical-review.json').write_text(json.dumps({'parts':len(takes),'words':len(words),'blocks':len(blocks),'duration':offset,'minimumASRCoverage':min(r['similarity'] for r in reviews),'targetIntegratedLUFS':-16,'normalizationInput':loudness,'subjectiveListening':'Unavailable to the assistant; technical and transcript screening only.'},indent=2)+'\n')
    print(f'Exported {offset:.2f} seconds with {len(words)} verified word intervals.')

if __name__=='__main__':main()
