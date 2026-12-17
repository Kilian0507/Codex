'use strict';
/**
 * Dateiformat „.lsv07kasse" — Gegenstück zu
 * lsv07-intern/includes/class-kassenapp-format.php. Nur Node-Bordmittel
 * (crypto, zlib): keine fremde Krypto-Bibliothek.
 *
 * Öffnen heißt:
 *  1. Unterschrift des Vereins prüfen (Ed25519) — mit dem bei der
 *     Einrichtung hinterlegten Prüfschlüssel. Ohne gültige Unterschrift
 *     wird NICHTS entschlüsselt.
 *  2. Den eigenen Eintrag finden (Fingerabdruck), den Inhaltsschlüssel
 *     auspacken (X25519 → HKDF-SHA256 → AES-256-GCM).
 *  3. Inhalt entschlüsseln, entpacken, als JSON lesen.
 */
const crypto = require('crypto');
const zlib = require('zlib');

const MAGIC = 'lsv07kasse/1';
const HKDF_INFO = 'lsv07kasse/1 schluessel';
const APP_PRE = 'KASSE1';
const VEREIN_PRE = 'VEREIN1';
const MAX_DATEI = 20 * 1024 * 1024;      // 20 MB Text
const MAX_INHALT = 50 * 1024 * 1024;     // entpackt höchstens 50 MB

const X25519_SPKI = Buffer.from('302a300506032b656e032100', 'hex');
const X25519_PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex');
const ED25519_SPKI = Buffer.from('302a300506032b6570032100', 'hex');

class FormatFehler extends Error {}

function b64u(buf) { return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function b64uLesen(s) {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s)) throw new FormatFehler('Datei beschädigt.');
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}
const sha256 = (b) => crypto.createHash('sha256').update(b).digest();

function fingerabdruck(pk) {
  return sha256(pk).toString('hex').slice(0, 16).toUpperCase().match(/.{4}/g).join(' ');
}
function code(praefix, pk) {
  return praefix + ':' + b64u(pk) + ':' + sha256(Buffer.concat([Buffer.from(praefix), pk])).toString('hex').slice(0, 6);
}
function codeLesen(praefix, text) {
  const t = String(text || '').replace(/\s+/g, '').split(':');
  if (t.length !== 3 || t[0] !== praefix) return null;
  let pk;
  try { pk = b64uLesen(t[1]); } catch (e) { return null; }
  if (pk.length !== 32) return null;
  const soll = sha256(Buffer.concat([Buffer.from(praefix), pk])).toString('hex').slice(0, 6);
  return crypto.timingSafeEqual(Buffer.from(soll), Buffer.from(t[2].toLowerCase().padEnd(6).slice(0, 6))) ? pk : null;
}

/** Neues App-Schlüsselpaar (X25519) als 32-Byte-Puffer. */
function appSchluesselErzeugen() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519');
  const jwk = privateKey.export({ format: 'jwk' });
  return { pk: b64uLesen(jwk.x), sk: b64uLesen(jwk.d) };
}
const x25519Pub = (raw) => crypto.createPublicKey({ key: Buffer.concat([X25519_SPKI, raw]), format: 'der', type: 'spki' });
const x25519Priv = (raw) => crypto.createPrivateKey({ key: Buffer.concat([X25519_PKCS8, raw]), format: 'der', type: 'pkcs8' });
const ed25519Pub = (raw) => crypto.createPublicKey({ key: Buffer.concat([ED25519_SPKI, raw]), format: 'der', type: 'spki' });
function pkAusSk(sk) {
  return b64uLesen(crypto.createPublicKey(x25519Priv(sk)).export({ format: 'jwk' }).x);
}

function zuUnterschreiben(d) {
  const z = [MAGIC, d.erstellt, d.absender, d.pruef, String(d.empfaenger.length)];
  for (const e of d.empfaenger) z.push(e.fp + '|' + e.epk + '|' + e.n + '|' + e.k);
  z.push(d.n, d.daten);
  return Buffer.from(z.join('\n'), 'utf8');
}

function gcmAuf(key, nonce, aad, ctMitTag) {
  if (nonce.length !== 12 || ctMitTag.length < 16) throw new FormatFehler('Datei beschädigt.');
  const tag = ctMitTag.subarray(ctMitTag.length - 16);
  const ct = ctMitTag.subarray(0, ctMitTag.length - 16);
  const d = crypto.createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
  d.setAAD(aad);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]);
}

