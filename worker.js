// verze 3 (mapa Apple)
// Kalkulačka ceny – jeden soubor pro editor Cloudflare Workers

// ---- pricing.config.js ----
// JEDINÝ SOUBOR S CENÍKEM. Po úpravě znovu nasaďte backend (viz README).
const PRICING = {
  minFare: 790,             // minimální objednávka v Kč
  perKm: 30,                // Kč za km jízdy se zákazníkem
  approachPerKm: 10,        // Kč za km mé cesty k zákazníkovi
  // přirážka k jízdě jen tam podle toho, jak daleko za Prahou je cíl
  surchargeFreeKm: 15,      // do tolika km za Prahou nic
  surchargeNearKm: 25,      // do tolika km nižší přirážka
  surchargeNearPercent: 15,
  surchargeFarPercent: 20,  // dál než surchargeNearKm
  pragueRadiusKm: 12,          // okraj Prahy od centra v km; příplatek se měří po silnici od centra
  returnDiscountPercent: 25,  // sleva na cestu zpět se zákazníkem (platí 3/4)
  maxPickupKm: 30,          // vyzvednutí dál od výchozího bodu = ocení se osobně
  waitingPer15Min: 100,     // Kč za každých započatých 15 minut čekání
  waiting3h: 1200,          // delší čekání se počítá podle nejbližšího vyššího stupně
  waiting6h: 2400,
  waiting12h: 4800,
  waiting24h: 8000,         // pevná cena čekání 24 hodin, vše v ceně
  waiting48h: 15000,        // pevná cena čekání 48 hodin, vše v ceně
  // Zaokrouhlení ceny nahoru. Pomáhá chránit výchozí adresu (z přesné ceny
  // by šla dopočítat vzdálenost přistavení). Hodnota 1 = nezaokrouhlovat.
  roundPriceUpTo: 10,
  stopOptionsMin: [15, 30, 45, 60, 180, 360, 720, 1440, 2880], // nabídka zastávek v minutách
  shortNoticeHours: 24,     // objednávka později než tolik hodin předem = „na zavolání“
  shortNoticeFee: 300,           // v Praze
  shortNoticeFeeOutside: 600,    // mimo Prahu
  shortNoticeFeeAbroad: 900,     // mimo ČR
  nightEveningPercent: 10,   // příplatek při vyzvednutí od nightFromMin do půlnoci
  nightLatePercent: 20,      // příplatek při vyzvednutí od půlnoci do nightEndMin
  nightFromMin: 1320,        // 22:00
  nightEndMin: 360,          // 6:00
  holidaySurchargePercent: 20,                    // příplatek ve svátek (podle dne vyzvednutí)
  holidays: ['05-01', '05-08', '07-05', '07-06', '09-28', '10-28', '11-17', '12-25', '12-26'], // + Velký pátek a Velikonoční pondělí
  // Letiště: skrytý příplatek započtený v ceně (parkování a výjezd), na webu se nevypisuje
  airportPickupFee: 300,        // vyzvednutí na letišti v ČR
  airportDropFee: 100,          // odvoz na letiště v ČR
  airportPickupFeeAbroad: 500,  // vyzvednutí na letišti v zahraničí
  airportDropFeeAbroad: 200,    // odvoz na letiště v zahraničí
  airportRadiusKm: 2.5,
  airports: [                   // [zeměpisná šířka, délka, v zahraničí]
    [50.1060, 14.2670, false], // Praha
    [49.1513, 16.6944, false], // Brno
    [49.6963, 18.1111, false], // Ostrava
    [50.0134, 15.7386, false], // Pardubice
    [50.2030, 12.9150, false], // Karlovy Vary
    [48.9460, 14.4270, false], // České Budějovice
    [51.1328, 13.7672, true],  // Drážďany
    [51.4239, 12.2364, true],  // Lipsko/Halle
    [52.3667, 13.5033, true],  // Berlín BER
    [49.4987, 11.0669, true],  // Norimberk
    [48.3538, 11.7861, true],  // Mnichov
    [48.1103, 16.5697, true],  // Vídeň
    [48.2332, 14.1875, true],  // Linec
    [47.7933, 13.0043, true],  // Salcburk
    [48.1702, 17.2127, true],  // Bratislava
    [51.1027, 16.8858, true],  // Vratislav
    [52.4210, 16.8260, true],  // Poznaň
    [50.4743, 19.0800, true],  // Katovice
    [50.0777, 19.7848, true],  // Krakov
  ],
  closedDays: ['12-24', '12-31', '01-01'],        // v tyto dny nejezdím
  depositPercentNear: 30,   // záloha v %: celá jízda v Praze a Středočeském kraji
  depositPercent: 50,       // záloha v %: jinam po ČR a do zahraničí
  maxForeignTotalKm: null,  // číslo = nad tolik km u zahraničí individuálně; null = vypnuto
  maxRideMinutes: 300,      // nejdelší jízda jedním směrem v minutách (5 hodin)
  maxRideKm: 400,           // nejdelší nabízená cesta jedním směrem (cca Praha–Mnichov)
  maxTotalKm: null,         // totéž pro jakoukoli trasu
  // Dálniční známky a mýto v zahraničí: pevná částka za stát, jednou za jízdu, když tam jízda začíná nebo končí.
  // Zákazníkovi se nezobrazuje zvlášť, je jen v celkové ceně. Německo 0 (pro osobní auta bez mýta).
  // Krátký pobyt (do 24 h čekání) = jednodenní známka, delší pobyt = desetidenní. Částky jsou s malou rezervou.
  tollByCountry: { AT: 250, SK: 200, PL: 150, DE: 0 },
  tollLongStayByCountry: { AT: 330, SK: 280, PL: 150, DE: 0 },
  tollLongStayFromMin: 1440,
  countries: ['CZ', 'DE', 'AT', 'PL', 'SK'],
};

