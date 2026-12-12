// Funkce bez závislosti na stránce (formátování, sestavení zprávy, volání API).
(() => {
  const pad = (n) => String(n).padStart(2, '0');
  const formatDate = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
  const parseDateTime = (date, time) => {
    const [d, m, y] = date.split('.').map(Number);
    const [h, min] = time.split(':').map(Number);
    return new Date(y, m - 1, d, h, min);
  };
  const formatDuration = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${pad(min % 60)} min`);
  const formatPrice = (p) => `${p.toLocaleString('cs-CZ')} Kč`;
  const stopLabel = (v) => {
    const m = Number(v);
    return m <= 60 ? `${m} minut` : `${m / 60} ${m === 180 ? 'hodiny' : 'hodin'}`;
  };

  function buildMessage(d) {
    const term = (t) => `${t.date} v ${t.time}`;
    // z čeho se cena skládá (stejné řádky, jaké zákazník viděl na webu)
    const rowsOf = (q) => {
      const b = q?.breakdown;
      if (!b) return [];
      const r = [`Jízda: ${formatPrice(b.ride)}`];
      if (b.returnDiscount) r.push(`Sleva na zpáteční cestu (−25 %): − ${formatPrice(b.returnDiscount)}`);
      if (b.surcharge) r.push(`Dojezd mimo Prahu (${b.surchargePercent} %): + ${formatPrice(b.surcharge)}`);
      if (b.waiting) r.push(`Čekání mezi cestou tam a zpět: + ${formatPrice(b.waiting)}`);
      if (b.express) r.push(`Objednání do 24 hodin: + ${formatPrice(b.express)}`);
      if (b.holiday) r.push(`Státní svátek (+${b.holidayPercent} %): + ${formatPrice(b.holiday)}`);
      if (b.night) r.push(`Noční jízda (+${b.nightPercent} %): + ${formatPrice(b.night)}`);
      return r.length > 1 ? r : [];
    };
    const priceBlock = (q) => {
      const out = [`Orientační cena: ${q?.price != null ? formatPrice(q.price) : 'prosím o individuální nabídku'}`];
      const rows = rowsOf(q);
      if (rows.length) out.push('Z čeho se cena skládá:', ...rows.map((x) => `– ${x}`));
      if (q?.deposit != null) out.push(`Záloha ${q.depositPercent} % po potvrzení: ${formatPrice(q.deposit)}`);
      return out;
    };
    const lines = [
      'Dobrý den, posílám nezávaznou poptávku jízdy.', '',
      `Jméno: ${d.name}`,
      `Telefon: ${d.phone}`,
      `Vyzvednutí: ${d.pickup}`,
      `Cíl: ${d.destination}`,
      `Datum a čas: ${term(d.terms[0])}`,
      `Počet cestujících: ${d.passengers}`,
      `Zavazadla: ${d.bags}`,
      `Zpáteční cesta: ${!d.stop ? 'ne' : `ano, vyzvednutí ${d.stop.date} v ${d.stop.time}`}`,
    ];
    if (d.terminal) lines.push(`Terminál: ${d.terminal}`);
    lines.push(`Čekání při vyzvednutí: ${d.pickupAirport ? 'na letišti do 60 minut od dohodnutého času zdarma (v ceně)' : 'do 15 minut zdarma, dále 100 Kč za každých započatých 15 minut'}`);
    if (d.express) lines.push('Objednávka individuálně do 24 hodin: ano');
    lines.push('', ...priceBlock(d.quote));
    if (d.quote?.abroad) lines.push('Cesta mimo ČR: ano (cena zahrnuje mýtné a známky)');
    if (d.note) lines.push('', `Poznámka: ${d.note}`);
    lines.push('', 'Beru na vědomí, že jde o nezávaznou poptávku. Souhlasím s podmínkami a seznámil(a) jsem se se zpracováním údajů: ano.');
    // alternativní termín je úplně dole a má vlastní výpočet
    (d.altQuotes || []).forEach((q, i) => {
      lines.push('', `Alternativní termín: ${term(d.terms[i + 1])}`, ...priceBlock(q));
    });
    return lines.join('\n');
  }

  async function getTurnstileToken() {
    const key = window.SITE.turnstileSiteKey;
    if (!key) return undefined;
    if (!window.turnstile) {
      await new Promise((ok, fail) => {
        const s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        s.onload = ok;
        s.onerror = () => { s.remove(); fail(new Error('turnstile')); };
        document.head.append(s);
      });
    }
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;bottom:12px;right:12px;z-index:99';
    document.body.append(box);
    try {
      return await new Promise((ok, fail) => {
        window.turnstile.render(box, { sitekey: key, appearance: 'interaction-only', callback: ok, 'error-callback': () => fail(new Error('turnstile')) });
      });
    } finally { box.remove(); }
  }

  async function api(path, body, headers = {}) {
    const base = window.SITE.apiBaseUrl.replace(/\/$/, '');
    if (!base) throw new Error('Kalkulačka zatím není připojena.');
    let res;
    try {
      res = await fetch(base + path, body
        ? { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) }
        : { signal: AbortSignal.timeout(10000) });
    } catch { throw new Error('Kalkulačka je teď nedostupná. Zkuste to později.'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Kalkulačka je teď nedostupná.');
    return data;
  }

  // datum "DD.MM.RRRR" -> "RRRR-MM-DD"
  const isoDate = (d) => (d ? d.split('.').reverse().join('-') : '');
  const tripBody = (pickup, destination, stop, express, date, time) => ({ pickup, destination, express: !!express, date: isoDate(date), time: /^\d{1,2}:\d{2}$/.test(time || '') ? pad(time.split(':')[0]) + ':' + time.split(':')[1] : undefined,
    trip: stop ? 'return' : 'oneway',
    ...(stop ? { returnDate: isoDate(stop.date), returnTime: /^\d{1,2}:\d{2}$/.test(stop.time || '') ? pad(stop.time.split(':')[0]) + ':' + stop.time.split(':')[1] : undefined } : {}) });

  // Termín v minulosti nejde vybrat: pokud je dnešní den a čas už uplynul, čas se přesune na nejbližší možný (po 5 minutách)
  const fixPast = (button) => {
    const row = button.closest('.row');
    const date = row && row.querySelector('[data-kind=date]');
    const time = row && row.querySelector('[data-kind=time]');
    if (!date || !time || !date.dataset.value || !/^\d{1,2}:\d{2}$/.test(time.dataset.value)) return;
    const now = new Date();
    if (parseDateTime(date.dataset.value, time.dataset.value) > now) return;
    const next = new Date(Math.ceil((now.getTime() + 60000) / 300000) * 300000);
    const sameDay = next.getFullYear() === now.getFullYear() && next.getMonth() === now.getMonth() && next.getDate() === now.getDate();
    time.dataset.value = sameDay ? `${pad(next.getHours())}:${pad(next.getMinutes())}` : '';
    time.textContent = sameDay ? time.dataset.value : '--:--';
  };

  window.App = { fixPast, isoDate, closedDays: ['12-24', '12-31', '01-01'], pad, formatDate, parseDateTime, formatDuration, formatPrice, stopLabel, buildMessage, getTurnstileToken, api, tripBody };
})();

// Přepínač Private Chauffeur / Personal Bodyguard: bez načítání nové stránky. Obsah jemně zmizí do bílé a potom naběhne druhý.
(() => {
  const NAV = {
    c: document.getElementById('nav') && document.getElementById('nav').innerHTML,
    b: '<a class="nav-cta" href="#b-poptavka">Poptat službu</a><a href="#b-objednavka">Jak objednat</a><a href="#b-o-mne">O službě</a><a href="#b-kontakty">Kontakt</a><a href="podminky-ochrany.html">Podmínky</a><a href="soukromi-ochrany.html">Zásady</a>',
  };
  const TITLE = { c: document.title, b: 'Osobní ochrana | Praha, letiště, ČR a okolní státy' };
  const vc = document.getElementById('v-c'), vb = document.getElementById('v-b');
  if (!vc || !vb) return;
  const nav = document.getElementById('nav'), bar = document.querySelector('.bar');
  const links = [...document.querySelectorAll('.brand a')];
  let current = 'c', busy = false;
  const fade = [vc, vb, document.querySelector('footer'), bar].filter(Boolean);
  function mark(v) { links.forEach((a) => (a.dataset.view === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'))); }
  function show(v) {
    vc.hidden = v !== 'c'; vb.hidden = v !== 'b';
    nav.innerHTML = NAV[v]; nav.classList.remove('open');
    const btn = document.querySelector('.menu-btn'); if (btn) btn.setAttribute('aria-expanded', 'false');
    if (bar) bar.hidden = v !== 'c';
    const fl = document.querySelector('footer a'); if (fl) fl.href = v === 'b' ? 'soukromi-ochrany.html' : 'soukromi.html';
    document.title = TITLE[v];
    mark(v);
    current = v;
    const root = document.documentElement;
    root.style.scrollBehavior = 'auto';           // bez plynulého rolování: nahoru skočí hned, dokud je obsah neviditelný
    void getComputedStyle(root).scrollBehavior;   // vynutí použití nastavení
    window.scrollTo(0, 0);
    document.scrollingElement.scrollTop = 0;
    root.style.scrollBehavior = '';
  }
  function go(v, instant) {
    if (v === current || busy) return;
    if (instant) { show(v); return; }
    busy = true;
    mark(v);                                       // názvy v záhlaví se přepnou hned a plynule, bez čekání na obsah
    fade.forEach((n) => n.classList.add('view-out'));
    setTimeout(() => {
      show(v);
      requestAnimationFrame(() => { fade.forEach((n) => n.classList.remove('view-out')); busy = false; });
    }, 260);
  }
  links.forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    a.blur();
    go(a.dataset.view);
    try { history.replaceState(null, '', a.dataset.view === 'b' ? '#bodyguard' : location.pathname); } catch (err) {}
  }));
  if (location.hash === '#bodyguard') go('b', true);
})();

// Telefonní číslo s výběrem předvolby (vlajka a předvolba). Původní pole zůstává skryté a drží celé číslo ve tvaru +420123456789.
(() => {
  const COUNTRIES = [
    ['🇨🇿', 'Česko', '420'], ['🇸🇰', 'Slovensko', '421'], ['🇩🇪', 'Německo', '49'], ['🇦🇹', 'Rakousko', '43'], ['🇵🇱', 'Polsko', '48'],
    ['🇭🇺', 'Maďarsko', '36'], ['🇬🇧', 'Velká Británie', '44'], ['🇮🇪', 'Irsko', '353'], ['🇫🇷', 'Francie', '33'], ['🇮🇹', 'Itálie', '39'],
    ['🇪🇸', 'Španělsko', '34'], ['🇳🇱', 'Nizozemsko', '31'], ['🇧🇪', 'Belgie', '32'], ['🇨🇭', 'Švýcarsko', '41'], ['🇺🇦', 'Ukrajina', '380'],
    ['🇺🇸', 'USA', '1'], ['🇨🇦', 'Kanada', '1'], ['🇦🇪', 'Spojené arabské emiráty', '971'], ['🇮🇱', 'Izrael', '972'], ['🇹🇷', 'Turecko', '90'],
  ];
  document.querySelectorAll('input[name="phone"]').forEach((full) => {
    const label = full.closest('label');
    if (!label || full.dataset.cc) return;
    full.dataset.cc = '1';
    full.type = 'hidden';
    const select = document.createElement('select');
    select.className = 'cc';
    select.setAttribute('aria-label', 'Předvolba');
    COUNTRIES.forEach(([flag, name, code], i) => select.append(Object.assign(new Option(`${flag} +${code}`, code, i === 0, i === 0), { title: name })));
    const num = document.createElement('input');
    num.type = 'tel';
    num.className = 'num';
    num.maxLength = 20;
    num.autocomplete = 'tel';
    num.placeholder = '123 456 789';
    num.setAttribute('aria-label', 'Telefonní číslo');
    const sync = () => {
      const raw = num.value.trim();
      const digits = raw.replace(/\D/g, '');
      // číslo zadané rovnou s mezinárodní předvolbou (+49… nebo 0049…) se bere, jak je
      if (/^(\+|00)/.test(raw)) full.value = digits ? `+${digits.replace(/^00/, '')}` : '';
      else full.value = digits ? `+${select.value}${digits.replace(/^0+/, '')}` : '';
    };
    num.addEventListener('input', sync);
    select.addEventListener('change', sync);
    const group = document.createElement('span');
    group.className = 'phone';
    group.append(select, num);
    label.append(group);
    const form = full.form;
    if (form) form.addEventListener('reset', () => setTimeout(() => { num.value = ''; full.value = ''; }, 0));
  });
})();
