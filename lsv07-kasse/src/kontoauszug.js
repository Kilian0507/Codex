'use strict';
/**
 * Kontoauszug einlesen und offene Vorgänge zuordnen.
 *
 *  - CSV aus dem Online-Banking (Sparkasse, Volksbank, DKB, ING, Commerzbank,
 *    Postbank … — Spalten werden an ihren Überschriften erkannt), UTF-8 oder
 *    Windows-1252, Trenner ; , oder Tab.
 *  - CAMT.053 / CAMT.052 (XML), auch mehrere in einer ZIP-Datei.
 *
 * Der Auszug wird nur im Speicher gelesen und nicht gespeichert. Zugeordnet
 * wird nur vorgeschlagen; bezahlt wird erst nach Bestätigung.
 */
const zlib = require('zlib');
const qr = require('./qr');

class AuszugFehler extends Error {}
const MAX = 20 * 1024 * 1024;
const MAX_ZEILEN = 20000;

// ── Hilfen ─────────────────────────────────────────────────────────────
function dekodieren(buf) {
  if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) return buf.subarray(3).toString('utf8');
  if (buf[0] === 0xFF && buf[1] === 0xFE) return buf.subarray(2).toString('utf16le');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { /* weiter */ }
  try { return new TextDecoder('windows-1252').decode(buf); } catch (e) { return buf.toString('latin1'); }
}
function datumLesen(s) {
  s = String(s || '').trim();
  let m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(s);
  if (m) { const j = m[3].length === 2 ? '20' + m[3] : m[3]; return `${j}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return null;
}
/** „-1.234,56“, „1234,56-“, „-49.90“, „49,90 €“ → Zahl (oder NaN). */
function betragLesen(s) {
  let t = String(s || '').replace(/[\s\u00a0€]|EUR/g, '');
  let neg = false;
  if (/^[-−]/.test(t)) { neg = true; t = t.slice(1); } else if (/^\+/.test(t)) t = t.slice(1);
  if (/-$/.test(t)) { neg = true; t = t.slice(0, -1); }
  let n;
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(t) || /^\d+,\d{1,2}$/.test(t)) n = Number(t.replace(/\./g, '').replace(',', '.'));
  else if (/^\d{1,3}(,\d{3})*\.\d{1,2}$/.test(t) || /^\d+\.\d{1,2}$/.test(t)) n = Number(t.replace(/,/g, ''));
  else if (/^\d+$/.test(t)) n = Number(t);
  else return NaN;
  return Math.round((neg ? -n : n) * 100) / 100;
}
function ohneUmlaut(s) { return String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9/]+/g, ' ').trim(); }

// ── CSV ────────────────────────────────────────────────────────────────
function csvZeilen(text, trenner) {
  const zeilen = []; let z = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
    } else if (c === '"' && f === '') q = true;
    else if (c === trenner) { z.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      z.push(f); zeilen.push(z); z = []; f = '';
      if (zeilen.length > MAX_ZEILEN + 50) throw new AuszugFehler('Der Kontoauszug hat zu viele Zeilen.');
    } else f += c;
  }
  if (f !== '' || z.length) { z.push(f); zeilen.push(z); }
  return zeilen;
}
const SPALTEN = {
  datum: ['buchungstag', 'buchungsdatum', 'buchung', 'datum', 'wertstellung', 'valutadatum', 'valuta', 'wertstellungsdatum'],
  betrag: ['betrag', 'betrag eur', 'betrag euro', 'umsatz', 'umsatz eur', 'umsatz in eur', 'betrag in eur', 'betrag (eur)', 'betrag eur '],
  soll: ['soll', 'soll eur', 'ausgang', 'belastung'],
  haben: ['haben', 'haben eur', 'eingang', 'gutschrift'],
  sh: ['soll/haben', 's/h', 'soll haben', 'kennzeichen'],
  name: ['beguenstigter/zahlungspflichtiger', 'name zahlungsbeteiligter', 'zahlungsempfanger', 'zahlungsempfanger*in', 'empfanger', 'auftraggeber/empfanger', 'auftraggeber / begunstigter', 'begunstigter / auftraggeber', 'begunstigter/auftraggeber', 'name', 'zahlungspflichtige*r', 'gegenkonto name', 'beguenstigter', 'begunstigter', 'empfanger/auftraggeber', 'auftraggeber/begunstigter'],
  iban: ['kontonummer/iban', 'iban zahlungsbeteiligter', 'iban', 'gegenkonto iban', 'konto', 'kontonummer', 'iban/kontonummer', 'iban / kontonummer', 'gegen iban'],
  zweck: ['verwendungszweck', 'vwz', 'buchungsdetails', 'beschreibung', 'zweck'],
};
function spalteFinden(kopf, namen) {
  const k = kopf.map(ohneUmlaut);
  for (const n of namen) { const i = k.indexOf(ohneUmlaut(n)); if (i >= 0) return i; }
  for (const n of namen) { const nn = ohneUmlaut(n); if (nn.length < 5) continue; const i = k.findIndex((x) => x.startsWith(nn)); if (i >= 0) return i; }
  return -1;
}
function csvLesen(text) {
  const erste = text.split(/\r?\n/).slice(0, 40);
  const trenner = [';', '\t', ','].map((t) => [t, erste.reduce((n, z) => n + z.split(t).length - 1, 0)]).sort((a, b) => b[1] - a[1])[0][0];
  const zeilen = csvZeilen(text, trenner);
  let kopfIdx = -1, sp = null;
  for (let i = 0; i < Math.min(40, zeilen.length); i++) {
    const k = zeilen[i];
    const s = { datum: spalteFinden(k, SPALTEN.datum), betrag: spalteFinden(k, SPALTEN.betrag), soll: spalteFinden(k, SPALTEN.soll), haben: spalteFinden(k, SPALTEN.haben),
      sh: spalteFinden(k, SPALTEN.sh), name: spalteFinden(k, SPALTEN.name), iban: spalteFinden(k, SPALTEN.iban), zweck: spalteFinden(k, SPALTEN.zweck) };
    if (s.datum >= 0 && (s.betrag >= 0 || s.soll >= 0)) { kopfIdx = i; sp = s; break; }
  }
  if (kopfIdx < 0) throw new AuszugFehler('In der CSV-Datei wurden keine Spalten für Datum und Betrag gefunden. Bitte im Online-Banking den Umsatz-Export als CSV (oder CAMT) wählen.');
  const aus = [];
  for (const z of zeilen.slice(kopfIdx + 1)) {
    if (z.length < 2 || z.every((x) => !String(x).trim())) continue;
    const datum = datumLesen(z[sp.datum]);
    if (!datum) continue;
    let betrag;
    if (sp.betrag >= 0) {
      betrag = betragLesen(z[sp.betrag]);
      if (sp.sh >= 0 && betrag > 0 && /^s/i.test(String(z[sp.sh]).trim())) betrag = -betrag;
    } else {
      const so = betragLesen(z[sp.soll]), ha = sp.haben >= 0 ? betragLesen(z[sp.haben]) : NaN;
      betrag = Number.isFinite(so) && so !== 0 ? -Math.abs(so) : ha;
    }
    if (!Number.isFinite(betrag)) continue;
    aus.push({ datum, betrag, name: sp.name >= 0 ? String(z[sp.name] || '').trim().slice(0, 140) : '', iban: sp.iban >= 0 ? qr.iban(z[sp.iban]) : '',
      zweck: sp.zweck >= 0 ? String(z[sp.zweck] || '').replace(/\s+/g, ' ').trim().slice(0, 400) : '' });
    if (aus.length > MAX_ZEILEN) throw new AuszugFehler('Der Kontoauszug hat zu viele Zeilen.');
  }
  return aus;
}

// ── CAMT (XML) ─────────────────────────────────────────────────────────
function entities(s) {
  return String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16) & 0x10FFFF))
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(Number(d) & 0x10FFFF)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
/** Tags ohne Namensraum-Präfix suchen. */
function tags(xml, name) {
  const re = new RegExp(`<(?:[A-Za-z0-9_]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[A-Za-z0-9_]+:)?${name}>`, 'g');
  const aus = []; let m;
  while ((m = re.exec(xml)) && aus.length < MAX_ZEILEN + 1) aus.push(m[1]);
  return aus;
}
function tag(xml, ...pfad) {
  let x = xml;
  for (const p of pfad) { const t = tags(x, p); if (!t.length) return ''; x = t[0]; }
  return entities(x.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}
function camtLesen(xml) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new AuszugFehler('Die XML-Datei enthält unzulässige Angaben (DOCTYPE).');
  if (!/<(?:[A-Za-z0-9_]+:)?(BkToCstmrStmt|BkToCstmrAcctRpt)[\s>]/.test(xml)) throw new AuszugFehler('Die XML-Datei ist kein CAMT-Kontoauszug.');
  const aus = [];
  for (const n of tags(xml, 'Ntry')) {
    if (aus.length > MAX_ZEILEN) throw new AuszugFehler('Der Kontoauszug hat zu viele Zeilen.');
    const sts = tag(n, 'Sts') || tag(n, 'Sts', 'Cd');
    if (/^(PDNG|INFO)$/i.test(sts)) continue;           // nur gebuchte
    const soll = tag(n, 'CdtDbtInd').toUpperCase() === 'DBIT';
    const datum = datumLesen(tag(n, 'BookgDt', 'Dt') || tag(n, 'BookgDt', 'DtTm') || tag(n, 'ValDt', 'Dt'));
    if (!datum) continue;
    const dets = tags(n, 'TxDtls');
    const teile = dets.length ? dets : [n];
    for (const d of teile) {
      const amt = dets.length > 1 ? (tag(d, 'AmtDtls', 'TxAmt', 'Amt') || tag(d, 'Amt')) : tag(n, 'Amt');
      const b = Number(amt);
      if (!Number.isFinite(b)) continue;
      const dSoll = dets.length && tag(d, 'CdtDbtInd') ? tag(d, 'CdtDbtInd').toUpperCase() === 'DBIT' : soll;
      // bei Ausgängen ist der Empfänger der Gläubiger (Cdtr)
      const partei = dSoll ? 'Cdtr' : 'Dbtr';
      const name = tag(d, 'RltdPties', partei, 'Nm') || tag(d, 'RltdPties', partei, 'Pty', 'Nm') || tag(d, 'RltdPties', 'Ultmt' + partei, 'Nm');
      const ib = qr.iban(tag(d, 'RltdPties', partei + 'Acct', 'Id', 'IBAN'));
      const zweck = tags(d, 'Ustrd').map((x) => entities(x).trim()).join(' ') || tag(d, 'RmtInf', 'Strd', 'CdtrRefInf', 'Ref') || tag(n, 'AddtlNtryInf');
      aus.push({ datum, betrag: Math.round((dSoll ? -b : b) * 100) / 100, name: name.slice(0, 140), iban: ib, zweck: zweck.replace(/\s+/g, ' ').trim().slice(0, 400) });
    }
  }
  return aus;
}

// ── ZIP (nur zum Lesen von CAMT-Paketen) ─────────────────────────────────
function zipLesen(buf) {
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new AuszugFehler('Die ZIP-Datei ist beschädigt.');
  const anzahl = buf.readUInt16LE(e + 10), cdPos = buf.readUInt32LE(e + 16);
  if (anzahl > 400) throw new AuszugFehler('Zu viele Dateien in der ZIP-Datei.');
  const aus = []; let p = cdPos, gesamt = 0;
  for (let k = 0; k < anzahl; k++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new AuszugFehler('Die ZIP-Datei ist beschädigt.');
    const methode = buf.readUInt16LE(p + 10), gr = buf.readUInt32LE(p + 20), roh = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), kl = buf.readUInt16LE(p + 32), lp = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nl).toString('utf8');
    p += 46 + nl + xl + kl;
    if (!/\.(xml|csv)$/i.test(name)) continue;
    gesamt += roh; if (roh > MAX || gesamt > 4 * MAX) throw new AuszugFehler('Die ZIP-Datei ist zu groß.');
    if (lp + 30 > buf.length || buf.readUInt32LE(lp) !== 0x04034b50) throw new AuszugFehler('Die ZIP-Datei ist beschädigt.');
    const start = lp + 30 + buf.readUInt16LE(lp + 26) + buf.readUInt16LE(lp + 28);
    const d = buf.subarray(start, start + gr);
    let inhalt;
    if (methode === 0) inhalt = Buffer.from(d);
    else if (methode === 8) { try { inhalt = zlib.inflateRawSync(d, { maxOutputLength: Math.min(roh, MAX) + 1 }); } catch (x) { throw new AuszugFehler('Die ZIP-Datei ist beschädigt oder zu groß.'); } }
    else throw new AuszugFehler('Unbekannte Packart in der ZIP-Datei.');
    if (inhalt.length > MAX) throw new AuszugFehler('Die ZIP-Datei ist zu groß.');
    aus.push({ name, inhalt });
  }
  return aus;
}

/**
 * @param {Buffer} buf  Inhalt der Datei
 * @returns {{ format:string, zeilen:{datum,betrag,name,iban,zweck}[] }}
 */
function lesen(buf, name = '') {
  if (!Buffer.isBuffer(buf) || !buf.length) throw new AuszugFehler('Die Datei ist leer.');
  if (buf.length > MAX) throw new AuszugFehler('Die Datei ist zu groß (höchstens 20 MB).');
  if (buf.readUInt32LE(0) === 0x04034b50) {
    const teile = zipLesen(buf);
    if (!teile.length) throw new AuszugFehler('In der ZIP-Datei liegt kein Kontoauszug (XML oder CSV).');
    const zeilen = []; let format = '';
    for (const t of teile) { const r = lesen(t.inhalt, t.name); zeilen.push(...r.zeilen); format = format && format !== r.format ? 'gemischt' : r.format; }
    return { format: 'zip/' + format, zeilen: zeilen.slice(0, MAX_ZEILEN) };
  }
  const text = dekodieren(buf);
  if (/^\s*<\?xml|^\s*<(?:[A-Za-z0-9_]+:)?Document[\s>]/.test(text) || /\.xml$/i.test(name)) return { format: 'camt', zeilen: camtLesen(text) };
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') throw new AuszugFehler('PDF-Kontoauszüge lassen sich nicht auswerten. Bitte im Online-Banking die Umsätze als CSV oder CAMT (XML) exportieren.');
  return { format: 'csv', zeilen: csvLesen(text) };
}

// ── Zuordnen ───────────────────────────────────────────────────────────
function enthaeltId(text, id) {
  return new RegExp('(^|[^A-Za-z0-9])' + id.replace(/[^A-Za-z0-9]/g, '') + '([^A-Za-z0-9]|$)', 'i').test(String(text || '').replace(/\s+/g, ' '));
}
function tageZwischen(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }

/**
 * Offene Vorgänge mit Abbuchungen vergleichen.
 * Sicher (vorausgewählt): Betrag gleich UND (Vorgangsnummer im Zweck ODER
 * IBAN gleich), genau eine passende Buchung, nicht vor dem Belegdatum.
 * Alles Unsichere wird nur angezeigt.
 * @returns {{vorschlaege:object[], ohne:number, abbuchungen:number, zeitraum:{von,bis}}}
 */
function abgleich(s, zeilen, heute) {
  const ab = zeilen.map((z, i) => ({ ...z, i })).filter((z) => z.betrag < 0 && z.datum <= heute);
  const offen = s.vorgaenge.filter((v) => v.status === 'offen');
  const bezahlt = s.vorgaenge.filter((v) => v.status === 'bezahlt');
  // Buchungen, die schon zu einer früheren Zahlung passen, nicht nochmal verwenden
  // (außer die Buchung nennt ausdrücklich die Nummer eines offenen Vorgangs)
  const schon = new Set(ab.filter((z) => bezahlt.some((v) => Math.abs(v.betrag + z.betrag) < 0.005 && (enthaeltId(z.zweck, v.id)
    || (z.iban && z.iban === v.iban && Math.abs(tageZwischen(v.bezahlt_am, z.datum)) <= 5 && !offen.some((o) => enthaeltId(z.zweck, o.id)))))).map((z) => z.i));
  const kand = new Map();      // vorgang → [zeilen]
  for (const v of offen) {
    const l = ab.filter((z) => !schon.has(z.i) && Math.abs(v.betrag + z.betrag) < 0.005).map((z) => {
      const id = enthaeltId(z.zweck, v.id), ib = !!z.iban && z.iban === v.iban;
      const name = !!z.name && ohneUmlaut(z.name).split(' ').some((w) => w.length >= 4 && ohneUmlaut(v.empfaenger).includes(w));
      return { z, id, ib, name, frueh: z.datum < (v.datum || '0000') && tageZwischen(z.datum, v.datum) > 3 };
    }).filter((k) => k.id || k.ib || k.name);
    if (l.length) kand.set(v.id, l);
  }
  // eine Buchung → wie viele Vorgänge?
  const proZeile = new Map();
  for (const [vid, l] of kand) for (const k of l) if (k.id || k.ib) proZeile.set(k.z.i, (proZeile.get(k.z.i) || []).concat(vid));
  const vorschlaege = [];
  for (const v of offen) {
    const l = kand.get(v.id);
    if (!l) continue;
    const sicher = l.filter((k) => (k.id || k.ib) && !k.frueh);
    let wahl = null, hinweis = '';
    const mitId = sicher.filter((k) => k.id);
    if (mitId.length === 1) wahl = mitId[0];
    else if (sicher.length === 1) wahl = sicher[0];
    if (wahl && (proZeile.get(wahl.z.i) || []).length > 1 && !wahl.id) { hinweis = 'Dieselbe Buchung passt zu mehreren offenen Vorgängen — bitte selbst prüfen.'; wahl = null; }
    if (!wahl) {
      const k = sicher[0] || l[0];
      if (!hinweis) hinweis = sicher.length > 1 ? `${sicher.length} Buchungen passen (gleicher Betrag) — bitte selbst prüfen.` : k.frueh ? 'Die Buchung liegt vor dem Belegdatum — bitte prüfen.' : 'Nur Betrag und Name passen, nicht die IBAN — bitte prüfen.';
      vorschlaege.push({ id: v.id, empfaenger: v.empfaenger, betrag: v.betrag, sicher: false, hinweis, buchung: k.z, warnung: !!v.warnungen.find((w) => !w.bestaetigt) });
      continue;
    }
    const grund = [wahl.id ? 'Vorgangsnummer im Zweck' : null, wahl.ib ? 'IBAN' : null, 'Betrag'].filter(Boolean).join(' + ');
    const offeneW = v.warnungen.find((w) => !w.bestaetigt);
    vorschlaege.push({ id: v.id, empfaenger: v.empfaenger, betrag: v.betrag, sicher: !offeneW && (wahl.ib || (wahl.id && !wahl.z.iban)), grund,
      hinweis: offeneW ? 'Offene IBAN-Warnung — erst im Vorgang prüfen und freigeben.' : (!wahl.ib ? 'Die IBAN der Buchung weicht ab (' + (wahl.z.iban ? wahl.z.iban.slice(0, 4) + ' … ' + wahl.z.iban.slice(-4) : 'keine') + ').' : ''),
      buchung: wahl.z, warnung: !!offeneW });
  }
  const daten = zeilen.map((z) => z.datum).sort();
  return { vorschlaege, abbuchungen: ab.length, zeilen: zeilen.length, zeitraum: daten.length ? { von: daten[0], bis: daten[daten.length - 1] } : null };
}

module.exports = { lesen, abgleich, betragLesen, datumLesen, AuszugFehler, csvLesen, camtLesen };
