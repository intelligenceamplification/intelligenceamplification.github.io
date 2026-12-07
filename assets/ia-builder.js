(() => {
  for (const group of document.querySelectorAll('.builder-types')) {
    const choices = group.querySelectorAll('[data-builder-type]');
    for (const selected of choices) {
      selected.addEventListener('click', () => {
        for (const choice of choices) {
          const active = choice === selected;
          choice.setAttribute('aria-pressed', String(active));
          document.getElementById(choice.getAttribute('aria-controls')).hidden = !active;
        }
      });
    }
  }

  for (const back of document.querySelectorAll('[data-return-to]')) {
    back.addEventListener('click', () => {
      const tab = document.querySelector('[aria-controls="' + back.dataset.returnTo + '"]');
      tab.click();
      tab.focus();
      tab.scrollIntoView({ block: 'center' });
    });
  }

  const segment = document.getElementById('rehearsal-part');
  const clock = document.getElementById('rehearsal-time');
  const toggle = document.getElementById('rehearsal-toggle');
  let remaining = Number(segment.value) * 1000;
  let deadline = 0;
  let interval;

  function showTime() {
    const seconds = Math.ceil(remaining / 1000);
    clock.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  }

  function stopClock() {
    clearInterval(interval);
    interval = undefined;
  }

  function resetClock() {
    stopClock();
    remaining = Number(segment.value) * 1000;
    toggle.textContent = 'Start rehearsal';
    showTime();
  }

  segment.addEventListener('change', resetClock);
  document.getElementById('rehearsal-reset').addEventListener('click', resetClock);
  toggle.addEventListener('click', () => {
    if (interval !== undefined) {
      remaining = Math.max(0, deadline - performance.now());
      stopClock();
      showTime();
      toggle.textContent = remaining ? 'Resume rehearsal' : 'Start rehearsal';
      return;
    }
    if (!remaining) resetClock();
    deadline = performance.now() + remaining;
    toggle.textContent = 'Pause rehearsal';
    interval = setInterval(() => {
      remaining = Math.max(0, deadline - performance.now());
      showTime();
      if (!remaining) {
        stopClock();
        toggle.textContent = 'Start rehearsal';
      }
    }, 150);
  });

  const estimate = document.getElementById('trade-estimate');
  const total = document.getElementById('trade-total');
  const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  estimate.addEventListener('submit', event => event.preventDefault());
  estimate.addEventListener('input', () => {
    const { hours, rate, materials } = estimate.elements;
    const cents = Math.round(hours.valueAsNumber * Math.round(rate.valueAsNumber * 100)) +
      Math.round(materials.valueAsNumber * 100);
    total.textContent = estimate.checkValidity() ? currency.format(cents / 100) : '—';
  });
})();
