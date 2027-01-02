(() => {

  const byId = id => document.getElementById('booking-'+id);
  const zone = byId('zone');
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const zones = Intl.supportedValuesOf?.('timeZone') || ['America/New_York','America/Chicago','America/Los_Angeles','Europe/London','Asia/Ho_Chi_Minh'];
  for (const name of new Set([local,'UTC',...zones])) {
    zone.add(new Option(name.replaceAll('_',' '),name));
  }
  const dateText = (date, options) => new Intl.DateTimeFormat('en-US',{timeZone:zone.value,...options}).format(date);
  const fullDay = {weekday:'long',month:'long',day:'numeric'};
  const hour = {hour:'numeric',minute:'2-digit'};

  const endpoint = 'https://script.google.com/macros/s/AKfycbzQkZx9uwaSlD-vunECvPuiP_vYnT-eFRWZboW9YiYUSRt8IhO03P_a0Zid6MWXvYT5/exec';
  const contact = document.getElementById('contact');
  const panel = contact.querySelector('.panel');
  const status = byId('session-status');
  let slots = [];
  let available = new Map();
  let chosen;
  let requestId;
  let loading = false;

  async function callService(body) {
    if (!endpoint) throw Error('Booking service is not configured');
    const response = await fetch(endpoint, {
      method: body ? 'POST' : 'GET',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(45000)
    });
    if (!response.ok) throw Error('Booking service unavailable');
    return response.json();
  }

  async function loadSlots() {
    if (loading) return;
    loading = true;
    show('waiting', false);
    byId('availability').textContent = 'Checking available times…';
    byId('reload-slots').hidden = true;
    try {
      const data = await callService();
      if (!Array.isArray(data.slots)) throw Error('No schedule');
      available = new Map(data.slots.map(slot => [slot.start, slot.platforms]));
      slots = [...available.keys()].map(start => new Date(start));
      if (!slots.length) {
        byId('availability').textContent = 'No times are open right now. Email Desmond to arrange a conversation.';
        return;
      }
      groups = undefined;
      regroup();
      show('schedule', false);
    } catch {
      byId('availability').textContent = 'The calendar is unavailable. Please try again or email Desmond.';
    } finally {
      byId('reload-slots').hidden = false;
      loading = false;
    }
  }
  let groups, first = 0, selected = 0;
  function renderDates() {
    const visible = groups.slice(first,first+5);
    const start = visible[0][0];
    const end = visible.at(-1)[0];
    const monthName = date => dateText(date,{month:'long'});
    byId('month').textContent = monthName(start) === monthName(end)
      ? dateText(start,{month:'long',year:'numeric'})
      : dateText(start,{month:'short'})+' – '+dateText(end,{month:'short',year:'numeric'});
    byId('prev').disabled = first === 0;
    byId('next').disabled = first+5 >= groups.length;
    byId('dates').replaceChildren();
    visible.forEach(([date],i) => {
      const button = document.createElement('button');
      const weekday = document.createElement('span');
      weekday.textContent = dateText(date,{weekday:'short'});
      button.append(weekday,dateText(date,{day:'numeric'}));
      button.setAttribute('aria-label',dateText(date,fullDay));
      button.addEventListener('click',()=>chooseDate(first+i));
      byId('dates').append(button);
    });
    chooseDate(first);
  }
  function chooseDate(index) {
    selected=index;
    [...byId('dates').children].forEach((button,i)=>button.setAttribute('aria-pressed',String(first+i===index)));
    byId('day-title').textContent = dateText(groups[index][0],fullDay);
    byId('times').replaceChildren();
    for (const slot of groups[index]) {
      const button = document.createElement('button');
      button.textContent = dateText(slot,hour);
      button.addEventListener('click',()=>{
        panel.querySelectorAll('.choice').forEach(p=>{
          p.textContent = dateText(slot,fullDay)+' · '+dateText(slot,hour)+' – '+dateText(new Date(+slot+1800000),{...hour,timeZoneName:'short'});
        });
        chosen = slot.toISOString();
        byId('platform').replaceChildren(...available.get(chosen).map(name => new Option(name, name)));
        show('details');
      });
      byId('times').append(button);
    }
  }
  function regroup() {
    const former = groups?.[selected][0];
    const grouped = new Map();
    for (const slot of slots) {
      const key = dateText(slot,{dateStyle:'short'});
      if (!grouped.has(key)) grouped.set(key,[]);
      grouped.get(key).push(slot);
    }
    groups=[...grouped.values()];
    const index = former ? groups.findIndex(day=>day.includes(former)) : 0;
    first=Math.floor(index/5)*5;
    renderDates();
    chooseDate(index);
  }

  function show(id, focus = true) {
    panel.querySelectorAll('section').forEach(section => section.hidden = section !== byId(id));
    status.textContent = '';
    if (focus && !contact.hidden) byId(id).querySelector('h2').focus();
  }

  byId('prev').onclick = () => { first -= 5; renderDates(); };
  byId('next').onclick = () => { first += 5; renderDates(); };
  zone.onchange = regroup;
  panel.querySelectorAll('[data-session-back]').forEach(button => {
    button.onclick = () => show(button.dataset.sessionBack);
  });

  const messages = {
    busy: 'Someone else is booking. Try again in a moment.',
    expired: 'That code expired. Request a new code to continue.',
    code: 'Please check the six digits in your email.',
    invalid: 'Check the name and email address.',
    meeting: 'The meeting link could not be created. Please email Desmond.',
    limit: 'Please wait a minute before requesting another code. If this continues, email Desmond.'
  };

  async function submit(event) {
    event.preventDefault();
    if (loading) return;
    const confirming = event.target === byId('verify-form');
    const body = confirming
      ? {action:'confirm', id:requestId, code:byId('verification').value}
      : {action:'request', name:byId('guest').value.trim(), email:byId('email').value.trim(),
         start:chosen, topic:byId('topic').value.trim(), platform:byId('platform').value};
    const controls = [...event.target.closest('section').querySelectorAll('input,select,textarea,button')];
    loading = true;
    controls.forEach(control => control.disabled = true);
    status.textContent = confirming ? 'Checking the calendar and creating your invitation…' : 'Sending a code…';
    try {
      const result = await callService(body);
      if (result.error === 'taken') {
        loading = false;
        await loadSlots();
        status.textContent = 'That time or video option is no longer available. Please choose again.';
      } else if (Object.hasOwn(messages,result.error)) {
        status.textContent = messages[result.error];
      } else if (!confirming && result.id) {
        requestId = result.id;
        byId('verification').value = '';
        byId('sent-to').textContent = 'Enter the code sent to '+body.email+'. It expires in 10 minutes.';
        show('verify');
      } else if (confirming && result.confirmed && new URL(result.link).protocol === 'https:') {
        byId('join-session').href = result.link;
        byId('join-session').textContent = 'Open '+byId('platform').value+' ↗';
        byId('session').reset();
        byId('verify-form').reset();
        show('finish');
      } else throw Error('Unconfirmed');
    } catch {
      status.textContent = confirming
        ? 'We couldn’t verify the result. Check your inbox before retrying with the same code.'
        : 'We couldn’t verify delivery. Please try again in a minute or email Desmond.';
    } finally {
      loading = false;
      controls.forEach(control => control.disabled = false);
    }
  }
  byId('session').addEventListener('submit', submit);
  byId('verify-form').addEventListener('submit', submit);
  byId('reload-slots').onclick = loadSlots;
  byId('restart').onclick = loadSlots;
  contact.addEventListener('session-open', () => {
    if (!byId('waiting').hidden || !byId('schedule').hidden) loadSlots();
  });
  if (!contact.hidden) loadSlots();
})();
