'use strict';
/**
 * Der Tresor: alles, was die App speichert, liegt verschlüsselt auf der Platte.
 *
 *  - Ein zufälliger Datenschlüssel (256 Bit) verschlüsselt alles (AES-256-GCM).
 *  - Der Datenschlüssel liegt zweimal im Kopf: einmal mit dem Passwort,
 *    einmal mit dem Notfallcode eingepackt (scrypt, je eigenes Salz).
 *  - Gesperrt = Datenschlüssel nur im Speicher, beim Sperren überschrieben.
 *  - Schreiben immer über eine Zwischendatei + Umbenennen (kein halber Stand
 *    nach Stromausfall); der vorige Stand bleibt als „.vorher“ liegen.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zip = require('./zip');

const FORMAT = 'lsv07kasse-tresor/1';
const SICHERUNG = 'lsv07kasse-sicherung/1';
const KDF = { N: 1 << 17, r: 8, p: 1 };
const MAXMEM = 512 * 1024 * 1024;
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';   // Crockford, ohne I L O U
const MIN_PW = 10;

class TresorFehler extends Error {}

function scrypt(geheim, salz, kdf) {
  return new Promise((ok, nein) => crypto.scrypt(geheim, salz, 32, { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: MAXMEM }, (e, k) => (e ? nein(e) : ok(k))));
}
function zu(schluessel, klar, aad) {
  const n = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', schluessel, n);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(klar), c.final()]);
  return Buffer.concat([n, ct, c.getAuthTag()]);
}
function auf(schluessel, roh, aad) {
  if (roh.length < 28) throw new TresorFehler('Beschädigt.');
  const d = crypto.createDecipheriv('aes-256-gcm', schluessel, roh.subarray(0, 12));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(roh.subarray(roh.length - 16));
  return Buffer.concat([d.update(roh.subarray(12, roh.length - 16)), d.final()]);
}
function atomarSchreiben(datei, inhalt) {
  const tmp = datei + '.neu-' + crypto.randomBytes(4).toString('hex');
  const fd = fs.openSync(tmp, 'w', 0o600);
  try { fs.writeSync(fd, inhalt); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, datei);
}

/** Notfallcode: 25 Zeichen (125 Bit), in Fünfergruppen. */
function notfallcodeNeu() {
  const b = crypto.randomBytes(25);
  let s = ''; for (let i = 0; i < 25; i++) s += ALPHABET[b[i] & 31];
  return s.match(/.{5}/g).join('-');
}
/** Eingabe säubern: Leerzeichen/Striche weg, O→0, I/L→1, Großbuchstaben. */
function notfallcodeNorm(t) {
  const s = String(t || '').toUpperCase().replace(/[\s-]+/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (s.length !== 25 || [...s].some((z) => !ALPHABET.includes(z))) return null;
  return s.match(/.{5}/g).join('-');
}
function pwPruefen(pw) {
  if (typeof pw !== 'string' || [...pw].length < MIN_PW) throw new TresorFehler(`Das Passwort braucht mindestens ${MIN_PW} Zeichen.`);
  if ([...pw].length > 1024) throw new TresorFehler('Das Passwort ist zu lang.');
  const z = [...pw.toLowerCase()];
  if (new Set(z).size < 5) throw new TresorFehler('Das Passwort ist zu einfach (zu wenige verschiedene Zeichen).');
  const folge = z.every((c, i) => i === 0 || Math.abs(c.codePointAt(0) - z[i - 1].codePointAt(0)) <= 1);
  // Buchstaben ohne Allerweltswörter: Was übrig bleibt, muss nach etwas Eigenem aussehen
  let rest = pw.toLowerCase().replace(/[^a-zäöü]/g, '');
  for (const w of ['passwort', 'password', 'kennwort', 'geheim', 'kasse', 'kassenwart', 'lsv', 'verein', 'schwimm', 'admin', 'qwertz', 'qwerty', 'asdf', 'abc', 'hallo', 'test']) rest = rest.split(w).join('');
  if (folge || /^\d+$/.test(pw) || rest.length < 4) {
    throw new TresorFehler('Das Passwort ist zu leicht zu erraten. Besser ein Satz aus mehreren Wörtern, z. B. „Mein Fahrrad steht im Keller“.');
  }
}
/** scrypt-Werte aus dem Kopf nur in vernünftigen Grenzen (kein Herabsetzen, kein Speicher-Überlauf). */
function kdfPruefen(k) {
  const ok = k && Number.isInteger(k.N) && k.N >= (1 << 17) && k.N <= (1 << 20) && (k.N & (k.N - 1)) === 0
    && Number.isInteger(k.r) && k.r >= 8 && k.r <= 16 && Number.isInteger(k.p) && k.p >= 1 && k.p <= 4;
  if (!ok) throw new TresorFehler('Der Tresor ist beschädigt (ungültige Schlüsselableitung).');
}

class Tresor {
  constructor(ordner) {
    this.ordner = ordner;
    this.kopfDatei = path.join(ordner, 'kopf.json');
    this.datenDatei = path.join(ordner, 'daten.bin');
    this.belegOrdner = path.join(ordner, 'belege');
    this.dek = null;
    this.stand = null;
    this.fehlversuche = 0;
  }
  existiert() { return fs.existsSync(this.kopfDatei); }
  offen() { return !!this.dek; }

  kopf() {
    let k;
    try { k = JSON.parse(fs.readFileSync(this.kopfDatei, 'utf8')); } catch (e) { throw new TresorFehler('Der Tresor ist beschädigt (Kopf nicht lesbar).'); }
    if (!k || k.format !== FORMAT) throw new TresorFehler('Unbekanntes Tresor-Format.');
    kdfPruefen(k.kdf);
    return k;
  }

  async einpacken(geheim, art, dek, kdf) {
    const salz = crypto.randomBytes(16);
    const kek = await scrypt(geheim.normalize('NFC'), salz, kdf);
    const ct = zu(kek, dek, FORMAT + '|' + art);
    kek.fill(0);
    return { salz: salz.toString('base64'), ct: ct.toString('base64') };
  }
  async auspacken(geheim, art, kopf) {
    const e = kopf[art];
    const kek = await scrypt(geheim.normalize('NFC'), Buffer.from(e.salz, 'base64'), kopf.kdf);
    try { return auf(kek, Buffer.from(e.ct, 'base64'), FORMAT + '|' + art); } catch (x) { return null; } finally { kek.fill(0); }
  }

  /** Neu anlegen. → { notfallcode } (nur dieses eine Mal sichtbar). */
  async einrichten(passwort, anfang = {}) {
    if (this.existiert()) throw new TresorFehler('Es gibt hier schon einen Tresor.');
    pwPruefen(passwort);
    fs.mkdirSync(this.belegOrdner, { recursive: true, mode: 0o700 });
    const dek = crypto.randomBytes(32);
    const notfallcode = notfallcodeNeu();
    const kopf = { format: FORMAT, kdf: { ...KDF }, erstellt: new Date().toISOString(),
      pw: await this.einpacken(passwort, 'pw', dek, KDF), nc: await this.einpacken(notfallcode, 'nc', dek, KDF) };
    this.dek = dek;
    this.stand = anfang;
    this.speichern();
    atomarSchreiben(this.kopfDatei, JSON.stringify(kopf, null, 1));
    return { notfallcode };
  }

  /** Bremse gegen Durchprobieren: ab dem 3. Fehlversuch wachsende Wartezeit. */
  async bremse() {
    if (this.fehlversuche >= 3) await new Promise((r) => setTimeout(r, Math.min(30000, 1000 * 2 ** (this.fehlversuche - 3))));
  }

  async entsperren(passwort) {
    const k = this.kopf();
    await this.bremse();
    const dek = await this.auspacken(String(passwort || ''), 'pw', k);
    if (!dek) { this.fehlversuche++; throw new TresorFehler('Das Passwort stimmt nicht.'); }
    this.fehlversuche = 0;
    this.dek = dek;
    try { this.laden(); } catch (e) { this.sperren(); throw e; }
  }

  /** Mit dem Notfallcode öffnen und ein neues Passwort setzen. */
  async notfall(code, neuesPasswort) {
    const k = this.kopf();
    const c = notfallcodeNorm(code);
    pwPruefen(neuesPasswort);
    await this.bremse();
    const dek = c ? await this.auspacken(c, 'nc', k) : null;
    if (!dek) { this.fehlversuche++; throw new TresorFehler('Der Notfallcode stimmt nicht.'); }
    this.fehlversuche = 0;
    this.dek = dek;
    try { this.laden(); } catch (e) { this.sperren(); throw e; }
    k.pw = await this.einpacken(neuesPasswort, 'pw', dek, k.kdf);
    atomarSchreiben(this.kopfDatei, JSON.stringify(k, null, 1));
    this.geaendert = true;
  }

  async passwortAendern(alt, neu) {
    if (!this.offen()) throw new TresorFehler('Gesperrt.');
    pwPruefen(neu);
    const k = this.kopf();
    const dek = await this.auspacken(String(alt || ''), 'pw', k);
    if (!dek || !crypto.timingSafeEqual(dek, this.dek)) throw new TresorFehler('Das bisherige Passwort stimmt nicht.');
    dek.fill(0);
    k.pw = await this.einpacken(neu, 'pw', this.dek, k.kdf);
    atomarSchreiben(this.kopfDatei, JSON.stringify(k, null, 1));
    this.geaendert = true;
  }

  /** Neuen Notfallcode erzeugen (der alte gilt danach nicht mehr). */
  async notfallcodeErneuern(passwort) {
    if (!this.offen()) throw new TresorFehler('Gesperrt.');
    const k = this.kopf();
    const dek = await this.auspacken(String(passwort || ''), 'pw', k);
    if (!dek) throw new TresorFehler('Das Passwort stimmt nicht.');
    dek.fill(0);
    const notfallcode = notfallcodeNeu();
    k.nc = await this.einpacken(notfallcode, 'nc', this.dek, k.kdf);
    atomarSchreiben(this.kopfDatei, JSON.stringify(k, null, 1));
    this.geaendert = true;
    return { notfallcode };
  }

  /** Stimmt das Passwort? (ohne etwas zu öffnen oder zu ändern) */
  async passwortPruefen(passwort) {
    await this.bremse();
    const dek = await this.auspacken(String(passwort || ''), 'pw', this.kopf());
    if (!dek) { this.fehlversuche++; return false; }
    dek.fill(0); this.fehlversuche = 0; return true;
  }

  /**
   * ALLES löschen: Kopf (mit den eingepackten Schlüsseln) zuerst — damit
   * ist der Rest schon nicht mehr zu entschlüsseln —, dann Daten und
   * Belege. Danach ist die App wie neu. Sicherungsdateien, die anderswo
   * liegen, bleiben, wo sie sind.
   */
  allesLoeschen() {
    const weg = (f) => { try { fs.unlinkSync(f); } catch (e) { if (e.code !== 'ENOENT') throw e; } };
    if (fs.existsSync(this.kopfDatei)) {
      const gr = fs.statSync(this.kopfDatei).size;
      const fd = fs.openSync(this.kopfDatei, 'r+');
      try { fs.writeSync(fd, crypto.randomBytes(gr), 0, gr, 0); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      weg(this.kopfDatei);
    }
    this.sperren();
    for (const f of fs.readdirSync(this.ordner)) if (/^(daten\.bin|kopf\.json)/.test(f)) weg(path.join(this.ordner, f));
    if (fs.existsSync(this.belegOrdner)) {
      for (const f of fs.readdirSync(this.belegOrdner)) weg(path.join(this.belegOrdner, f));
    }
  }

  sperren() {
    if (this.dek) this.dek.fill(0);
    this.dek = null;
    this.stand = null;
  }

  laden() {
    const roh = fs.readFileSync(this.datenDatei);
    let klar;
    try { klar = auf(this.dek, roh, 'daten'); } catch (e) { throw new TresorFehler('Die Daten lassen sich nicht entschlüsseln — Datei beschädigt?'); }
    this.stand = JSON.parse(klar.toString('utf8'));
    klar.fill(0);
    return this.stand;
  }
  daten() { if (!this.offen()) throw new TresorFehler('Gesperrt.'); return this.stand; }
  speichern() {
    if (!this.offen()) throw new TresorFehler('Gesperrt.');
    const klar = Buffer.from(JSON.stringify(this.stand), 'utf8');
    const roh = zu(this.dek, klar, 'daten');
    klar.fill(0);
    if (fs.existsSync(this.datenDatei)) fs.copyFileSync(this.datenDatei, this.datenDatei + '.vorher');
    atomarSchreiben(this.datenDatei, roh);
    this.geaendert = true;
  }

  // ── Belege (Dateien) ─────────────────────────────────────────────────
  belegPfad(id) {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new TresorFehler('Ungültige Beleg-ID.');
    return path.join(this.belegOrdner, id + '.bin');
  }
  belegSpeichern(id, inhalt) {
    if (!this.offen()) throw new TresorFehler('Gesperrt.');
    fs.mkdirSync(this.belegOrdner, { recursive: true, mode: 0o700 });
    atomarSchreiben(this.belegPfad(id), zu(this.dek, inhalt, 'beleg|' + id));
    this.geaendert = true;
  }
  belegLoeschen(id) {
    if (!this.offen()) throw new TresorFehler('Gesperrt.');
    try { fs.unlinkSync(this.belegPfad(id)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    this.geaendert = true;
  }
  belegLesen(id) {
    if (!this.offen()) throw new TresorFehler('Gesperrt.');
    try { return auf(this.dek, fs.readFileSync(this.belegPfad(id)), 'beleg|' + id); } catch (e) { throw new TresorFehler('Der Beleg lässt sich nicht lesen.'); }
  }

  // ── Sicherung ────────────────────────────────────────────────────────
  /**
   * Automatische Sicherung: immer dieselbe Datei im gewählten Ordner, die
   * neueste ersetzt die ältere. Geschrieben wird erst daneben, dann
   * umbenannt — bricht etwas ab, bleibt die vorige Sicherung ganz.
   * Die Datei ist verschlüsselt wie der Tresor selbst.
   */
  sicherungSchreiben(ordner, name, inhalt) {
    if (!this.offen()) throw new TresorFehler('Gesperrt.');
    let st;
    try { st = fs.statSync(ordner); } catch (e) { throw new TresorFehler('Der Speicherort für die Sicherung ist nicht erreichbar: ' + ordner); }
    if (!st.isDirectory()) throw new TresorFehler('Der Speicherort für die Sicherung ist kein Ordner: ' + ordner);
    const ziel = path.join(ordner, name);
    try { atomarSchreiben(ziel, inhalt || this.sicherung()); } catch (e) { throw new TresorFehler('Die Sicherung ließ sich nicht schreiben (' + (e.code || e.message) + '): ' + ordner); }
    if (!inhalt) this.geaendert = false;
    return ziel;
  }
  /**
   * Mehrere Speicherorte: einmal packen, überall hinschreiben.
   * → [{ ordner, ok, pfad?, fehler? }]. „geändert“ fällt nur zurück,
   * wenn alle Orte geklappt haben.
   */
  sicherungSchreibenAlle(ordnerListe, name) {
    if (!this.offen()) throw new TresorFehler('Gesperrt.');
    const inhalt = this.sicherung();
    const erg = ordnerListe.map((o) => { try { return { ordner: o, ok: true, pfad: this.sicherungSchreiben(o, name, inhalt) }; } catch (e) { return { ordner: o, ok: false, fehler: e.message }; } });
    if (erg.length && erg.every((x) => x.ok)) this.geaendert = false;
    return erg;
  }

  /**
   * Lässt sich eine Sicherung wirklich öffnen? Entschlüsselt die Daten und
   * jeden Beleg mit dem Schlüssel der offenen Kasse (nur im Speicher) und
   * zählt nach. Nichts wird geschrieben.
   */
  sicherungKontrollieren(buf) {
    if (!this.offen()) throw new TresorFehler('Gesperrt.');
    const m = Tresor.sicherungPruefen(buf);
    let s;
    try { const klar = auf(this.dek, m.get('daten.bin'), 'daten'); s = JSON.parse(klar.toString('utf8')); klar.fill(0); }
    catch (e) { throw new TresorFehler('Die Daten in der Sicherung lassen sich nicht öffnen — andere Kasse oder beschädigt.'); }
    const ids = new Set();
    for (const v of (s.vorgaenge || [])) for (const d of [...(v.dateien || []), ...(v.entfernt || [])]) ids.add(d.id);
    let belege = 0; const fehlen = [];
    for (const id of ids) {
      const roh = m.get('belege/' + id + '.bin');
      if (!roh) { fehlen.push(id); continue; }
      try { auf(this.dek, roh, 'beleg|' + id).fill(0); belege++; } catch (e) { fehlen.push(id); }
    }
    const kopfJetzt = fs.readFileSync(this.kopfDatei);
    let aktuell = false;
    try { aktuell = fs.readFileSync(this.datenDatei).equals(m.get('daten.bin')); } catch (e) { aktuell = false; }
    return { vorgaenge: (s.vorgaenge || []).length, belege, fehlen: fehlen.length, aktuell,
      gleichesPasswort: kopfJetzt.equals(m.get('kopf.json')), protokoll_bis: ((s.protokoll || [])[(s.protokoll || []).length - 1] || {}).am || null };
  }
  /** Alles (verschlüsselt, wie es liegt) als eine Datei. */
  sicherung() {
    if (!this.offen()) throw new TresorFehler('Gesperrt.');
    const e = [
      { name: 'format.txt', daten: Buffer.from(SICHERUNG), packen: false },
      { name: 'kopf.json', daten: fs.readFileSync(this.kopfDatei), packen: false },
      { name: 'daten.bin', daten: fs.readFileSync(this.datenDatei), packen: false },
    ];
    if (fs.existsSync(this.belegOrdner)) {
      for (const f of fs.readdirSync(this.belegOrdner).sort()) {
        if (/^[a-f0-9-]{36}\.bin$/.test(f)) e.push({ name: 'belege/' + f, daten: fs.readFileSync(path.join(this.belegOrdner, f)), packen: false });
      }
    }
    return zip.schreiben(e);
  }

  /**
   * Sicherung prüfen und hierher übernehmen (nur wenn hier noch kein
   * Tresor liegt). Geöffnet wird danach mit Passwort oder Notfallcode
   * der Sicherung.
   */
  static sicherungPruefen(buf) {
    const m = zip.lesen(buf, { nurGespeichert: true });
    if (!m.has('format.txt') || m.get('format.txt').toString() !== SICHERUNG) throw new TresorFehler('Das ist keine Sicherung der Kassen-App.');
    let k; try { k = JSON.parse(m.get('kopf.json').toString('utf8')); } catch (e) { throw new TresorFehler('Die Sicherung ist beschädigt.'); }
    if (!k || k.format !== FORMAT || !m.has('daten.bin')) throw new TresorFehler('Die Sicherung ist beschädigt.');
    kdfPruefen(k.kdf);
    for (const n of m.keys()) if (!['format.txt', 'kopf.json', 'daten.bin'].includes(n) && !/^belege\/[a-f0-9-]{36}\.bin$/.test(n)) throw new TresorFehler('Unerwarteter Inhalt in der Sicherung.');
    return m;
  }
  sicherungEinspielen(buf) {
    if (this.existiert()) throw new TresorFehler('Hier liegt schon ein Tresor. Eine Sicherung wird nur in eine leere App eingespielt.');
    const m = Tresor.sicherungPruefen(buf);
    fs.mkdirSync(this.belegOrdner, { recursive: true, mode: 0o700 });
    for (const [n, d] of m) {
      if (n === 'format.txt' || n === 'kopf.json') continue;
      atomarSchreiben(path.join(this.ordner, ...n.split('/')), d);
    }
    atomarSchreiben(this.kopfDatei, m.get('kopf.json'));   // zuletzt: erst dann „existiert“ er
  }
}

module.exports = { Tresor, TresorFehler, notfallcodeNeu, notfallcodeNorm, MIN_PW };
