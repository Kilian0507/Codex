'use strict';
/**
 * Die Fachlogik der Kasse — ohne Electron, damit sie sich für sich prüfen lässt.
 *
 * Grundsätze:
 *  - Nichts wird gelöscht. Falsches wird storniert (mit Grund), Bezahltes
 *    zurückgenommen (mit Grund). Alles steht im Protokoll.
 *  - Bezahlt = festgeschrieben: Betrag, Empfänger, IBAN, Zweck ändern sich
 *    danach nicht mehr. Belege dürfen noch dazukommen (z. B. Quittung).
 *  - Hat sich die IBAN einer Person seit der letzten Abrechnung geändert,
 *    gibt es keinen QR-Code, bis jemand das ausdrücklich bestätigt
 *    (Schutz vor untergeschobenen Kontonummern).
 */
const crypto = require('crypto');
const format = require('./format');
const qr = require('./qr');

class Fehler extends Error {}

const MAX_DATEI = 25 * 1024 * 1024;
const MAX_DATEIEN = 12;
const ART_NAME = { abrechnung: 'Abrechnung', sonder: 'Sonderabrechnung', rechnung: 'Rechnung' };
const BEREICH_NAME = { schwimmen: 'Schwimmen', triathlon: 'Triathlon', fitness: 'Fitness', sonder: 'Sonder' };

function jetzt() { return new Date().toISOString(); }
function heute() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function istDatum(s) { return typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z')); }
function cent(x) { return Math.round(Number(x) * 100) / 100; }
function eur(x) { return cent(x).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' €'; }
function txt(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, max); }
function ibanKurz(i) { i = String(i || ''); return i.length > 8 ? i.slice(0, 4) + ' … ' + i.slice(-4) : i; }

function leer() {
  return { v: 1, einrichtung: null, einstellungen: { sperre_min: 10 }, vorgaenge: [], importe: [], personen: {}, protokoll: [], zaehler: {} };
}

function log(s, was, ref) { s.protokoll.push({ am: jetzt(), was, ref: ref || '' }); }
function finde(s, id) { const v = s.vorgaenge.find((x) => x.id === id); if (!v) throw new Fehler('Vorgang nicht gefunden.'); return v; }
function verlauf(v, was) { v.verlauf.push({ am: jetzt(), was }); }

// ── Einrichtung ────────────────────────────────────────────────────────
function einrichten(s, vereinCode) {
  if (s.einrichtung) throw new Fehler('Die App ist schon eingerichtet.');
  const vpk = format.codeLesen(format.VEREIN_PRE, vereinCode);
  if (!vpk) throw new Fehler('Der Prüfschlüssel ist ungültig. Bitte im internen Bereich (Kassenwart → Kassen-App) kopieren und vollständig einfügen. Er beginnt mit „VEREIN1:“.');
  const { sk, pk } = format.appSchluesselErzeugen();
  s.einrichtung = {
    verein_pk: vpk.toString('base64'), verein_fp: format.fingerabdruck(vpk),
    app_sk: sk.toString('base64'), app_code: format.code(format.APP_PRE, pk), app_fp: format.fingerabdruck(pk), erstellt: jetzt(),
  };
  sk.fill(0);
  log(s, 'App eingerichtet. Prüfschlüssel des Vereins ' + s.einrichtung.verein_fp + ', App-Schlüssel ' + s.einrichtung.app_fp);
}
function vereinPk(s) { return Buffer.from(s.einrichtung.verein_pk, 'base64'); }

// ── Import ─────────────────────────────────────────────────────────────
/* Person für den IBAN-Vergleich: das Kürzel aus dem internen Bereich
   (pseudonym, ab 9.36.1), sonst E-Mail (ältere Dateien), sonst Name. */
