const qr = require('../src/qr.js');
const jsQR = require('jsqr');
const { execSync } = require('child_process');
let ok = 0, f = [];
const zus = (b, t) => { if (b) { ok++; console.log('✓ ' + t); } else { f.push(t); console.log('✗ ' + t); } };
const texte = ['A', 'Hallo Welt', 'BCD\n002\n1\nSCT\n\nAnna Müller\nDE89370400440532013000\nEUR87.60\n\n\nLSV07 Abrechnung Q3 2026', 'x'.repeat(100), 'ü'.repeat(120), 'y'.repeat(331), 'z'.repeat(200)];
const php = JSON.parse(execSync('php ' + __dirname + '/qrphp.php', { input: JSON.stringify(texte) }).toString());
texte.forEach((t, i) => {
  const m = qr.matrix(t);
  zus(m && m.module.map((r) => r.join('')).join('') === php.m[i], `Matrix gleich PHP (${Buffer.byteLength(t)} Byte, V${m && m.version})`);
  // Dekodieren
  const s = 4, rand = 4, n = m.groesse + 2 * rand, W = n * s;
  const px = new Uint8ClampedArray(W * W * 4).fill(255);
  for (let y = 0; y < m.groesse; y++) for (let x = 0; x < m.groesse; x++) if (m.module[y][x])
    for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) { const o = (((y + rand) * s + a) * W + (x + rand) * s + b) * 4; px[o] = px[o + 1] = px[o + 2] = 0; }
  const d = jsQR(px, W, W);
  zus(d && Buffer.from(d.binaryData).toString('utf8') === t, 'Dekodiert zurück: ' + JSON.stringify(t.slice(0, 20)));
});
zus(qr.matrix('y'.repeat(400)) === null, 'Zu lang → null');
const ib = ['DE89370400440532013000', 'DE89 3704 0044 0532 0130 01', 'de89370400440532013000', 'AT611904300234573201', 'XX00', 'GB82WEST12345698765432'].map(qr.iban);
zus(JSON.stringify(ib) === JSON.stringify(php.iban), 'IBAN-Prüfung wie PHP: ' + JSON.stringify(ib));
zus(qr.iban('DE89370400440532013001') === '' && qr.iban('DE89370400440532013000') !== '', 'Zahlendreher erkannt');
const ep = [{ name: 'Anna Müller', iban: 'DE89370400440532013000', betrag: 87.6, zweck: 'Abr\nQ3' }, { name: '', iban: 'DE89370400440532013000', betrag: 1 }, { name: 'X', iban: 'DE89370400440532013000', betrag: 1, bic: 'COBADEFF' }, { name: 'X', iban: 'DE89370400440532013000', betrag: 1, bic: 'CO' }].map(qr.epc);
ep.forEach((e, i) => zus((e.text || e) && JSON.stringify(e.text !== undefined ? e.text : e) === JSON.stringify(php.epc[i]), 'EPC wie PHP #' + i));
zus(qr.epc({ name: 'A', iban: 'DE89370400440532013000', betrag: 0 }).fehler, 'Betrag 0 abgelehnt');
zus(qr.epc({ name: 'A', iban: 'DE89370400440532013000', betrag: 12.345 }).text.includes('EUR12.35') || qr.epc({ name: 'A', iban: 'DE89370400440532013000', betrag: 12.345 }).text.includes('EUR12.34'), 'Betrag auf Cent');
zus(qr.svg('A').startsWith('<svg') && !qr.svg('A').includes('script'), 'SVG');
console.log(`\n${ok} bestanden, ${f.length} fehlgeschlagen`); f.forEach((x) => console.log('✗ ' + x)); process.exitCode = f.length ? 1 : 0;