/**
 * Datei öffnen.
 * @param {string|Buffer} text   Inhalt der .lsv07kasse-Datei
 * @param {Buffer} appSk         eigener X25519-Geheimschlüssel (32 Byte)
 * @param {Buffer} vereinPk      hinterlegter Prüfschlüssel (Ed25519, 32 Byte)
 * @returns {{kopf:{erstellt,absender}, inhalt:object}}
 */
function oeffnen(text, appSk, vereinPk) {
  if (Buffer.byteLength(text) > MAX_DATEI) throw new FormatFehler('Die Datei ist zu groß.');
  let d;
  try { d = JSON.parse(String(text)); } catch (e) { throw new FormatFehler('Das ist keine Kassen-Datei.'); }
  if (!d || d.format !== MAGIC) throw new FormatFehler('Das ist keine Kassen-Datei (oder eine neuere Version).');
  for (const f of ['erstellt', 'absender', 'pruef', 'n', 'daten', 'sig']) {
    if (typeof d[f] !== 'string') throw new FormatFehler('Datei unvollständig.');
  }
  if (!Array.isArray(d.empfaenger) || d.empfaenger.length < 1 || d.empfaenger.length > 50) throw new FormatFehler('Datei unvollständig.');
  for (const e of d.empfaenger) {
    if (!e || ['fp', 'epk', 'n', 'k'].some((k) => typeof e[k] !== 'string')) throw new FormatFehler('Datei unvollständig.');
  }
  // 1. Unterschrift — zuerst, vor allem anderen
  const pruef = b64uLesen(d.pruef);
  if (!vereinPk || pruef.length !== 32 || !crypto.timingSafeEqual(pruef, vereinPk)) {
    throw new FormatFehler('Diese Datei ist nicht vom hinterlegten Verein unterschrieben. Sie wird nicht geöffnet.');
  }
  const sig = b64uLesen(d.sig);
  if (sig.length !== 64 || !crypto.verify(null, zuUnterschreiben(d), ed25519Pub(vereinPk), sig)) {
    throw new FormatFehler('Die Unterschrift stimmt nicht — die Datei wurde verändert. Sie wird nicht geöffnet.');
  }
  // 2. Eigener Eintrag
  const pk = pkAusSk(appSk);
  const fp = sha256(pk).subarray(0, 8);
  const eintrag = d.empfaenger.find((e) => { try { const f = b64uLesen(e.fp); return f.length === 8 && crypto.timingSafeEqual(f, fp); } catch (x) { return false; } });
  if (!eintrag) throw new FormatFehler('Diese Datei ist nicht für diesen Computer bestimmt. Ist sein App-Schlüssel im internen Bereich hinterlegt?');
  const epk = b64uLesen(eintrag.epk);
  if (epk.length !== 32) throw new FormatFehler('Datei beschädigt.');
  let cek;
  try {
    const ss = crypto.diffieHellman({ privateKey: x25519Priv(appSk), publicKey: x25519Pub(epk) });
    const kek = Buffer.from(crypto.hkdfSync('sha256', ss, Buffer.concat([epk, pk]), Buffer.from(HKDF_INFO), 32));
    cek = gcmAuf(kek, b64uLesen(eintrag.n), fp, b64uLesen(eintrag.k));
  } catch (e) { throw new FormatFehler('Der Schlüssel dieses Computers passt nicht zur Datei.'); }
  // 3. Inhalt
  let roh;
  try {
    roh = gcmAuf(cek, b64uLesen(d.n), Buffer.from(MAGIC + '|' + d.erstellt + '|' + d.pruef), b64uLesen(d.daten));
  } catch (e) { throw new FormatFehler('Inhalt beschädigt.'); }
  let json;
  try { json = zlib.gunzipSync(roh, { maxOutputLength: MAX_INHALT }).toString('utf8'); } catch (e) { throw new FormatFehler('Inhalt beschädigt.'); }
  let inhalt;
  try { inhalt = JSON.parse(json); } catch (e) { throw new FormatFehler('Inhalt beschädigt.'); }
  return { kopf: { erstellt: d.erstellt, absender: d.absender }, inhalt };
}

module.exports = { MAGIC, APP_PRE, VEREIN_PRE, FormatFehler, fingerabdruck, code, codeLesen, appSchluesselErzeugen, pkAusSk, oeffnen, b64u, b64uLesen };