function personKey(a) {
  const t = a.trainer || {};
  if (typeof t.person === 'string' && /^[a-f0-9]{16,64}$/.test(t.person)) return 'p:' + t.person;
  return String(t.email || t.name || a.zahlung.empfaenger || '').trim().toLowerCase();
}
function zweckFuer(a) {
  if (a.art === 'sonder') return txt(`LSV07 Sonderabrechnung ${a.jahr} ${a.trainer.name} (${a.id})`, 140);
  return txt(`LSV07 Uebungsleiter ${BEREICH_NAME[a.bereich] || a.bereich} ${a.quartal}/${a.jahr} ${a.trainer.name} (${a.id})`, 140);
}
function abrechnungPruefen(a) {
  const ok = a && typeof a === 'object' && /^A\d{1,10}$/.test(a.id) && ['quartal', 'sonder'].includes(a.art)
    && a.zahlung && typeof a.zahlung === 'object' && a.summen && Number.isFinite(Number(a.summen.gesamt)) && a.trainer && typeof a.trainer === 'object';
  if (!ok) throw new Fehler('Die Datei enthält eine unvollständige Abrechnung.');
}

/**
 * Eine Export-Datei einlesen.
 * @returns {{neu:string[], gleich:string[], aktualisiert:string[], hinweise:string[], kopf:object}}
 */
function importieren(s, text) {
  if (!s.einrichtung) throw new Fehler('Bitte zuerst einrichten.');
  let r;
  const sk = Buffer.from(s.einrichtung.app_sk, 'base64');
  try { r = format.oeffnen(text, sk, vereinPk(s)); } catch (e) { throw new Fehler(e.message); } finally { sk.fill(0); }
  const d = r.inhalt;
  if (!d || d.typ !== 'abrechnungen' || !Array.isArray(d.abrechnungen) || typeof d.export_id !== 'string') throw new Fehler('Unbekannter Inhalt in der Datei.');
  /* Dieselbe Datei nochmal: kein Abbruch mehr (1.0.2). Vorhandenes wird
     über die Vorgangsnummer erkannt und nicht doppelt angelegt; endgültig
     Gelöschtes kommt so aber wieder herein. */
  const frueher = s.importe.find((i) => i.export_id === d.export_id);
  d.abrechnungen.forEach(abrechnungPruefen);

  const erg = { neu: [], gleich: [], aktualisiert: [], storniert: [], hinweise: [], kopf: r.kopf, schon: !!frueher };
  const inDatei = new Set();
  for (const a of d.abrechnungen) {
    inDatei.add(a.id);
    const ib = qr.iban(a.zahlung.iban);
    const felder = {
      empfaenger: txt(a.zahlung.empfaenger || a.trainer.name, 70), iban: ib || txt(a.zahlung.iban, 40), bic: txt(a.zahlung.bic, 11),
      betrag: cent(a.summen.gesamt), zweck: zweckFuer(a),
    };
    const alt = s.vorgaenge.find((v) => v.id === a.id);
    const pk = personKey(a);
    if (alt && alt.status === 'storniert') {
      // Bleibt storniert, auch wenn der interne Bereich sie weiter als offen führt
      erg.storniert.push(a.id);
      erg.hinweise.push(`${a.id} (${alt.empfaenger}) ist hier storniert und bleibt es. Zum erneuten Einlesen erst unter „Storniert“ endgültig löschen.`);
      continue;
    }
    if (alt) {
      const anders = ['empfaenger', 'iban', 'betrag'].filter((k) => String(alt[k]) !== String(felder[k]));
      if (!anders.length) { erg.gleich.push(a.id); alt.abrechnung = a; continue; }
      if (alt.status !== 'offen') {
        erg.hinweise.push(`${a.id} (${a.trainer.name}) ist hier schon bezahlt, die Datei nennt aber andere Werte (${anders.join(', ')}). Nichts geändert — bitte prüfen.`);
        continue;
      }
      const was = anders.map((k) => k === 'betrag' ? `Betrag ${eur(alt.betrag)} → ${eur(felder.betrag)}` : k === 'iban' ? `IBAN ${ibanKurz(alt.iban)} → ${ibanKurz(felder.iban)}` : `Empfänger ${alt.empfaenger} → ${felder.empfaenger}`).join(', ');
      Object.assign(alt, felder, { abrechnung: a });
      if (anders.includes('iban')) alt.warnungen = alt.warnungen.filter((w) => w.art !== 'iban_geaendert').concat([{ art: 'iban_geaendert', text: `IBAN geändert: ${was}`, bestaetigt: false }]);
      verlauf(alt, 'Aus neuer Export-Datei aktualisiert: ' + was);
      log(s, `${a.id} aktualisiert: ${was}`, a.id);
      erg.aktualisiert.push(a.id);
      continue;
    }
    const v = {
      id: a.id, art: a.art === 'sonder' ? 'sonder' : 'abrechnung', status: 'offen', ...felder,
      datum: String(a.genehmigt_am || '').slice(0, 10) || heute(), person: pk,
      abrechnung: a, dateien: [], warnungen: [], angelegt_am: jetzt(), verlauf: [],
    };
    if (!ib) v.warnungen.push({ art: 'iban_ungueltig', text: 'Die IBAN ist ungültig. Bitte die Person bitten, die Stammdaten im internen Bereich zu berichtigen.', bestaetigt: false });
    const bekannt = s.personen[pk];
    if (ib && bekannt && bekannt.iban !== ib) {
      v.warnungen.push({ art: 'iban_geaendert', text: `Die IBAN ist anders als bei der letzten Zahlung an diese Person (bisher ${ibanKurz(bekannt.iban)}, jetzt ${ibanKurz(ib)}). Vor dem Überweisen bei der Person nachfragen — nicht per E-Mail, sondern telefonisch oder persönlich.`, bestaetigt: false });
    }
    verlauf(v, 'Aus Export-Datei vom ' + String(r.kopf.erstellt).slice(0, 10) + ' übernommen');
    s.vorgaenge.push(v);
    erg.neu.push(a.id);
  }
  // Offene, die in einer NEUEREN Datei fehlen: vermutlich im internen Bereich schon bezahlt.
  // Eine ältere Datei (nachträglich eingelesen) sagt darüber nichts.
  const neueste = s.importe.reduce((m, i) => (String(i.erstellt) > m ? String(i.erstellt) : m), '');
  if (String(r.kopf.erstellt) >= neueste) for (const v of s.vorgaenge) {
    if (v.status !== 'offen' || v.art === 'rechnung' || inDatei.has(v.id)) continue;
    v.fehlt_seit = r.kopf.erstellt;
    erg.hinweise.push(`${v.id} (${v.empfaenger}) ist hier noch offen, fehlt aber in dieser Datei — im internen Bereich schon bezahlt oder zurückgenommen?`);
  }
  for (const id of inDatei) { const v = s.vorgaenge.find((x) => x.id === id); if (v) delete v.fehlt_seit; }
  if (frueher) erg.hinweise.unshift(`Diese Datei wurde schon am ${frueher.am.slice(0, 10)} eingelesen.` + (erg.neu.length ? '' : ' Nichts Neues darin.'));
  s.importe.push({ export_id: d.export_id, am: jetzt(), erstellt: r.kopf.erstellt, von: txt(d.exportiert_von, 80), anzahl: d.abrechnungen.length, neu: erg.neu.length, wiederholt: !!frueher });
  log(s, `Export-Datei vom ${String(r.kopf.erstellt).slice(0, 16).replace('T', ' ')} eingelesen${frueher ? ' (erneut)' : ''}: ${erg.neu.length} neu, ${erg.aktualisiert.length} aktualisiert, ${erg.gleich.length} unverändert` + (erg.storniert.length ? `, ${erg.storniert.length} storniert` : ''));
  return erg;
}

