// Zusatzfunktionen 1.2: Suche, Zahlen, Mehrfach, Notiz, Zahlungsziel, Girocode lesen, Kontoauszug, Sicherung prüfen
const D = require('../src/daten.js');
const Q = require('../src/qr.js');
const KA = require('../src/kontoauszug.js');
const zip = require('../src/zip.js');
const { Tresor } = require('../src/tresor.js');
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'), { execSync } = require('child_process');
let ok = 0, f = [];
const zus = (b, t) => { if (b) { ok++; console.log('✓ ' + t); } else { f.push(t); console.log('✗ ' + t); } };
const wirft = (fn, re) => { try { fn(); return false; } catch (e) { if (re && !re.test(e.message)) console.log('   (Meldung: ' + e.message + ')'); return re ? re.test(e.message) : true; } };
const bauen = (o) => JSON.parse(execSync('php ' + __dirname + '/bauen.php', { input: JSON.stringify(o) }).toString());
const abr = (id, name, iban, gesamt, extra = {}) => ({ id, art: 'quartal', bereich: 'schwimmen', quartal: 'Q3', jahr: 2026, trainer: { name, person: require('crypto').createHash('sha256').update(name).digest('hex').slice(0, 32) },
  zahlung: { empfaenger: name, iban, bic: '' }, stundensatz: 20,
  summen: { training_stunden: 3, training_betrag: gesamt, vorbereitung_stunden: 0, vorbereitung_betrag: 0, wettkampf_betrag: 0, km_betrag: 0, sonder_stunden: 0, sonder_betrag: 0, gesamt, gesamt_gerechnet: gesamt },
  posten: { training: [], wettkampf: [], km: [], sonder: [] }, eingereicht_am: '2026-10-01', genehmigt_am: '2026-10-05 10:00:00', kommentar: '', ...extra });
