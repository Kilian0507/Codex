'use strict';
/**
 * Girocode (EPC069-12) und QR-Code — selbst gerechnet, ohne Fremdbibliothek.
 *
 * Übertragung von LSV07A_QR (lsv07-abrechnung/includes/class-qr.php), Bit
 * für Bit gleich (das prüft test/qr.test.js gegen die PHP-Fassung).
 * Byte-Modus, Fehlerkorrektur M, Versionen 1–13: Das reicht für die 331
 * Byte, die ein Girocode höchstens hat.
 */

const BLOECKE = {
  1: [10, [[1, 16]]], 2: [16, [[1, 28]]], 3: [26, [[1, 44]]], 4: [18, [[2, 32]]],
  5: [24, [[2, 43]]], 6: [16, [[4, 27]]], 7: [18, [[4, 31]]], 8: [22, [[2, 38], [2, 39]]],
  9: [22, [[3, 36], [2, 37]]], 10: [26, [[4, 43], [1, 44]]], 11: [30, [[1, 50], [4, 51]]],
  12: [22, [[6, 36], [2, 37]]], 13: [22, [[8, 37], [1, 38]]],
};
const AUSRICHTUNG = {
  1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38],
  8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50], 11: [6, 30, 54], 12: [6, 32, 58], 13: [6, 34, 62],
};
const IBAN_LAENGE = {
  AD: 24, AT: 20, BE: 16, BG: 22, CH: 21, CY: 28, CZ: 24, DE: 22, DK: 18, EE: 20, ES: 24, FI: 18,
  FR: 27, GB: 22, GI: 23, GR: 27, HR: 21, HU: 28, IE: 22, IS: 26, IT: 27, LI: 21, LT: 20, LU: 20,
  LV: 21, MC: 27, MT: 31, NL: 18, NO: 15, PL: 28, PT: 25, RO: 24, SE: 24, SI: 19, SK: 24, SM: 27, VA: 22,
};

// ── IBAN ────────────────────────────────────────────────────────────────
/** IBAN prüfen (Länge je Land, Prüfziffer Modulo 97-10). '' wenn ungültig. */
function iban(roh) {
  const i = String(roh || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (i.length < 15 || i.length > 34) return '';
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]+$/.test(i)) return '';
  const laenge = IBAN_LAENGE[i.slice(0, 2)] || 0;
  if (laenge && i.length !== laenge) return '';
  const um = i.slice(4) + i.slice(0, 4);
  let rest = 0;
  for (const c of um) {
    const wert = /[0-9]/.test(c) ? c : String(c.charCodeAt(0) - 55);
    for (const z of wert) rest = (rest * 10 + Number(z)) % 97;
  }
  return rest === 1 ? i : '';
}
/** IBAN in Vierergruppen. */
function ibanLesbar(i) { return String(i || '').replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim(); }

function text(s, max) {
  s = String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return Array.from(s).slice(0, max).join('');
}