// ── Rechnungen/Belege ─────────────────────────────────────────────────
function dateiTyp(buf) {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'image/png';
  const ft = buf.subarray(4, 12).toString('latin1');
  if (/^ftyp(heic|heix|mif1|msf1|hevc)/.test(ft)) return 'image/heic';
  return null;
}
function dateiNamePruefen(n) { return txt(String(n || 'Beleg').split(/[\\/]/).pop(), 120) || 'Beleg'; }

/** Datei in den Tresor legen; liefert den Eintrag. */
function dateiAblegen(t, datei) {
  const inhalt = datei.inhalt;
  if (!Buffer.isBuffer(inhalt) || !inhalt.length) throw new Fehler('Leere Datei.');
  if (inhalt.length > MAX_DATEI) throw new Fehler('Die Datei ist größer als 25 MB.');
  const typ = dateiTyp(inhalt);
  if (!typ) throw new Fehler(`„${dateiNamePruefen(datei.name)}“ ist kein Foto (JPG, PNG, HEIC) und kein PDF.`);
  const id = crypto.randomUUID();
  t.belegSpeichern(id, inhalt);
  return { id, name: dateiNamePruefen(datei.name), typ, groesse: inhalt.length, sha256: crypto.createHash('sha256').update(inhalt).digest('hex'), am: jetzt() };
}

