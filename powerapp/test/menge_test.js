// Mengentest: 12.000+ Einträge, Bündelung, Lesen über 5.000 hinaus, Fortsetzen nach Abbruch.
'use strict';
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/tmp/claude-0/s/931970418413/scratchpad', __dirname] }));
const { spawn } = require('child_process');
const crypto = require('crypto'), fs = require('fs'), path = require('path'), os = require('os');
const PORT = 8096, BASIS = `http://127.0.0.1:${PORT}`, WEB = '/sites/intern';
const SKRIPT = fs.readFileSync(path.join(__dirname, '..', 'einrichten', 'lsv07-einrichten.js'), 'utf8');
let ok = 0; const fehl = []; const zus = (b, t) => { if (b) { ok++; console.log('✓ ' + t); } else { fehl.push(t); console.log('✗ ' + t); } };

// Export-Datei wie das Plugin: ZIP ohne Kompression, AES-256-GCM, PBKDF2-SHA256
function zip(eintraege) {
  const teile = [], verz = []; let off = 0;
  for (const [name, inhalt] of Object.entries(eintraege)) {
    const n = Buffer.from(name), d = Buffer.isBuffer(inhalt) ? inhalt : Buffer.from(inhalt);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(d.length, 18); lh.writeUInt32LE(d.length, 22); lh.writeUInt16LE(n.length, 26);
    teile.push(lh, n, d);
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt32LE(d.length, 20); cd.writeUInt32LE(d.length, 24); cd.writeUInt16LE(n.length, 28); cd.writeUInt32LE(off, 42);
    verz.push(cd, n); off += 30 + n.length + d.length;
  }
  const v = Buffer.concat(verz), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(eintraege).length, 8); e.writeUInt16LE(Object.keys(eintraege).length, 10); e.writeUInt32LE(v.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...teile, v, e]);
}
function verschluesseln(klar, pw) {
  const salz = crypto.randomBytes(16), iv = crypto.randomBytes(12), key = crypto.pbkdf2Sync(pw, salz, 310000, 32, 'sha256');
  const c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from('LSV07EXP1'));
  return Buffer.concat([Buffer.from('LSV07EXP1'), salz, iv, c.update(klar), c.final(), c.getAuthTag()]);
}
const N_PERS = 300, N_ANW = 600, PRO = 21;
const daten = { Saisons: [{ alt: 'saison:1', f: { Title: 'S', Start: '2026-08-31', Aktiv: true } }], Gruppen: [{ alt: 'g:s:1', f: { Title: 'Leistung', Sparte: 'Schwimmen' } }], Personen: [], Anwesenheit: [], AnwesenheitEintrag: [] };
for (let i = 1; i <= N_PERS; i++) daten.Personen.push({ alt: 'mv:' + i, f: { Title: 'P' + i, Vorname: 'V' + i, Nachname: 'N' + i, Aktiv: true } });
for (let a = 1; a <= N_ANW; a++) {
  daten.Anwesenheit.push({ alt: 'anw:s:' + a, f: { Datum: '2026-01-01' }, r: { Gruppe: 'Gruppen|g:s:1' } });
  for (let k = 0; k < PRO; k++) daten.AnwesenheitEintrag.push({ alt: `anwe:s:${a}:${k}`, f: { Rolle: 'Sportler', Status: 'anwesend' }, r: { Anwesenheit: 'Anwesenheit|anw:s:' + a, Person: 'Personen|mv:' + (((a * 7 + k) % N_PERS) + 1) } });
}
const man = { version: 1, erstellt: new Date().toISOString(), quelle: 'test', konten: [], listen: Object.keys(daten).map(n => ({ name: n, anzahl: daten[n].length })), bericht: [] };
const eintr = { 'manifest.json': JSON.stringify(man) }; for (const n of Object.keys(daten)) eintr['daten/' + n + '.json'] = JSON.stringify(daten[n]);
const DATEI = path.join(os.tmpdir(), 'menge.lsv07exp'); fs.writeFileSync(DATEI, verschluesseln(zip(eintr), 'menge-passwort-1'));
const SOLL = N_ANW * PRO;