const JPG = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3, 4]);
const IB1 = 'DE89370400440532013000', IB2 = 'DE02120300000000202051', IB3 = 'DE02500105170137075030';

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zs-'));
  const t = new Tresor(dir); await t.einrichten('Rote-Rosen-duften-123', D.leer());
  const s = t.daten();
  const { verein } = bauen({ apps: [], abrechnungen: [] });
  D.einrichten(s, verein); t.speichern();
  D.importieren(s, bauen({ apps: [s.einrichtung.app_code], export_id: 'E1', abrechnungen: [abr('A11', 'Anna Muster', IB1, 87.6), abr('A12', 'Bernd Bäcker', IB2, 50), abr('A13', 'Carla Groß', IB3, 120)] }).datei);

  // ── Zahlungsziel ─────────────────────────────────────────────────
  const r1 = D.rechnungAnlegen(t, { betrag: '49,90', empfaenger: 'Sport Meyer GmbH', iban: IB2, zweck: 'Rechnung 4711 Schwimmbretter', datum: '2026-11-01', faellig: '2026-11-15' }, [{ name: 'r.jpg', inhalt: JPG }]);
  const r2 = D.rechnungAnlegen(t, { betrag: '10', empfaenger: 'Kiosk', iban: IB1, zweck: 'Getränke', datum: '2026-12-01', faellig: '2099-01-01' });
  zus(wirft(() => D.rechnungAnlegen(t, { betrag: '1', empfaenger: 'X', iban: IB1, zweck: 'Y', faellig: '2026-13-40' }), /Zahlungsziel/), 'Ungültiges Zahlungsziel abgelehnt');
  zus(D.kurz(r1).ueberfaellig === true && D.kurz(r2).ueberfaellig === false, 'Überfällig erkannt');
  const u = D.uebersicht(s);
  zus(u.offen[0].id === r1.id && u.ueberfaellig === 1, 'Überfällige oben in „Offen“');
  zus(u.offen[0].beleg1 && u.offen[0].beleg1.typ === 'image/jpeg', 'Erster Beleg für Vorschaubild');
  D.rechnungAendern(t, r2.id, { betrag: '10', empfaenger: 'Kiosk', iban: IB1, zweck: 'Getränke', datum: '2026-12-01', faellig: '' });
  zus(!D.finde(s, r2.id).faellig && /Zahlungsziel/.test(D.finde(s, r2.id).verlauf.slice(-1)[0].was), 'Zahlungsziel änderbar, im Verlauf');

  // ── Notiz ────────────────────────────────────────────────────────
  D.notizSetzen(t, 'A12', 'Bernd fragt nach Barauszahlung\nRückruf Montag');
  zus(D.detail(s, 'A12').notiz.includes('\nRückruf'), 'Notiz mit Zeilenumbruch');
  zus(!s.protokoll.slice(-1)[0].was.includes('Barauszahlung'), 'Notiztext nicht im Protokoll');
  D.notizSetzen(t, 'A12', '   ');
  zus(!D.finde(s, 'A12').notiz, 'Leere Notiz löscht');
  D.notizSetzen(t, 'A12', 'Rückruf');
  zus(D.notizSetzen(t, 'A12', 'x'.repeat(5000)).notiz.length === 2000, 'Notiz begrenzt');
  D.notizSetzen(t, 'A12', 'Rückruf Montag');

  // ── Suche ────────────────────────────────────────────────────────
  const ids = (l) => l.map((x) => x.id).sort().join();
  zus(ids(D.suche(s, 'anna')) === 'A11', 'Suche Name');
  zus(ids(D.suche(s, 'carla gross')) === 'A13', 'Suche ohne ß/Umlaut-Sorgen');
  zus(ids(D.suche(s, '87,60')) === 'A11' && ids(D.suche(s, '87.60')) === 'A11', 'Suche Betrag mit Komma und Punkt');
  zus(ids(D.suche(s, 'DE02 1203')).split(',').includes('A12') && ids(D.suche(s, 'DE02 1203')).split(',').includes(r1.id), 'Suche IBAN-Teil mit Leerzeichen');
  zus(ids(D.suche(s, '4711')) === r1.id, 'Suche Zweck');
  zus(ids(D.suche(s, 'montag')) === 'A12', 'Suche Notiz');
  zus(ids(D.suche(s, '15.11.2026')) === r1.id, 'Suche deutsches Datum');
  zus(D.suche(s, '').length === 0 && D.suche(s, 'gibtsnicht').length === 0, 'Leere/fehlende Suche');
  zus(ids(D.suche(s, 'r.jpg')) === r1.id, 'Suche Dateiname');

  // ── Mehrfach ─────────────────────────────────────────────────────
  zus(wirft(() => D.mehrfach(t, [], 'bezahlt'), /Nichts/), 'Mehrfach: leer abgelehnt');
  zus(wirft(() => D.mehrfach(t, ['A11'], 'stornieren', 'x'), /Grund/), 'Mehrfach-Storno ohne Grund abgelehnt');
  let m = D.mehrfach(t, ['A11', 'A12', 'GIBTSNICHT', 'A11'], 'bezahlt', '2026-12-02');
  zus(m.ok.join() === 'A11,A12' && m.fehler.length === 1 && m.fehler[0].id === 'GIBTSNICHT', 'Mehrfach bezahlt, Fehler einzeln, keine Doppelten');
  zus(D.finde(s, 'A11').nummer === '2026-001' && D.finde(s, 'A12').nummer === '2026-002', 'Belegnummern fortlaufend');
  m = D.mehrfach(t, ['A11', r2.id], 'stornieren', 'doppelt erfasst');
  zus(m.ok.join() === r2.id && /nicht offen|Nur offene/.test(m.fehler[0].text), 'Mehrfach-Storno: bezahlte bleiben');
  zus(wirft(() => D.mehrfach(t, ['A13'], 'loeschen'), /Unbekannte/) || D.mehrfach(t, ['A13'], 'loeschen').fehler.length === 1, 'Unbekannte Aktion');

  // ── Statistik ────────────────────────────────────────────────────
  const st = D.statistik(s, '2026-12-17');
  zus(st.monat.anzahl === 2 && st.monat.summe === 137.6, 'Statistik: bezahlt diesen Monat');
  zus(st.offen.anzahl === 2 && st.offen.summe === 169.9, 'Statistik: offen');
  zus(st.ueberfaellig.anzahl === 1, 'Statistik: überfällig');
  zus(st.monate.length === 12 && st.monate[11].monat === '2026-12' && st.monate[0].monat === '2026-01' && st.monate[11].summe === 137.6, 'Statistik: 12 Monate');
  zus(st.belege === 1 && st.jahr.anzahl === 2, 'Statistik: Belege, Jahr');

  // ── Girocode lesen ───────────────────────────────────────────────
  const g = Q.epc({ name: 'Sport Meyer GmbH', iban: IB2, betrag: 49.9, zweck: 'Rechnung 4711' }).text;
  let e = Q.epcLesen(g);
  zus(e.empfaenger === 'Sport Meyer GmbH' && e.iban === IB2 && e.betrag === 49.9 && e.zweck === 'Rechnung 4711', 'Girocode gelesen (Text)');
  e = Q.epcLesen(Array.from(Buffer.from(g.replace('Sport Meyer', 'Müller'), 'utf8')));
  zus(e.empfaenger === 'Müller GmbH', 'Girocode gelesen (Bytes, UTF-8)');
  e = Q.epcLesen(Array.from(Buffer.from('BCD\n001\n2\nSCT\nCOBADEFFXXX\nJürgen\n' + IB1 + '\nEUR5\n\nRF18539007547034\n', 'latin1')));
  zus(e.empfaenger === 'Jürgen' && e.betrag === 5 && e.zweck === 'RF18539007547034' && e.bic === 'COBADEFFXXX', 'Girocode Latin-1, strukturierte Referenz');
  zus(Q.epcLesen('https://example.org').fehler, 'Kein Girocode abgelehnt');
  zus(Q.epcLesen(g.replace(IB2, 'DE00120300000000202051')).fehler, 'Girocode mit falscher IBAN abgelehnt');
  zus(Q.epcLesen(g.replace('EUR49.90', 'USD49.90')).fehler, 'Fremdwährung abgelehnt');
  zus(Q.epcLesen(g.replace('EUR49.90', '')).betrag === null, 'Girocode ohne Betrag');

  // ── Kontoauszug lesen ────────────────────────────────────────────
  zus(KA.betragLesen('-1.234,56') === -1234.56 && KA.betragLesen('49,90-') === -49.9 && KA.betragLesen('-49.90') === -49.9 && Number.isNaN(KA.betragLesen('abc')), 'Beträge aus Auszügen');
  zus(KA.datumLesen('05.11.26') === '2026-11-05' && KA.datumLesen('2026-11-05T10:00') === '2026-11-05' && KA.datumLesen('x') === null, 'Datumsformate');
  const csvSpk = '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"\n'
    + `"DE00";"03.12.26";"03.12.26";"ONLINE-UEBERWEISUNG";"LSV07 Uebungsleiter Schwimmen Q3/2026 Carla Gross (A13)";"Carla Groß";"${IB3}";"";"-120,00";"EUR";"Umsatz gebucht"\n`
    + `"DE00";"04.12.26";"04.12.26";"ONLINE-UEBERWEISUNG";"Rechnung 4711";"Sport Meyer GmbH";"${IB2}";"";"-49,90";"EUR";"Umsatz gebucht"\n`
    + `"DE00";"04.12.26";"04.12.26";"GUTSCHRIFT";"Beitrag";"Mitglied";"${IB1}";"";"49,90";"EUR";"Umsatz gebucht"\n`;
  let a = KA.lesen(Buffer.from(csvSpk, 'latin1'), 'u.csv');
  zus(a.format === 'csv' && a.zeilen.length === 3 && a.zeilen[0].name === 'Carla Groß' && a.zeilen[0].betrag === -120 && a.zeilen[1].iban === IB2, 'Sparkassen-CSV (Windows-1252)');
  const csvVr = 'Umsatzanzeige;;\nKonto;DE00\n\nBuchungstag;Valuta;Name Zahlungsbeteiligter;IBAN Zahlungsbeteiligter;Verwendungszweck;Betrag;Waehrung\n'
    + `03.12.2026;03.12.2026;Carla Groß;${IB3};Q3 (A13);-120,00;EUR\n`;
  a = KA.lesen(Buffer.from('\uFEFF' + csvVr, 'utf8'));
  zus(a.zeilen.length === 1 && a.zeilen[0].iban === IB3 && a.zeilen[0].datum === '2026-12-03', 'Volksbank-CSV mit Vorspann (UTF-8)');
  const csvSH = 'Buchungstag,Empfänger,IBAN,Verwendungszweck,Betrag,Soll/Haben\n03.12.2026,"Groß, Carla",' + IB3 + ',"A13",120.00,S\n';
  a = KA.lesen(Buffer.from(csvSH));
  zus(a.zeilen[0].betrag === -120 && a.zeilen[0].name === 'Groß, Carla', 'CSV mit Komma, Anführungszeichen, S/H-Kennzeichen');
  zus(wirft(() => KA.lesen(Buffer.from('a;b;c\n1;2;3\n')), /keine Spalten/), 'CSV ohne erkennbare Spalten abgelehnt');
  zus(wirft(() => KA.lesen(Buffer.from('%PDF-1.4 xxx')), /PDF/), 'PDF-Auszug: klare Meldung');
  const camt = `<?xml version="1.0" encoding="UTF-8"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt>
<Ntry><Amt Ccy="EUR">120.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-12-03</Dt></BookgDt><NtryDtls><TxDtls><RltdPties><Cdtr><Nm>Carla Gro&#223;</Nm></Cdtr><CdtrAcct><Id><IBAN>${IB3}</IBAN></Id></CdtrAcct></RltdPties><RmtInf><Ustrd>LSV07 Q3 (A13)</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">59.90</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts><BookgDt><Dt>2026-12-04</Dt></BookgDt><NtryDtls>
 <TxDtls><AmtDtls><TxAmt><Amt Ccy="EUR">49.90</Amt></TxAmt></AmtDtls><RltdPties><Cdtr><Pty><Nm>Sport Meyer &amp; Co</Nm></Pty></Cdtr><CdtrAcct><Id><IBAN>${IB2}</IBAN></Id></CdtrAcct></RltdPties><RmtInf><Ustrd>Rechnung 4711</Ustrd></RmtInf></TxDtls>
 <TxDtls><AmtDtls><TxAmt><Amt Ccy="EUR">10.00</Amt></TxAmt></AmtDtls><RltdPties><Cdtr><Nm>Kiosk</Nm></Cdtr></RltdPties></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="EUR">5.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>PDNG</Sts><BookgDt><Dt>2026-12-05</Dt></BookgDt></Ntry>
</Stmt></BkToCstmrStmt></Document>`;
  a = KA.lesen(Buffer.from(camt), 'auszug.xml');
  zus(a.format === 'camt' && a.zeilen.length === 3, 'CAMT: gebuchte Einträge, Sammelbuchung aufgeteilt, vorgemerkte weggelassen');
  zus(a.zeilen[0].name === 'Carla Groß' && a.zeilen[0].iban === IB3 && a.zeilen[0].zweck === 'LSV07 Q3 (A13)' && a.zeilen[1].name === 'Sport Meyer & Co' && a.zeilen[1].betrag === -49.9, 'CAMT: Name, IBAN, Zweck, Beträge');
  zus(wirft(() => KA.lesen(Buffer.from('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><Document><BkToCstmrStmt/></Document>')), /DOCTYPE/), 'CAMT mit DOCTYPE abgelehnt');
  zus(wirft(() => KA.lesen(Buffer.from('<?xml version="1.0"?><x/>'), 'a.xml'), /kein CAMT/), 'Fremdes XML abgelehnt');
  const z = zip.schreiben([{ name: 'camt/a.xml', daten: Buffer.from(camt) }, { name: 'liesmich.txt', daten: Buffer.from('x') }]);
  a = KA.lesen(z, 'auszug.zip');
  zus(a.format === 'zip/camt' && a.zeilen.length === 3, 'CAMT in ZIP');
  const bombe = zip.schreiben([{ name: 'a.xml', daten: Buffer.alloc(30 * 1024 * 1024, 32) }]);
  zus(wirft(() => KA.lesen(bombe, 'b.zip'), /zu groß/), 'ZIP-Bombe abgelehnt');

  // ── Abgleich ─────────────────────────────────────────────────────
  const r3 = D.rechnungAnlegen(t, { betrag: '49,90', empfaenger: 'Sport Meyer GmbH', iban: IB2, zweck: 'Rechnung 4712', datum: '2026-11-20' });
  // offen: A13 (120, Carla), r1 (49,90 Meyer), r3 (49,90 Meyer)
  let ag = KA.abgleich(s, KA.lesen(Buffer.from(camt)).zeilen, '2026-12-17');
  const vs = (id) => ag.vorschlaege.find((x) => x.id === id);
  zus(vs('A13') && vs('A13').sicher && /Vorgangsnummer/.test(vs('A13').grund) && vs('A13').buchung.datum === '2026-12-03', 'Abgleich: A13 sicher über Nummer + IBAN + Betrag');
  zus(vs(r1.id) && !vs(r1.id).sicher && vs(r3.id) && !vs(r3.id).sicher, 'Abgleich: zwei gleiche Rechnungen → nicht vorausgewählt');
  zus(ag.abbuchungen === 3 && ag.zeitraum.von === '2026-12-03', 'Abgleich: Zahlen');
  D.stornieren(t, r3.id, 'Test doppelt');
  ag = KA.abgleich(s, KA.lesen(Buffer.from(camt)).zeilen, '2026-12-17');
  zus(vs(r1.id) && vs(r1.id).sicher && vs(r1.id).grund === 'IBAN + Betrag', 'Abgleich: eindeutige Rechnung über IBAN + Betrag');
  // falsche IBAN in der Buchung, aber Nummer im Zweck → nur Hinweis
  const camtFalsch = camt.replace(IB3, IB1);
  ag = KA.abgleich(s, KA.lesen(Buffer.from(camtFalsch)).zeilen, '2026-12-17');
  zus(vs('A13') && !vs('A13').sicher && /weicht ab/.test(vs('A13').hinweis), 'Abgleich: abweichende IBAN nicht vorausgewählt');
  // Buchung vor Belegdatum
  ag = KA.abgleich(s, [{ datum: '2026-01-01', betrag: -49.9, name: 'Sport Meyer', iban: IB2, zweck: '' }], '2026-12-17');
  zus(vs(r1.id) && !vs(r1.id).sicher, 'Abgleich: Buchung lange vor Rechnungsdatum nicht vorausgewählt');
  // Zukunft und Gutschriften ignoriert
  ag = KA.abgleich(s, [{ datum: '2027-01-01', betrag: -120, name: 'Carla', iban: IB3, zweck: 'A13' }, { datum: '2026-12-01', betrag: 120, name: 'Carla', iban: IB3, zweck: 'A13' }], '2026-12-17');
  zus(!ag.vorschlaege.length, 'Abgleich: Gutschriften und Zukunft ignoriert');
  // schon bezahlte Buchung nicht nochmal
  D.bezahlt(t, 'A13', '2026-12-03');
  D.zuruecknehmen(t, 'A13', 'Test zurück');
  const a14 = D.rechnungAnlegen(t, { betrag: '120', empfaenger: 'Carla Groß', iban: IB3, zweck: 'Auslage', datum: '2026-11-01' });
  D.bezahlt(t, a14.id, '2026-12-03');
  ag = KA.abgleich(s, KA.lesen(Buffer.from(camt)).zeilen, '2026-12-17');
  zus(vs('A13') && vs('A13').sicher, 'Abgleich: Nummer im Zweck schlägt frühere Zahlung gleicher IBAN');
  const ohneNr = camt.replace('LSV07 Q3 (A13)', 'Auslage');
  ag = KA.abgleich(s, KA.lesen(Buffer.from(ohneNr)).zeilen, '2026-12-17');
  zus(!vs('A13'), 'Abgleich: Buchung einer früheren Zahlung wird nicht wiederverwendet');
  zus(KA.abgleich(s, [], '2026-12-17').vorschlaege.length === 0, 'Abgleich: leerer Auszug');
  // Bezahlt mit Vermerk
  D.bezahlt(t, 'A13', '2026-12-03', 'per Kontoauszug');
  zus(/per Kontoauszug/.test(D.finde(s, 'A13').verlauf.slice(-1)[0].was), 'Bezahlt mit Vermerk „per Kontoauszug“');

  // ── Sicherung prüfen + mehrere Orte ──────────────────────────────
  t.speichern();
  const o1 = fs.mkdtempSync(path.join(os.tmpdir(), 'o1-')), o2 = fs.mkdtempSync(path.join(os.tmpdir(), 'o2-'));
  let w = t.sicherungSchreibenAlle([o1, o2, path.join(o1, 'fehlt')], 'S.lsv07sicherung');
  zus(w[0].ok && w[1].ok && !w[2].ok && t.geaendert === true, 'Mehrere Orte: zwei geschrieben, einer fehlt → bleibt „geändert“');
  w = t.sicherungSchreibenAlle([o1, o2], 'S.lsv07sicherung');
  zus(w.every((x) => x.ok) && t.geaendert === false, 'Alle Orte geschrieben → nicht mehr „geändert“');
  zus(fs.readFileSync(path.join(o1, 'S.lsv07sicherung')).equals(fs.readFileSync(path.join(o2, 'S.lsv07sicherung'))), 'Gleiche Datei an beiden Orten');
  let k = t.sicherungKontrollieren(fs.readFileSync(path.join(o1, 'S.lsv07sicherung')));
  zus(k.aktuell && k.gleichesPasswort && k.belege === 1 && k.fehlen === 0 && k.vorgaenge === s.vorgaenge.length, 'Sicherung prüfen: vollständig, aktuell');
  const m2 = zip.lesen(fs.readFileSync(path.join(o1, 'S.lsv07sicherung')));
  const beleg = [...m2.keys()].find((n) => n.startsWith('belege/'));
  const kaputt = new Map(m2); const bb = Buffer.from(kaputt.get(beleg)); bb[bb.length - 1] ^= 1; kaputt.set(beleg, bb);
  k = t.sicherungKontrollieren(zip.schreiben([...kaputt].map(([name, daten]) => ({ name, daten, packen: false }))));
  zus(k.fehlen === 1 && k.belege === 0, 'Sicherung prüfen: kaputter Beleg erkannt');
  const ohne = new Map(m2); ohne.delete(beleg);
  zus(t.sicherungKontrollieren(zip.schreiben([...ohne].map(([name, daten]) => ({ name, daten, packen: false })))).fehlen === 1, 'Sicherung prüfen: fehlender Beleg erkannt');
  const db = Buffer.from(m2.get('daten.bin')); db[20] ^= 1; const m3 = new Map(m2); m3.set('daten.bin', db);
  zus(wirft(() => t.sicherungKontrollieren(zip.schreiben([...m3].map(([name, daten]) => ({ name, daten, packen: false })))), /nicht öffnen/), 'Sicherung prüfen: kaputte Daten erkannt');
  const t2 = new Tresor(fs.mkdtempSync(path.join(os.tmpdir(), 'zt-'))); await t2.einrichten('Gelbe-Tulpen-bluehen-9', D.leer());
  zus(wirft(() => t2.sicherungKontrollieren(fs.readFileSync(path.join(o1, 'S.lsv07sicherung'))), /andere Kasse/), 'Sicherung einer anderen Kasse erkannt');
  D.notizSetzen(t, 'A12', 'neu'); t.speichern();
  zus(t.sicherungKontrollieren(fs.readFileSync(path.join(o1, 'S.lsv07sicherung'))).aktuell === false, 'Sicherung prüfen: „nicht mehr aktuell“');
  await t.passwortAendern('Rote-Rosen-duften-123', 'Blaue-Veilchen-77x');
  zus(t.sicherungKontrollieren(fs.readFileSync(path.join(o1, 'S.lsv07sicherung'))).gleichesPasswort === false, 'Sicherung prüfen: öffnet mit altem Passwort');

  console.log(`\n${ok} grün, ${f.length} rot`);
  if (f.length) { console.log('Rot:\n - ' + f.join('\n - ')); process.exitCode = 1; }
})().catch((e) => { console.error(e); process.exitCode = 1; });