// ---- calc.js ----
// Čistá výpočetní logika (bez síťových volání), pokrytá testy.

/**
 * Přijetí + km tam + km zpět se zákazníkem se slevou, celkem nejméně minimální objednávka.
 * Prázdný návrat z cíle daleko za Prahou má přirážku. Čekání se přičítá.
 */
function computePrice({ rideMeters, backMeters = 0, approachMeters = 0, waitingMin = 0, surchargePercent = 0 }, cfg) {
  const rideKm = rideMeters / 1000;
  const billedKm = rideKm + (backMeters / 1000) * (1 - cfg.returnDiscountPercent / 100);
  let rideFare = billedKm * cfg.perKm;
  rideFare *= 1 + surchargePercent / 100;
  // minimum platí pro celek: přijetí + jízda
  const fare = Math.max(cfg.minFare, rideFare + (approachMeters / 1000) * cfg.approachPerKm);
  const fixed = { 180: cfg.waiting3h, 360: cfg.waiting6h, 720: cfg.waiting12h, 1440: cfg.waiting24h, 2880: cfg.waiting48h };
  const waiting = fixed[waitingMin] ?? Math.ceil(waitingMin / 15) * cfg.waitingPer15Min;
  const step = Math.max(1, cfg.roundPriceUpTo);
  // round() odstraní chyby desetinných čísel před zaokrouhlením nahoru
  const price = Math.ceil(Math.round((fare + waiting) * 100) / 100 / step) * step;
  return { price, rideKm, waiting };
}

/** Přirážka v % podle SILNIČNÍ vzdálenosti od středu Prahy (km), od okraje Prahy dál. */
function surchargeByRoad(roadKm, cfg) {
  const beyond = roadKm - cfg.pragueRadiusKm;
  if (beyond <= cfg.surchargeFreeKm) return 0;
  return beyond <= cfg.surchargeNearKm ? cfg.surchargeNearPercent : cfg.surchargeFarPercent;
}

/** Vzdušná čára od středu Prahy v km (jen k rychlému předvýběru, aby se zbytečně nevolala trasa). */
function kmFromPragueCentre(location) {
  const rad = Math.PI / 180;
  const x = (location.longitude - 14.4214) * rad * Math.cos(50.0875 * rad);
  const y = (location.latitude - 50.0875) * rad;
  return Math.hypot(x, y) * 6371;
}

/** Přirážka podle vzdušné čáry (už se nepoužívá k ceně, jen pro testy). */
function surchargeFor(location, cfg) {
  if (!location) return 0;
  const beyond = kmBeyondPrague(location, cfg);
  if (beyond <= cfg.surchargeFreeKm) return 0;
  return beyond <= cfg.surchargeNearKm ? cfg.surchargeNearPercent : cfg.surchargeFarPercent;
}

/** Kolik km za okrajem Prahy místo leží (záporné = v Praze). */
function kmBeyondPrague(location, cfg) {
  const rad = Math.PI / 180;
  const x = (location.longitude - 14.4214) * rad * Math.cos(50.0875 * rad);
  const y = (location.latitude - 50.0875) * rad;
  return Math.hypot(x, y) * 6371 - cfg.pragueRadiusKm;
}

/** Velikonoční neděle (gregoriánský kalendář). */
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((8 * b + 13) / 25) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return Date.UTC(y, month - 1, ((h + l - 7 * m + 114) % 31) + 1);
}
const monthDay = (ms) => new Date(ms).toISOString().slice(5, 10);