/** Nutzinhalt des Girocodes. → { text } oder { fehler }. */
function epc(f) {
  const name = text(f.name, 70);
  const ib = iban(f.iban);
  const bic = String(f.bic || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const betrag = Math.round(Number(f.betrag || 0) * 100) / 100;
  const zweck = text(f.zweck, 140);
  if (name === '') return { fehler: 'Ohne Empfänger kein QR-Code.' };
  if (ib === '') return { fehler: 'Die IBAN ist nicht gültig.' };
  if (!(betrag >= 0.01)) return { fehler: 'Ohne Betrag kein QR-Code.' };
  if (betrag > 999999999.99) return { fehler: 'Der Betrag ist zu groß für einen Girocode.' };
  if (bic !== '' && !/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(bic)) return { fehler: 'Die BIC ist nicht gültig. Sie darf auch leer bleiben.' };
  const z = ['BCD', '002', '1', 'SCT', bic, name, ib, 'EUR' + betrag.toFixed(2), '', '', zweck, ''];
  while (z.length && z[z.length - 1] === '') z.pop();
  const t = z.join('\n');
  if (Buffer.byteLength(t, 'utf8') > 331) return { fehler: 'Empfänger und Verwendungszweck sind zusammen zu lang für einen Girocode. Kürze den Verwendungszweck.' };
  return { text: t };
}

/**
 * Girocode lesen (z. B. von einer Rechnung abfotografiert).
 * @param {string|number[]|Uint8Array} roh  Text oder die rohen Bytes aus dem QR-Code
 * → { empfaenger, iban, bic, betrag|null, zweck } oder { fehler }.
 * Nur Überweisungen in Euro (SCT/INST); alles wird streng geprüft.
 */
function epcLesen(roh) {
  let t;
  if (typeof roh === 'string') t = roh;
  else {
    const b = Buffer.from(Array.from(roh || []).slice(0, 400).map((x) => Number(x) & 255));
    const zs = b.toString('latin1').split(/\r?\n/)[2];
    t = zs === '1' || zs === undefined ? b.toString('utf8') : b.toString('latin1');
  }
  if (t.length > 400) return { fehler: 'Das ist kein Girocode (zu lang).' };
  const z = t.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (z[0] !== 'BCD' || !['001', '002'].includes(z[1]) || !/^[1-8]$/.test(z[2] || '') || !['SCT', 'INST'].includes(z[3])) {
    return { fehler: 'Der QR-Code ist kein Girocode (Überweisungs-QR-Code).' };
  }
  const bic = String(z[4] || '').trim().toUpperCase();
  const name = text(z[5], 70);
  const ib = iban(z[6]);
  const betragRoh = String(z[7] || '').trim();
  let betrag = null;
  if (betragRoh) {
    const m = /^EUR(\d{1,9}(\.\d{1,2})?)$/.exec(betragRoh);
    if (!m) return { fehler: 'Der Girocode enthält keinen Euro-Betrag.' };
    betrag = Math.round(Number(m[1]) * 100) / 100;
    if (!(betrag >= 0.01)) betrag = null;
  }
  const referenz = text(z[9], 35), zweck = text(z[10], 140);
  if (!name) return { fehler: 'Im Girocode fehlt der Empfänger.' };
  if (!ib) return { fehler: 'Die IBAN im Girocode ist ungültig.' };
  if (bic && !/^[A-Z0-9]{8}([A-Z0-9]{3})?$/.test(bic)) return { fehler: 'Die BIC im Girocode ist ungültig.' };
  return { empfaenger: name, iban: ib, bic, betrag, zweck: zweck || referenz };
}

// ── Kodierer ────────────────────────────────────────────────────────────
let EXP = null, LOG = null;
function gfInit() {
  if (EXP) return;
  EXP = new Array(512).fill(0); LOG = new Array(256).fill(0);
  let x = 1;
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11D; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
function gfMul(a, b) { return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]; }
function generator(n) {
  gfInit();
  let g = [1];
  for (let i = 0; i < n; i++) {
    const neu = new Array(g.length + 1).fill(0);
    g.forEach((w, k) => { neu[k] ^= w; neu[k + 1] ^= gfMul(w, EXP[i]); });
    g = neu;
  }
  return g;
}
function rs(daten, n) {
  const g = generator(n);
  const rest = daten.concat(new Array(n).fill(0));
  for (let i = 0; i < daten.length; i++) {
    const f = rest[i]; if (f === 0) continue;
    g.forEach((w, k) => { rest[i + k] ^= gfMul(w, f); });
  }
  return rest.slice(daten.length);
}
function datenWoerter(v) { return BLOECKE[v][1].reduce((s, g) => s + g[0] * g[1], 0); }
function versionFuer(bytes) {
  for (let v = 1; v <= 13; v++) {
    const kopf = 4 + (v <= 9 ? 8 : 16);
    if (bytes * 8 + kopf <= datenWoerter(v) * 8) return v;
  }
  return 0;
}
function bitstrom(buf, v) {
  const daten = datenWoerter(v);
  let bits = '0100' + buf.length.toString(2).padStart(v <= 9 ? 8 : 16, '0');
  for (const b of buf) bits += b.toString(2).padStart(8, '0');
  if (bits.length > daten * 8) return null;
  bits += '0'.repeat(Math.min(4, daten * 8 - bits.length));
  if (bits.length % 8) bits += '0'.repeat(8 - bits.length % 8);
  const fuell = ['11101100', '00010001']; let k = 0;
  while (bits.length < daten * 8) { bits += fuell[k % 2]; k++; }
  const w = [];
  for (let i = 0; i < bits.length; i += 8) w.push(parseInt(bits.slice(i, i + 8), 2));
  return w;
}
function verweben(w, v) {
  const [ec, gruppen] = BLOECKE[v];
  const db = [], eb = []; let pos = 0;
  for (const g of gruppen) for (let b = 0; b < g[0]; b++) { const bl = w.slice(pos, pos + g[1]); pos += g[1]; db.push(bl); eb.push(rs(bl, ec)); }
  const aus = []; const max = Math.max(...db.map((b) => b.length));
  for (let i = 0; i < max; i++) for (const b of db) if (i < b.length) aus.push(b[i]);
  for (let i = 0; i < ec; i++) for (const b of eb) if (i < b.length) aus.push(b[i]);
  return aus;
}
function maskiert(m, x, y) {
  switch (m) {
    case 0: return (y + x) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (y + x) % 3 === 0;
    case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
    case 5: return ((y * x) % 2 + (y * x) % 3) === 0;
    case 6: return (((y * x) % 2 + (y * x) % 3) % 2) === 0;
    case 7: return (((y + x) % 2 + (y * x) % 3) % 2) === 0;
  }
  return false;
}
function formatPlaetze(n) {
  const pl = [];
  for (let i = 0; i <= 5; i++) pl.push([8, i]);
  pl.push([8, 7], [8, 8], [7, 8]);
  for (let i = 9; i <= 14; i++) pl.push([14 - i, 8]);
  for (let i = 0; i <= 7; i++) pl.push([n - 1 - i, 8]);
  for (let i = 8; i <= 14; i++) pl.push([8, n - 15 + i]);
  return pl;
}
function formatEintragen(m, n, maske) {
  const wert = (0 << 3) | maske;
  let rest = wert << 10;
  for (let i = 14; i >= 10; i--) if ((rest >> i) & 1) rest ^= 0x537 << (i - 10);
  const bits = ((wert << 10) | rest) ^ 0x5412;
  const erste = [], zweite = [];
  for (let i = 0; i <= 5; i++) erste.push([8, i]);
  erste.push([8, 7], [8, 8], [7, 8]);
  for (let i = 9; i <= 14; i++) erste.push([14 - i, 8]);
  for (let i = 0; i <= 7; i++) zweite.push([n - 1 - i, 8]);
  for (let i = 8; i <= 14; i++) zweite.push([8, n - 15 + i]);
  for (let i = 0; i < 15; i++) { const b = (bits >> i) & 1; m[erste[i][1]][erste[i][0]] = b; m[zweite[i][1]][zweite[i][0]] = b; }
}
function versionPlaetze(n) {
  const pl = [];
  for (let i = 0; i < 18; i++) { const a = Math.floor(i / 3), b = i % 3; pl.push([a, n - 11 + b], [n - 11 + b, a]); }
  return pl;
}
function versionEintragen(m, n, v) {
  let rest = v << 12;
  for (let i = 17; i >= 12; i--) if ((rest >> i) & 1) rest ^= 0x1F25 << (i - 12);
  const bits = (v << 12) | rest;
  for (let i = 0; i < 18; i++) { const b = (bits >> i) & 1, a = Math.floor(i / 3), c = i % 3; m[n - 11 + c][a] = b; m[a][n - 11 + c] = b; }
}
function setzen(w, v, n, maske) {
  const m = Array.from({ length: n }, () => new Array(n).fill(null));
  const fix = Array.from({ length: n }, () => new Array(n).fill(false));
  const s = (x, y, wert, f) => { if (x < 0 || y < 0 || x >= n || y >= n) return; m[y][x] = wert ? 1 : 0; fix[y][x] = f; };
  for (const [ex, ey] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
    for (let dy = -1; dy <= 7; dy++) for (let dx = -1; dx <= 7; dx++) {
      const x = ex + dx, y = ey + dy;
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      const rand = dx === -1 || dx === 7 || dy === -1 || dy === 7;
      const an = !rand && (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
      s(x, y, an, true);
    }
  }
  for (let i = 8; i < n - 8; i++) { s(i, 6, i % 2 === 0, true); s(6, i, i % 2 === 0, true); }
  const p = AUSRICHTUNG[v];
  for (const cy of p) for (const cx of p) {
    if ((cx === 6 && cy === 6) || (cx === 6 && cy === n - 7) || (cx === n - 7 && cy === 6)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) s(cx + dx, cy + dy, Math.abs(dx) === 2 || Math.abs(dy) === 2 || (dx === 0 && dy === 0), true);
  }
  s(8, n - 8, true, true);
  for (const [x, y] of formatPlaetze(n)) fix[y][x] = true;
  if (v >= 7) for (const [x, y] of versionPlaetze(n)) fix[y][x] = true;
  let bit = 0; const gesamt = w.length * 8; let x = n - 1;
  while (x > 0) {
    if (x === 6) x--;
    for (let k = 0; k < n; k++) {
      const auf = Math.floor((n - 1 - x) / 2) % 2 === 0;
      const y = auf ? n - 1 - k : k;
      for (const sx of [x, x - 1]) {
        if (fix[y][sx]) continue;
        let wert = 0;
        if (bit < gesamt) wert = (w[Math.floor(bit / 8)] >> (7 - (bit % 8))) & 1;
        bit++;
        if (maskiert(maske, sx, y)) wert ^= 1;
        m[y][sx] = wert;
      }
    }
    x -= 2;
  }
  formatEintragen(m, n, maske);
  if (v >= 7) versionEintragen(m, n, v);
  for (let y = 0; y < n; y++) for (let x2 = 0; x2 < n; x2++) if (m[y][x2] === null) m[y][x2] = 0;
  return m;
}
function strafe(m, n) {
  let s = 0;
  for (let i = 0; i < n; i++) {
    for (const reihe of [true, false]) {
      let lauf = 1;
      for (let k = 1; k < n; k++) {
        const a = reihe ? m[i][k - 1] : m[k - 1][i], b = reihe ? m[i][k] : m[k][i];
        if (a === b) { lauf++; continue; }
        if (lauf >= 5) s += 3 + (lauf - 5);
        lauf = 1;
      }
      if (lauf >= 5) s += 3 + (lauf - 5);
    }
  }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
    const v = m[y][x];
    if (v === m[y][x + 1] && v === m[y + 1][x] && v === m[y + 1][x + 1]) s += 3;
  }
  const m1 = '10111010000', m2 = '00001011101';
  for (let y = 0; y < n; y++) for (let x = 0; x <= n - 11; x++) { const r = m[y].slice(x, x + 11).join(''); if (r === m1 || r === m2) s += 40; }
  for (let x = 0; x < n; x++) for (let y = 0; y <= n - 11; y++) { let c = ''; for (let k = 0; k < 11; k++) c += m[y + k][x]; if (c === m1 || c === m2) s += 40; }
  let dunkel = 0; for (const r of m) for (const v of r) dunkel += v;
  const anteil = Math.floor(dunkel * 100 / (n * n));
  s += 10 * Math.min(Math.abs(anteil - 50), Math.abs(100 - anteil - 50)) / 5;
  return Math.trunc(s);
}
/** Text → { groesse, module, version } oder null. */
function matrix(t) {
  const buf = Buffer.from(String(t), 'utf8');
  if (!buf.length) return null;
  const v = versionFuer(buf.length); if (!v) return null;
  const bits = bitstrom(buf, v); if (!bits) return null;
  const w = verweben(bits, v); const n = 17 + 4 * v;
  let beste = null, bs = Infinity;
  for (let mk = 0; mk < 8; mk++) { const m = setzen(w, v, n, mk); const st = strafe(m, n); if (st < bs) { bs = st; beste = m; } }
  return { groesse: n, module: beste, version: v };
}
/** Als SVG (ein Pfad), mit Ruhezone. */
function svg(t, kante = 280, rand = 4) {
  const q = matrix(t); if (!q) return '';
  const n = q.groesse, ganz = n + 2 * rand; let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.module[y][x]) d += 'M' + (x + rand) + ' ' + (y + rand) + 'h1v1h-1z';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + kante + '" height="' + kante + '" viewBox="0 0 ' + ganz + ' ' + ganz
    + '" shape-rendering="crispEdges" role="img" aria-label="QR-Code für die Überweisung"><rect width="' + ganz + '" height="' + ganz
    + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
}

module.exports = { iban, ibanLesbar, epc, epcLesen, matrix, svg, IBAN_LAENGE };
