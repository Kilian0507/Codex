const D = require('../src/daten.js');
const B = require('../src/berichte.js');
const { Tresor } = require('../src/tresor.js');
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
let ok = 0, f = [];
const zus = (b, t) => { if (b) { ok++; console.log('✓ ' + t); } else { f.push(t); console.log('✗ ' + t); } };
const wirft = (fn, re) => { try { fn(); return false; } catch (e) { if (re && !re.test(e.message)) console.log('   (Meldung: ' + e.message + ')'); return re ? re.test(e.message) : true; } };
const bauen = (o) => JSON.parse(execSync('php ' + __dirname + '/bauen.php', { input: JSON.stringify(o) }).toString());
const abr = (id, name, iban, gesamt, extra = {}) => ({ id, art: 'quartal', bereich: 'schwimmen', quartal: 'Q3', jahr: 2026, trainer: { name, email: name.toLowerCase().replace(/\W/g, '') + '@x.de' },
  zahlung: { empfaenger: name, iban, bic: '', strasse: '', plz: '', ort: '' }, stundensatz: 20,
  summen: { training_stunden: 3, training_betrag: gesamt, vorbereitung_stunden: 0, vorbereitung_betrag: 0, wettkampf_betrag: 0, km_betrag: 0, sonder_stunden: 0, sonder_betrag: 0, gesamt, gesamt_gerechnet: gesamt },
  posten: { training: [{ datum: '2026-07-01', mannschaft: 'Delfine', stunden: 3, vorbereitung: 0 }], wettkampf: [], km: [], sonder: [] }, eingereicht_am: '2026-10-01', genehmigt_am: '2026-10-05 10:00:00', kommentar: '', ...extra });
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
(async () => {
  for (const x of fs.readdirSync(require('os').tmpdir())) if (/^lsv07kasse-test-verein-.*\.key$/.test(x)) fs.unlinkSync(path.join(require('os').tmpdir(), x));
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'dt-'));
  const t = new Tresor(dir); await t.einrichten('Rote-Rosen-duften-123', D.leer());
  const s = t.daten();
  const { verein } = bauen({ apps: [], abrechnungen: [] });
  zus(wirft(() => D.einrichten(s, 'VEREIN1:abc:123456'), /ungültig/), 'Falscher Prüfschlüssel abgelehnt');
  zus(wirft(() => D.einrichten(s, verein.slice(0, -1) + (verein.endsWith('0') ? '1' : '0')), /ungültig/), 'Vertippter Prüfschlüssel abgelehnt');
  D.einrichten(s, verein); t.speichern();
  zus(/^KASSE1:/.test(s.einrichtung.app_code), 'App-Schlüssel erzeugt');
  zus(wirft(() => D.einrichten(s, verein), /schon/), 'Nicht zweimal einrichten');
  const app = s.einrichtung.app_code;

  // Import
  const e1 = bauen({ apps: [app], export_id: 'E1', abrechnungen: [abr('A1', 'Anna Muster', 'DE89370400440532013000', 87.6), abr('A2', 'Bob <b>Bau</b>', 'DE89370400440532013001', 50), abr('A3', 'Carl', 'DE02120300000000202051', 30, { art: 'sonder', bereich: 'sonder' })] }).datei;
  let r = D.importieren(s, e1);
  zus(r.neu.join() === 'A1,A2,A3', 'Drei neu');
  r = D.importieren(s, e1);
  zus(r.schon && r.neu.length === 0 && s.vorgaenge.length === 3, 'Gleiche Datei zweimal: nichts doppelt');
  const a2 = D.finde(s, 'A2');
  zus(a2.warnungen[0] && a2.warnungen[0].art === 'iban_ungueltig', 'Ungültige IBAN erkannt');
  zus(D.qrFuer(s, 'A2').fehler && !D.qrFuer(s, 'A2').svg, 'Kein QR bei ungültiger IBAN');
  zus(wirft(() => D.bezahlt(t, 'A2'), /ungültig/), 'Bezahlt gesperrt bei ungültiger IBAN');
  zus(wirft(() => D.warnungBestaetigen(t, 'A2', 'iban_ungueltig', 'geht schon'), /nicht bestätigen/), 'Ungültige IBAN nicht wegklickbar');
  const q = D.qrFuer(s, 'A1');
  zus(q.svg && q.text.includes('DE89370400440532013000') && q.text.includes('EUR87.60') && q.text.includes('(A1)'), 'QR für A1');
  zus(D.finde(s, 'A3').zweck.startsWith('LSV07 Sonderabrechnung 2026'), 'Zweck Sonder');

  // Fälschungen
  const fremd = bauen({ apps: [app], schluessel: 'fremd', abrechnungen: [abr('A9', 'Mallory', 'DE02120300000000202051', 999)] }).datei;
  zus(wirft(() => D.importieren(s, fremd), /nicht vom hinterlegten Verein/), 'Fremd unterschriebene Datei abgelehnt');
  const j = JSON.parse(e1); j.absender = 'Böse'; zus(wirft(() => D.importieren(s, JSON.stringify(j)), /Unterschrift/), 'Veränderte Datei abgelehnt');
  const kp = require('../src/format.js').appSchluesselErzeugen();
  const andere = bauen({ apps: [require('../src/format.js').code('KASSE1', kp.pk)], abrechnungen: [abr('A8', 'X', 'DE02120300000000202051', 1)] }).datei;
  zus(wirft(() => D.importieren(s, andere), /nicht für diesen Computer/), 'Datei für anderen Computer abgelehnt');
  zus(wirft(() => D.importieren(s, 'kein json'), /keine Kassen-Datei/), 'Unsinn abgelehnt');

  // Bezahlen
  zus(wirft(() => D.bezahlt(t, 'A1', '2099-01-01'), /Zukunft/), 'Zahldatum in der Zukunft abgelehnt');
  D.bezahlt(t, 'A1', '2026-11-02');
  const a1 = D.finde(s, 'A1');
  zus(a1.status === 'bezahlt' && a1.nummer === '2026-001' && a1.jahr === 2026, 'Bezahlt, Belegnummer 2026-001');
  zus(wirft(() => D.bezahlt(t, 'A1'), /nicht offen/), 'Nicht doppelt bezahlen');
  zus(D.qrFuer(s, 'A1').fehler, 'Kein QR mehr nach Zahlung');

  // Neue Datei: A1 mit anderem Betrag (bezahlt), A3 fehlt, A4 Anna mit neuer IBAN, A2 korrigiert
  const e2 = bauen({ apps: [app], export_id: 'E2', abrechnungen: [abr('A1', 'Anna Muster', 'DE89370400440532013000', 99), abr('A2', 'Bob <b>Bau</b>', 'DE02120300000000202051', 50), abr('A4', 'Anna Muster', 'DE02120300000000202051', 40, { quartal: 'Q4' })] }).datei;
  r = D.importieren(s, e2);
  zus(r.hinweise.some((x) => /A1.*schon bezahlt/.test(x)) && D.finde(s, 'A1').betrag === 87.6, 'Bezahlte bleibt unverändert, Hinweis');
  zus(r.aktualisiert.includes('A2') && D.finde(s, 'A2').iban === 'DE02120300000000202051', 'Offene wird aktualisiert');
  zus(r.hinweise.some((x) => /A3.*fehlt/.test(x)) && D.finde(s, 'A3').fehlt_seit, 'Fehlende offene wird gemeldet');
  const a4 = D.finde(s, 'A4');
  zus(a4.warnungen.some((w) => w.art === 'iban_geaendert' && !w.bestaetigt), 'IBAN-Wechsel bei bekannter Person erkannt');
  zus(D.qrFuer(s, 'A4').warnung === 'iban_geaendert' && !D.qrFuer(s, 'A4').svg, 'Kein QR vor Bestätigung');
  zus(wirft(() => D.bezahlt(t, 'A4')), 'Kein bezahlt vor Bestätigung');
  zus(wirft(() => D.warnungBestaetigen(t, 'A4', 'iban_geaendert', 'ok'), /notieren/), 'Bestätigen braucht Notiz');
  D.warnungBestaetigen(t, 'A4', 'iban_geaendert', 'telefonisch mit Anna bestätigt');
  zus(D.qrFuer(s, 'A4').svg, 'QR nach Bestätigung');

  // Rechnungen
  zus(wirft(() => D.rechnungAnlegen(t, { betrag: '12,50', empfaenger: 'Sporthaus', iban: 'DE89370400440532013001', zweck: 'Bretter' }), /IBAN/), 'Rechnung: falsche IBAN abgelehnt');
  zus(wirft(() => D.rechnungAnlegen(t, { betrag: '', empfaenger: 'Sporthaus', iban: 'DE89370400440532013000', zweck: 'Bretter' }), /Betrag/), 'Rechnung: ohne Betrag abgelehnt');
  zus(wirft(() => D.rechnungAnlegen(t, { betrag: '12,50', empfaenger: 'Sporthaus', iban: 'DE89370400440532013000', zweck: 'Bretter' }, [{ name: 'x.exe', inhalt: Buffer.from('MZ....') }]), /kein Foto/), 'Rechnung: falscher Dateityp abgelehnt');
  const r1 = D.rechnungAnlegen(t, { betrag: '1.234,50', empfaenger: 'Sporthaus', iban: 'de89 3704 0044 0532 0130 00', zweck: 'Bretter' }, [{ name: '../../rechnung.pdf', inhalt: PDF }]);
  zus(r1.betrag === 1234.5 && r1.iban === 'DE89370400440532013000' && r1.datum === D.heute(), 'Rechnung angelegt (Betrag deutsch, IBAN normalisiert, Datum heute)');
  zus(r1.dateien[0].name === 'rechnung.pdf' && r1.dateien[0].typ === 'application/pdf', 'Dateiname ohne Pfad');
  zus(t.belegLesen(r1.dateien[0].id).equals(PDF), 'Datei im Tresor');
  D.rechnungAendern(t, r1.id, { betrag: '1234,00', empfaenger: 'Sporthaus', iban: 'DE89370400440532013000', zweck: 'Bretter + Pullbuoys', datum: '2026-11-01' });
  zus(r1.betrag === 1234 && r1.verlauf.some((v) => /Geändert: betrag/.test(v.was)), 'Änderung im Verlauf');
  zus(wirft(() => D.rechnungAendern(t, 'A4', {}), /internen Bereich/), 'Abrechnung nicht in der App änderbar');
  D.bezahlt(t, r1.id, '2026-11-03');
  zus(r1.nummer === '2026-002', 'Fortlaufende Nummer');
  zus(wirft(() => D.rechnungAendern(t, r1.id, { betrag: '1', empfaenger: 'X', iban: 'DE89370400440532013000', zweck: 'x' }), /offene/), 'Bezahlte Rechnung nicht änderbar');
  zus(wirft(() => D.dateiEntfernen(t, r1.id, r1.dateien[0].id), /bleiben/), 'Beleg nach Zahlung nicht entfernbar');
  D.dateiHinzufuegen(t, r1.id, { name: 'quittung.jpg', inhalt: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]) });
  zus(r1.dateien.length === 2 && r1.verlauf.some((v) => /nach der Zahlung/.test(v.was)), 'Beleg nach Zahlung ergänzbar (vermerkt)');
  // Wiedererkennung Rechnungsempfänger mit anderer IBAN
  const r2 = D.rechnungAnlegen(t, { betrag: '5', empfaenger: 'sporthaus', iban: 'DE02120300000000202051', zweck: 'Pfeife' });
  zus(r2.warnungen.some((w) => w.art === 'iban_geaendert'), 'Rechnung: bekannter Empfänger mit neuer IBAN gewarnt');

  // Betrag eindeutig oder gar nicht
  const bt = { '12.50': 12.5, '12,50': 12.5, '1.234,50': 1234.5, '1.234': 1234, '49,9': 49.9, '7': 7, ' 12,00 € ': 12 };
  for (const [e, w] of Object.entries(bt)) zus(D.betragLesen(e) === w, `Betrag „${e}“ → ${w}`);
  for (const e of ['12.5.0', '1,234.50', 'abc', '12,345', '-5', '']) zus(Number.isNaN(D.betragLesen(e)), `Betrag „${e}“ abgelehnt`);
  const rp = D.rechnungAnlegen(t, { betrag: '12.50', empfaenger: 'Punkt GmbH', iban: 'DE89370400440532013000', zweck: 'Punkt als Komma' });
  zus(rp.betrag === 12.5, 'Rechnung mit „12.50“ ergibt 12,50 € (nicht 1.250 €)');
  zus(wirft(() => D.rechnungAnlegen(t, { betrag: '12.5.0', empfaenger: 'X', iban: 'DE89370400440532013000', zweck: 'x' }), /gültigen Betrag/), 'Rechnung mit unklarem Betrag abgelehnt');
  D.stornieren(t, rp.id, 'Test aufräumen');
  // Zurücknehmen / Storno
  zus(wirft(() => D.zuruecknehmen(t, 'A1', ''), /Grund/), 'Zurücknehmen braucht Grund');
  D.zuruecknehmen(t, 'A1', 'Überweisung kam zurück');
  zus(D.finde(s, 'A1').status === 'offen' && D.finde(s, 'A1').frueher[0].nummer === '2026-001', 'Zurückgenommen, alte Nummer bleibt im Verlauf');
  D.bezahlt(t, 'A1', '2026-11-04');
  zus(D.finde(s, 'A1').nummer === '2026-003', 'Neue Nummer, alte wird nicht wiederverwendet');
  zus(wirft(() => D.stornieren(t, 'A3', 'x'), /Grund/), 'Storno braucht Grund');
  D.stornieren(t, 'A3', 'Doppelt eingereicht');
  zus(D.finde(s, 'A3').status === 'storniert' && s.vorgaenge.length === 7, 'Storniert, nicht gelöscht');

  // Ältere Datei nachträglich: setzt keine „fehlt“-Hinweise
  const alt0 = bauen({ apps: [app], export_id: 'E0', abrechnungen: [abr('A5', 'Emil', 'DE02120300000000202051', 5)] }).datei;
  r = D.importieren(s, alt0);
  zus(D.finde(s, 'A2').fehlt_seit, 'Neuere Datei ohne A2: Hinweis gesetzt');
  delete D.finde(s, 'A2').fehlt_seit;
  s.importe.push({ export_id: 'ZUKUNFT', am: new Date().toISOString(), erstellt: '2999-01-01T00:00:00+00:00', anzahl: 0, neu: 0 });
  r = D.importieren(s, bauen({ apps: [app], export_id: 'E9', abrechnungen: [abr('A6', 'Fritz', 'DE02120300000000202051', 6)] }).datei);
  zus(!D.finde(s, 'A2').fehlt_seit, 'Ältere Datei als die neueste: kein „fehlt“-Hinweis');
  s.importe.pop();
  D.stornieren(t, 'A5', 'Test aufräumen'); D.stornieren(t, 'A6', 'Test aufräumen');
  // Pseudonym statt E-Mail
  const pa = abr('A7', 'Gerd', 'DE89370400440532013000', 7); delete pa.trainer.email; pa.trainer.person = 'a'.repeat(32);
  const pb = abr('A8', 'Gerd Neu', 'DE02120300000000202051', 8); delete pb.trainer.email; pb.trainer.person = 'a'.repeat(32);
  D.importieren(s, bauen({ apps: [app], export_id: 'E10', abrechnungen: [pa] }).datei); D.bezahlt(t, 'A7');
  D.importieren(s, bauen({ apps: [app], export_id: 'E11', abrechnungen: [pb] }).datei);
  zus(D.finde(s, 'A8').warnungen.some((w) => w.art === 'iban_geaendert'), 'IBAN-Wechsel über Pseudonym erkannt (auch bei anderem Namen)');
  D.zuruecknehmen(t, 'A7', 'Test aufräumen'); D.stornieren(t, 'A7', 'Test aufräumen'); D.stornieren(t, 'A8', 'Test aufräumen');
  // Übersicht
  const u = D.uebersicht(s);
  zus(u.jahre.length === 1 && u.jahre[0].anzahl === 2 && Math.abs(u.jahre[0].summe - (87.6 + 1234)) < 0.001, 'Jahr 2026: 2 Zahlungen');
  zus(u.offen.map((x) => x.id).sort().join() === ['A2', 'A4', r2.id].sort().join(), 'Offen: A2, A4, Rechnung 2');
  zus(D.jahr(s, 2026).map((x) => x.nummer).join() === '2026-002,2026-003', 'Jahresliste nach Nummer');
  zus(s.protokoll.length === 27 && s.protokoll.some((p) => /zurückgenommen/.test(p.was)), 'Protokoll vollständig (' + s.protokoll.length + ')');

  // Berichte
  const html = B.blatt(D.finde(s, 'A2'), 'LSV 07');
  zus(!html.includes('<b>Bau</b>') && html.includes('&lt;b&gt;Bau'), 'Blatt maskiert Namen');
  zus(html.includes("default-src 'none'"), 'Blatt lädt nichts nach');
  const boese = { ...D.finde(s, 'A2'), abrechnung: { ...D.finde(s, 'A2').abrechnung, posten: { training: [], sonder: [], wettkampf: [{ datum: '2026-01-01', name: 'x', abschnitte: '<img src=x>', betrag: 1 }], km: [{ datum: '2026-01-01', beschreibung: 'y', km: '<b>1</b>', tage: '<i>2</i>', betrag: 1 }] } } };
  const hb = B.blatt(boese, 'LSV 07');
  zus(!/<img src=x|<b>1|<i>2/.test(hb) && hb.includes('data:image/png;base64'), 'Zahlenfelder im Blatt nie als HTML (Logo ist drin)');
  const c = B.jahresCsv([{ ...D.finde(s, 'A1'), empfaenger: '=HYPERLINK("x")' }]);
  zus(c.includes(`"'=HYPERLINK(""x"")"`), 'CSV ohne Formel-Einschleusung');
  t.speichern(); t.sperren(); await t.entsperren('Rote-Rosen-duften-123');
  zus(t.daten().vorgaenge.length === 11, 'Nach Sperren/Entsperren alles da');
  // ── Storno, endgültig löschen, wieder einlesen ──
  const s2 = t.daten();
  r = D.importieren(s2, e1);
  zus(r.schon && r.storniert.includes('A3') && D.finde(s2, 'A3').status === 'storniert' && r.hinweise.some((h) => /A3.*storniert.*endgültig/.test(h)), 'Gleiche Datei erneut: Storniertes bleibt storniert, Hinweis');
  zus(wirft(() => D.endgueltigLoeschen(t, 'A2'), /nur ein stornierter/), 'Offenes lässt sich nicht endgültig löschen');
  zus(wirft(() => D.endgueltigLoeschen(t, 'A1'), /nur ein stornierter/), 'Bezahltes lässt sich nicht endgültig löschen');
  zus(D.stornierte(s2).map((x) => x.id).includes('A3') && D.uebersicht(s2).storniert >= 1, 'Liste „Storniert“');
  D.endgueltigLoeschen(t, 'A3');
  zus(!s2.vorgaenge.some((v) => v.id === 'A3') && s2.protokoll.some((p) => /A3 endgültig gelöscht/.test(p.was)), 'A3 endgültig gelöscht, Vermerk im Protokoll');
  r = D.importieren(s2, e1);
  zus(r.neu.includes('A3') && D.finde(s2, 'A3').status === 'offen', 'Dieselbe Datei bringt A3 wieder (offen)');
  const rb = D.rechnungAnlegen(t, { betrag: '9,99', empfaenger: 'Beleg Test', iban: 'DE89370400440532013000', zweck: 'mit Beleg' }, [{ name: 'b.pdf', inhalt: PDF }]);
  const belegDatei = path.join(dir, 'belege', rb.dateien[0].id + '.bin');
  D.dateiEntfernen(t, rb.id, rb.dateien[0].id);   // auch entfernte Belege gehen mit
  D.dateiHinzufuegen(t, rb.id, { name: 'c.pdf', inhalt: PDF });
  const beleg2 = path.join(dir, 'belege', rb.dateien[0].id + '.bin');
  D.stornieren(t, rb.id, 'Falsch erfasst');
  zus(fs.existsSync(belegDatei) && fs.existsSync(beleg2), 'Belege vor dem Löschen im Tresor');
  D.endgueltigLoeschen(t, rb.id);
  zus(!fs.existsSync(belegDatei) && !fs.existsSync(beleg2), 'Endgültig löschen entfernt auch die Belegdateien (auch entfernte)');
  t.speichern(); t.sperren(); await t.entsperren('Rote-Rosen-duften-123');
  zus(!t.daten().vorgaenge.some((v) => v.id === rb.id), 'Gelöscht bleibt gelöscht (nach Neustart)');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${ok} bestanden, ${f.length} fehlgeschlagen`); f.forEach((x) => console.log('✗ ' + x)); process.exitCode = f.length ? 1 : 0;
})();
