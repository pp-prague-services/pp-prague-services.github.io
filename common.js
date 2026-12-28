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
      if (b.surchargePercent != null && b.expressZone !== 'prague') r.push((((abroad, p) => abroad ? `Dojezd mimo ČR (${p} %)` : `Dojezd mimo Prahu (${p ? (p >= 20 ? "nad 25 km" : "15 až 25 km") + ", " : "do 15 km, "}${p} %)`)(q?.abroad, b.surchargePercent)) + `: + ${formatPrice(b.surcharge || 0)}`);
      if (b.waiting) r.push(`Čekání mezi cestou tam a zpět: + ${formatPrice(b.waiting)}`);
      if (b.express) r.push(`Objednání do 24 hodin (${b.expressZone === "abroad" ? "mimo ČR" : b.expressZone === "outside" ? "mimo Prahu" : "Praha"}): + ${formatPrice(b.express)}`);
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
    const alts = d.altQuotes || [];
    const lines = [
      'Dobrý den, posílám nezávaznou poptávku jízdy.', '',
      `Jméno: ${d.name}`,
      `Telefon: ${d.phone}`,
      ...(d.ref ? [`Doporučení: ${d.ref}`] : []), '',
      `Vyzvednutí: ${d.pickup}`,
      `Cíl: ${d.destination}`,
      ...(d.terminal ? [`Terminál: ${d.terminal}`] : []), '',
      `Datum a čas: ${term(d.terms[0])}`,
      `Počet cestujících: ${d.passengers}`,
      `Zavazadla: ${d.bags}`, '',
      `Zpáteční cesta: ${!d.stop ? 'ne' : `ano, ${d.stop.wait === false ? 'bez čekání' : 's čekáním'}, vyzvednutí ${d.stop.date} v ${d.stop.time}`}`,
      `Čekání při vyzvednutí: ${d.pickupAirport ? 'na letišti do 60 minut od dohodnutého času zdarma (v ceně)' : 'do 15 minut zdarma, dále 100 Kč za každých započatých 15 minut'}`, '',
    ];
    if (alts.length) lines.push(`HLAVNÍ TERMÍN: ${term(d.terms[0])}`);
    lines.push(...priceBlock(d.quote));
    if (d.quote?.abroad) lines.push('Cesta mimo ČR: ano (cena zahrnuje mýtné a známky)');
    // alternativní termín: samostatný oddíl s vlastním výpočtem
    alts.forEach((q, i) => {
      const st = (d.altStops || [])[i];
      lines.push('', '――――――――――――――――', `ALTERNATIVNÍ TERMÍN: ${term(d.terms[i + 1])}`,
        ...(st ? [`Zpáteční cesta: ano, ${st.wait === false ? 'bez čekání' : 's čekáním'}, vyzvednutí ${st.date} v ${st.time}`] : []), ...priceBlock(q));
      if (q?.abroad) lines.push('Cesta mimo ČR: ano (cena zahrnuje mýtné a známky)');
    });
    if (d.note) lines.push('', `Poznámka: ${d.note}`);
    lines.push('', 'Beru na vědomí, že jde o nezávaznou poptávku. Souhlasím s podmínkami a seznámil(a) jsem se se zpracováním údajů: ano.');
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
    trip: stop ? (stop.wait === false ? 'later' : 'return') : 'oneway',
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
  if (vb.hasAttribute('data-soon')) NAV.b = '';   // Bodyguard zatím nemá obsah: v nabídce není nic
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
    const fl = document.querySelector('footer a'); if (fl) fl.href = v === 'b' && !vb.hasAttribute('data-soon') ? 'soukromi-ochrany.html' : 'soukromi.html';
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
    ['🇨🇿', 'Česko', '420'],
    ['🇸🇰', 'Slovensko', '421'],
    ['🇩🇪', 'Německo', '49'],
    ['🇦🇹', 'Rakousko', '43'],
    ['🇵🇱', 'Polsko', '48'],
    ['🇨🇦', 'Kanada', '1'],
    ['🇺🇸', 'Spojené státy', '1'],
    ['🇧🇸', 'Bahamy', '1242'],
    ['🇧🇧', 'Barbados', '1246'],
    ['🇦🇮', 'Anguilla', '1264'],
    ['🇦🇬', 'Antigua a Barbuda', '1268'],
    ['🇻🇬', 'Britské Panenské ostrovy', '1284'],
    ['🇻🇮', 'Americké Panenské ostrovy', '1340'],
    ['🇰🇾', 'Kajmanské ostrovy', '1345'],
    ['🇧🇲', 'Bermudy', '1441'],
    ['🇬🇩', 'Grenada', '1473'],
    ['🇹🇨', 'Turks a Caicos', '1649'],
    ['🇲🇸', 'Montserrat', '1664'],
    ['🇲🇵', 'Severní Mariany', '1670'],
    ['🇬🇺', 'Guam', '1671'],
    ['🇦🇸', 'Americká Samoa', '1684'],
    ['🇸🇽', 'Svatý Martin (Nizozemsko)', '1721'],
    ['🇱🇨', 'Svatá Lucie', '1758'],
    ['🇩🇲', 'Dominika', '1767'],
    ['🇻🇨', 'Svatý Vincenc a Grenadiny', '1784'],
    ['🇵🇷', 'Portoriko', '1787'],
    ['🇩🇴', 'Dominikánská republika', '1809'],
    ['🇹🇹', 'Trinidad a Tobago', '1868'],
    ['🇰🇳', 'Svatý Kryštof a Nevis', '1869'],
    ['🇯🇲', 'Jamajka', '1876'],
    ['🇰🇿', 'Kazachstán', '7'],
    ['🇷🇺', 'Rusko', '7'],
    ['🇪🇬', 'Egypt', '20'],
    ['🇿🇦', 'Jihoafrická republika', '27'],
    ['🇬🇷', 'Řecko', '30'],
    ['🇳🇱', 'Nizozemsko', '31'],
    ['🇧🇪', 'Belgie', '32'],
    ['🇫🇷', 'Francie', '33'],
    ['🇪🇸', 'Španělsko', '34'],
    ['🇭🇺', 'Maďarsko', '36'],
    ['🇮🇹', 'Itálie', '39'],
    ['🇷🇴', 'Rumunsko', '40'],
    ['🇨🇭', 'Švýcarsko', '41'],
    ['🇬🇬', 'Guernsey', '44'],
    ['🇯🇪', 'Jersey', '44'],
    ['🇮🇲', 'Ostrov Man', '44'],
    ['🇬🇧', 'Spojené království', '44'],
    ['🇩🇰', 'Dánsko', '45'],
    ['🇸🇪', 'Švédsko', '46'],
    ['🇳🇴', 'Norsko', '47'],
    ['🇸🇯', 'Špicberky a Jan Mayen', '47'],
    ['🇵🇪', 'Peru', '51'],
    ['🇲🇽', 'Mexiko', '52'],
    ['🇨🇺', 'Kuba', '53'],
    ['🇦🇷', 'Argentina', '54'],
    ['🇧🇷', 'Brazílie', '55'],
    ['🇨🇱', 'Chile', '56'],
    ['🇨🇴', 'Kolumbie', '57'],
    ['🇻🇪', 'Venezuela', '58'],
    ['🇲🇾', 'Malajsie', '60'],
    ['🇦🇺', 'Austrálie', '61'],
    ['🇮🇩', 'Indonésie', '62'],
    ['🇵🇭', 'Filipíny', '63'],
    ['🇳🇿', 'Nový Zéland', '64'],
    ['🇸🇬', 'Singapur', '65'],
    ['🇹🇭', 'Thajsko', '66'],
    ['🇯🇵', 'Japonsko', '81'],
    ['🇰🇷', 'Jižní Korea', '82'],
    ['🇻🇳', 'Vietnam', '84'],
    ['🇨🇳', 'Čína', '86'],
    ['🇹🇷', 'Turecko', '90'],
    ['🇮🇳', 'Indie', '91'],
    ['🇵🇰', 'Pákistán', '92'],
    ['🇦🇫', 'Afghánistán', '93'],
    ['🇱🇰', 'Srí Lanka', '94'],
    ['🇲🇲', 'Myanmar (Barma)', '95'],
    ['🇮🇷', 'Írán', '98'],
    ['🇸🇸', 'Jižní Súdán', '211'],
    ['🇲🇦', 'Maroko', '212'],
    ['🇪🇭', 'Západní Sahara', '212'],
    ['🇩🇿', 'Alžírsko', '213'],
    ['🇹🇳', 'Tunisko', '216'],
    ['🇱🇾', 'Libye', '218'],
    ['🇬🇲', 'Gambie', '220'],
    ['🇸🇳', 'Senegal', '221'],
    ['🇲🇷', 'Mauritánie', '222'],
    ['🇲🇱', 'Mali', '223'],
    ['🇬🇳', 'Guinea', '224'],
    ['🇨🇮', 'Pobřeží slonoviny', '225'],
    ['🇧🇫', 'Burkina Faso', '226'],
    ['🇳🇪', 'Niger', '227'],
    ['🇹🇬', 'Togo', '228'],
    ['🇧🇯', 'Benin', '229'],
    ['🇲🇺', 'Mauricius', '230'],
    ['🇱🇷', 'Libérie', '231'],
    ['🇸🇱', 'Sierra Leone', '232'],
    ['🇬🇭', 'Ghana', '233'],
    ['🇳🇬', 'Nigérie', '234'],
    ['🇹🇩', 'Čad', '235'],
    ['🇨🇫', 'Středoafrická republika', '236'],
    ['🇨🇲', 'Kamerun', '237'],
    ['🇨🇻', 'Kapverdy', '238'],
    ['🇸🇹', 'Svatý Tomáš a Princův ostrov', '239'],
    ['🇬🇶', 'Rovníková Guinea', '240'],
    ['🇬🇦', 'Gabon', '241'],
    ['🇨🇬', 'Kongo – Brazzaville', '242'],
    ['🇨🇩', 'Kongo – Kinshasa', '243'],
    ['🇦🇴', 'Angola', '244'],
    ['🇬🇼', 'Guinea-Bissau', '245'],
    ['🇮🇴', 'Britské indickooceánské území', '246'],
    ['🇦🇨', 'Ascension', '247'],
    ['🇸🇨', 'Seychely', '248'],
    ['🇸🇩', 'Súdán', '249'],
    ['🇷🇼', 'Rwanda', '250'],
    ['🇪🇹', 'Etiopie', '251'],
    ['🇸🇴', 'Somálsko', '252'],
    ['🇩🇯', 'Džibutsko', '253'],
    ['🇰🇪', 'Keňa', '254'],
    ['🇹🇿', 'Tanzanie', '255'],
    ['🇺🇬', 'Uganda', '256'],
    ['🇧🇮', 'Burundi', '257'],
    ['🇲🇿', 'Mosambik', '258'],
    ['🇿🇲', 'Zambie', '260'],
    ['🇲🇬', 'Madagaskar', '261'],
    ['🇾🇹', 'Mayotte', '262'],
    ['🇷🇪', 'Réunion', '262'],
    ['🇿🇼', 'Zimbabwe', '263'],
    ['🇳🇦', 'Namibie', '264'],
    ['🇲🇼', 'Malawi', '265'],
    ['🇱🇸', 'Lesotho', '266'],
    ['🇧🇼', 'Botswana', '267'],
    ['🇸🇿', 'Eswatini', '268'],
    ['🇰🇲', 'Komory', '269'],
    ['🇸🇭', 'Svatá Helena', '290'],
    ['🇪🇷', 'Eritrea', '291'],
    ['🇦🇼', 'Aruba', '297'],
    ['🇫🇴', 'Faerské ostrovy', '298'],
    ['🇬🇱', 'Grónsko', '299'],
    ['🇬🇮', 'Gibraltar', '350'],
    ['🇵🇹', 'Portugalsko', '351'],
    ['🇱🇺', 'Lucembursko', '352'],
    ['🇮🇪', 'Irsko', '353'],
    ['🇮🇸', 'Island', '354'],
    ['🇦🇱', 'Albánie', '355'],
    ['🇲🇹', 'Malta', '356'],
    ['🇨🇾', 'Kypr', '357'],
    ['🇫🇮', 'Finsko', '358'],
    ['🇧🇬', 'Bulharsko', '359'],
    ['🇱🇹', 'Litva', '370'],
    ['🇱🇻', 'Lotyšsko', '371'],
    ['🇪🇪', 'Estonsko', '372'],
    ['🇲🇩', 'Moldavsko', '373'],
    ['🇦🇲', 'Arménie', '374'],
    ['🇧🇾', 'Bělorusko', '375'],
    ['🇦🇩', 'Andorra', '376'],
    ['🇲🇨', 'Monako', '377'],
    ['🇸🇲', 'San Marino', '378'],
    ['🇻🇦', 'Vatikán', '379'],
    ['🇺🇦', 'Ukrajina', '380'],
    ['🇷🇸', 'Srbsko', '381'],
    ['🇲🇪', 'Černá Hora', '382'],
    ['🇽🇰', 'Kosovo', '383'],
    ['🇭🇷', 'Chorvatsko', '385'],
    ['🇸🇮', 'Slovinsko', '386'],
    ['🇧🇦', 'Bosna a Hercegovina', '387'],
    ['🇲🇰', 'Severní Makedonie', '389'],
    ['🇱🇮', 'Lichtenštejnsko', '423'],
    ['🇫🇰', 'Falklandské ostrovy', '500'],
    ['🇧🇿', 'Belize', '501'],
    ['🇬🇹', 'Guatemala', '502'],
    ['🇸🇻', 'Salvador', '503'],
    ['🇭🇳', 'Honduras', '504'],
    ['🇳🇮', 'Nikaragua', '505'],
    ['🇨🇷', 'Kostarika', '506'],
    ['🇵🇦', 'Panama', '507'],
    ['🇵🇲', 'Saint-Pierre a Miquelon', '508'],
    ['🇭🇹', 'Haiti', '509'],
    ['🇬🇵', 'Guadeloupe', '590'],
    ['🇧🇱', 'Svatý Bartoloměj', '590'],
    ['🇲🇫', 'Svatý Martin (Francie)', '590'],
    ['🇧🇴', 'Bolívie', '591'],
    ['🇬🇾', 'Guyana', '592'],
    ['🇪🇨', 'Ekvádor', '593'],
    ['🇬🇫', 'Francouzská Guyana', '594'],
    ['🇵🇾', 'Paraguay', '595'],
    ['🇲🇶', 'Martinik', '596'],
    ['🇸🇷', 'Surinam', '597'],
    ['🇺🇾', 'Uruguay', '598'],
    ['🇨🇼', 'Curaçao', '599'],
    ['🇧🇶', 'Karibské Nizozemsko', '599'],
    ['🇹🇱', 'Východní Timor', '670'],
    ['🇳🇫', 'Norfolk', '672'],
    ['🇧🇳', 'Brunej', '673'],
    ['🇳🇷', 'Nauru', '674'],
    ['🇵🇬', 'Papua-Nová Guinea', '675'],
    ['🇹🇴', 'Tonga', '676'],
    ['🇸🇧', 'Šalamounovy ostrovy', '677'],
    ['🇻🇺', 'Vanuatu', '678'],
    ['🇫🇯', 'Fidži', '679'],
    ['🇵🇼', 'Palau', '680'],
    ['🇼🇫', 'Wallis a Futuna', '681'],
    ['🇨🇰', 'Cookovy ostrovy', '682'],
    ['🇳🇺', 'Niue', '683'],
    ['🇼🇸', 'Samoa', '685'],
    ['🇰🇮', 'Kiribati', '686'],
    ['🇳🇨', 'Nová Kaledonie', '687'],
    ['🇹🇻', 'Tuvalu', '688'],
    ['🇵🇫', 'Francouzská Polynésie', '689'],
    ['🇹🇰', 'Tokelau', '690'],
    ['🇫🇲', 'Mikronésie', '691'],
    ['🇲🇭', 'Marshallovy ostrovy', '692'],
    ['🇰🇵', 'Severní Korea', '850'],
    ['🇭🇰', 'Hongkong – ZAO Číny', '852'],
    ['🇲🇴', 'Macao – ZAO Číny', '853'],
    ['🇰🇭', 'Kambodža', '855'],
    ['🇱🇦', 'Laos', '856'],
    ['🇧🇩', 'Bangladéš', '880'],
    ['🇹🇼', 'Tchaj-wan', '886'],
    ['🇲🇻', 'Maledivy', '960'],
    ['🇱🇧', 'Libanon', '961'],
    ['🇯🇴', 'Jordánsko', '962'],
    ['🇸🇾', 'Sýrie', '963'],
    ['🇮🇶', 'Irák', '964'],
    ['🇰🇼', 'Kuvajt', '965'],
    ['🇸🇦', 'Saúdská Arábie', '966'],
    ['🇾🇪', 'Jemen', '967'],
    ['🇴🇲', 'Omán', '968'],
    ['🇵🇸', 'Palestinská území', '970'],
    ['🇦🇪', 'Spojené arabské emiráty', '971'],
    ['🇮🇱', 'Izrael', '972'],
    ['🇧🇭', 'Bahrajn', '973'],
    ['🇶🇦', 'Katar', '974'],
    ['🇧🇹', 'Bhútán', '975'],
    ['🇲🇳', 'Mongolsko', '976'],
    ['🇳🇵', 'Nepál', '977'],
    ['🇹🇯', 'Tádžikistán', '992'],
    ['🇹🇲', 'Turkmenistán', '993'],
    ['🇦🇿', 'Ázerbájdžán', '994'],
    ['🇬🇪', 'Gruzie', '995'],
    ['🇰🇬', 'Kyrgyzstán', '996'],
    ['🇺🇿', 'Uzbekistán', '998'],
  ];
  document.querySelectorAll('input[name="phone"]').forEach((full) => {
    const label = full.closest('label');
    if (!label || full.dataset.cc) return;
    full.dataset.cc = '1';
    full.type = 'hidden';
    const select = document.createElement('select');
    select.className = 'cc';
    select.setAttribute('aria-label', 'Předvolba');
    COUNTRIES.forEach(([flag, name, code], i) => select.append(new Option(`${flag} ${name} +${code}`, code, i === 0, i === 0)));
    const shown = () => { const [flag, , code] = COUNTRIES[select.selectedIndex]; return `${flag} +${code}`; };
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
    // zavřený výběr ukazuje jen vlajku a předvolbu, rozbalený seznam má i název země
    const wrap = document.createElement('span');
    wrap.className = 'cc-wrap';
    const show = document.createElement('span');
    show.className = 'cc-show';
    show.setAttribute('aria-hidden', 'true');
    show.textContent = shown();
    select.addEventListener('change', () => { show.textContent = shown(); });
    wrap.append(show, select);
    const group = document.createElement('span');
    group.className = 'phone';
    group.append(wrap, num);
    label.append(group);
    const form = full.form;
    if (form) form.addEventListener('reset', () => setTimeout(() => { num.value = ''; full.value = ''; }, 0));
  });
})();

