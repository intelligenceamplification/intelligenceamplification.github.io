(() => {
  const form = document.getElementById('quote');
  const lines = document.getElementById('lines');
  const template = document.getElementById('line');
  const total = document.getElementById('total');
  const status = document.getElementById('quote-status');
  const add = document.getElementById('add');
  const dollars = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'});
  const currency = cents => dollars.format(cents / 100);
  const rows = () => [...lines.children];

  function read(line) {
    const item = line.querySelector('.item').value.trim();
    const qty = line.querySelector('.qty');
    const rate = line.querySelector('.rate');
    const cents = qty.validity.valid && rate.validity.valid
      ? Math.round(Math.round(qty.valueAsNumber * 100) * Math.round(rate.valueAsNumber * 100) / 100)
      : null;
    return {item, qty:qty.value, rate:rate.valueAsNumber, cents};
  }

  function update() {
    const current = rows();
    const results = current.map(line => {
      const {cents} = read(line);
      line.querySelector('output').textContent = cents === null ? '—' : currency(cents);
      line.querySelector('.remove').disabled = current.length === 1;
      return cents;
    });
    total.textContent = results.includes(null) ? '—' : currency(results.reduce((sum, cents) => sum + cents, 0));
    add.disabled = current.length >= 20;
  }

  function append(item, qty, rate, focus = false) {
    const line = template.content.firstElementChild.cloneNode(true);
    line.querySelector('.item').value = item;
    line.querySelector('.qty').value = qty;
    line.querySelector('.rate').value = rate;
    line.querySelector('.remove').addEventListener('click', () => {
      if (rows().length < 2) return;
      const next = line.nextElementSibling || line.previousElementSibling;
      line.remove();
      update();
      next.querySelector('.item').focus();
    });
    lines.append(line);
    update();
    if (focus) line.querySelector('.item').focus();
  }

  function escape(value) {
    return String(value).replace(/[&<>"']/g, character =>
      ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[character]);
  }

  form.addEventListener('input', () => {
    status.textContent = '';
    for (const line of rows()) line.querySelector('.item').setCustomValidity('');
    update();
  });
  add.addEventListener('click', () => append('',1,0,true));
  form.addEventListener('submit', event => {
    event.preventDefault();
    const items = rows().map(read);
    const missing = items.findIndex(item => !item.item);
    if (missing >= 0) {
      const field = rows()[missing].querySelector('.item');
      field.setCustomValidity('Enter an item name.');
      field.reportValidity();
      return;
    }
    const client = form.elements.client.value.trim();
    const project = form.elements.project.value.trim();
    const entries = items.map(item => '<tr><td>' + escape(item.item) + '</td><td>' + escape(item.qty) +
      '</td><td>' + escape(dollars.format(item.rate)) + '</td><td>' + escape(currency(item.cents)) + '</td></tr>').join('');
    const page = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Studio quote</title>' +
      '<style>body{max-width:42rem;margin:3rem auto;padding:0 1rem;color:#242019;font:1.1rem/1.6 Georgia,serif}h1{font-size:clamp(2rem,8vw,4rem);line-height:1}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.6rem .3rem;border-bottom:1px solid #cfc5b7}</style>' +
      '<p>Coast &amp; Canvas</p><h1>Studio quote.</h1><p>' + escape(project) + (client ? '<br>Prepared for ' + escape(client) : '') +
      '</p><table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>' + entries +
      '</tbody></table><p><strong>Total estimate ' + escape(total.textContent) + '</strong></p></html>';
    const url = URL.createObjectURL(new Blob([page], {type:'text/html;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'studio-quote.html';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'Your quote is ready to share.';
  });

  append('Canvas and materials', 1, 85);
  append('Painting time', 6, 45);
  append('Framing', 1, 65);
})();
