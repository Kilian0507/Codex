const { Tresor, notfallcodeNorm } = require('../src/tresor.js');
const zip = require('../src/zip.js');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
let ok = 0, f = [];
const zus = (b, t) => { if (b) { ok++; console.log('✓ ' + t); } else { f.push(t); console.log('✗ ' + t); } };
const wirft = async (fn, re) => { try { await fn(); return false; } catch (e) { return re ? re.test(e.message) : true; } };
(async () => {
  const d = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tr-'));
  const t = new Tresor(d);
  zus(await wirft(() => t.einrichten('kurz'), /mindestens 10/), 'Zu kurzes Passwort abgelehnt');
  for (const pw of ['aaaaaaaaaaaa', '1234567890', 'Passwort1234', 'abcdefghijkl', 'LSV07-Kasse-2026!']) zus(await wirft(() => t.einrichten(pw), /zu (einfach|leicht)/), 'Schwaches Passwort abgelehnt: ' + pw);
  const t0 = Date.now();
  const { notfallcode } = await t.einrichten('Gelbe-Tulpen-blühen-1', { geheim: 'IBAN DE89370400440532013000' });
  console.log('  einrichten', Date.now() - t0, 'ms');
  zus(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){4}$/.test(notfallcode), 'Notfallcode-Form ' + notfallcode);
  zus(await wirft(() => t.einrichten('Gelbe-Tulpen-blühen-1')), 'Zweites Einrichten abgelehnt');
  const kopf = JSON.parse(fs.readFileSync(path.join(d, 'kopf.json')));
  const salze = [kopf.pw.salz, kopf.nc.salz].map((x) => Buffer.from(x, 'base64'));
  zus(salze[0].length === 16 && !salze[0].equals(salze[1]) && salze.every((x) => !x.equals(Buffer.alloc(16))), 'Salze zufällig und je Schlüssel verschieden');
  zus(kopf.kdf.N >= 1 << 17 && kopf.kdf.r >= 8, 'scrypt-Stärke N=2^17, r=8');
  const alle = fs.readdirSync(d).map((x) => fs.readFileSync(path.join(d, x === 'belege' ? 'kopf.json' : x))).map(String).join('');
  zus(!alle.includes('DE89') && !alle.includes('geheim-passwort') && !alle.includes(notfallcode.replace(/-/g, '')), 'Kein Klartext auf der Platte');
  if (process.platform !== 'win32') zus((fs.statSync(path.join(d, 'daten.bin')).mode & 0o077) === 0, 'Datei nur für den Besitzer lesbar');
  const id = crypto.randomUUID();
  t.belegSpeichern(id, Buffer.from('%PDF-1.4 Rechnung DE89'));
  zus(!fs.readFileSync(path.join(d, 'belege', id + '.bin')).includes('Rechnung'), 'Beleg verschlüsselt');
  t.daten().x = 1; t.speichern();
  t.sperren();
  zus(!t.offen() && await wirft(() => t.daten()), 'Gesperrt: keine Daten');
  zus(await wirft(() => t.entsperren('falsch-falsch-1'), /stimmt nicht/), 'Falsches Passwort');
  await t.entsperren('Gelbe-Tulpen-blühen-1');
  zus(t.daten().geheim.includes('DE89') && t.daten().x === 1, 'Entsperrt, Daten da');
  zus(t.belegLesen(id).toString().includes('Rechnung'), 'Beleg lesbar');
  // Beleg in fremden Slot kopiert → GCM/AAD schlägt an
  const id2 = crypto.randomUUID(); fs.copyFileSync(path.join(d, 'belege', id + '.bin'), path.join(d, 'belege', id2 + '.bin'));
  zus(await wirft(() => t.belegLesen(id2)), 'Vertauschter Beleg wird erkannt');
  fs.unlinkSync(path.join(d, 'belege', id2 + '.bin'));
  zus(await wirft(() => t.belegPfad('../kopf')), 'Pfad-Trick bei Beleg-ID abgelehnt');
  // Manipulation
  const roh = fs.readFileSync(path.join(d, 'daten.bin')); const kaputt = Buffer.from(roh); kaputt[40] ^= 1;
  fs.writeFileSync(path.join(d, 'daten.bin'), kaputt); t.sperren();
  zus(await wirft(() => t.entsperren('Gelbe-Tulpen-blühen-1'), /entschlüsseln/) && !t.offen(), 'Veränderte Daten erkannt, bleibt gesperrt');
  fs.writeFileSync(path.join(d, 'daten.bin'), roh);
  // Passwort ändern
  await t.entsperren('Gelbe-Tulpen-blühen-1');
  zus(await wirft(() => t.passwortAendern('falsch-falsch-1', 'neues-passwort-22')), 'Ändern mit falschem alten Passwort abgelehnt');
  await t.passwortAendern('Gelbe-Tulpen-blühen-1', 'neues-passwort-22'); t.sperren();
  zus(await wirft(() => t.entsperren('Gelbe-Tulpen-blühen-1')), 'Altes Passwort gilt nicht mehr');
  await t.entsperren('neues-passwort-22'); zus(t.offen(), 'Neues Passwort gilt');
  t.sperren();
  // Notfallcode
  zus(notfallcodeNorm(notfallcode.toLowerCase().replace(/-/g, ' ')) === notfallcode, 'Notfallcode: Kleinschreibung/Leerzeichen egal');
  zus(await wirft(() => t.notfall('AAAAA-AAAAA-AAAAA-AAAAA-AAAAA', 'drittes-passwort-3'), /Notfallcode/), 'Falscher Notfallcode');
  await t.notfall(notfallcode, 'drittes-passwort-3'); zus(t.offen() && t.daten().x === 1, 'Notfallcode öffnet');
  t.sperren(); await t.entsperren('drittes-passwort-3'); zus(t.offen(), 'Danach gilt das neue Passwort');
  // Notfallcode erneuern
  const { notfallcode: nc2 } = await t.notfallcodeErneuern('drittes-passwort-3');
  t.sperren();
  zus(await wirft(() => t.notfall(notfallcode, 'viertes-passwort-4')), 'Alter Notfallcode ungültig');
  await t.notfall(nc2, 'viertes-passwort-4'); zus(t.offen(), 'Neuer Notfallcode gilt');
  // Sicherung
  const sich = t.sicherung();
  zus(!sich.includes('DE89') && !sich.includes('Rechnung'), 'Sicherung ohne Klartext');
  const d2 = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tr2-'));
  const t2 = new Tresor(d2);
  t2.sicherungEinspielen(sich);
  zus(await wirft(() => t2.sicherungEinspielen(sich), /schon ein Tresor/), 'Kein Überschreiben eines bestehenden Tresors');
  await t2.notfall(nc2, 'fuenftes-passwort-5');
  zus(t2.daten().x === 1 && t2.belegLesen(id).toString().includes('Rechnung'), 'Wiederhergestellt auf neuem Computer (Notfallcode)');
  const d3 = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tr3-')); const t3 = new Tresor(d3); t3.sicherungEinspielen(sich);
  await t3.entsperren('viertes-passwort-4'); zus(t3.offen(), 'Wiederhergestellt mit Passwort');
  // Bösartige Sicherung
  const boese = zip.schreiben([{ name: 'format.txt', daten: Buffer.from('lsv07kasse-sicherung/1'), packen: false }, { name: 'kopf.json', daten: fs.readFileSync(path.join(d, 'kopf.json')), packen: false }, { name: 'daten.bin', daten: roh, packen: false }, { name: 'belege/../../x.bin', daten: Buffer.from('x'), packen: false }]);
  const d4 = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tr4-'));
  zus(await wirft(() => new Tresor(d4).sicherungEinspielen(boese), /Unzulässiger Name/) && !fs.existsSync(path.join(require('os').tmpdir(), 'x.bin')), 'Pfad-Trick in Sicherung abgelehnt');
  const fremd = zip.schreiben([{ name: 'format.txt', daten: Buffer.from('lsv07kasse-sicherung/1'), packen: false }, { name: 'kopf.json', daten: fs.readFileSync(path.join(d, 'kopf.json')), packen: false }, { name: 'daten.bin', daten: roh, packen: false }, { name: 'autostart.sh', daten: Buffer.from('x'), packen: false }]);
  zus(await wirft(() => new Tresor(d4).sicherungEinspielen(fremd), /Unerwarteter/), 'Fremde Datei in Sicherung abgelehnt');
  const krumm = Buffer.from(sich); krumm[200] ^= 0xff;
  zus(await wirft(() => new Tresor(d4).sicherungEinspielen(krumm)), 'Beschädigte Sicherung abgelehnt');
  zus(!new Tresor(d4).existiert(), 'Nach Fehlern kein halber Tresor');
  // Manipulierte Schlüsselableitung im Kopf (herabgesetzt) → abgelehnt
  const kp = path.join(d, 'kopf.json'); const kopfRoh = fs.readFileSync(kp);
  const k2 = JSON.parse(kopfRoh); k2.kdf.N = 1 << 10; fs.writeFileSync(kp, JSON.stringify(k2));
  t.sperren(); zus(await wirft(() => t.entsperren('viertes-passwort-4'), /ungültige Schlüsselableitung/), 'Herabgesetzte Schlüsselableitung abgelehnt');
  fs.writeFileSync(kp, kopfRoh);
  // Sicherung mit gepacktem Eintrag (Zip-Bombe möglich) → abgelehnt
  const gepackt = zip.schreiben([{ name: 'format.txt', daten: Buffer.from('lsv07kasse-sicherung/1'), packen: false }, { name: 'kopf.json', daten: kopfRoh, packen: false }, { name: 'daten.bin', daten: Buffer.alloc(5000), packen: true }]);
  zus(await wirft(() => new Tresor(d4).sicherungEinspielen(gepackt)), 'Gepackte (nicht eigene) Sicherung abgelehnt');
  // Bremse
  t.sperren();
  for (let i = 0; i < 4; i++) await wirft(() => t.entsperren('falsch-falsch-' + i));
  const tb = Date.now(); await wirft(() => t.entsperren('falsch-falsch-x'));
  zus(Date.now() - tb > 1900, '5. Fehlversuch wartet (' + (Date.now() - tb) + ' ms)');
  // ── Automatische Sicherung: immer nur die neueste, verschlüsselt ──
  const d6 = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tr6-')), ziel6 = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ziel6-'));
  const t6 = new Tresor(d6); await t6.einrichten('Gruene-Wiese-hinterm-Haus', { n: 1, iban: 'DE89370400440532013000' });
  zus(t6.geaendert === true, 'Nach Einrichten: Änderung vermerkt');
  const p6 = t6.sicherungSchreiben(ziel6, 'LSV07-Kasse-Sicherung.lsv07sicherung');
  zus(t6.geaendert === false && fs.existsSync(p6) && !fs.readFileSync(p6).includes('DE89'), 'Sicherung geschrieben, verschlüsselt');
  const alt6 = fs.readFileSync(p6);
  t6.daten().n = 2; t6.speichern(); zus(t6.geaendert === true, 'Speichern vermerkt Änderung');
  t6.sicherungSchreiben(ziel6, 'LSV07-Kasse-Sicherung.lsv07sicherung');
  zus(fs.readdirSync(ziel6).length === 1 && !fs.readFileSync(p6).equals(alt6), 'Neueste ersetzt die ältere (nur eine Datei im Ordner)');
  const d7 = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tr7-')); const t7 = new Tresor(d7); t7.sicherungEinspielen(fs.readFileSync(p6));
  await t7.entsperren('Gruene-Wiese-hinterm-Haus'); zus(t7.daten().n === 2, 'Automatische Sicherung lässt sich wiederherstellen (neuester Stand)');
  zus(await wirft(() => t6.sicherungSchreiben(path.join(ziel6, 'gibt-es-nicht'), 'x.lsv07sicherung'), /nicht erreichbar/) && t6.geaendert === false, 'Fehlender Ordner (USB-Stick weg): klare Meldung');
  t6.sperren(); zus(await wirft(() => t6.sicherungSchreiben(ziel6, 'y')), 'Gesperrt: keine Sicherung');
  for (const x of [d6, ziel6, d7]) fs.rmSync(x, { recursive: true, force: true });

  // ── Alles löschen ──
  const d5 = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tr5-')); const t5 = new Tresor(d5);
  await t5.einrichten('Blaue-Wolken-ziehen-5', { x: 1 }); const bid = crypto.randomUUID(); t5.belegSpeichern(bid, Buffer.from('%PDF-'));
  zus(!(await t5.passwortPruefen('falsch-falsch-9')) && await t5.passwortPruefen('Blaue-Wolken-ziehen-5') && t5.offen(), 'Passwort prüfen ohne Nebenwirkung');
  t5.allesLoeschen();
  const rest = fs.readdirSync(d5, { recursive: true }).filter((x) => fs.statSync(path.join(d5, x)).isFile());
  zus(!t5.existiert() && !t5.offen() && rest.length === 0, 'Alles löschen: keine Datei übrig (' + rest.join(',') + ')');
  await t5.einrichten('Neue-Kasse-anlegen-6', {}); zus(t5.offen(), 'Danach neu einrichten möglich');
  for (const x of [d, d2, d3, d4, d5]) fs.rmSync(x, { recursive: true, force: true });
  console.log(`\n${ok} bestanden, ${f.length} fehlgeschlagen`); f.forEach((x) => console.log('✗ ' + x)); process.exitCode = f.length ? 1 : 0;
})();