/**
 * Betrag aus der Eingabe — eindeutig oder gar nicht:
 *   12,50 · 1.234,50 · 1.234 (deutsch) · 12.50 (Punkt als Komma, höchstens 2 Stellen).
 * Alles andere wird abgelehnt statt geraten (sonst würde aus „12.50“ 1.250 €).
 */
function betragLesen(e) {
  const s = String(e == null ? '' : e).replace(/[\s€]/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) return cent(s.replace(/\./g, '').replace(',', '.'));
  if (/^\d+(,\d{1,2})?$/.test(s)) return cent(s.replace(',', '.'));
  if (/^\d+\.\d{1,2}$/.test(s)) return cent(s);
  return NaN;
}

function rechnungFelder(f) {
  const betrag = betragLesen(f.betrag);
  const empfaenger = txt(f.empfaenger, 70);
  const ib = qr.iban(f.iban);
  const zweck = txt(f.zweck, 140);
  const datum = f.datum || heute();
  const faellig = f.faellig ? String(f.faellig) : '';
  if (!(betrag >= 0.01) || betrag > 999999.99) throw new Fehler('Bitte einen gültigen Betrag eingeben, z. B. 49,90.');
  if (!empfaenger) throw new Fehler('Bitte den Empfänger eingeben.');
  if (!ib) throw new Fehler('Die IBAN ist nicht gültig. Bitte prüfen (Tippfehler?).');
  if (!zweck) throw new Fehler('Bitte den Zweck eingeben (z. B. „Rechnung 4711 Schwimmbretter“).');
  if (!istDatum(datum)) throw new Fehler('Das Datum ist ungültig.');
  if (faellig && !istDatum(faellig)) throw new Fehler('Das Zahlungsziel ist ungültig.');
  return { betrag, empfaenger, iban: ib, bic: '', zweck, datum, faellig };
}

function rechnungAnlegen(t, f, dateien = []) {
  const s = t.daten();
  const felder = rechnungFelder(f);
  if (dateien.length > MAX_DATEIEN) throw new Fehler(`Höchstens ${MAX_DATEIEN} Dateien.`);
  const abgelegt = dateien.map((d) => dateiAblegen(t, d));
  const id = 'R' + crypto.randomBytes(4).toString('hex').toUpperCase();
  const v = { id, art: 'rechnung', status: 'offen', ...felder, person: felder.iban, dateien: abgelegt, warnungen: [], angelegt_am: jetzt(), verlauf: [] };
  const bekannt = Object.values(s.personen).find((p) => p.name && p.name.toLowerCase() === felder.empfaenger.toLowerCase());
  if (bekannt && bekannt.iban !== felder.iban) v.warnungen.push({ art: 'iban_geaendert', text: `An „${felder.empfaenger}“ ging zuletzt Geld auf ${ibanKurz(bekannt.iban)} — jetzt ${ibanKurz(felder.iban)}. Bitte prüfen.`, bestaetigt: false });
  verlauf(v, `Angelegt: ${eur(felder.betrag)} an ${felder.empfaenger}` + (abgelegt.length ? `, ${abgelegt.length} Datei(en)` : ''));
  s.vorgaenge.push(v);
  log(s, `Rechnung ${id} angelegt: ${eur(felder.betrag)} an ${felder.empfaenger} — ${felder.zweck}`, id);
  return v;
}