function isHoliday(date, cfg) {
  const ms = Date.parse(`${date}T00:00:00Z`);
  const e = easter(new Date(ms).getUTCFullYear());
  return cfg.holidays.includes(monthDay(ms)) || ms === e - 2 * 864e5 || ms === e + 864e5;
}

/** Zasahuje jízda (včetně zastávky na 24 či 48 hodin) do dne, kdy nejezdím? */
function isClosed(date, stopMin, cfg) {
  const ms = Date.parse(`${date}T00:00:00Z`);
  const extraDays = Math.floor((stopMin || 0) / 1440);
  return Array.from({ length: extraDays + 1 }, (_, i) => monthDay(ms + i * 864e5)).some((d) => cfg.closedDays.includes(d));
}

/** Skrytý letištní příplatek: vyzvednutí na letišti a odvoz na letiště, u zpáteční jízdy v obou směrech. */
function airportAt(p, cfg) {
  return p && cfg.airports.find(([lat, lon]) => Math.hypot(
    (p.latitude - lat) * 111.2,
    (p.longitude - lon) * 111.2 * Math.cos((lat * Math.PI) / 180),
  ) <= cfg.airportRadiusKm);
}

function airportFee(from, to, isReturn, cfg) {
  const find = (p) => p && cfg.airports.find(([lat, lon]) => Math.hypot(
    (p.latitude - lat) * 111.2,
    (p.longitude - lon) * 111.2 * Math.cos((lat * Math.PI) / 180),
  ) <= cfg.airportRadiusKm);
  const pickup = (a) => (a ? (Number.isFinite(a[3]) ? a[3] : a[2] ? cfg.airportPickupFeeAbroad : cfg.airportPickupFee) : 0);
  const drop = (a) => (a ? (Number.isFinite(a[4]) ? a[4] : a[2] ? cfg.airportDropFeeAbroad : cfg.airportDropFee) : 0);
  const a = find(from), b = find(to);
  return pickup(a) + drop(b) + (isReturn ? pickup(b) + drop(a) : 0);
}

// ---- ors.js ----
// Volání openrouteservice (HeiGIT), mapová data OpenStreetMap. Chybové odpovědi služby
// se NIKDY nelogují ani nepřeposílají dál – mohly by obsahovat neveřejnou výchozí polohu.

const API = 'https://api.heigit.org';
const COUNTRY = { CZE: 'CZ', DEU: 'DE', AUT: 'AT', POL: 'PL', SVK: 'SK' };
// příliš hrubá shoda (celý stát nebo kraj) znamená, že adresa nalezena nebyla
const TOO_COARSE = ['country', 'macroregion', 'region', 'macrocounty', 'county'];

class QuoteError extends Error {
  constructor(code) { super(code); this.code = code; }
}

async function request(url, key, body) {
  let res;
  try {
    res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: key, 'Accept-Language': 'cs', ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new QuoteError('UPSTREAM');
  }
  if (!res.ok) {
    console.error('openrouteservice HTTP status', res.status); // pouze stavový kód
    throw new QuoteError(body && res.status === 404 ? 'NO_ROUTE' : 'UPSTREAM');
  }
  return res.json();
}

const CUZK = 'https://ags.cuzk.cz/arcgis/rest/services/RUIAN/Vyhledavaci_sluzba_nad_daty_RUIAN/MapServer/exts/GeocodeSOE';