// Obnovení stránky tažením dolů na jejím začátku: stránka se posune dolů a v uvolněném místě nad záhlavím
// se objeví ukazatel z 8 čárek ve vínové barvě, které se postupně vybarvují (jen na dotykových zařízeních)
(() => {
  if (!('ontouchstart' in window)) return;
  const TH = 70, MAX = 130, N = 8, HOLD = 56;
  const body = document.body;
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;left:50%;top:0;will-change:transform;width:26px;height:26px;margin-left:-13px;z-index:1;pointer-events:none;opacity:0';
  let ticks = '';
  for (let i = 0; i < N; i++) ticks += `<line x1="13" y1="2" x2="13" y2="8" stroke="#7d0f31" stroke-width="2.4" stroke-linecap="round" transform="rotate(${i * 360 / N} 13 13)" opacity=".16"/>`;
  box.innerHTML = `<svg viewBox="0 0 26 26" width="26" height="26">${ticks}</svg>`;
  document.documentElement.appendChild(box);
  const lines = [...box.querySelectorAll('line')];
  let startY = 0, startX = 0, armed = false, dist = 0, loading = false, spin = 0;
  const paint = (p) => lines.forEach((l, i) => l.setAttribute('opacity', i < Math.round(p * N) ? '1' : '.16'));
  let raf = 0, want = 0, wantAnim = false;
  const apply = () => {
    raf = 0;
    body.style.transition = wantAnim ? 'transform .25s ease' : 'none';
    body.style.transform = want ? `translate3d(0,${want}px,0)` : '';
    box.style.transform = `translate3d(0,${Math.max(0, want / 2 - 13)}px,0)`;
    box.style.opacity = String(Math.min(1, want / (TH * 0.6)));
  };
  const move = (d, animate) => { want = d; wantAnim = !!animate; if (!raf) raf = requestAnimationFrame(apply); };
  const blocked = (t) => t.closest && t.closest('.dotmap,#map,.mapcard,dialog,input,textarea,select,.wheels,#intro,nav.open,[data-no-ptr]');
  document.addEventListener('touchstart', (e) => {
    armed = !loading && e.touches.length === 1 && window.scrollY <= 0 && !document.querySelector('dialog[open]') && !blocked(e.target);
    if (armed) { startY = e.touches[0].clientY; startX = e.touches[0].clientX; dist = 0; }
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!armed) return;
    const dy = e.touches[0].clientY - startY;
    if (Math.abs(e.touches[0].clientX - startX) > Math.abs(dy) && dist === 0) { armed = false; return; }
    if (dy <= 0 || window.scrollY > 0) { if (dist) { move(0, true); paint(0); } dist = 0; return; }
    if (e.cancelable) e.preventDefault();
    dist = Math.min(MAX, dy * 0.5);
    move(dist, false);
    paint(Math.min(1, dist / TH));
  }, { passive: false });
  const end = () => {
    if (!armed) return;
    armed = false;
    if (dist >= TH) {
      loading = true;
      move(HOLD, true);
      setInterval(() => { spin = (spin + 1) % N; lines.forEach((l, i) => l.setAttribute('opacity', String(0.16 + 0.84 * (((i - spin + N) % N) / N)))); }, 90);
      setTimeout(() => location.reload(), 450);
    } else if (dist) { move(0, true); paint(0); }
    dist = 0;
  };
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', end, { passive: true });
})();
