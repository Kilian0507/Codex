// „Öffentliche Site einrichten“ gegen den SharePoint-Nachbau: Liste ohne Personendaten, idempotent.
'use strict';
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/tmp/claude-0/s/931970418413/scratchpad', __dirname] }));
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const PORT = 8095, BASIS = `http://127.0.0.1:${PORT}`, WEB = '/sites/oeffentlich';
const SKRIPT = fs.readFileSync(path.join(__dirname, '..', 'einrichten', 'lsv07-einrichten.js'), 'utf8');
let ok = 0; const fehl = [];
const zus = (b, t) => { if (b) { ok++; console.log('✓ ' + t); } else { fehl.push(t); console.log('✗ ' + t); } };
(async () => {
  const srv = spawn('node', [path.join(__dirname, 'sp-nachbau.js'), PORT, WEB], { stdio: 'inherit' });
  await new Promise(r => setTimeout(r, 600));
  const b = await chromium.launch(); const p = await b.newPage(); const js = [];
  p.on('pageerror', e => js.push(e.message));
  try {
    await p.goto(BASIS + WEB + '/');
    await p.evaluate(u => { window._spPageContextInfo = { webAbsoluteUrl: u }; }, BASIS + WEB);
    await p.evaluate(SKRIPT);
    const lauf = async () => { await p.click('#lsv07-einrichten [data-a="oeffentlich"]'); for (let i = 0; i < 200; i++) { const t = await p.locator('#lsv07-einrichten [data-a="log"]').innerText(); if (/Fertig: Liste|Abgebrochen/.test(t.split('\n').slice(-1)[0])) return t; await p.waitForTimeout(100); } return ''; };
    let t = await lauf();
    const st = await (await fetch(BASIS + '/_mock/state')).json();
    const l = st.listen[WEB + '/Lists/Wettkaempfe'];
    zus(/Fertig: Liste/.test(t) && !!l, 'Liste „Wettkaempfe“ angelegt');
    const soll = ['QuelleID', 'Ort', 'Von', 'Bis', 'Meldeschluss', 'Mannschaften', 'Links', 'Dokumente'];
    zus(l && soll.every(s => l.felder[s]), 'Alle Spalten da');
    zus(l && l.felder.QuelleID.Indexed, 'QuelleID indiziert');
    zus(l && !Object.keys(l.felder).some(f => /Person|Konto|Name/i.test(f) && !['Title'].includes(f)), 'Keine Personen-Spalten');
    t = await lauf();
    const st2 = await (await fetch(BASIS + '/_mock/state')).json();
    zus(/Fertig: Liste/.test(t) && Object.keys(st2.listen).length === Object.keys(st.listen).length, 'Zweiter Lauf: nichts doppelt');
    zus(!js.length, 'Keine Skriptfehler' + (js.length ? ': ' + js[0] : ''));
  } catch (e) { zus(false, 'Abbruch: ' + e.message); }
  await b.close(); srv.kill();
  console.log(`\n${ok} bestanden, ${fehl.length} fehlgeschlagen`); process.exit(fehl.length ? 1 : 0);
})();