/** Oficiální registr adres (RUIAN, ČÚZK): aktuální české adresy včetně nových ulic. Při chybě vrací null a použije se běžné hledání. */
async function cuzk(path, params) {
  try {
    const res = await fetch(`${CUZK}/${path}?${new URLSearchParams({ f: 'json', ...params })}`, { signal: AbortSignal.timeout(4000) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

async function findCzechAddress(text) {
  const data = await cuzk('find', { text, outSR: '4326', maxLocations: '1' });
  const f = data?.locations?.[0]?.feature;
  const label = data?.locations?.[0]?.name;
  if (!f?.geometry || f.attributes?.Type !== 'AdresniMisto' || !(f.attributes?.Score >= 95) || !label) return null;
  // Praha a Středočeský kraj podle PSČ (1xxxx a 25xxx–29xxx); jinak platí vyšší záloha
  const zip = /\b(\d{3})\s?\d{2}\b/.exec(label)?.[1] || '';
  const near = /^1/.test(zip) || /^2[5-9]/.test(zip);
  return { country: 'CZ', near, label, location: { latitude: f.geometry.y, longitude: f.geometry.x } };
}

/** Převede text zadaný zákazníkem na konkrétní místo. */
async function findPlace(text, key) {
  const czech = await findCzechAddress(text);
  if (czech) return czech;
  // nejdřív jen Česko a sousední státy (aby se „Comfort Hotel Praha“ nenašlo ve Francii), potom teprve celý svět
  const search = (nearby) => {
    const query = new URLSearchParams({ text, lang: 'cs', size: '1', 'focus.point.lat': '50.0875', 'focus.point.lon': '14.4214' });
    if (nearby) query.set('boundary.country', 'CZE,DEU,AUT,POL,SVK');
    return request(`${API}/pelias/v1/search?${query}`, key);
  };
  let data = await search(true);
  if (!data.features?.[0]?.geometry?.coordinates || TOO_COARSE.includes(data.features[0].properties?.layer)) data = await search(false);
  const f = data.features?.[0];
  if (!f?.geometry?.coordinates || TOO_COARSE.includes(f.properties?.layer)) throw new QuoteError('NOT_FOUND');
  const [longitude, latitude] = f.geometry.coordinates;
  const code = f.properties.country_a;
  // Praha a Středočeský kraj; když kraj nepoznáme, platí vyšší záloha
  const near = code === 'CZE' && /^(prague|praha|hlavn|central bohemia|st[řr]edo[čc]esk)/i.test(f.properties.region || '');
  return { country: COUNTRY[code] || code, near, label: f.properties.label, location: { latitude, longitude } };
}

/** Výchozí bod ze secretu – jen souřadnice "50.0000,14.0000" (jako text se nikam neposílá). */
function originPoint(value) {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(value || '');
  return m ? { latitude: Number(m[1]), longitude: Number(m[2]) } : null;
}

/** Skutečná silniční vzdálenost a doba (bez dopravní situace). */
async function route(from, to, key) {
  const data = await request(`${API}/openrouteservice/v2/directions/driving-car`, key, {
    coordinates: [from, to].map((p) => [p.longitude, p.latitude]),
    radiuses: [2000, 2000],
    instructions: false,
  });
  const summary = data.routes?.[0]?.summary;
  if (!summary) throw new QuoteError('NO_ROUTE');
  // při nulové vzdálenosti služba hodnoty vynechává
  return { meters: summary.distance || 0, seconds: Math.round(summary.duration || 0) };
}

const AIRPORTS = [
  'Letiště Václava Havla, Praha', 'Letiště Brno-Tuřany, Brno', 'Letiště Leoše Janáčka, Ostrava', 'Letiště Pardubice',
  'Letiště Karlovy Vary', 'Letiště České Budějovice', 'Letiště Drážďany', 'Letiště Lipsko/Halle', 'Letiště Berlín Brandenburg',
  'Letiště Norimberk', 'Letiště Mnichov', 'Letiště Vídeň-Schwechat', 'Letiště Linec', 'Letiště Salcburk',
  'Letiště Bratislava', 'Letiště Vratislav', 'Letiště Poznaň', 'Letiště Katovice', 'Letiště Krakov',
  // hlavní nádraží a autobusová nádraží
  'Praha hlavní nádraží, Praha', 'Autobusové nádraží Florenc, Praha', 'Nádraží Praha-Holešovice, Praha', 'Nádraží Praha-Smíchov, Praha',
  'Masarykovo nádraží, Praha', 'Brno hlavní nádraží, Brno', 'Ostrava hlavní nádraží, Ostrava', 'Plzeň hlavní nádraží, Plzeň',
  'Olomouc hlavní nádraží, Olomouc', 'České Budějovice nádraží', 'Pardubice hlavní nádraží, Pardubice', 'Hradec Králové hlavní nádraží, Hradec Králové',
  'Liberec nádraží, Liberec', 'Karlovy Vary horní nádraží, Karlovy Vary', 'Wien Hauptbahnhof, Vídeň', 'München Hauptbahnhof, Mnichov',
  'Berlin Hauptbahnhof, Berlín', 'Dresden Hauptbahnhof, Drážďany', 'Nürnberg Hauptbahnhof, Norimberk', 'Bratislava hlavná stanica, Bratislava',
];

/** Nápověda adres při psaní. Těžiště hledání je střed Prahy, nikdy výchozí poloha. */
async function suggestPlaces(text, key) {
  const query = new URLSearchParams({ text, lang: 'cs', 'focus.point.lat': '50.0875', 'focus.point.lon': '14.4214', 'boundary.country': 'CZE,DEU,AUT,POL,SVK', layers: 'venue,address,street,neighbourhood,locality,localadmin', size: '15' });
  const [data, ruian] = await Promise.all([request(`${API}/pelias/v1/autocomplete?${query}`, key), cuzk('suggest', { text, maxSuggestions: '8' })]);
  const plain = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const typed = plain(text);
  const czech = (ruian?.suggestions || []).map((s) => String(s.text || '').replace(/,\s*$/, '').trim()).filter(Boolean);
  const labels = [...new Set([...czech, ...(data.features || []).filter((f) => !TOO_COARSE.includes(f.properties?.layer)).map((f) => f.properties.label)])];
  // nejdřív návrhy, které začínají přesně tím, co zákazník napsal; potom ty, které to obsahují; potom zbytek
  const rank = (l) => { const p = plain(l); return p.startsWith(typed) ? 0 : p.includes(typed) ? 1 : 2; };
  const found = labels.map((l, i) => ({ l, i, r: rank(l) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.l);
  // letiště a hlavní nádraží nabízíme z vlastního seznamu, služba adres je spolehlivě nenajde; musí obsahovat všechna napsaná slova
  const words = typed.split(' ').filter(Boolean);
  const airports = AIRPORTS.filter((a) => { const p = plain(a); return words.length > 0 && words.every((w) => p.includes(w)); }).slice(0, 5);
  // pořadí: nejdřív návrhy začínající napsaným textem, uvnitř nich nejblíž (Praha, potom zbytek ČR, potom zahraničí)
  const group = (l) => (/německo|rakousko|polsko|slovensko|germany|austria|poland|slovakia|Drážďany|Lipsko|Berlín|Norimberk|Mnichov|Vídeň|Linec|Salcburk|Bratislava|Vratislav|Poznaň|Katovice|Krakov/i.test(l) ? 2 : /\bpraha\b/i.test(l) ? 0 : 1);
  return [...new Set([...airports, ...found])]
    .map((l, i) => ({ l, i, s: airports.includes(l) || plain(l).startsWith(typed) ? 0 : 1, g: group(l) }))
    .sort((a, b) => a.s - b.s || a.g - b.g || a.i - b.i)
    .map((x) => x.l).slice(0, 8);
}

// ---- index.js ----

const REASONS = {
  RETURN_EARLY: 'Čas zpáteční jízdy je dříve, než se Vámi stihnu dostat do cíle. Zvolte prosím pozdější čas.',
  ABROAD_AIRPORT: 'Vyzvednutí na letišti v zahraničí nenabízím. Do zahraničí jezdím jen se zákazníkem tam a zpět, včetně dohodnutého čekání.',
  PICKUP: 'Vyzvednutí v této lokalitě nacením osobně. Pošlete mi prosím poptávku.',
  TOO_FAR: 'Takto dlouhé cesty nenabízím. Jezdím nejdéle 5 hodin jedním směrem, přibližně do 400 km.',
  NOT_FOUND: 'Adresu se nepodařilo najít. Zkuste ji upřesnit, nebo pošlete poptávku k individuálnímu nacenění.',
  NO_ROUTE: 'Pro tuto trasu nelze spočítat silniční spojení. Připravím Vám individuální nabídku.',
  UPSTREAM: 'Kalkulačka je dočasně nedostupná. Pošlete poptávku a cenu Vám potvrdím osobně.',
  CLOSED: 'Tento den není k dispozici. Vyberte prosím jiné datum.',
  COUNTRY: 'Tato destinace je mimo běžný rozsah služby. Možnosti Vám upřesním v individuální nabídce.',
  LONG: 'U dlouhé trasy připravím individuální cenovou nabídku.',
};

const allowedOrigins = (env) => (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);

function respond(request, env, body, status = 200) {
  const origin = request.headers.get('Origin');
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  };
  if (origin && allowedOrigins(env).includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
  }
  return new Response(body === null ? null : JSON.stringify(body), { status, headers });
}

/** Čekání z rozdílu času: do 3 hodin po 15 minutách, delší se zaokrouhluje na nejbližší vyšší stupeň (4 h se počítá jako 6 h). */
function waitingTier(rawMin) {
  if (rawMin <= 0) return null;
  if (rawMin <= 180) return Math.ceil(rawMin / 15) * 15;
  return [360, 720, 1440, 2880].find((m) => rawMin <= m) ?? undefined;
}

function validate(b) {
  const text = (v) => (typeof v === 'string' && v.trim().length >= 3 && v.trim().length <= 200 ? v.trim() : null);
  const pickup = text(b?.pickup);
  const destination = text(b?.destination);
  if (!pickup || !destination) return null;
  const trip = ['oneway', 'return'].includes(b.trip) ? b.trip : 'oneway';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') && !Number.isNaN(Date.parse(b.date)) ? b.date : null;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(b.time || '') ? b.time : null;
  let stopMin = 0;
  let gapMin = null; // doba od vyzvednutí do vyzvednutí na zpáteční cestě
  if (trip === 'return') {
    const returnDate = /^\d{4}-\d{2}-\d{2}$/.test(b.returnDate || '') && !Number.isNaN(Date.parse(b.returnDate)) ? b.returnDate : null;
    const returnTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(b.returnTime || '') ? b.returnTime : null;
    if (returnDate && returnTime) {
      if (!date || !time) return null;
      const at = (d, t) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), +t.slice(0, 2), +t.slice(3));
      gapMin = Math.round((at(returnDate, returnTime) - at(date, time)) / 60000);
      if (gapMin <= 0) return null;
      stopMin = gapMin;
    } else {
      stopMin = b.stopMin;
      if (!PRICING.stopOptionsMin.includes(stopMin)) return null;
    }
  }
  return { date, time, pickup, destination, trip, stopMin, gapMin, express: b.express === true };
}

async function calculate(input, env, cfg = PRICING) {
  const key = env.ORS_API_KEY;
  const [from, to] = await Promise.all([findPlace(input.pickup, key), findPlace(input.destination, key)]);
  const A = from.location;
  const B = to.location;
  const point = (p) => ({ lat: p.latitude, lng: p.longitude });
  const { trip } = input;
  const home = originPoint(env.HOME_ORIGIN);

  // Příplatek za vzdálenost: silniční km od středu Prahy do cíle (jen jednosměrně a jen tam, kde to může vyjít nad hranici)
  const PRAGUE_CENTRE = { latitude: 50.0875, longitude: 14.4214 };
  const needRoadSurcharge = trip === 'oneway' && kmFromPragueCentre(B) > 15;
  const [approach, there, back, centreRoute] = await Promise.all([
    route(home, A, key),                             // přistavení (neveřejné)
    route(A, B, key),                                // jízda zákazníka
    trip === 'oneway' ? null : route(B, A, key),     // cesta zpět se zákazníkem
    needRoadSurcharge ? route(PRAGUE_CENTRE, B, key) : null,
  ]);

  // čekání: při zadaném čase zpáteční jízdy se počítá z rozdílu časů po odečtení jízdy tam
  const waitingMin = input.gapMin == null ? input.stopMin : waitingTier(input.gapMin - there.seconds / 60);
  const earlyReturn = trip === 'return' && input.gapMin != null && waitingMin === null;
  const tooLongStay = trip === 'return' && input.gapMin != null && waitingMin === undefined;
  const rideMeters = there.meters + (back?.meters || 0);
  const rideSeconds = there.seconds + (back?.seconds || 0);
  const surchargePercent = centreRoute ? surchargeByRoad(centreRoute.meters / 1000, cfg) : 0;
  const first = computePrice({
    approachMeters: approach.meters,
    rideMeters: there.meters,
    backMeters: back?.meters || 0,
    waitingMin,
    surchargePercent,
  }, cfg);
  const abroad = [from.country, to.country].some((c) => c !== 'CZ');
  const outside = [A, B].some((p) => kmBeyondPrague(p, cfg) > 0);
  const expressFee = !input.express ? 0 : abroad ? cfg.shortNoticeFeeAbroad : outside ? cfg.shortNoticeFeeOutside : cfg.shortNoticeFee;
  const holiday = input.date && isHoliday(input.date, cfg) ? cfg.holidaySurchargePercent : 0;
  // noční příplatek podle času vyzvednutí: od 22:00 do půlnoci méně, od půlnoci do 6:00 více
  const minutes = input.time ? Number(input.time.slice(0, 2)) * 60 + Number(input.time.slice(3)) : null;
  const night = minutes === null ? 0 : minutes >= cfg.nightFromMin ? cfg.nightEveningPercent : minutes < cfg.nightEndMin ? cfg.nightLatePercent : 0;
  const ridePercent = holiday + night;
  const ridePrice = ridePercent ? Math.ceil(Math.round(first.price * (100 + ridePercent)) / 100 / cfg.roundPriceUpTo) * cfg.roundPriceUpTo : first.price;
  const airport = airportFee(A, B, trip !== 'oneway', cfg); // skryté, jen v celkové ceně
  const tollTable = (input.stopMin || 0) >= cfg.tollLongStayFromMin ? cfg.tollLongStayByCountry : cfg.tollByCountry;
  const toll = [...new Set([from.country, to.country])].reduce((sum, c) => sum + (tollTable?.[c] || 0), 0); // skryté, jen v celkové ceně
  const total = ridePrice + expressFee + airport + toll;
  const totalKm = rideMeters / 1000;

  // Rozpis ceny pro zákazníka. Přistavení, letištní příplatek a mýtné se NIKDY neuvádějí zvlášť, jsou součástí řádku „Jízda“.
  const backKm = (back?.meters || 0) / 1000;
  const surchargeAmount = Math.round(((there.meters / 1000 + backKm * (1 - cfg.returnDiscountPercent / 100)) * cfg.perKm * surchargePercent) / 100);
  const discountAmount = Math.round((backKm * cfg.perKm * cfg.returnDiscountPercent) / 100);
  const nightAmount = night ? Math.round((first.price * night) / 100) : 0;
  const holidayAmount = ridePrice - first.price - nightAmount;
  const breakdown = {
    ride: total - first.waiting - surchargeAmount - holidayAmount - nightAmount - expressFee + discountAmount,
    returnDiscount: discountAmount,
    surcharge: surchargeAmount, surchargePercent,
    waiting: first.waiting,
    holiday: holidayAmount, holidayPercent: holiday,
    night: nightAmount, nightPercent: night,
    express: expressFee,
  };

  let reason = null;
  const countries = [from.country, to.country];
  const foreign = countries.some((c) => c !== 'CZ');
  const farPickup = approach.meters / 1000 > cfg.maxPickupKm;
  if (countries.some((c) => !cfg.countries.includes(c))) reason = 'COUNTRY';
  else if (farPickup) reason = 'PICKUP';
  else if ((cfg.maxTotalKm && totalKm > cfg.maxTotalKm)
    || (foreign && cfg.maxForeignTotalKm && totalKm > cfg.maxForeignTotalKm)) reason = 'LONG';
  const tooFar = there.meters / 1000 > cfg.maxRideKm || there.seconds > cfg.maxRideMinutes * 60;
  const abroadAirportPickup = airportAt(A, cfg)?.[2] === true;
  if (abroadAirportPickup) reason = 'ABROAD_AIRPORT';
  if (tooLongStay) reason = 'LONG';
  if (earlyReturn) reason = 'RETURN_EARLY';
  if (tooFar) reason = 'TOO_FAR';
  const price = reason ? null : total;

  const depositPercent = from.near && to.near ? cfg.depositPercentNear : cfg.depositPercent;

  // Veřejná odpověď: NIKDY neobsahuje výchozí bod, vzdálenost přistavení ani celkové km.
  const publicResult = {
    status: (tooFar || abroadAirportPickup || earlyReturn) ? 'unavailable' : reason ? 'individual' : 'ok',
    reason: reason ? REASONS[reason] : null,
    pickup: from.label,
    destination: to.label,
    pickupPoint: point(A),        // jen body, které zadal zákazník
    destinationPoint: point(B),
    durationMin: tooFar ? null : Math.round(rideSeconds / 60),
    price,
    holidayPercent: price === null ? 0 : holiday,
    expressFee: price === null ? 0 : expressFee,
    breakdown: price === null ? null : breakdown,
    deposit: price === null ? null : Math.ceil(price * depositPercent / 100),
    depositPercent,
    currency: 'CZK',
    abroad,
  };
  const ownerDetail = {
    approachKm: +(approach.meters / 1000).toFixed(1),
    rideKm: +(rideMeters / 1000).toFixed(1),
    waitingCzk: first.waiting,
    calculatedPrice: total,
  };
  return { publicResult, ownerDetail };
}

async function verifyTurnstile(token, ip, secret) {
  if (typeof token !== 'string' || !token) return false;
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  form.append('remoteip', ip);
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    return (await res.json()).success === true;
  } catch {
    return false;
  }
}

async function sameSecret(a, b) {
  const hash = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return x.reduce((diff, v, i) => diff | (v ^ y[i]), 0) === 0;
}


/** Token pro mapu Apple (MapKit JS). Soukromý klíč zůstává jen v secretu MAPKIT_KEY; webu se vydá jen krátkodobý podepsaný token vázaný na adresu webu. */
const MAPKIT_TEAM_ID = 'V2L93HF83W';
const MAPKIT_KEY_ID = 'KVB492G2T7';
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function mapkitToken(env, origin) {
  const pem = String(env.MAPKIT_KEY || '').replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const enc = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const now = Math.floor(Date.now() / 1000);
  const head = enc({ alg: 'ES256', kid: MAPKIT_KEY_ID, typ: 'JWT' });
  const body = enc({ iss: MAPKIT_TEAM_ID, iat: now, exp: now + 1800, origin });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const reply = (body, status) => respond(request, env, body, status);
    const origin = request.headers.get('Origin');

    if (request.method === 'OPTIONS') return reply(null, 204);

    if (request.method === 'GET' && pathname === '/api/health') {
      // Kontrola nastavení. Nevydává žádné tajné hodnoty, jen to, zda jsou nastavené.
      return reply({ allowedOrigins: allowedOrigins(env), requestOrigin: origin, hasMapKey: Boolean(env.ORS_API_KEY), hasHomePoint: Boolean(originPoint(env.HOME_ORIGIN)), hasMapkitKey: Boolean(env.MAPKIT_KEY) });
    }

    if (request.method === 'GET' && pathname === '/api/maptoken') {
      if (!origin || !allowedOrigins(env).includes(origin)) return reply({ error: 'Nepovolený zdroj požadavku.' }, 403);
      if (!env.MAPKIT_KEY) return reply({ error: 'Mapa není nastavena.' }, 503);
      try {
        return reply({ token: await mapkitToken(env, origin) });
      } catch (e) {
        console.error('MapKit token selhal', e && e.message);
        return reply({ error: 'Mapa není dostupná.' }, 503);
      }
    }

    if (request.method === 'GET' && pathname === '/api/pricing') {
      const keys = ['minFare', 'surchargeFreeKm', 'surchargeNearKm', 'surchargeNearPercent', 'surchargeFarPercent', 'returnDiscountPercent', 'waitingPer15Min', 'waiting3h', 'waiting6h', 'waiting12h', 'waiting24h', 'waiting48h', 'shortNoticeHours', 'shortNoticeFee', 'shortNoticeFeeOutside', 'shortNoticeFeeAbroad', 'depositPercentNear', 'holidaySurchargePercent', 'nightEveningPercent', 'nightLatePercent', 'closedDays', 'depositPercent'];
      return reply(Object.fromEntries(keys.map((k) => [k, PRICING[k]])));
    }

    if (request.method === 'GET' && pathname === '/api/suggest') {
      if (!origin || !allowedOrigins(env).includes(origin)) return reply({ error: 'Nepovolený zdroj požadavku.' }, 403);
      // vlastní limity, aby psaní nevyčerpalo limit výpočtu ceny
      const who = request.headers.get('CF-Connecting-IP') || 'unknown';
      for (const [limiter, key] of [[env.SUGGEST_LIMITER, who], [env.SUGGEST_GLOBAL_LIMITER, 'all']]) {
        if (limiter && !(await limiter.limit({ key })).success) return reply({ places: [] }, 429);
      }
      const text = (new URL(request.url).searchParams.get('text') || '').trim();
      if (text.length < 3 || text.length > 100 || !env.ORS_API_KEY) return reply({ places: [] });
      try {
        return reply({ places: await suggestPlaces(text, env.ORS_API_KEY) });
      } catch {
        return reply({ places: [] });
      }
    }

    const isOwner = pathname === '/api/owner/quote';
    if (request.method !== 'POST' || (pathname !== '/api/quote' && !isOwner)) return reply({ error: 'Nenalezeno.' }, 404);
    if (!origin || !allowedOrigins(env).includes(origin)) return reply({ error: 'Nepovolený zdroj požadavku.' }, 403);

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    for (const [limiter, key] of [[env.IP_LIMITER, ip], [env.GLOBAL_LIMITER, 'all']]) {
      if (limiter && !(await limiter.limit({ key })).success) {
        return reply({ error: 'Příliš mnoho požadavků. Zkuste to prosím za minutu.' }, 429);
      }
    }

    let body;
    try {
      const raw = await request.text();
      if (raw.length > 4000) return reply({ error: 'Požadavek je příliš velký.' }, 413);
      body = JSON.parse(raw);
    } catch {
      return reply({ error: 'Neplatný požadavek.' }, 400);
    }

    if (isOwner) {
      const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
      if (!env.OWNER_TOKEN || env.OWNER_TOKEN.length < 16 || !(await sameSecret(token, env.OWNER_TOKEN))) {
        return reply({ error: 'Neoprávněný přístup.' }, 401);
      }
    } else if (env.TURNSTILE_SECRET && !(await verifyTurnstile(body?.turnstileToken, ip, env.TURNSTILE_SECRET))) {
      return reply({ error: 'Ověření proti robotům se nezdařilo. Zkuste to znovu.' }, 403);
    }

    const input = validate(body);
    if (!input) return reply({ error: 'Vyplňte místo vyzvednutí i cíl.' }, 400);

    if (input.date && isClosed(input.date, input.stopMin, PRICING)) {
      return reply({ status: 'unavailable', reason: REASONS.CLOSED, price: null, durationMin: null });
    }

    if (!env.ORS_API_KEY || !originPoint(env.HOME_ORIGIN)) {
      console.error('Chybí secret ORS_API_KEY nebo HOME_ORIGIN (souřadnice)');
      return reply({ status: 'individual', reason: REASONS.UPSTREAM, price: null, durationMin: null });
    }

    try {
      const { publicResult, ownerDetail } = await calculate(input, env);
      return reply(isOwner ? { ...publicResult, detail: ownerDetail } : publicResult);
    } catch (e) {
      const code = e instanceof QuoteError ? e.code : 'UPSTREAM';
      return reply({ status: 'individual', reason: REASONS[code], price: null, durationMin: null });
    }
  },
};