function rechnungAendern(t, id, f) {
  const s = t.daten(); const v = finde(s, id);
  if (v.art !== 'rechnung') throw new Fehler('Abrechnungen kommen aus dem internen Bereich und werden dort geändert.');
  if (v.status !== 'offen') throw new Fehler('Nur offene Rechnungen lassen sich ändern.');
  const neu = rechnungFelder(f);
  const was = ['betrag', 'empfaenger', 'iban', 'zweck', 'datum', 'faellig'].filter((k) => String(v[k] || '') !== String(neu[k] || ''))
    .map((k) => `${k === 'faellig' ? 'Zahlungsziel' : k}: ${k === 'betrag' ? eur(v[k]) : k === 'iban' ? ibanKurz(v[k]) : (v[k] || '–')} → ${k === 'betrag' ? eur(neu[k]) : k === 'iban' ? ibanKurz(neu[k]) : (neu[k] || '–')}`);
  if (!was.length) return v;
  Object.assign(v, neu, { person: neu.iban });
  if (was.some((w) => w.startsWith('iban'))) v.warnungen = v.warnungen.filter((w) => w.art !== 'iban_geaendert');
  verlauf(v, 'Geändert: ' + was.join('; '));
  log(s, `${id} geändert: ${was.join('; ')}`, id);
  return v;
}

function dateiHinzufuegen(t, id, datei) {
  const s = t.daten(); const v = finde(s, id);
  if (v.status === 'storniert') throw new Fehler('Der Vorgang ist storniert.');
  if (v.dateien.length >= MAX_DATEIEN) throw new Fehler(`Höchstens ${MAX_DATEIEN} Dateien.`);
  const e = dateiAblegen(t, datei);
  v.dateien.push(e);
  verlauf(v, `Datei „${e.name}“ hinzugefügt` + (v.status === 'bezahlt' ? ' (nach der Zahlung)' : ''));
  log(s, `${id}: Datei „${e.name}“ hinzugefügt`, id);
  return e;
}
function dateiEntfernen(t, id, dateiId) {
  const s = t.daten(); const v = finde(s, id);
  if (v.status !== 'offen') throw new Fehler('Nach der Zahlung bleiben die Belege — für die Nachvollziehbarkeit.');
  const i = v.dateien.findIndex((d) => d.id === dateiId);
  if (i < 0) throw new Fehler('Datei nicht gefunden.');
  const [e] = v.dateien.splice(i, 1);
  (v.entfernt = v.entfernt || []).push({ ...e, entfernt_am: jetzt() });   // Datei bleibt im Tresor
  verlauf(v, `Datei „${e.name}“ entfernt`);
  log(s, `${id}: Datei „${e.name}“ entfernt`, id);
}

// ── Bezahlen ───────────────────────────────────────────────────────────
function offeneWarnung(v) { return v.warnungen.find((w) => !w.bestaetigt); }

function warnungBestaetigen(t, id, art, wie) {
  const s = t.daten(); const v = finde(s, id);
  const w = v.warnungen.find((x) => x.art === art && !x.bestaetigt);
  if (!w) throw new Fehler('Keine offene Warnung.');
  if (art === 'iban_ungueltig') throw new Fehler('Eine ungültige IBAN lässt sich nicht bestätigen. Bitte im internen Bereich berichtigen lassen und neu exportieren.');
  const notiz = txt(wie, 200);
  if (notiz.length < 5) throw new Fehler('Bitte kurz notieren, wie die IBAN geprüft wurde (z. B. „telefonisch mit Anna bestätigt“).');
  w.bestaetigt = true; w.bestaetigt_am = jetzt(); w.wie = notiz;
  verlauf(v, 'Neue IBAN bestätigt: ' + notiz);
  log(s, `${id}: neue IBAN ${ibanKurz(v.iban)} bestätigt — ${notiz}`, id);
}

/** Girocode → { svg, text } oder { fehler }. */
function qrFuer(s, id) {
  const v = finde(s, id);
  if (v.status !== 'offen') return { fehler: 'Nur für offene Vorgänge.' };
  const w = offeneWarnung(v);
  if (w) return { fehler: w.text, warnung: w.art };
  const e = qr.epc({ name: v.empfaenger, iban: v.iban, bic: v.bic, betrag: v.betrag, zweck: v.zweck });
  if (e.fehler) return { fehler: e.fehler };
  return { svg: qr.svg(e.text, 260), text: e.text };
}

function naechsteNummer(s, jahr) { s.zaehler[jahr] = (s.zaehler[jahr] || 0) + 1; return `${jahr}-${String(s.zaehler[jahr]).padStart(3, '0')}`; }

