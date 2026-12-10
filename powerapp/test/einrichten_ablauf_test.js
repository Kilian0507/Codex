// Ablauf „LSV07Einrichten“ gegen den SharePoint-Nachbau — muss genau dasselbe anlegen wie
// „1. Einrichten“ im Browser-Skript.
//   node einrichten_ablauf_test.js
// Ablauf: Nachbau A ← Browser-Skript (Playwright), Nachbau B ← Ablauf (werkzeug/wdl_lauf.py),
// dann Zustand vergleichen (Listen, Spalten mit Typ/Pflicht/Wahlwerten/Verweisziel, Indizes,
// Rechte, Elementebene, Anhänge, Beschreibung, Versionen). Danach Ablauf ein zweites Mal: nichts doppelt.
'use strict';
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/tmp/claude-0/s/931970418413/scratchpad', __dirname] }));
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');
const WEB = '/sites/intern', OEFF = '/sites/oeffentlich', PA = 8089, PB = 8088, PC = 8085, PD = 8084;
const SKRIPT = fs.readFileSync(path.join(__dirname, '..', 'einrichten', 'lsv07-einrichten.js'), 'utf8');
const SCHEMA = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schema', 'listen.json'), 'utf8'));
const ABLAUF = path.join(__dirname, '..', 'ablaeufe', 'definitionen', 'LSV07Einrichten.json');
const LAEUFER = path.join(__dirname, '..', 'werkzeug', 'wdl_lauf.py');
let ok = 0; const fehl = [];
const zus = (b, t) => { if (b) { ok++; console.log('✓ ' + t); } else { fehl.push(t); console.log('✗ ' + t); } };
const zustand = async port => (await fetch(`http://127.0.0.1:${port}/_mock/state`)).json();

/* Vergleichbare Form: Listen-IDs durch Listen-URL ersetzen, Einträge weg. */
function normal(st) {
  const urlVonId = Object.fromEntries(Object.entries(st.listen).map(([u, l]) => [l.Id, u]));
  const aus = { gruppen: st.gruppen.map(g => g.Title + '#' + g.Id).sort(), listen: {} };
  for (const [u, l] of Object.entries(st.listen)) {
    const felder = {};
    for (const [n, f] of Object.entries(l.felder)) felder[n] = { ...f, LookupList: f.LookupList ? urlVonId[f.LookupList] : undefined };
    aus.listen[u] = { Title: l.Title, BaseTemplate: l.BaseTemplate, Description: l.Description, EnableVersioning: l.EnableVersioning, MajorVersionLimit: l.MajorVersionLimit,
      EnableAttachments: l.EnableAttachments, ReadSecurity: l.ReadSecurity, WriteSecurity: l.WriteSecurity, vererbt: l.vererbt,
      rollen: [...l.rollen].sort((a, b) => a.p - b.p || a.r - b.r), felder };
  }
  return aus;
}
function unterschiede(a, b, pfad = '', aus = []) {
  if (aus.length > 8) return aus;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') { if (JSON.stringify(a) !== JSON.stringify(b)) aus.push(`${pfad}: Skript ${JSON.stringify(a)} ≠ Ablauf ${JSON.stringify(b)}`); return aus; }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) unterschiede(a[k], b[k], pfad + '/' + k, aus);
  return aus;
}
const ablauf = port => spawnSync('python3', [LAEUFER, ABLAUF, '--site', `http://127.0.0.1:${port}${WEB}`, '--var', `oeffentlich=http://127.0.0.1:${PC}${OEFF}`], { encoding: 'utf8', maxBuffer: 1 << 26 });

