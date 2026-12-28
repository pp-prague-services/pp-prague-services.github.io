(() => {
  const S = window.SITE;
  const A = window.App;
  const $ = (sel, root = document) => root.querySelector(sel);
  const el = (tag, props = {}, ...children) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...children);
    return n;
  };

  // --- navigace, údaje a fotografie z konfigurace ---
  const menu = $('.menu-btn');
  const nav = $('#nav');
  const setMenu = (open) => { nav.classList.toggle('open', open); menu.setAttribute('aria-expanded', String(open)); };
  menu.onclick = () => setMenu(!nav.classList.contains('open'));
  nav.addEventListener('click', () => setMenu(false));

  document.querySelectorAll('[data-site]').forEach((n) => {
    const v = S[n.dataset.site];
    if (v) n.textContent = (n.dataset.before || '') + v + (n.dataset.after || '');
    else n.hidden = true;
  });
  document.querySelectorAll('.mail-line').forEach((n) => {
    const m = S.email, link = $('[data-mail]', n);
    if (m && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) { link.href = 'mailto:' + m; link.textContent = m; n.hidden = false; }
  });
  document.querySelectorAll('[data-photo]').forEach((n) => {
    const src = S[n.dataset.photo];
    if (src) n.replaceChildren(el('img', { src, alt: n.dataset.alt, loading: 'lazy', decoding: 'async' }));
  });
  $('.banner').hidden = !S.heroPhoto;

  if (S.apiBaseUrl) {
    A.api('/api/pricing').then((p) => {
      A.closedDays = p.closedDays;
      const unit = { surchargeFarPercent: ' %', surchargeNearPercent: ' %', returnDiscountPercent: ' %', surchargeFreeKm: ' km', surchargeNearKm: ' km', depositPercent: ' %', depositPercentNear: ' %', holidaySurchargePercent: ' %', nightEveningPercent: ' %', nightLatePercent: ' %', shortNoticeHours: ' hodin' };
      document.querySelectorAll('[data-price]').forEach((n) => { if (p[n.dataset.price] == null) return; n.textContent = (n.dataset.price === 'returnDiscountPercent' ? '\u2212' : '') + p[n.dataset.price].toLocaleString('cs-CZ') + (unit[n.dataset.price] || ' Kč'); });
      $('#pricelist').hidden = false;
    }).catch(() => {});
  }

  // --- zpáteční jízda ---
  const calc = $('#calc');
  const form = $('#inquiry');
  calc.addEventListener('change', (ev) => {
    // zpáteční jízda bez čekání a s čekáním se vzájemně vylučují
    const e = calc.elements;
    if (ev.target === e.isReturn && e.isReturn.checked) e.isReturnWait.checked = false;
    if (ev.target === e.isReturnWait && e.isReturnWait.checked) e.isReturn.checked = false;
    syncReturn();
  });
  function syncReturn() {
    const e = calc.elements;
    $('.return-box', calc).hidden = !(e.isReturn.checked || e.isReturnWait.checked);
  }
  // letiště v češtině, slovenštině, němčině, polštině, angličtině i dalších jazycích, včetně nejčastějších názvů bez slova „letiště“
  const isAirport = (text) => /leti[sc]t|letisk|airport|aerodrom|aeroport|aeroporto|aeropuerto|flughafen|flugplatz|lotnisk|port lotniczy|ruzyn|schwechat|okecie|chopin|vaclava havla|vaclav havel|ivanka|ba[sš]kovice|BER\b|\b(PRG|VIE|WAW|BTS|MUC|FRA)\b/i.test(String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0142/g, 'l'));
  const syncTerminal = () => { $('.terminal-box', form).hidden = !(isAirport(calc.elements.pickup.value) || isAirport(calc.elements.destination.value)); };
  calc.addEventListener('input', syncTerminal);
  calc.addEventListener('change', () => { invalidate(); });
  calc.addEventListener('input', () => invalidate());

  // --- termíny ---
  function pickerButton(kind, placeholder, onChange) {
    const b = el('button', { type: 'button', className: 'pick', textContent: placeholder });
    b.dataset.kind = kind;
    b.dataset.value = '';
    b.onclick = () => window.Wheel[kind](b.dataset.value, (v) => { b.dataset.value = v; b.textContent = v; A.fixPast(b); onChange(); });
    return b;
  }
  const termFields = () => el('div', { className: 'row' },
    el('div', { className: 'legend' }, 'Datum', pickerButton('date', 'DD.MM.RRRR', invalidate)),
    el('div', { className: 'legend' }, 'Přesný čas', pickerButton('time', '--:--', invalidate)));
  const returnTerm = el('div', { className: 'row' },
    el('div', { className: 'legend' }, 'Datum zpáteční jízdy', pickerButton('date', 'DD.MM.RRRR', invalidate)),
    el('div', { className: 'legend' }, 'Čas vyzvednutí', pickerButton('time', '--:--', invalidate)));
  $('#return-term').append(returnTerm);
  syncReturn();
  // zpáteční jízda: null, když ji zákazník nechce, jinak datum a čas vyzvednutí na zpáteční cestě
  const stopOf = () => (calc.elements.isReturnWait.checked ? { ...readTerm(returnTerm), wait: true } : calc.elements.isReturn.checked ? { ...readTerm(returnTerm), wait: false } : null);
  const returnProblem = (term, ret) => {
    if (!ret) return '';
    if (!ret.date || !ret.time) return 'Vyberte datum i čas vyzvednutí na zpáteční jízdě.';
    if (A.parseDateTime(ret.date, ret.time) <= A.parseDateTime(term.date, term.time)) return 'Zpáteční jízda musí být později než první vyzvednutí.';
    return '';
  };
  // zpáteční jízda u alternativního termínu: stejná doba čekání jako u hlavního termínu
  const returnFor = (term, mainTermValue, ret) => {
    if (!ret) return null;
    if (term === mainTermValue) return ret;
    const gap = A.parseDateTime(ret.date, ret.time) - A.parseDateTime(mainTermValue.date, mainTermValue.time);
    const at = new Date(A.parseDateTime(term.date, term.time).getTime() + gap);
    return { date: A.formatDate(at), time: `${A.pad(at.getHours())}:${A.pad(at.getMinutes())}`, wait: ret.wait };
  };
  const termTitle = (t, n, many) => el('h3', { className: 'term-title', textContent: `${many ? `Termín ${n}: ` : ''}${t.date} v ${t.time}` });
  const readTerm = (root) => ({ date: $('[data-kind=date]', root).dataset.value, time: $('[data-kind=time]', root).dataset.value });

  // datum a čas jízdy se zadávají jen jednou, v kalkulačce
  const mainTerm = $('#main-term');
  const onMainTerm = () => { clearCalc(); invalidate(); };
  mainTerm.append(el('div', { className: 'row' },
    el('div', { className: 'legend' }, 'Datum jízdy', pickerButton('date', 'DD.MM.RRRR', onMainTerm)),
    el('div', { className: 'legend' }, 'Čas vyzvednutí', pickerButton('time', '--:--', onMainTerm))));
  // alternativní termín: po zaškrtnutí se rozbalí stejná dvě políčka
  const altTerm = $('#alt-term');
  const hasAlt = calc.elements.hasAlt;
  altTerm.append(el('div', { className: 'row' },
    el('div', { className: 'legend' }, 'Datum jízdy', pickerButton('date', 'DD.MM.RRRR', () => invalidate())),
    el('div', { className: 'legend' }, 'Čas vyzvednutí', pickerButton('time', '--:--', () => invalidate()))));
  const toggleAlt = (e) => { e.stopPropagation(); altTerm.hidden = !hasAlt.checked; invalidate(); }; // cena se tím nemění
  hasAlt.addEventListener('input', (e) => e.stopPropagation());
  hasAlt.addEventListener('change', toggleAlt);
  const within24h = (t) => A.parseDateTime(t.date, t.time) - new Date() < 24 * 3600 * 1000;
  const closed = (t) => A.closedDays.includes(A.isoDate(t.date).slice(5));

  // --- zobrazení výsledku ---
  function quoteNodes(q, repeat = false) {
    const nodes = [];
    if (q.pickup && !repeat) nodes.push(el('p', {}, `Vyzvednutí: ${q.pickup}`, el('br'), `Cíl: ${q.destination}`));
    if (q.pickupPoint && !repeat) nodes.push(window.dotMap(q.pickupPoint, q.destinationPoint));
    const line = (label, value, cls = '') => el('div', { className: 'line' }, el('span', { textContent: label }), el('span', { className: cls, textContent: value }));
    if (q.price != null) nodes.push(line('Orientační cena', A.formatPrice(q.price), 'price'));
    else nodes.push(el('p', { className: 'price', textContent: q.status === 'unavailable' ? 'Mimo můj dosah' : 'Individuální nabídka' }), el('p', { textContent: q.reason || '' }));
    // rozpis ceny: z čeho se orientační cena skládá (součet řádků je vždy roven ceně)
    const d = q.breakdown;
    if (q.price != null && d) {
      const rows = [['Jízda', d.ride]];
      if (d.returnDiscount) rows.push(['Sleva na zpáteční cestu', -d.returnDiscount]);
      const surLabel = (abroad, p) => abroad ? `Dojezd mimo ČR (${p} %)` : `Dojezd mimo Prahu (${p ? (p >= 20 ? "nad 25 km" : "15 až 25 km") + ", " : "do 15 km, "}${p} %)`;
      if (d.surchargePercent != null && d.expressZone !== 'prague') rows.push([surLabel(q.abroad, d.surchargePercent), d.surcharge || 0]);
      if (d.waiting) rows.push(['Čekání mezi cestou tam a zpět', d.waiting]);
      const expLabel = (z) => `Objednání do 24 hodin (${z === "abroad" ? "mimo ČR" : z === "outside" ? "mimo Prahu" : "Praha"})`;
      if (d.express) rows.push([expLabel(d.expressZone), d.express]);
      if (d.holiday) rows.push([`Státní svátek (+${d.holidayPercent} %)`, d.holiday]);
      if (d.night) rows.push([`Noční jízda (+${d.nightPercent} %)`, d.night]);
      if (rows.length > 1) {
        const sign = (n, first) => (first ? '' : n < 0 ? '− ' : '+ ') + A.formatPrice(Math.abs(n));
        nodes.push(el('div', { className: 'breakdown' }, ...rows.map(([label, n], i) => line(label, sign(n, i === 0)))));
      }
    }
    if (q.price != null && isAirport(q.pickup)) nodes.push(el('p', { className: 'note', textContent: 'Čekání na terminálu do 60 minut od dohodnutého času vyzvednutí je zdarma.' }));
    if (q.deposit != null) nodes.push(line(`Záloha ${q.depositPercent} %`, A.formatPrice(q.deposit)));
    if (q.deposit != null) nodes.push(el('p', { className: 'note', style: 'font-size:.88rem;margin:2px 0 0', textContent: 'Záloha slouží k rezervaci termínu.' }));
    if (q.price != null && !repeat) nodes.push(el('p', { className: 'note', textContent: (q.abroad ? 'Cena již zahrnuje mýtné a dálniční známky. ' : '') + 'Cena je nezávazná a konečnou cenu Vám potvrdím před objednáním.' }));
    return nodes;
  }
  const fetchQuote = async (pickup, destination, stop, express, date, time) =>
    A.api('/api/quote', { ...A.tripBody(pickup, destination, stop, express, date, time), turnstileToken: await A.getTurnstileToken() });

  async function busy(f, work) {
    const button = $('[type=submit]', f);
    const label = button.textContent;
    button.disabled = true;
    button.textContent = 'Počítám…';
    try { await work(); } finally { button.disabled = false; button.textContent = label; }
  }

  // --- kalkulačka ---
  let calcVersion = 0;
  const clearCalc = () => { calcVersion++; $('.result', calc).hidden = true; $('.error', calc).textContent = ''; };
  calc.addEventListener('input', clearCalc);
  calc.addEventListener('change', clearCalc);
  calc.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearCalc();
    const version = calcVersion;
    const pickup = calc.elements.pickup.value.trim();
    const destination = calc.elements.destination.value.trim();
    const error = $('.error', calc);
    if (pickup.length < 3 || destination.length < 3) { error.textContent = 'Vyplňte místo vyzvednutí i cíl.'; return; }
    const terms = [readTerm(mainTerm), ...(hasAlt.checked ? [readTerm(altTerm)] : [])];
    const many = terms.length > 1;
    for (const [i, t] of terms.entries()) {
      const label = many ? `Termín ${i + 1}: ` : '';
      if (!t.date || !t.time) { error.textContent = `${label}vyberte datum i čas jízdy.`; return; }
      if (A.parseDateTime(t.date, t.time) <= new Date()) { error.textContent = `${label}termín musí být v budoucnosti.`; return; }
      if (closed(t)) { error.textContent = `${label}tento den není k dispozici. Vyberte prosím jiné datum.`; return; }
    }
    const ret = stopOf();
    const retError = returnProblem(terms[0], ret);
    if (retError) { error.textContent = retError; return; }
    await busy(calc, async () => {
      const blocks = await Promise.all(terms.map(async (t, i) => {
        try {
          const q = await fetchQuote(pickup, destination, returnFor(t, terms[0], ret), within24h(t), t.date, t.time);
          return { unavailable: q.status === 'unavailable', nodes: [termTitle(t, i + 1, many), ...quoteNodes(q, i > 0)] };
        } catch (err) {
          return { unavailable: false, nodes: [termTitle(t, i + 1, many), el('p', { textContent: `${err.message} Můžete poslat poptávku k individuálnímu nacenění.` })] };
        }
      }));
      if (version !== calcVersion) return;
      const unavailable = blocks.every((b) => b.unavailable);
      const go = el('button', { type: 'button', className: 'btn ghost', textContent: 'Pokračovat k poptávce ↓' });
      go.onclick = () => $('#poptavka').scrollIntoView();
      const result = $('.result', calc);
      result.replaceChildren(...blocks.flatMap((b) => b.nodes), ...(unavailable ? [] : [go]));
      result.hidden = false;
    });
  });

  // --- poptávka ---
  let version = 0;
  function invalidate() { version++; $('.result', form).hidden = true; $('.error', form).textContent = ''; }
  form.addEventListener('input', invalidate);
  form.addEventListener('change', invalidate);

  // Doporučení: QR kód u partnera (hotel, restaurace…) otevře web s adresou ?p=Název a pole se předvyplní
  (() => {
    const clean = (t) => String(t || '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    let r = '';
    try { r = clean(new URLSearchParams(location.search).get('p')); if (r) sessionStorage.setItem('pp_ref', r); else r = clean(sessionStorage.getItem('pp_ref')); } catch (e) {}
    if (r && !calc.elements.ref.value) calc.elements.ref.value = r;
  })();

  function collect() {
    const v = (n) => form.elements[n].value.trim();
    const d = {
      ref: calc.elements.ref.value.trim(), name: v('name'), phone: v('phone'), pickup: calc.elements.pickup.value.trim(), destination: calc.elements.destination.value.trim(),
      passengers: v('passengers'), bags: v('bags'), note: v('note'), stop: stopOf(),
      terms: [readTerm(mainTerm), ...(hasAlt.checked ? [readTerm(altTerm)] : [])],
    };
    if (isAirport(d.pickup) || isAirport(d.destination)) { d.terminal = v('terminal'); }
    d.pickupAirport = isAirport(d.pickup);
    return d;
  }
  function problem(d) {
    if (d.name.length < 3) return 'Vyplňte jméno a příjmení.';
    if (!/^\+?[\d\s()-]{9,20}$/.test(d.phone) || d.phone.replace(/\D/g, '').length < 9) return 'Zadejte platné telefonní číslo.';
    if (d.pickup.length < 3 || d.destination.length < 3) return 'Nahoře v kalkulačce vyplňte místo vyzvednutí i cíl.';
    const all = d.terms;
    if (all.some((t) => !t.date || !t.time)) return 'Vyberte datum i čas jízdy nahoře v kalkulačce (u alternativního termínu také, nebo ho odškrtněte).';
    if (all.some(closed)) return 'Štědrý den, Silvestr a Nový rok nejsou k dispozici. Vyberte prosím jiné datum.';
    if (all.some((t) => A.parseDateTime(t.date, t.time) <= new Date())) return 'Termín musí být v budoucnosti.';
    const retError = returnProblem(all[0], d.stop);
    if (retError) return retError;
    if (isAirport(d.pickup) && !d.terminal) return 'Uveďte prosím terminál, na kterém Vás mám vyzvednout.';
    if (!form.elements.consent.checked) return 'Potvrďte prosím, že berete na vědomí nezávaznost poptávky.';
    return '';
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    invalidate();
    const mine = version;
    const d = collect();
    const error = $('.error', form);
    error.textContent = problem(d);
    if (error.textContent) return;
    d.express = within24h(d.terms[0]);
    await busy(form, async () => {
      const ask = (t) => fetchQuote(d.pickup, d.destination, returnFor(t, d.terms[0], d.stop), within24h(t), t.date, t.time).catch(() => null);
      try { d.quote = await fetchQuote(d.pickup, d.destination, d.stop, d.express, d.terms[0].date, d.terms[0].time); }
      catch (err) { d.quote = { price: null, reason: `${err.message} Poptávku můžete přesto odeslat.` }; }
      d.altStops = d.terms.slice(1).map((t) => returnFor(t, d.terms[0], d.stop));
      d.altQuotes = await Promise.all(d.terms.slice(1).map(ask));
      if (mine !== version) return; // zákazník mezitím něco změnil
      if (d.quote.status === 'unavailable') { error.textContent = d.quote.reason; return; }
      const message = A.buildMessage(d);
      const number = S.whatsappNumber.replace(/\D/g, '');
      const copy = el('button', { type: 'button', className: 'btn ghost small', textContent: 'Zkopírovat zprávu' });
      copy.onclick = () => navigator.clipboard.writeText(message).then(() => { copy.textContent = 'Zkopírováno'; }, () => { copy.textContent = 'Označte text a zkopírujte ručně'; });
      const send = number
        ? el('a', { className: 'btn gold', href: `https://wa.me/${number}?text=${encodeURIComponent(message)}`, target: '_blank', rel: 'noopener noreferrer', textContent: 'Otevřít WhatsApp' })
        : el('p', { className: 'error', textContent: 'WhatsApp číslo zatím není nastaveno, zprávu proto nelze odeslat.' });
      const result = $('.result', form);
      result.replaceChildren(
        ...(d.quote.price == null && d.quote.reason ? [el('p', { textContent: d.quote.reason })] : []),
        el('pre', { textContent: message }),
        el('p', {}, el('strong', { textContent: 'Poptávka ještě není odeslaná. ' }), 'Zprávu ve WhatsAppu ještě sami odešlete. Pokud se WhatsApp neotevřel, klepněte na tlačítko.'),
        el('div', { className: 'actions' }, send, copy),
      );
      result.hidden = false;
      // WhatsApp otevřeme rovnou; tlačítko zůstává pro případ, že to prohlížeč nedovolí
      if (number) window.location.assign(send.href);
    });
  });
})();