function bezahlt(t, id, datum, wie) {
  const s = t.daten(); const v = finde(s, id);
  if (v.status !== 'offen') throw new Fehler('Der Vorgang ist nicht offen.');
  const w = offeneWarnung(v);
  if (w) throw new Fehler(w.text);
  datum = datum || heute();
  if (!istDatum(datum)) throw new Fehler('Das Datum ist ungültig.');
  if (datum > heute()) throw new Fehler('Das Zahldatum liegt in der Zukunft.');
  v.status = 'bezahlt'; v.bezahlt_am = datum; v.jahr = Number(datum.slice(0, 4)); v.nummer = naechsteNummer(s, v.jahr);
  v.gebucht_am = jetzt();
  if (v.art !== 'rechnung' && v.person) s.personen[v.person] = { iban: v.iban, name: v.empfaenger, seit: datum };
  else if (v.art === 'rechnung') s.personen['r:' + v.empfaenger.toLowerCase()] = { iban: v.iban, name: v.empfaenger, seit: datum };
  const zusatz = wie ? ' — ' + txt(wie, 120) : '';
  verlauf(v, `Bezahlt am ${datum}, Belegnummer ${v.nummer}${zusatz}`);
  log(s, `${id} bezahlt: ${eur(v.betrag)} an ${v.empfaenger} (${ibanKurz(v.iban)}), Belegnummer ${v.nummer}${zusatz}`, id);
  return v;
}
function zuruecknehmen(t, id, grund) {
  const s = t.daten(); const v = finde(s, id);
  if (v.status !== 'bezahlt') throw new Fehler('Nur bezahlte Vorgänge lassen sich zurücknehmen.');
  grund = txt(grund, 200);
  if (grund.length < 5) throw new Fehler('Bitte einen Grund angeben.');
  verlauf(v, `Zahlung zurückgenommen (war ${v.nummer} vom ${v.bezahlt_am}): ${grund}`);
  log(s, `${id}: Zahlung ${v.nummer} zurückgenommen — ${grund}`, id);
  (v.frueher = v.frueher || []).push({ nummer: v.nummer, bezahlt_am: v.bezahlt_am, zurueck_am: jetzt(), grund });
  v.status = 'offen'; delete v.bezahlt_am; delete v.nummer; delete v.jahr;
  return v;
}
function stornieren(t, id, grund) {
  const s = t.daten(); const v = finde(s, id);
  if (v.status !== 'offen') throw new Fehler('Nur offene Vorgänge lassen sich stornieren.');
  grund = txt(grund, 200);
  if (grund.length < 5) throw new Fehler('Bitte einen Grund angeben.');
  v.status = 'storniert'; v.storniert_am = jetzt(); v.storno_grund = grund;
  verlauf(v, 'Storniert: ' + grund);
  log(s, `${id} storniert: ${grund}`, id);
}

/**
 * Stornierten Vorgang endgültig löschen — samt seiner Belege im Tresor.
 * Nur Storniertes (Bezahltes bleibt für die Kasse aufbewahrt). Im
 * Protokoll bleibt eine Zeile, dass gelöscht wurde. Danach lässt sich die
 * Abrechnung aus einer Export-Datei wieder einlesen.
 */
function endgueltigLoeschen(t, id) {
  const s = t.daten(); const v = finde(s, id);
  if (v.status !== 'storniert') throw new Fehler('Endgültig löschen lässt sich nur ein stornierter Vorgang.');
  for (const d of [...(v.dateien || []), ...(v.entfernt || [])]) t.belegLoeschen(d.id);
  s.vorgaenge = s.vorgaenge.filter((x) => x !== v);
  log(s, `${id} endgültig gelöscht (war storniert: ${v.storno_grund || '–'}; ${eur(v.betrag)} an ${v.empfaenger})`, id);
}
function stornierte(s) {
  return s.vorgaenge.filter((v) => v.status === 'storniert').sort((a, b) => String(b.storniert_am || '').localeCompare(String(a.storniert_am || ''))).map(kurz);
}

