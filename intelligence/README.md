# IAM Intelligence reader

The current issue opens directly at `/intelligence/`, with full read-along
controls and one quiet Previous issues link. `/intelligence/archive/` lists
published editions; permanent readers live at `/intelligence/issues/01/`,
`/intelligence/issues/02/`, and subsequent issue numbers. Issue 03 is the
December 2026 edition. Publish one issue per calendar month, twelve per year,
with editorial approval. The next new issue is January 2027. No automated
publishing schedule is created. Polishing retains the issue number and date.

`editions.json` contains released edition metadata. `scripts/build-issue-archive.py`
selects the newest published issue as the current reader, updates navigation,
groups the growing archive by year, and rejects duplicate issue numbers or
more than one release in a calendar month. Draft entries are excluded. Generate
matching narration before release, then run the archive builder to refresh
actual listening duration. Each edition's script tag supplies its own manifest
URL. Audio URLs resolve against that edition's asset base, including on nested
archive routes. Every edition has canonical and social-sharing metadata.

## Narration

Issue 03 introduces the editor-approved Sound narrator, created for IAM with a
warm, clear delivery and composed, conversational news analysis. Reuse this
private saved voice for future issues. The private voice identifier and original
WAV/continuation pairs stay outside the website. Issues 01 and 02 retain their
original Kokoro `af_sky` recordings.

Audio is generated once at publication time, served as a static MP3, and
synchronized with `HTMLAudioElement.currentTime`.
No browser speech synthesis, Gemini quota, API key, or visitor model download is
required. Model-derived timestamps are approximate speech alignments and still
need listening QA; they are not a claim of independently measured word accuracy.

For new Sound narration, generate coherent speech sections with the approved
voice, save each original WAV and matching continuation, and pass a private
assembly manifest to `scripts/align-sound-narration.py`. It transcribes for
coverage checks with Whisper small.en, aligns article words acoustically with
MMS_FA (normalizing spoken numbers), trims only
exterior silence on copies, matches levels, and exports the MP3 and word manifest.
It blocks missing blocks, poor transcript coverage, and words without duration.
ASR screening does not establish pronunciation or subjective audio quality.

```sh
python -m pip install -r scripts/requirements-sound-alignment.txt
python scripts/align-sound-narration.py --takes /private/path/takes.json --input intelligence/issues/03/index.html --cache /private/path/model-cache --edition issue-03-20261227
python scripts/build-issue-archive.py
```

For maintenance of the historical Kokoro recordings, with Python 3.12 and ffmpeg:

```sh
python -m pip install -r scripts/requirements-tts.txt
python scripts/generate-narration.py --edition issue-01 --revision 20261031
```

For the historical Issue 02 recording, select its permanent page explicitly:

```sh
python scripts/generate-narration.py --edition issue-02 --revision 20261106 --input intelligence/issues/02/index.html
python scripts/build-issue-archive.py
```

For a CPU-only Linux environment, install the CPU build of torch 2.6.0 from
PyTorch's official CPU wheel index before installing the requirements. Kokoro's
first run downloads model weights, Sky's voice pack and the English language
model. Visitors only download the MP3 and timing manifest.

The generator extracts the article's section headings, lesson subheadings,
subtitles and readable paragraphs. It maps
Kokoro's token timestamps or Sound's forced alignments onto displayed words and rejects missing or
nonmonotonic alignments. The player rejects mismatched text/timings rather than
silently narrating a stale recording. The Issue 01 refresh uses
`audio/issue-01-20261031.mp3` and `audio/issue-01-20261031.json` so cached recordings
cannot be paired with refreshed text. Regenerate and commit both files after
editing narration content. Use revision-specific
audio filenames and set the reader script's `data-manifest` URL for each issue.
The first demonstration's `audio/sky.*` files and the first published Issue 01
recording are retained as historical assets. An asset revision does not change
the public issue number or the original publication date, 30 October 2026.

Controls include pause/resume, restart, seeking, playback speed, and optional
automatic scrolling. Reduced-motion preferences are respected. Browser/iPhone
audio quality and alignment should be reviewed before merging.

Tap or click any narrated word to seek to its model-derived start time and
start or resume playback there. This is standard reader behavior for all future
editions. Text selection and source links retain their usual behavior; the
recording, playback speed and Follow narration preference remain unchanged.

Model and library: [hexgrad/Kokoro](https://github.com/hexgrad/kokoro),
[Kokoro-82M model card and license](https://huggingface.co/hexgrad/Kokoro-82M).

## Publishing

Check the issue's linked original sources and record claims, dates, uncertainties
and calculations in its source ledger. Keep reported facts, illustrations and
editorial interpretation distinct. Compute reading time from narrated word count
at 200 words per minute, rounded up; compute listening time from the recording.
When revising narrated content, regenerate audio and timings together and update
the duration metadata. Use a dated correction notice when correcting published
claims. There is no automatic publishing schedule.
