'use strict';
/**
 * ZIP schreiben und (nur die eigenen Sicherungen) lesen — ohne Fremdbibliothek.
 * Schreiben: Speichern oder Deflate. Lesen: streng, mit Grenzen, ohne
 * Pfade außerhalb des Ziels (kein „../“, keine absoluten Pfade).
 */
const zlib = require('zlib');

const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

function dosZeit(d) {
  const zeit = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const datum = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return [zeit, datum];
}

/**
 * @param {{name:string, daten:Buffer, packen?:boolean}[]} eintraege
 * @returns {Buffer}
 */
function schreiben(eintraege, wann = new Date()) {
  const teile = [], zentral = []; let pos = 0;
  const [zeit, datum] = dosZeit(wann);
  for (const e of eintraege) {
    const name = Buffer.from(e.name, 'utf8');
    const roh = Buffer.isBuffer(e.daten) ? e.daten : Buffer.from(e.daten);
    const packen = e.packen !== false && roh.length > 64;
    const daten = packen ? zlib.deflateRawSync(roh, { level: 6 }) : roh;
    const methode = packen ? 8 : 0;
    const crc = crc32(roh);
    if (roh.length >= 0xFFFFFFFF || pos >= 0xFFFFFFFF) throw new Error('Datei zu groß für ZIP.');
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(methode, 8);
    lh.writeUInt16LE(zeit, 10); lh.writeUInt16LE(datum, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(daten.length, 18); lh.writeUInt32LE(roh.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    teile.push(lh, name, daten);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(methode, 10);
    ch.writeUInt16LE(zeit, 12); ch.writeUInt16LE(datum, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(daten.length, 20); ch.writeUInt32LE(roh.length, 24);
    ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(pos, 42);
    zentral.push(ch, name);
    pos += 30 + name.length + daten.length;
  }
  const cd = Buffer.concat(zentral);
  const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0); ende.writeUInt16LE(eintraege.length, 8); ende.writeUInt16LE(eintraege.length, 10);
  ende.writeUInt32LE(cd.length, 12); ende.writeUInt32LE(pos, 16);
  return Buffer.concat([...teile, cd, ende]);
}

const NAME_OK = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;

/**
 * @returns {Map<string,Buffer>}
 */
function lesen(buf, { maxEintraege = 100000, maxGesamt = 4 * 1024 * 1024 * 1024, nurGespeichert = false } = {}) {
  const fehler = (t) => { const e = new Error(t || 'Die Sicherungsdatei ist beschädigt.'); e.zip = true; return e; };
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw fehler('Das ist keine Sicherungsdatei.');
  const anzahl = buf.readUInt16LE(e + 10), cdGr = buf.readUInt32LE(e + 12), cdPos = buf.readUInt32LE(e + 16);
  if (anzahl > maxEintraege || cdPos + cdGr > e) throw fehler();
  const aus = new Map(); let p = cdPos, gesamt = 0;
  for (let k = 0; k < anzahl; k++) {
    if (p + 46 > e || buf.readUInt32LE(p) !== 0x02014b50) throw fehler();
    const methode = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), gr = buf.readUInt32LE(p + 20), roh = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), kl = buf.readUInt16LE(p + 32), lp = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nl).toString('utf8');
    p += 46 + nl + xl + kl;
    if (!NAME_OK.test(name) || name.split('/').some((t) => t === '.' || t === '..')) throw fehler('Unzulässiger Name in der Sicherung.');
    if (aus.has(name)) throw fehler();
    gesamt += roh; if (gesamt > maxGesamt) throw fehler('Die Sicherung ist zu groß.');
    if (lp + 30 > cdPos || buf.readUInt32LE(lp) !== 0x04034b50) throw fehler();
    const start = lp + 30 + buf.readUInt16LE(lp + 26) + buf.readUInt16LE(lp + 28);
    if (start + gr > cdPos) throw fehler();
    const d = buf.subarray(start, start + gr);
    let inhalt;
    if (methode === 0) inhalt = Buffer.from(d);
    else if (methode === 8 && !nurGespeichert) { try { inhalt = zlib.inflateRawSync(d, { maxOutputLength: roh + 1 }); } catch (x) { throw fehler(); } }
    else throw fehler();
    if (inhalt.length !== roh || crc32(inhalt) !== crc) throw fehler();
    aus.set(name, inhalt);
  }
  return aus;
}

module.exports = { schreiben, lesen, crc32 };