(async () => {
  const srv = spawn('node', [path.join(__dirname, 'sp-nachbau.js'), PORT], { stdio: 'inherit' });
  await new Promise(r => setTimeout(r, 600));
  const b = await chromium.launch(); const p = await b.newPage();
  const log = () => p.locator('#lsv07-einrichten [data-a="log"]').innerText();
  let bisher = 0; const warte = async (re, ms) => { const t0 = Date.now(); let t = ''; while (Date.now() - t0 < ms) { t = (await log()).slice(bisher); if (re.test(t) || /Abgebrochen:/.test(t)) break; await p.waitForTimeout(500); } bisher += t.length; return t; };
  const zahl = async () => { const st = await (await fetch(BASIS + '/_mock/state')).json(); return { n: st.listen[WEB + '/Lists/AnwesenheitEintrag'].items.length, batches: st.batches, st }; };
  try {
    await p.goto(BASIS + WEB + '/'); await p.evaluate(u => { window._spPageContextInfo = { webAbsoluteUrl: u }; }, BASIS + WEB); await p.evaluate(SKRIPT);
    await p.click('#lsv07-einrichten [data-a="einrichten"]'); await warte(/Fertig: \d+ Listen/, 120000);
    await p.click('#lsv07-einrichten [data-a="importwahl"]'); await p.setInputFiles('#lsv07-einrichten [data-a="datei"]', DATEI);
    await p.fill('#lsv07-einrichten [data-a="pw"]', 'menge-passwort-1'); await p.click('#lsv07-einrichten [data-a="oeffnen"]'); await warte(/Geöffnet/, 60000);
    await p.click('#lsv07-einrichten [data-a="pruefen"]'); await warte(/Konten:/, 30000); await p.waitForTimeout(300);
    const t0 = Date.now();
    await p.click('#lsv07-einrichten [data-a="start"]');
    // nach ~5.500 Einträgen abbrechen (Seite neu laden = Browser zu)
    while ((await zahl()).n < 5500) await p.waitForTimeout(300);
    await p.reload();
    const mitte = (await zahl()).n;
    zus(mitte >= 5500 && mitte < SOLL, `Abbruch mitten im Import (${mitte} von ${SOLL})`);
    await p.evaluate(u => { window._spPageContextInfo = { webAbsoluteUrl: u }; }, BASIS + WEB); await p.evaluate(SKRIPT); bisher = 0;
    await p.click('#lsv07-einrichten [data-a="importwahl"]'); await p.setInputFiles('#lsv07-einrichten [data-a="datei"]', DATEI);
    await p.fill('#lsv07-einrichten [data-a="pw"]', 'menge-passwort-1'); await p.click('#lsv07-einrichten [data-a="oeffnen"]'); await warte(/Geöffnet/, 60000);
    await p.click('#lsv07-einrichten [data-a="pruefen"]'); await warte(/Konten:/, 30000); await p.waitForTimeout(300);
    await p.click('#lsv07-einrichten [data-a="start"]');
    const t = await warte(/Import vollständig|Import mit/, 900000);
    const { n, batches, st } = await zahl();
    zus(/Import vollständig/.test(t), 'Fortgesetzter Import vollständig');
    zus(n === SOLL, `Genau ${SOLL} Einträge — nichts doppelt, nichts fehlt (${n})`);
    zus(/schon da, übersprungen/.test(t) && /AnwesenheitEintrag|Anwesenheit – Einträge: \d+ schon da/.test(t), 'Fortsetzen erkennt Eingespieltes über mehrere 5.000er-Seiten');
    const pers = Object.fromEntries(st.listen[WEB + '/Lists/Personen'].items.map(i => [i.Id, i.AltID]));
    const anw = Object.fromEntries(st.listen[WEB + '/Lists/Anwesenheit'].items.map(i => [i.Id, i.AltID]));
    const stich = st.listen[WEB + '/Lists/AnwesenheitEintrag'].items.filter((_, i) => i % 997 === 0);
    zus(stich.every(it => { const [, , a, k] = it.AltID.split(':'); return anw[it.AnwesenheitId] === 'anw:s:' + a && pers[it.PersonId] === 'mv:' + (((a * 7 + +k) % N_PERS) + 1); }), `Stichprobe (${stich.length}): jede Verknüpfung zeigt auf den richtigen Eintrag`);
    zus(batches < (SOLL + N_PERS + N_ANW) / 30, `Gebündelt: ${batches} Sammelanfragen für ${SOLL + N_PERS + N_ANW} Einträge`);
    console.log(`  Dauer gegen den Nachbau: ${Math.round((Date.now() - t0) / 1000)} s`);
  } catch (e) { zus(false, 'Abbruch: ' + e.message); }
  finally { await b.close(); srv.kill(); console.log(`\n${ok} bestanden, ${fehl.length} fehlgeschlagen`); fehl.forEach(f => console.log('✗ ' + f)); process.exitCode = fehl.length ? 1 : 0; }
})();