// ── Sicht für die Oberfläche ────────────────────────────────────────────
function kurz(v) {
  return {
    id: v.id, art: v.art, art_name: ART_NAME[v.art], status: v.status, empfaenger: v.empfaenger, iban: v.iban, bic: v.bic,
    betrag: v.betrag, zweck: v.zweck, datum: v.datum, bezahlt_am: v.bezahlt_am || null, nummer: v.nummer || null, jahr: v.jahr || null,
    warnung: offeneWarnung(v) || null, dateien: v.dateien.length, fehlt_seit: v.fehlt_seit || null,
    storniert_am: v.storniert_am || null, storno_grund: v.storno_grund || null,
    faellig: v.faellig || null, ueberfaellig: istUeberfaellig(v), notiz: v.notiz || '',
    beleg1: v.dateien[0] ? { id: v.dateien[0].id, typ: v.dateien[0].typ } : null,
    titel: v.art === 'rechnung' ? v.zweck : (v.art === 'sonder' ? `Sonderabrechnung ${v.abrechnung.jahr}` : `${BEREICH_NAME[v.abrechnung.bereich] || ''} ${v.abrechnung.quartal}/${v.abrechnung.jahr}`),
  };
}
function istUeberfaellig(v, h) { return v.status === 'offen' && !!v.faellig && v.faellig < (h || heute()); }
/* Überfällige zuerst, dann nach Zahlungsziel bzw. Datum. */
function offenSortieren(a, b) {
  return (istUeberfaellig(b) - istUeberfaellig(a)) || (a.faellig || a.datum || '').localeCompare(b.faellig || b.datum || '') || a.id.localeCompare(b.id);
}
function uebersicht(s) {
  const offen = s.vorgaenge.filter((v) => v.status === 'offen').sort(offenSortieren);
  const jahre = {};
  for (const v of s.vorgaenge) if (v.status === 'bezahlt') { const j = jahre[v.jahr] = jahre[v.jahr] || { jahr: v.jahr, anzahl: 0, summe: 0 }; j.anzahl++; j.summe = cent(j.summe + v.betrag); }
  return {
    offen: offen.map(kurz), offen_summe: cent(offen.reduce((x, v) => x + v.betrag, 0)),
    jahre: Object.values(jahre).sort((a, b) => b.jahr - a.jahr),
    storniert: s.vorgaenge.filter((v) => v.status === 'storniert').length,
    letzter_import: s.importe.length ? s.importe[s.importe.length - 1] : null,
    ueberfaellig: offen.filter((v) => istUeberfaellig(v)).length,
  };
}

// ── Suche über alles ───────────────────────────────────────────────────
function norm(x) { return String(x == null ? '' : x).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss'); }
function deDatum(d) { return d && /^\d{4}-\d\d-\d\d/.test(d) ? d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4) : ''; }
function heuhaufen(v) {
  const k = kurz(v);
  const b = cent(v.betrag).toFixed(2);
  return norm([v.id, v.nummer, v.empfaenger, v.iban, v.zweck, k.titel, v.datum, deDatum(v.datum), v.bezahlt_am, deDatum(v.bezahlt_am), v.faellig, deDatum(v.faellig),
    b, b.replace('.', ','), eur(v.betrag), v.notiz, v.storno_grund, ART_NAME[v.art], v.status,
    ...(v.dateien || []).map((d) => d.name), v.abrechnung && v.abrechnung.trainer ? v.abrechnung.trainer.name : ''].filter(Boolean).join(' \u0001 '));
}
/**
 * Suche: jedes Wort muss vorkommen (Name, Betrag, IBAN, Zweck, Belegnummer,
 * Datum, Notiz, Dateiname …) — über alle Jahre und Zustände.
 */
function suche(s, q) {
  const woerter = norm(q).split(/\s+/).filter(Boolean).slice(0, 8);
  if (!woerter.length) return [];
  const treffer = s.vorgaenge.filter((v) => {
    const h = heuhaufen(v); const hk = h.replace(/\s+/g, '');
    return woerter.every((w) => h.includes(w) || (w.length >= 4 && /^[a-z]{2}\d/.test(w) && hk.includes(w)));
  });
  return treffer.sort((a, b) => String(b.bezahlt_am || b.datum || '').localeCompare(String(a.bezahlt_am || a.datum || ''))).slice(0, 200).map(kurz);
}

