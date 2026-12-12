// Poptávka osobní ochrany: sestaví zprávu a otevře WhatsApp. Nic se neukládá na server.
(() => {
  const form = document.getElementById('guard-form');
  if (!form) return;
  const S = window.SITE || {};
  const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
  const v = (n) => (form.elements[n].value || '').trim();
  // datum a čas se vybírají otočným výběrem, stejně jako u soukromé řidičky
  const picker = (kind, placeholder) => {
    const b = el('button', { type: 'button', className: 'pick', textContent: placeholder });
    b.dataset.kind = kind;
    b.dataset.value = '';
    b.onclick = () => window.Wheel[kind](b.dataset.value, (val) => { b.dataset.value = val; b.textContent = val; window.App.fixPast(b); });
    return b;
  };
  document.getElementById('b-term').append(el('div', { className: 'row' },
    el('div', { className: 'legend' }, 'Datum', picker('date', 'DD.MM.RRRR')),
    el('div', { className: 'legend' }, 'Od kdy', picker('time', '--:--'))));
  const picked = (kind) => form.querySelector(`[data-kind=${kind}]`).dataset.value;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const error = form.querySelector('.error'), result = form.querySelector('.result');
    result.hidden = true;
    const phone = v('phone');
    const problem = !v('kind') ? 'Vyberte, co potřebujete.'
      : v('name').length < 3 ? 'Vyplňte jméno a příjmení.'
      : (!/^\+?[\d\s()-]{9,20}$/.test(phone) || phone.replace(/\D/g, '').length < 9) ? 'Zadejte platné telefonní číslo.'
      : !form.elements.consent.checked ? 'Potvrďte prosím, že berete na vědomí nezávaznost poptávky.' : '';
    error.textContent = problem;
    if (problem) return;
    const lines = ['Nezávazná poptávka osobní ochrany', '', `Služba: ${v('kind')}`];
    if (picked('date')) lines.push(`Datum: ${picked('date')}`);
    if (picked('time')) lines.push(`Od kdy: ${picked('time')}`);
    if (v('where')) lines.push(`Kde: ${v('where')}`);
    lines.push(`Počet osob: ${v('people')}`, `Jméno: ${v('name')}`, `Telefon: ${phone}`);
    if (v('note')) lines.push(`Poznámka: ${v('note')}`);
    lines.push('Beru na vědomí, že jde o nezávaznou poptávku. Souhlasím s podmínkami a seznámil(a) jsem se se zpracováním údajů: ano.');
    const message = lines.join('\n');
    const number = String(S.whatsappNumber || '').replace(/\D/g, '');
    const copy = el('button', { type: 'button', className: 'btn ghost small', textContent: 'Zkopírovat zprávu' });
    copy.onclick = () => navigator.clipboard.writeText(message).then(() => { copy.textContent = 'Zkopírováno'; }, () => { copy.textContent = 'Označte text a zkopírujte ručně'; });
    const send = number
      ? el('a', { className: 'btn gold', href: `https://wa.me/${number}?text=${encodeURIComponent(message)}`, target: '_blank', rel: 'noopener noreferrer', textContent: 'Otevřít WhatsApp' })
      : el('p', { className: 'error', textContent: 'WhatsApp číslo zatím není nastaveno, zprávu proto nelze odeslat.' });
    result.replaceChildren(
      el('pre', { textContent: message }),
      el('p', {}, el('strong', { textContent: 'Poptávka ještě není odeslaná. ' }), 'Zprávu ve WhatsAppu ještě sami odešlete. Pokud se WhatsApp neotevřel, klepněte na tlačítko.'),
      el('div', { className: 'actions' }, send, copy),
    );
    result.hidden = false;
    if (number) window.location.assign(send.href);
  });
})();
