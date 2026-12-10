// Ende-zu-Ende: Einrichtungs-Skript im echten Browser gegen den SharePoint-Nachbau.
//   node einrichten_test.js <export.lsv07exp> <soll.json>
'use strict';
const { chromium } = require(require.resolve('playwright', { paths: [process.cwd(), '/tmp/claude-0/s/931970418413/scratchpad', __dirname] }));
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const PORT = 8097, BASIS = `http://127.0.0.1:${PORT}`, WEB = '/sites/intern';
const SKRIPT = fs.readFileSync(path.join(__dirname, '..', 'einrichten', 'lsv07-einrichten.js'), 'utf8');
const SCHEMA = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schema', 'listen.json'), 'utf8'));
const [EXPORT, SOLLDATEI] = process.argv.slice(2);
const { ids, soll } = JSON.parse(fs.readFileSync(SOLLDATEI, 'utf8'));
let ok = 0; const fehl = [];
const zus = (b, t) => { if (b) { ok++; console.log('✓ ' + t); } else { fehl.push(t); console.log('✗ ' + t); } };
const zustand = async () => (await fetch(BASIS + '/_mock/state')).json();
const L = (st, name) => { const l = SCHEMA.listen.find(x => x.name === name); return st.listen[WEB + (l.bibliothek ? '/' : '/Lists/') + name]; };
const nachAlt = (st, liste, alt) => L(st, liste).items.find(i => i.AltID === alt);