// ── Zahlen für die Startseite ──────────────────────────────────────────
function statistik(s, h) {
  h = h || heute();
  const monat = h.slice(0, 7), jahrJetzt = Number(h.slice(0, 4));
  const summe = (l) => ({ anzahl: l.length, summe: cent(l.reduce((x, v) => x + v.betrag, 0)) });
  const offen = s.vorgaenge.filter((v) => v.status === 'offen');
  const bez = s.vorgaenge.filter((v) => v.status === 'bezahlt');
  const monate = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(jahrJetzt, Number(h.slice(5, 7)) - 1 - i, 1));
    const m = d.toISOString().slice(0, 7);
    monate.push({ monat: m, ...summe(bez.filter((v) => String(v.bezahlt_am).startsWith(m))) });
  }
  return {
    offen: summe(offen), ueberfaellig: summe(offen.filter((v) => istUeberfaellig(v, h))),
    warnungen: offen.filter((v) => offeneWarnung(v)).length,
    monat: summe(bez.filter((v) => String(v.bezahlt_am).startsWith(monat))),
    jahr: { ...summe(bez.filter((v) => v.jahr === jahrJetzt)), jahr: jahrJetzt },
    belege: s.vorgaenge.reduce((x, v) => x + v.dateien.length, 0),
    monate,
    naechste: offen.filter((v) => v.faellig).sort(offenSortieren).slice(0, 5).map(kurz),
  };
}

// ── Mehrere auf einmal ─────────────────────────────────────────────────
/** Jeder Vorgang für sich: Was nicht geht, steht mit Grund in „fehler“. */
function mehrfach(t, ids, aktion, wert) {
  if (!Array.isArray(ids) || !ids.length) throw new Fehler('Nichts ausgewählt.');
  if (ids.length > 500) throw new Fehler('Zu viele auf einmal.');
  if (aktion === 'stornieren' && txt(wert, 200).length < 5) throw new Fehler('Bitte einen Grund angeben.');
  const erg = { ok: [], fehler: [] };
  for (const id of [...new Set(ids.map(String))]) {
    try {
      if (aktion === 'bezahlt') bezahlt(t, id, wert);
      else if (aktion === 'stornieren') stornieren(t, id, wert);
      else throw new Fehler('Unbekannte Aktion.');
      erg.ok.push(id);
    } catch (e) { if (!(e instanceof Fehler)) throw e; erg.fehler.push({ id, text: e.message }); }
  }
  return erg;
}

// ── Notiz ──────────────────────────────────────────────────────────────
function notizSetzen(t, id, text) {
  const s = t.daten(); const v = finde(s, id);
  const n = String(text == null ? '' : text).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, 2000);
  if (n === (v.notiz || '')) return v;
  if (n) v.notiz = n; else delete v.notiz;
  verlauf(v, n ? 'Notiz geändert' : 'Notiz gelöscht');
  log(s, `${id}: Notiz ${n ? 'geändert' : 'gelöscht'}`, id);
  return v;
}
function jahr(s, j) {
  j = Number(j);
  return s.vorgaenge.filter((v) => v.status === 'bezahlt' && v.jahr === j).sort((a, b) => a.nummer.localeCompare(b.nummer)).map(kurz);
}
function detail(s, id) {
  const v = finde(s, id);
  return { ...kurz(v), abrechnung: v.abrechnung || null, dateien: v.dateien, entfernt: v.entfernt || [], warnungen: v.warnungen, verlauf: v.verlauf,
    frueher: v.frueher || [], storno_grund: v.storno_grund || null, iban_lesbar: qr.ibanLesbar(v.iban), notiz: v.notiz || '' };
}

module.exports = {
  Fehler, leer, einrichten, betragLesen, importieren, rechnungAnlegen, rechnungAendern, dateiHinzufuegen, dateiEntfernen, warnungBestaetigen,
  qrFuer, bezahlt, zuruecknehmen, stornieren, endgueltigLoeschen, stornierte, uebersicht, jahr, detail, finde, eur, heute, dateiTyp, ibanKurz, MAX_DATEI, ART_NAME, BEREICH_NAME,
  suche, statistik, mehrfach, notizSetzen, istUeberfaellig, kurz, cent, txt, istDatum,
};
