(() => {
  if (new URLSearchParams(location.search).get('layout') === 'image-first') {
    const intro = document.querySelector('.portfolio-intro');
    intro.before(document.querySelector('.portfolio-art'));
  }

  const form = document.getElementById('inquiry');
  const result = document.getElementById('inquiry-result');
  const draft = document.getElementById('inquiry-draft');

  form.addEventListener('submit', event => {
    event.preventDefault();
    const subject = form.elements.subject.value;
    const note = form.elements.note.value.trim();
    draft.textContent = 'Hello Coast & Canvas,\n\nI’m interested in ' +
      (subject === 'A new commission' ? 'commissioning an original painting.' : 'your painting “' + subject + '.”') +
      (note ? '\n\n' + note : '') + '\n\nThank you!';
    result.hidden = false;
    result.querySelector('h3').focus();
  });

  document.getElementById('save-inquiry').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([draft.textContent], {type:'text/plain;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'art-inquiry.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
})();