(async () => {
  const srv = spawn('node', [path.join(__dirname, 'sp-nachbau.js'), PORT], { stdio: 'inherit' });
  await new Promise(r => setTimeout(r, 600));
  const b = await chromium.launch(); const p = await b.newPage(); const fehlerJs = [];
  p.on('pageerror', e => fehlerJs.push(e.message));
  const logText = () => p.locator('#lsv07-einrichten [data-a="log"]').innerText();
  let bisher = 0;   // nur neue Protokollzeilen zählen
  const warte = async (re, ms = 120000) => { const t0 = Date.now(); let t = ''; while (Date.now() - t0 < ms) { t = (await logText()).slice(bisher); if (re.test(t) || /Abgebrochen:/.test(t)) break; await p.waitForTimeout(250); } bisher += t.length; return t; };
  try {
    await p.goto(BASIS + WEB + '/');
    await p.evaluate(u => { window._spPageContextInfo = { webAbsoluteUrl: u }; }, BASIS + WEB);
    await p.evaluate(SKRIPT);
    zus(await p.locator('#lsv07-einrichten').isVisible(), 'Fenster erscheint nach dem Einfügen');

    console.log('— Einrichten —');
    await p.click('#lsv07-einrichten [data-a="einrichten"]');
    let t = await warte(/Fertig: \d+ Listen/);
    zus(new RegExp('Fertig: ' + SCHEMA.listen.length + ' Listen eingerichtet').test(t), 'Einrichten abgeschlossen' + (/Abgebrochen/.test(t) ? ': ' + t.split('\n').filter(z => /Abgebrochen/.test(z)).join() : ''));
    let st = await zustand();
    zus(st.gruppen.some(g => g.Title === 'LSV07 Vorstand') && st.gruppen.some(g => g.Title === 'LSV07 Trainer'), 'Gruppen Vorstand und Trainer angelegt');
    const fehlendeSpalten = [], falscheRechte = [], indexFehlt = [];
    const vorstand = st.gruppen.find(g => g.Title === 'LSV07 Vorstand').Id, trainer = st.gruppen.find(g => g.Title === 'LSV07 Trainer').Id;
    for (const l of SCHEMA.listen) {
      const m = L(st, l.name);
      if (!m) { fehlendeSpalten.push(l.name + ' fehlt'); continue; }
      for (const s of l.spalten) if (!m.felder[s.intern]) fehlendeSpalten.push(l.name + '.' + s.intern);
      for (const i of l.indizes) if (!m.felder[i] || !m.felder[i].Indexed) indexFehlt.push(l.name + '.' + i);
      const tr = m.rollen.find(r => r.p === trainer), vs = m.rollen.find(r => r.p === vorstand);
      const erwartet = { team: 1073741827, eigene: 1073741827, lesen: 1073741826, vorstand: undefined }[l.rechte];
      if (m.vererbt || (tr && tr.r) !== erwartet || !vs || vs.r !== 1073741829 || !m.rollen.some(r => r.p === 3)) falscheRechte.push(l.name);
      if ((l.rechte === 'eigene') !== (m.ReadSecurity === 2 && m.WriteSecurity === 2)) falscheRechte.push(l.name + ' (Elementebene)');
      if (!l.bibliothek && m.EnableAttachments !== (l.name === 'Tickets')) falscheRechte.push(l.name + ' (Anhänge)');
      if (m.Title !== l.name) falscheRechte.push(l.name + ' (Titel)');
    }
    zus(!fehlendeSpalten.length, 'Alle Listen mit allen Spalten' + (fehlendeSpalten.length ? ': ' + fehlendeSpalten.slice(0, 6).join(', ') : ''));
    zus(!indexFehlt.length, 'Alle Indizes gesetzt' + (indexFehlt.length ? ': ' + indexFehlt.slice(0, 6).join(', ') : ''));
    zus(!falscheRechte.length, 'Rechte je Liste: Vorstand voll, Trainer lesen/beitragen/kein Zugriff, „nur eigene“, Anhänge nur bei Tickets' + (falscheRechte.length ? ': ' + falscheRechte.slice(0, 6).join(', ') : ''));
    const kontakte = L(st, 'Kontakte');
    zus(!kontakte.rollen.some(r => r.p === trainer), 'Vertrauliche Liste (Kontakte): Trainer haben keinen Zugriff');

    await p.click('#lsv07-einrichten [data-a="einrichten"]');
    t = await warte(/Fertig: \d+ Listen/);
    st = await zustand();
    zus(new RegExp('Fertig: ' + SCHEMA.listen.length).test(t) && !/Abgebrochen/.test(t) && Object.keys(st.listen).length === SCHEMA.listen.length, 'Zweites Einrichten: nichts doppelt, kein Fehler');

    console.log('— Import —');
    await p.click('#lsv07-einrichten [data-a="importwahl"]');
    await p.setInputFiles('#lsv07-einrichten [data-a="datei"]', EXPORT);
    await p.fill('#lsv07-einrichten [data-a="pw"]', 'falsch-falsch');
    await p.click('#lsv07-einrichten [data-a="oeffnen"]');
    t = await warte(/Passwort falsch|Geöffnet/, 60000);
    zus(/Passwort falsch/.test(t), 'Falsches Export-Passwort: klare Meldung');
    await p.fill('#lsv07-einrichten [data-a="pw"]', 'export-passwort-123');
    await p.click('#lsv07-einrichten [data-a="oeffnen"]');
    t = await warte(/Geöffnet:/, 60000);
    zus(new RegExp('Geöffnet: \\d+ Einträge in ' + SCHEMA.listen.length + ' Listen').test(t), 'Datei im Browser entschlüsselt und gelesen');
    zus(await p.inputValue('#lsv07-einrichten [data-a="pw"]') === '', 'Passwort-Feld danach geleert');
    const zuordnung = { pa_trainera: 'teresa@verein.test', pa_trainerb: 'bodo@verein.test', pa_fittrainer: 'fiona@verein.test', admin: 'admin@verein.test' };
    const zeilen = await p.locator('#lsv07-einrichten [data-a="konten"] tr').all();
    for (const z of zeilen) { const login = (await z.locator('small').innerText()).trim(); await z.locator('input').fill(login === 'pa_fittrainer' ? 'tippfehler@verein.test' : (zuordnung[login] || '')); }
    await p.click('#lsv07-einrichten [data-a="pruefen"]');
    t = await warte(/Konten: /); await p.waitForTimeout(400);
    zus(/unbekannt/.test(t) && await p.locator('#lsv07-einrichten [data-a="start"]').isDisabled(), 'Unbekanntes Konto: Import gesperrt, bis korrigiert');
    for (const z of zeilen) { const login = (await z.locator('small').innerText()).trim(); await z.locator('input').fill(zuordnung[login] || ''); }
    await p.click('#lsv07-einrichten [data-a="pruefen"]'); await p.waitForTimeout(800);
    zus(!(await p.locator('#lsv07-einrichten [data-a="start"]').isDisabled()), 'Alle Konten geprüft: Import frei');
    await fetch(BASIS + '/_mock/drossel?n=3');
    await p.click('#lsv07-einrichten [data-a="start"]');
    t = await warte(/Import vollständig|Import mit \d+ Fehlern/, 300000);
    zus(/Import vollständig/.test(t), 'Import vollständig' + (/Fehler|Abgebrochen/.test(t) ? ': ' + t.split('\n').filter(z => /fehl|Abgebrochen|: 4\d\d/i.test(z)).slice(0, 5).join(' | ') : ''));
    zus(/SharePoint bremst/.test(t), 'Bei Drosselung (429) gewartet und weitergemacht');
    st = await zustand();
    const abw = []; for (const [liste, n] of Object.entries(soll)) { const m = L(st, liste); const ist = m.items.filter(i => i.AltID).length; if (ist !== n) abw.push(`${liste} ${ist}/${n}`); }
    zus(!abw.length, 'Alle Einträge da (je Liste wie im Export)' + (abw.length ? ': ' + abw.join(', ') : ''));
    const anna = nachAlt(st, 'Personen', 'p:' + ids.pA), teresa = nachAlt(st, 'Personen', 'p:' + ids.pT);
    const anwAnna = L(st, 'AnwesenheitEintrag').items.filter(i => i.PersonId === anna.Id);
    zus(anwAnna.length === 1 && L(st, 'Anwesenheit').items.find(a => a.Id === anwAnna[0].AnwesenheitId).AltID.startsWith('anw:s:'), 'Verknüpfung aufgelöst: Annas Anwesenheit zeigt auf ihr Training');
    zus(anna.Sparten.join() === 'Schwimmen' && anna.Geburtsdatum === '2012-03-04T12:00:00Z' && anna.Title === 'Alt, Anna', 'Person: Mehrfachwahl, Datum ohne Tagessprung');
    zus(teresa.KontoId === 21, 'Konto der Trainerin zugeordnet');
    const abr = L(st, 'Abrechnungen').items[0];
    zus(abr.AuthorId === 21 && L(st, 'AbrTrainingstage').items.every(i => i.AuthorId === 21) && L(st, 'TrainerBank').items[0].AuthorId === 21, '„Nur eigene“: Abrechnung, Positionen und Bankdaten gehören der Trainerin');
    zus(L(st, 'AbrPruefung').items.every(i => i.AbrechnungID === abr.Id), 'Prüfprotokoll verweist auf die neue Abrechnungs-ID');
    zus(L(st, 'Wettkaempfe').items[0].GruppenId.length === 2, 'Mehrfach-Verknüpfung: Wettkampf mit zwei Mannschaften');
    const dok = L(st, 'WettkampfDokumente').items[0];
    zus(dok && dok.WettkampfId && dok.Typ === 'ausschreibung' && Buffer.from(st.dateien[dok._datei], 'base64').toString() === '%PDF Ausschreibung Winterpokal', 'Dokument in der Bibliothek, mit Wettkampf verknüpft, Inhalt gleich');
    const tk = L(st, 'Tickets').items[0];
    zus(tk._anh && Buffer.from(tk._anh['Foto.jpg'], 'base64').toString() === 'JPEGDATEN' && tk.AuthorId === 21 && /Schaue ich mir an/.test(tk.Verlauf), 'Ticket mit Anhang, Verlauf, gehört der Trainerin');
    const abz = L(st, 'Abzeichen').items[0]; const bild = abz && abz.Bild && JSON.parse(abz.Bild);
    zus(bild && st.dateien[bild.serverRelativeUrl] && Buffer.from(st.dateien[bild.serverRelativeUrl], 'base64').equals(Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG Bild')])) && bild.serverRelativeUrl.startsWith(WEB + '/SiteAssets/Lists/'), 'Abzeichen-Bild hochgeladen (Inhalt gleich) und in der Bildspalte');
    zus(L(st, 'Rechte').items[0].KontoId === 21, 'Rechte gehören dem richtigen Konto');
    const link = L(st, 'WettkampfLinks').items[0];
    zus(link.Adresse.Url === 'https://example.org/live', 'Link als Adresse übernommen');

    console.log('— Wiederholen —');
    const vorher = Object.fromEntries(Object.entries(st.listen).map(([k, v]) => [k, v.items.length]));
    await p.click('#lsv07-einrichten [data-a="start"]');
    t = await warte(/Import vollständig|Import mit/, 300000);
    st = await zustand();
    const nachher = Object.fromEntries(Object.entries(st.listen).map(([k, v]) => [k, v.items.length]));
    zus(JSON.stringify(vorher) === JSON.stringify(nachher) && /schon da, übersprungen/.test(t), 'Zweiter Import: nichts doppelt, alles übersprungen');
    zus(!fehlerJs.length, 'Keine Skriptfehler' + (fehlerJs.length ? ': ' + fehlerJs.join(' | ') : ''));
  } catch (e) { zus(false, 'Abbruch: ' + e.message); }
  finally { await b.close(); srv.kill(); console.log(`\n${ok} bestanden, ${fehl.length} fehlgeschlagen`); fehl.forEach(f => console.log('✗ ' + f)); process.exitCode = fehl.length ? 1 : 0; }
})();
