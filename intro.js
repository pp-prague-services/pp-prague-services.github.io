// Úvodní obrazovka se ukáže jednou za návštěvu. Klepnutím nebo klávesou ji lze přeskočit.
(function () {
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var seen = false;
  try { seen = sessionStorage.getItem('intro-seen') === '1'; } catch (e) {}
  // ?intro v adrese úvod vždy ukáže (pro vyzkoušení)
  var force = /[?&]intro\b/.test(location.search);
  if (seen && !force) return;
  var root = document.documentElement;
  root.classList.add('intro-on');
  var el = document.createElement('div');
  el.id = 'intro';
  if (reduce) el.className = 'rm';
  el.setAttribute('role', 'presentation');
  el.innerHTML =
    '<div class="lockup"><div class="mono" aria-hidden="true"><span>P</span><span>P</span></div>' +
    '<div class="txt"><span class="t1">Chauffeur</span><span class="t2">Bodyguard</span><svg class="rt" viewBox="0 0 714 290" aria-hidden="true"><path pathLength="1" d="M45 211 V159 Q45 136 68 136 H617 Q652 136 652 113 V73"/><circle class="d" cx="45" cy="211" r="11"/><circle cx="652" cy="61" r="12"/></svg></div></div>';
  // barva horní lišty prohlížeče: během úvodu bordó, potom světlá
  var tc = document.querySelector('meta[name="theme-color"]');
  var tcOld = tc && tc.getAttribute('content');
  if (tc) tc.setAttribute('content', '#7d0f31');
  function done() {
    if (done.d) return; done.d = true;
    if (tc && tcOld) tc.setAttribute('content', tcOld);
    el.classList.add('out');
    try { sessionStorage.setItem('intro-seen', '1'); } catch (e) {}
    setTimeout(function () { el.remove(); root.classList.remove('intro-on'); }, 900);
  }
  function mount() { document.body.appendChild(el); root.classList.add('intro-ready'); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  el.addEventListener('click', done);
  document.addEventListener('keydown', done, { once: true });
  setTimeout(done, 2700);
})();
