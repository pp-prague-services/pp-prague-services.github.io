// Mapka se dvěma body (jde přiblížit): zelený = vyzvednutí, červený = cíl. Záměrně bez čáry trasy
// a bez čehokoli o cestě k zákazníkovi. Vektorová mapa OpenFreeMap (data OpenStreetMap) je ostrá na každém displeji.
// Když se knihovna nebo mapa nenačte, použijí se obrázkové dlaždice OpenStreetMap.
(() => {
  const LIB = 'https://cdn.jsdelivr.net/npm/maplibre-gl@5.6.1/dist/maplibre-gl';
  const STYLE = 'https://tiles.openfreemap.org/styles/positron';
  const USE_VECTOR = true;
  let loading;
  const loadLib = () => loading ||= new Promise((resolve, reject) => {
    if (window.maplibregl) return resolve(window.maplibregl);
    const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `${LIB}.css` });
    const js = Object.assign(document.createElement('script'), { src: `${LIB}.js`, async: true });
    js.onload = () => (window.maplibregl ? resolve(window.maplibregl) : reject(new Error('maplibre')));
    js.onerror = () => reject(new Error('maplibre'));
    document.head.append(css, js);
  });

  const APPLE = 'https://cdn.apple-mapkit.com/mk/5.x.x/mapkit.js';
  let appleLoading;
  const loadApple = () => appleLoading ||= new Promise((resolve, reject) => {
    const base = ((window.SITE && window.SITE.apiBaseUrl) || '').replace(/\/$/, '');
    if (!base) return reject(new Error('api'));
    const js = Object.assign(document.createElement('script'), { src: APPLE, async: true, crossOrigin: 'anonymous' });
    js.onload = () => {
      try {
        window.mapkit.init({
          authorizationCallback: (done) => {
            fetch(`${base}/api/maptoken`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('token'))))
              .then((j) => done(j.token)).catch(reject);
          },
          language: 'cs',
        });
        resolve(window.mapkit);
      } catch (e) { reject(e); }
    };
    js.onerror = () => reject(new Error('mapkit'));
    document.head.append(js);
  });

  const pin = (cls) => Object.assign(document.createElement('i'), { className: `pin ${cls}` });
  const credit = (box) => {
    const a = Object.assign(document.createElement('a'), { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener', textContent: '© OpenStreetMap · OpenFreeMap · HeiGIT' });
    box.append(a);
  };

  function raster(box, from, to) {
    const W = 360, H = 240, TILE = 256;
    const project = (p, z) => {
      const size = TILE * 2 ** z;
      const s = Math.sin(p.lat * Math.PI / 180);
      return [(p.lng + 180) / 360 * size, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size];
    };
    let z = 15, a, b;
    for (;; z--) {
      a = project(from, z); b = project(to, z);
      if (z <= 3 || (Math.abs(a[0] - b[0]) <= W - 70 && Math.abs(a[1] - b[1]) <= H - 70)) break;
    }
    const left = (a[0] + b[0] - W) / 2, top = (a[1] + b[1] - H) / 2;
    const place = (n, x, y) => { n.style.left = `${x / W * 100}%`; n.style.top = `${y / H * 100}%`; box.append(n); return n; };
    // ostřejší obraz: dlaždice o stupeň podrobnější, zobrazené v poloviční velikosti
    const T = TILE / 2;
    for (let x = Math.floor(left / T); x * T < left + W; x++) {
      for (let y = Math.floor(top / T); y * T < top + H; y++) {
        const img = new Image();
        img.alt = '';
        img.referrerPolicy = 'strict-origin-when-cross-origin';
        img.src = `https://tile.openstreetmap.org/${z + 1}/${x}/${y}.png`;
        img.style.width = `${T / W * 100}%`;
        place(img, x * T - left, y * T - top);
      }
    }
    const dot = (cls, p) => { const n = pin(`${cls} flat`); return place(n, p[0] - left, p[1] - top); };
    dot('from', a); dot('to', b);
  }

  // Záložní mapy (OpenFreeMap, případně obrázkové dlaždice), když se mapa Apple nenačte.
  const legacyMap = (box, from, to) => {
    const view = document.createElement('div');
    view.className = 'dotmap-view';
    credit(box);
    // Vektorová mapa se na některých zařízeních nevykreslila (prázdná plocha bez bodů), proto se používají přímo obrázkové dlaždice.
    if (!USE_VECTOR) { raster(box, from, to); return box; }
    box.append(view);
    let finished = false, map;
    const fallback = () => {
      if (finished) return;
      finished = true;
      try { map && map.remove(); } catch (e) { /* mapa se nepovedla */ }
      box.querySelectorAll('.pin, img, .maplibregl-map').forEach((n) => n.remove());
      view.remove(); raster(box, from, to);
    };
    // když se nic nenačte do 8 sekund (knihovna, styl nebo dlaždice), použijí se obrázkové dlaždice
    const timer = setTimeout(fallback, 6000);
    loadLib().then((ml) => {
      if (finished) return;
      map = new ml.Map({
        container: view, style: STYLE, attributionControl: false, fadeDuration: 0,
        // přiblížení tlačítky, dvěma prsty nebo Ctrl + kolečkem; jedním prstem se stránka dál posouvá
        cooperativeGestures: true, dragRotate: false, pitchWithRotate: false, touchPitch: false,
        locale: {
          'CooperativeGesturesHandler.WindowsHelpText': 'Pro přiblížení použijte Ctrl + kolečko myši',
          'CooperativeGesturesHandler.MacHelpText': 'Pro přiblížení použijte ⌘ + kolečko myši',
          'CooperativeGesturesHandler.MobileHelpText': 'Mapu posunete a přiblížíte dvěma prsty',
          'NavigationControl.ZoomIn': 'Přiblížit', 'NavigationControl.ZoomOut': 'Oddálit',
        },
        bounds: [[Math.min(from.lng, to.lng), Math.min(from.lat, to.lat)], [Math.max(from.lng, to.lng), Math.max(from.lat, to.lat)]],
        fitBoundsOptions: { padding: 44, maxZoom: 15 },
      });
      map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
      // mapa je v pořádku, až když se vykreslí (událost idle); jinak po 8 sekundách nastoupí obrázkové dlaždice
      // minimalistický vzhled: bez popisků, značek, budov a hranic; zůstanou jen cesty, voda a zeleň
      const simplify = () => {
        try {
          for (const l of map.getStyle().layers) {
            if (l.type === 'symbol' || /building|poi|label|name|shield|housenumber|boundary|aeroway|aerialway|rail|ferry/i.test(l.id)) {
              map.setLayoutProperty(l.id, 'visibility', 'none');
            }
          }
        } catch (e) { /* styl se ještě nenačetl */ }
      };
      map.on('styledata', simplify);
      map.once('load', () => { simplify(); finished = true; clearTimeout(timer); });
      map.on('error', (e) => { if (!map.loaded() && !map.isStyleLoaded()) fallback(); });
      new ml.Marker({ element: pin('from') }).setLngLat([from.lng, from.lat]).addTo(map);
      new ml.Marker({ element: pin('to') }).setLngLat([to.lng, to.lat]).addTo(map);
      new ResizeObserver(() => map.resize()).observe(box);
    }).catch(fallback);
  };

  window.dotMap = (from, to) => {
    const box = document.createElement('div');
    box.className = 'dotmap';
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', 'Mapa: zelený bod je vyzvednutí, červený bod je cíl');
    const view = document.createElement('div');
    view.className = 'dotmap-view';
    box.append(view);
    let fellBack = false, ready = false, apple;
    const useLegacy = () => {
      if (fellBack) return;
      fellBack = true;
      try { apple && apple.destroy(); } catch (e) { /* nic */ }
      view.remove();
      legacyMap(box, from, to);
    };
    // záložní mapa nastoupí jen když se mapa Apple vůbec nespustí nebo ohlásí chybu, ne když se jen pomalu kreslí
    const timer = setTimeout(() => { if (!ready) useLegacy(); }, 20000);
    loadApple().then((mk) => {
      if (fellBack) return;
      mk.addEventListener('error', useLegacy);
      apple = new mk.Map(view, {
        mapType: mk.Map.MapTypes.MutedStandard,
        colorScheme: mk.Map.ColorSchemes.Light,
        showsCompass: mk.FeatureVisibility.Hidden,
        showsMapTypeControl: false,
        showsUserLocationControl: false,
        isRotationEnabled: false,
        showsZoomControl: true,
      });
      ready = true; clearTimeout(timer);
      try { apple.pointOfInterestFilter = mk.PointOfInterestFilter.excludingAll; } catch (e) { /* starší verze */ }
      const dot = (cls, p) => new mk.Annotation(new mk.Coordinate(p.lat, p.lng), () => { const n = pin(cls); n.style.transform = 'translateY(9px)'; return n; }, { calloutEnabled: false, selectable: false });
      const items = [dot('from', from), dot('to', to)];
      apple.showItems(items, { animate: false, padding: new mk.Padding(50, 50, 50, 50) });
    }).catch(useLegacy);
    return box;
  };
  // knihovna mapy Apple se stáhne předem, aby mapa po výpočtu ceny naskočila rychleji
  window.addEventListener('load', () => setTimeout(() => loadApple().catch(() => {}), 1200));
})();