(async () => {
  const srvA = spawn('node', [path.join(__dirname, 'sp-nachbau.js'), PA], { stdio: 'ignore' });
  const srvB = spawn('node', [path.join(__dirname, 'sp-nachbau.js'), PB], { stdio: 'ignore' });
  const srvC = spawn('node', [path.join(__dirname, 'sp-nachbau.js'), PC, OEFF], { stdio: 'ignore' });
  const srvD = spawn('node', [path.join(__dirname, 'sp-nachbau.js'), PD, OEFF], { stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 700));
  let b;
  try {
    // A: Browser-Skript
    b = await chromium.launch(); const p = await b.newPage();
    await p.goto(`http://127.0.0.1:${PA}${WEB}/`);
    await p.evaluate(u => { window._spPageContextInfo = { webAbsoluteUrl: u }; }, `http://127.0.0.1:${PA}${WEB}`);
    await p.evaluate(SKRIPT);
    await p.click('#lsv07-einrichten [data-a="einrichten"]');
    const t0 = Date.now(); let log = '';
    while (Date.now() - t0 < 180000) { log = await p.locator('#lsv07-einrichten [data-a="log"]').innerText(); if (/Fertig: \d+ Listen|Abgebrochen/.test(log)) break; await p.waitForTimeout(300); }
    zus(/Fertig: \d+ Listen/.test(log), 'Vergleichsbasis: Browser-Skript hat eingerichtet');

    // B: Ablauf
    let r = ablauf(PB);
    zus(r.status === 0 && /LAUF Succeeded/.test(r.stdout), 'Ablauf läuft ohne Fehler durch' + (r.status ? ': ' + (r.stdout + r.stderr).split('\n').filter(z => /FEHLER|Error|LAUF/.test(z)).slice(0, 4).join(' | ') : ''));
    zus(new RegExp('Fertig: ' + SCHEMA.listen.length + ' Listen').test(r.stdout), 'Ablauf meldet ' + SCHEMA.listen.length + ' Listen');

    const A = normal(await zustand(PA)), B = normal(await zustand(PB));
    zus(Object.keys(B.listen).length === SCHEMA.listen.length, `Ablauf: ${Object.keys(B.listen).length} von ${SCHEMA.listen.length} Listen`);
    const u = unterschiede(A, B);
    zus(!u.length, 'Ablauf legt genau dasselbe an wie das Skript (Spalten, Verweise, Indizes, Rechte, Einstellungen)' + (u.length ? ':\n   ' + u.join('\n   ') : ''));

    const roh = await zustand(PB);
    const tr = roh.gruppen.find(g => g.Title === 'LSV07 Trainer').Id;
    zus(!roh.listen[WEB + '/Lists/Kontakte'].rollen.some(x => x.p === tr), 'Vertraulich (Kontakte): Trainer ohne Zugriff');
    zus(roh.listen[WEB + '/Lists/Tickets'].ReadSecurity === 2 && roh.listen[WEB + '/Lists/Tickets'].EnableAttachments === true, 'Tickets: nur eigene, Anhänge an');

    // Öffentliche Site: Ablauf (C) wie Knopf „Öffentliche Site“ im Skript (D)
    const p2 = await b.newPage();
    await p2.goto(`http://127.0.0.1:${PD}${OEFF}/`);
    await p2.evaluate(u => { window._spPageContextInfo = { webAbsoluteUrl: u }; }, `http://127.0.0.1:${PD}${OEFF}`);
    await p2.evaluate(SKRIPT);
    await p2.click('#lsv07-einrichten [data-a="oeffentlich"]');
    for (let i = 0; i < 200; i++) { if (/Fertig: Liste|Abgebrochen/.test(await p2.locator('#lsv07-einrichten [data-a="log"]').innerText())) break; await p2.waitForTimeout(250); }
    const C = normal(await zustand(PC)), D = normal(await zustand(PD));
    const uo = unterschiede(D.listen, C.listen);
    zus(Object.keys(C.listen).length === 1 && !uo.length, 'Öffentliche Site: genau die Liste „Wettkaempfe“ wie beim Skript' + (uo.length ? ':\n   ' + uo.join('\n   ') : ''));
    zus(!Object.keys(C.listen[OEFF + '/Lists/Wettkaempfe'].felder).some(f => /Person|Konto|Mail|Telefon/i.test(f)), 'Öffentliche Liste ohne Personen-Spalten');

    // Zweiter Lauf: nichts doppelt, kein Fehler
    r = ablauf(PB);
    const B2 = normal(await zustand(PB)), C2 = normal(await zustand(PC));
    zus(r.status === 0 && !unterschiede(B, B2).length && !unterschiede(C, C2).length, 'Zweiter Lauf: kein Fehler, nichts doppelt, nichts verändert (beide Sites)');

    // Früherer Fehler „Trainer auf vertraulicher Liste“ wird beim nächsten Lauf behoben
    const kurl = `http://127.0.0.1:${PB}${WEB}/_api/web/GetList(@u)/roleassignments/addroleassignment(principalid=${tr},roledefid=1073741827)?@u='${WEB}/Lists/Kontakte'`;
    await fetch(kurl, { method: 'POST', headers: { 'X-RequestDigest': 'digest-123' } });
    r = ablauf(PB);
    const nach = await zustand(PB);
    zus(r.status === 0 && !nach.listen[WEB + '/Lists/Kontakte'].rollen.some(x => x.p === tr), 'Trainer-Zugriff auf vertraulicher Liste wird entfernt');
  } catch (e) { zus(false, 'Abbruch: ' + e.message); }
  finally { if (b) await b.close(); srvA.kill(); srvB.kill(); srvC.kill(); srvD.kill(); }
  console.log(`\n${ok} bestanden, ${fehl.length} fehlgeschlagen`);
  process.exit(fehl.length ? 1 : 0);
})();
