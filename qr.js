/* Generátor QR kódu (bajtový režim, oprava chyb M, verze 1–10). Bez externích knihoven.
   Použití: QR.svg("text", 4) vrátí SVG řetězec; QR.matrix("text") vrátí pole řádků (true = černý modul). */
(function (root) {
  'use strict';
  var ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];          // korekční slova na blok, úroveň M, verze 1–10
  var BLK = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];                     // počet bloků, úroveň M, verze 1–10

  function rawModules(ver) {
    var r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) { var n = Math.floor(ver / 7) + 2; r -= (25 * n - 10) * n - 55; if (ver >= 7) r -= 36; }
    return r;
  }
  function dataCodewords(ver) { return Math.floor(rawModules(ver) / 8) - ECC[ver - 1] * BLK[ver - 1]; }

  // Reed–Solomon nad GF(256)
  function mul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 255; }
  function rsDivisor(deg) {
    var res = []; for (var i = 0; i < deg - 1; i++) res.push(0); res.push(1);
    var root = 1;
    for (var k = 0; k < deg; k++) {
      for (var j = 0; j < deg; j++) { res[j] = mul(res[j], root); if (j + 1 < deg) res[j] ^= res[j + 1]; }
      root = mul(root, 2);
    }
    return res;
  }
  function rsRemainder(data, div) {
    var res = div.map(function () { return 0; });
    data.forEach(function (b) {
      var f = b ^ res.shift(); res.push(0);
      div.forEach(function (c, i) { res[i] ^= mul(c, f); });
    });
    return res;
  }

  function alignPositions(ver) {
    if (ver === 1) return [];
    var n = Math.floor(ver / 7) + 2, size = ver * 4 + 17;
    var step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2, res = [6];
    for (var pos = size - 7; res.length < n; pos -= step) res.splice(1, 0, pos);
    return res;
  }

  function toBytes(str) { return Array.prototype.slice.call(new TextEncoder().encode(str)); }

  function build(text) {
    var bytes = toBytes(text), ver = 0;
    for (var v = 1; v <= 10; v++) { if (bytes.length <= dataCodewords(v) - 2) { ver = v; break; } }
    if (!ver) throw new Error('Text je pro QR kód příliš dlouhý.');
    var size = ver * 4 + 17, cap = dataCodewords(ver);

    // datové bity: režim 0100, délka (8 bitů pro verze 1–9, 16 bitů pro 10), data, ukončení, doplnění
    var bits = [];
    function put(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    put(4, 4); put(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach(function (b) { put(b, 8); });
    var capBits = cap * 8;
    put(0, Math.min(4, capBits - bits.length));
    while (bits.length % 8) bits.push(0);
    for (var pad = 0xEC; bits.length < capBits; pad ^= 0xEC ^ 0x11) put(pad, 8);
    var data = [];
    for (var i = 0; i < bits.length; i += 8) { var b = 0; for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; data.push(b); }

    // bloky + korekce chyb + proložení
    var nb = BLK[ver - 1], ecl = ECC[ver - 1], raw = Math.floor(rawModules(ver) / 8);
    var shortLen = Math.floor(raw / nb) - ecl, numShort = nb - raw % nb;
    var div = rsDivisor(ecl), blocks = [], k = 0;
    for (var bi = 0; bi < nb; bi++) {
      var len = shortLen + (bi < numShort ? 0 : 1);
      var dat = data.slice(k, k + len); k += len;
      var ec = rsRemainder(dat, div);
      if (bi < numShort) dat.push(0);
      blocks.push(dat.concat(ec));
    }
    var all = [];
    for (var col = 0; col < blocks[0].length; col++) {
      for (var r = 0; r < nb; r++) { if (col !== shortLen || r >= numShort) all.push(blocks[r][col]); }
    }

    // matice
    var m = [], fn = [];
    for (var y = 0; y < size; y++) { m.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
    function setF(x, y, dark) { m[y][x] = dark; fn[y][x] = true; }
    for (var t = 0; t < size; t++) { setF(6, t, t % 2 === 0); setF(t, 6, t % 2 === 0); }
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var dist = Math.max(Math.abs(dx), Math.abs(dy)), xx = cx + dx, yy = cy + dy;
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) setF(xx, yy, dist !== 2 && dist !== 4);
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    var ap = alignPositions(ver);
    ap.forEach(function (ay, i) { ap.forEach(function (ax, j) {
      if ((i === 0 && j === 0) || (i === 0 && j === ap.length - 1) || (i === ap.length - 1 && j === 0)) return;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) setF(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }); });
    function drawFormat(mask) {
      var d = mask;                                      // úroveň M = 0, takže (0 << 3) | mask
      var rem = d; for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var bits = ((d << 10) | rem) ^ 0x5412;
      function bit(i) { return ((bits >>> i) & 1) !== 0; }
      for (var i = 0; i <= 5; i++) setF(8, i, bit(i));
      setF(8, 7, bit(6)); setF(8, 8, bit(7)); setF(7, 8, bit(8));
      for (var i = 9; i < 15; i++) setF(14 - i, 8, bit(i));
      for (var i = 0; i < 8; i++) setF(size - 1 - i, 8, bit(i));
      for (var i = 8; i < 15; i++) setF(8, size - 15 + i, bit(i));
      setF(8, size - 8, true);
    }
    drawFormat(0);
    if (ver >= 7) {
      var rem = ver; for (var i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vb = (ver << 12) | rem;
      for (var i = 0; i < 18; i++) {
        var bit = ((vb >>> i) & 1) !== 0, a = size - 11 + i % 3, bb = Math.floor(i / 3);
        setF(a, bb, bit); setF(bb, a, bit);
      }
    }

    // umístění dat do cik-cak dráhy
    var idx = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) for (var j = 0; j < 2; j++) {
        var x = right - j, upward = ((right + 1) & 2) === 0, y = upward ? size - 1 - vert : vert;
        if (!fn[y][x] && idx < all.length * 8) { m[y][x] = ((all[idx >>> 3] >>> (7 - (idx & 7))) & 1) !== 0; idx++; }
      }
    }

    function applyMask(mask) {
      for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
        var inv;
        switch (mask) {
          case 0: inv = (x + y) % 2 === 0; break;
          case 1: inv = y % 2 === 0; break;
          case 2: inv = x % 3 === 0; break;
          case 3: inv = (x + y) % 3 === 0; break;
          case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
          case 5: inv = x * y % 2 + x * y % 3 === 0; break;
          case 6: inv = (x * y % 2 + x * y % 3) % 2 === 0; break;
          default: inv = ((x + y) % 2 + x * y % 3) % 2 === 0;
        }
        if (!fn[y][x] && inv) m[y][x] = !m[y][x];
      }
    }
    function penalty() {
      var res = 0, run, i, j, dark = 0;
      for (var pass = 0; pass < 2; pass++) {
        for (i = 0; i < size; i++) {
          var color = false, rl = 0, hist = [0, 0, 0, 0, 0, 0, 0];
          for (j = 0; j < size; j++) {
            var c = pass === 0 ? m[i][j] : m[j][i];
            if (c === color) { rl++; if (rl === 5) res += 3; else if (rl > 5) res++; }
            else {
              hist.pop(); hist.unshift(rl);
              if (!color) { var core = hist[1] > 0 && hist[2] === hist[1] && hist[3] === hist[1] * 3 && hist[4] === hist[1] && hist[5] === hist[1];
                if (core && hist[0] >= hist[1] * 4 && hist[6] >= hist[1]) res += 40;
                if (core && hist[6] >= hist[1] * 4 && hist[0] >= hist[1]) res += 40; }
              color = c; rl = 1;
            }
          }
          // závěr řádku
          if (color) { hist.pop(); hist.unshift(rl); rl = 0; }
          rl += size; hist.pop(); hist.unshift(rl);
          var core2 = hist[1] > 0 && hist[2] === hist[1] && hist[3] === hist[1] * 3 && hist[4] === hist[1] && hist[5] === hist[1];
          if (core2 && hist[0] >= hist[1] * 4 && hist[6] >= hist[1]) res += 40;
          if (core2 && hist[6] >= hist[1] * 4 && hist[0] >= hist[1]) res += 40;
        }
      }
      for (var y = 0; y < size - 1; y++) for (var x = 0; x < size - 1; x++) {
        var c0 = m[y][x]; if (c0 === m[y][x + 1] && c0 === m[y + 1][x] && c0 === m[y + 1][x + 1]) res += 3;
      }
      for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) if (m[y][x]) dark++;
      var total = size * size, kk = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
      return res + Math.max(0, kk) * 10;
    }
    var best = 0, bestP = Infinity;
    for (var mk = 0; mk < 8; mk++) {
      applyMask(mk); drawFormat(mk);
      var p = penalty(); if (p < bestP) { bestP = p; best = mk; }
      applyMask(mk);                                     // zrušení masky
    }
    applyMask(best); drawFormat(best);
    return m;
  }

  function svg(text, quiet) {
    var m = build(text), q = quiet == null ? 4 : quiet, n = m.length + q * 2, d = '';
    for (var y = 0; y < m.length; y++) for (var x = 0; x < m.length; x++) if (m[y][x]) d += 'M' + (x + q) + ',' + (y + q) + 'h1v1h-1z';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" shape-rendering="crispEdges"><rect width="' + n + '" height="' + n + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }
  root.QR = { svg: svg, matrix: build };
})(typeof window !== 'undefined' ? window : globalThis);
