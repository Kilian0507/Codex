'use strict';
/**
 * LSV07 Kassen-App — Hauptprozess.
 *
 * Sicherheit:
 *  - Kein Netz: jede Anfrage außer file:/data:/blob: (und dem eingebauten
 *    PDF-Betrachter) wird abgebrochen. Keine Updates, keine Rechtschreib-
 *    Wörterbücher, kein Absturzbericht.
 *  - Oberfläche in der Sandbox, ohne Node, nur über die schmale Brücke
 *    (preload.js). Jeder Aufruf wird auf das eigene Fenster geprüft.
 *  - Keine neuen Fenster, keine Navigation, keine Berechtigungen.
 */
const { app, BrowserWindow, ipcMain, dialog, session, Menu, clipboard, powerMonitor, shell, protocol, nativeTheme, nativeImage } = require('electron');
const crypto = require('crypto');
const { fileURLToPath } = require('url');
const fs = require('fs');
const path = require('path');
const { Tresor, TresorFehler } = require('./tresor');
const D = require('./daten');
const B = require('./berichte');
const zip = require('./zip');
const KA = require('./kontoauszug');
const Q = require('./qr');
const jsQR = require('./vendor/jsqr');

/* Sandbox für alle Prozesse. Ausnahme nur für die Prüfläufe als root
   (Container), die mit --no-sandbox starten müssen. */
if (!process.argv.includes('--no-sandbox')) app.enableSandbox();
/* Im fertigen Paket kein Fern-Debugging (sonst könnte ein anderes Programm
   die geöffnete Kasse fernsteuern oder auslesen). */
if (app.isPackaged && ['remote-debugging-port', 'remote-debugging-pipe', 'inspect', 'inspect-brk', 'remote-allow-origins'].some((s) => app.commandLine.hasSwitch(s) || process.argv.some((a) => a.startsWith('--' + s)))) {
  process.exit(1);
}
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('no-pings');
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess,AutofillServerCommunication,OptimizationHints,MediaRouter');

/* Belege (PDF) zeigt ein eigenes Fenster über beleg://<einmal-token> an —
   aus dem Speicher, nie als entschlüsselte Datei auf der Platte. */
protocol.registerSchemesAsPrivileged([{ scheme: 'beleg', privileges: { standard: true, secure: true, stream: true } }]);
const ansichten = new Map();        // token → { typ, daten }
const belegFenster = new Set();

const TEST = !app.isPackaged && process.env.LSV07KASSE_TEST === '1';
if (TEST && process.env.LSV07KASSE_DATEN) app.setPath('userData', process.env.LSV07KASSE_DATEN);
const ORDNER = path.join(app.getPath('userData'), 'tresor');
const MAX_EXPORT = 20 * 1024 * 1024;
const UI = path.join(__dirname, '..', 'ui', 'index.html');

/* Darstellung (Design, Schriftgröße, Verdecken): nicht geheim, daher
   außerhalb des Tresors — so gilt sie schon auf dem Sperrbildschirm. */
const OBERFLAECHE = path.join(app.getPath('userData'), 'oberflaeche.json');
const ober = { thema: 'system', zoom: 0, verdecken: true };
function oberLaden() {
  try {
    const o = JSON.parse(fs.readFileSync(OBERFLAECHE, 'utf8'));
    if (['system', 'hell', 'dunkel'].includes(o.thema)) ober.thema = o.thema;
    if (Number.isInteger(o.zoom) && o.zoom >= -3 && o.zoom <= 5) ober.zoom = o.zoom;
    if (typeof o.verdecken === 'boolean') ober.verdecken = o.verdecken;
  } catch (e) { /* Standard */ }
}
function oberSpeichern() { try { fs.writeFileSync(OBERFLAECHE, JSON.stringify(ober), { mode: 0o600 }); } catch (e) { /* nicht schlimm */ } }
function oberAnwenden() {
  nativeTheme.themeSource = { system: 'system', hell: 'light', dunkel: 'dark' }[ober.thema];
  if (fenster && !fenster.isDestroyed()) fenster.webContents.setZoomLevel(ober.zoom);
}
function zoomen(d) {
  ober.zoom = d === 0 ? 0 : Math.max(-3, Math.min(5, ober.zoom + d));
  oberAnwenden(); oberSpeichern(); senden('oberflaeche', { ...ober });
}

let fenster = null;
let tresor = null;
let wartend = [];                 // per Doppelklick geöffnete Dateien, bis entsperrt
let letzteAktivitaet = Date.now();

// ── Einzelinstanz + Datei-Öffnen ───────────────────────────────────────
// Nur eine Instanz: eine zweite reicht ihre Dateien weiter und endet sofort (nie zwei Schreiber am Tresor)
if (!app.requestSingleInstanceLock()) { app.exit(0); process.exit(0); }
let wartendSicherung = null;       // per Doppelklick geöffnete Sicherungsdatei
function dateienAusArgs(argv) { return argv.slice(1).filter((a) => /\.lsv07kasse$/i.test(a) && fs.existsSync(a)); }
function sicherungAusArgs(argv) { return argv.slice(1).filter((a) => /\.lsv07sicherung$/i.test(a) && fs.existsSync(a)).pop() || null; }
function sicherungMerken(p) { if (!p) return; wartendSicherung = p; senden('sicherung-wartet', path.basename(p)); }
app.on('second-instance', (e, argv) => {
  wartend.push(...dateienAusArgs(argv));
  sicherungMerken(sicherungAusArgs(argv));
  if (fenster) { if (fenster.isMinimized()) fenster.restore(); fenster.focus(); }
  abarbeiten();
});
app.on('open-file', (e, p) => { e.preventDefault(); if (/\.lsv07sicherung$/i.test(p)) sicherungMerken(p); else { wartend.push(p); abarbeiten(); } });   // macOS
wartend.push(...dateienAusArgs(process.argv));
wartendSicherung = sicherungAusArgs(process.argv);

function abarbeiten() {
  if (!fenster || !tresor || !tresor.offen() || !tresor.daten().einrichtung) { if (fenster && wartend.length) senden('datei-wartet', wartend.length); return; }
  const liste = wartend.splice(0);
  for (const p of liste) {
    try { senden('import-ergebnis', { datei: path.basename(p), ...importPfad(p) }); } catch (e) { senden('import-ergebnis', { datei: path.basename(p), fehler: e.message }); }
  }
}
function senden(kanal, daten) { if (fenster && !fenster.isDestroyed()) fenster.webContents.send(kanal, daten); }

// ── Härtung ─────────────────────────────────────────────────────────────
function haerten() {
  const s = session.defaultSession;
  s.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (d, cb) => {
    // Erlaubt: eigene Dateien, eingebettete Daten, der eingebaute PDF-Betrachter, beleg://
    const erlaubt = /^(file|data|blob|chrome-extension|chrome|beleg):/i.test(d.url) || (!app.isPackaged && /^devtools:/i.test(d.url));
    cb({ cancel: !erlaubt });
  });
  s.setPermissionRequestHandler((wc, perm, cb) => cb(false));
  s.setPermissionCheckHandler(() => false);
  s.setSpellCheckerEnabled(false);
  try { s.setSpellCheckerDictionaryDownloadURL('file:///nicht-vorhanden/'); } catch (e) { /* egal */ }
  s.on('will-download', (e) => e.preventDefault());
}
app.on('web-contents-created', (e, wc) => {
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (ev, url) => { if (url !== wc.getURL()) ev.preventDefault(); });
  wc.on('will-attach-webview', (ev) => ev.preventDefault());
});

function fensterAuf() {
  fenster = new BrowserWindow({
    width: 1180, height: 820, minWidth: 760, minHeight: 560, show: false, title: 'LSV07 Kasse',
    icon: path.join(__dirname, '..', 'ui', 'icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#12151a' : '#f6f7f9',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true,
      webSecurity: true, spellcheck: false, devTools: !app.isPackaged, plugins: false, navigateOnDragDrop: false,
    },
  });
  fenster.loadFile(UI);
  fenster.webContents.on('did-finish-load', () => fenster && fenster.webContents.setZoomLevel(ober.zoom));
  fenster.webContents.on('zoom-changed', (e, richtung) => zoomen(richtung === 'in' ? 1 : -1));
  // Fenster nicht im Vordergrund: Oberfläche verdecken (Schulterblick, Bildschirm teilen)
  fenster.on('blur', () => setTimeout(() => {
    // Eigene Beleg-Fenster (PDF neben der Kasse) verdecken nicht
    const f = BrowserWindow.getFocusedWindow();
    if (!f || !belegFenster.has(f)) senden('fokus', false);
  }, 60));
  fenster.on('focus', () => senden('fokus', true));
  fenster.once('ready-to-show', () => fenster.show());
  fenster.on('close', (e) => { if (!vorDemBeenden()) { e.preventDefault(); return; } darfBeenden = true; });
  fenster.on('closed', () => { fenster = null; });
}

function menue() {
  const mac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: 'Datei', submenu: [
      { label: 'Export-Datei öffnen…', accelerator: 'CmdOrCtrl+O', click: () => senden('menue', 'oeffnen') },
      { label: 'Rechnung erfassen…', accelerator: 'CmdOrCtrl+N', click: () => senden('menue', 'neu') },
      { label: 'Kontoauszug abgleichen…', click: () => senden('menue', 'kontoauszug') },
      { type: 'separator' },
      { label: 'Sperren', accelerator: 'CmdOrCtrl+L', click: () => sperren('menue') },
      { type: 'separator' }, mac ? { role: 'close' } : { role: 'quit', label: 'Beenden' }] },
    { role: 'editMenu', label: 'Bearbeiten' },
    { label: 'Kasse', submenu: [
      { label: 'Suchen', accelerator: 'CmdOrCtrl+F', click: () => senden('menue', 'suche') },
      { label: 'Bezahlt markieren', accelerator: 'CmdOrCtrl+B', click: () => senden('menue', 'bezahlt') },
      { type: 'separator' },
      { label: 'Startseite', accelerator: 'CmdOrCtrl+1', click: () => senden('menue', 'start') },
      { label: 'Offen', accelerator: 'CmdOrCtrl+2', click: () => senden('menue', 'offen') }] },
    { label: 'Ansicht', submenu: [
      { label: 'Größer', accelerator: 'CmdOrCtrl+Plus', click: () => zoomen(1) },
      { label: 'Größer', accelerator: 'CmdOrCtrl+=', visible: false, acceleratorWorksWhenHidden: true, click: () => zoomen(1) },
      { label: 'Kleiner', accelerator: 'CmdOrCtrl+-', click: () => zoomen(-1) },
      { label: 'Normalgröße', accelerator: 'CmdOrCtrl+0', click: () => zoomen(0) },
      { type: 'separator' }, { role: 'togglefullscreen', label: 'Vollbild' }] },
  ]));
}

// ── Sperre ─────────────────────────────────────────────────────────────
let kopiert = null, kopiertUhr = null;
async function ablageLeeren() {
  clearTimeout(kopiertUhr);
  const k = kopiert; kopiert = null;
  if (k === null) return;
  // readText ist je nach Electron-Version Text oder Promise — await deckt beides ab
  if ((await clipboard.readText()) === k) { await clipboard.writeText(''); clipboard.clear(); }
}
// ── Automatische Sicherung ─────────────────────────────────────────────
const AUTO_NAME = 'LSV07-Kasse-Sicherung.lsv07sicherung';
let letzteAuto = null;            // { ok, am, pfad } oder { ok:false, am, fehler }
/**
 * Vor dem Sperren und vor dem Beenden: neueste Sicherung in den gewählten
 * Ordner (ersetzt die ältere). Ohne Änderung seit der letzten Sicherung
 * und mit vorhandener Datei wird nicht neu geschrieben.
 */
const MAX_WEITERE = 3;
function sicherungOrte(s) {
  const e = s.einstellungen || {};
  return [e.sicherung_ordner, ...(Array.isArray(e.sicherung_weitere) ? e.sicherung_weitere : [])].filter(Boolean);
}
/* ok = an allen Orten gesichert; teilweise = an mindestens einem. */
function autoSichern(erzwingen) {
  if (!tresor || !tresor.offen()) return { ok: true, nichts: true };
  const orte = sicherungOrte(tresor.daten());
  if (!orte.length) return (letzteAuto = { ok: false, am: Date.now(), fehler: 'Es ist noch kein Speicherort für die automatische Sicherung festgelegt (Einstellungen).' });
  if (!erzwingen && !tresor.geaendert && orte.every((o) => fs.existsSync(path.join(o, AUTO_NAME)))) return { ok: true, nichts: true };
  let erg;
  try { erg = tresor.sicherungSchreibenAlle(orte, AUTO_NAME); } catch (e) { erg = orte.map((o) => ({ ordner: o, ok: false, fehler: e.message })); }
  for (const x of erg) if (x.pfad) geschrieben.add(path.resolve(x.pfad));
  const gut = erg.filter((x) => x.ok), schlecht = erg.filter((x) => !x.ok);
  return (letzteAuto = { ok: !schlecht.length, teilweise: gut.length > 0 && schlecht.length > 0, am: Date.now(), orte: erg,
    pfad: gut.length ? gut[0].pfad : null, fehler: schlecht.length ? schlecht.map((x) => x.fehler).join(' ') : null });
}
function ordnerPruefen(ordner) {
  let st;
  try { st = fs.statSync(ordner); } catch (e) { throw new TresorFehler('Der Ordner ist nicht erreichbar.'); }
  if (!st.isDirectory()) throw new TresorFehler('Das ist kein Ordner.');
  const innen = path.relative(app.getPath('userData'), ordner);
  if (!innen.startsWith('..') && !path.isAbsolute(innen)) throw new TresorFehler('Bitte einen Ordner außerhalb der App-Daten wählen (z. B. USB-Stick, Dokumente oder ein Cloud-Ordner).');
  const probe = path.join(ordner, '.lsv07kasse-probe-' + crypto.randomBytes(4).toString('hex'));
  try { fs.writeFileSync(probe, 'x'); fs.unlinkSync(probe); } catch (e) { throw new TresorFehler('In diesen Ordner darf die App nicht schreiben.'); }
}

function sperren(grund) {
  for (const w of belegFenster) if (!w.isDestroyed()) w.close();
  ansichten.clear(); vorschauCache.clear(); abgleichOffen = null; ersatz = null;
  ablageLeeren().catch(() => {});
  if (tresor && tresor.offen()) {
    const sich = autoSichern(false);        // erst sichern, dann sperren
    tresor.sperren();
    senden('gesperrt', { grund: grund || '', sicherung: sich.nichts ? null : { ok: sich.ok, teilweise: !!sich.teilweise, fehler: sich.fehler || null } });
  }
}

/* Vor dem Beenden: sichern. Klappt das nicht, fragen (z. B. USB-Stick fehlt). */
let darfBeenden = false;
function vorDemBeenden() {
  if (darfBeenden) return true;
  const r = autoSichern(false);
  if (r.ok || r.teilweise) return true;     // an mindestens einem Ort gesichert
  if (TEST) return true;
  const wahl = dialog.showMessageBoxSync(fenster && !fenster.isDestroyed() ? fenster : undefined, {
    type: 'warning', buttons: ['Nicht beenden', 'Trotzdem beenden'], defaultId: 0, cancelId: 0, title: 'Sicherung',
    message: 'Die automatische Sicherung konnte nicht geschrieben werden.',
    detail: r.fehler + '\n\nZum Beispiel den USB-Stick einstecken und erneut beenden, oder in den Einstellungen einen anderen Speicherort wählen.',
  });
  return wahl === 1;
}
setInterval(() => {
  if (!tresor || !tresor.offen()) return;
  const s = tresor.daten();
  const min = Math.max(1, Math.min(120, Number((s.einstellungen || {}).sperre_min) || 10));
  if (Date.now() - letzteAktivitaet > min * 60000) sperren('zeit');
}, 15000).unref();

// ── Hilfen ─────────────────────────────────────────────────────────────
const gleicherPfad = (a, b) => (process.platform === 'win32' || process.platform === 'darwin'
  ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b));
function pruefeAbsender(e) {
  const url = e.senderFrame && e.senderFrame.url;
  let p = null;
  try { p = url && url.startsWith('file:') ? fileURLToPath(url) : null; } catch (x) { p = null; }
  if (!fenster || e.sender !== fenster.webContents || e.senderFrame !== fenster.webContents.mainFrame || !p || !gleicherPfad(p, UI)) {
    throw new Error('Unzulässiger Aufruf.');
  }
}
const geschrieben = new Set();   // nur selbst geschriebene Dateien dürfen im Ordner gezeigt werden
function offen() { if (!tresor || !tresor.offen()) throw new TresorFehler('Die App ist gesperrt.'); return tresor.daten(); }
function speichern() { tresor.speichern(); }
function importPfad(p) {
  const st = fs.statSync(p);
  if (!st.isFile()) throw new Error('Keine Datei.');
  if (st.size > MAX_EXPORT) throw new Error('Die Datei ist zu groß für eine Export-Datei.');
  const s = offen();
  const r = D.importieren(s, fs.readFileSync(p, 'utf8'));
  speichern();
  return r;
}
function dateiLesen(p) {
  const st = fs.statSync(p);
  if (!st.isFile()) throw new Error('Keine Datei.');
  if (st.size > D.MAX_DATEI) throw new Error(`„${path.basename(p)}“ ist größer als 25 MB.`);
  return { name: path.basename(p), inhalt: fs.readFileSync(p) };
}
/* Seite aus dem Speicher (beleg://), damit auch große Seiten mit Fotos gehen */
async function pdfAusHtml(html) {
  const token = crypto.randomBytes(16).toString('hex');
  ansichten.set(token, { typ: 'text/html; charset=utf-8', daten: Buffer.from(html, 'utf8') });
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false, contextIsolation: true, nodeIntegration: false, spellcheck: false } });
  try {
    await w.loadURL('beleg://' + token + '/seite.html');
    return await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'none' }, preferCSSPageSize: true });
  } finally { ansichten.delete(token); w.destroy(); }
}

// ── Vorschaubilder, Fotos, Girocode lesen ──────────────────────────────
const vorschauCache = new Map();      // Beleg-ID → data:-URL (nur im Speicher, beim Sperren geleert)
function vorschauFuer(beleg) {
  if (vorschauCache.has(beleg.id)) return vorschauCache.get(beleg.id);
  let url = null;
  if (beleg.typ === 'image/jpeg' || beleg.typ === 'image/png') {
    try { const img = nativeImage.createFromBuffer(tresor.belegLesen(beleg.id)); if (!img.isEmpty()) url = img.resize({ height: 112, quality: 'good' }).toDataURL(); } catch (e) { url = null; }
  }
  vorschauCache.set(beleg.id, url);
  return url;
}
/** Eingaben der Oberfläche → [{ name, inhalt }]: Pfade (Dialog/Ziehen) oder bearbeitete Fotos (base64). */
function dateienLesen(liste) {
  if (!Array.isArray(liste)) return [];
  if (liste.length > 24) throw new Error('Zu viele Dateien auf einmal.');
  return liste.map((x) => {
    if (x && typeof x.daten === 'string') {
      if (x.daten.length > D.MAX_DATEI * 1.4) throw new Error('Ein Foto ist größer als 25 MB.');
      return { name: String(x.name || 'Foto.jpg').slice(0, 120), inhalt: Buffer.from(x.daten, 'base64') };
    }
    return dateiLesen(String((x && x.pfad) || x));
  });
}
/** Optional: alle Fotos (JPG/PNG) zu einer PDF-Datei, PDFs und andere bleiben einzeln. */
async function zusammenfassen(dateien, alsPdf) {
  if (!alsPdf) return dateien;
  const fotos = dateien.filter((d) => ['image/jpeg', 'image/png'].includes(D.dateiTyp(d.inhalt)));
  if (!fotos.length) return dateien;
  const pdf = await pdfAusHtml(B.fotoSeiten(fotos.map((d) => ({ typ: D.dateiTyp(d.inhalt), inhalt: d.inhalt }))));
  const rest = dateien.filter((d) => !fotos.includes(d));
  const name = (fotos.length === 1 ? fotos[0].name.replace(/\.[^.]+$/, '') : `Belege-${fotos.length}-Fotos`) + '.pdf';
  return [{ name, inhalt: Buffer.from(pdf) }, ...rest];
}
function qrAusBild(img) {
  if (!img || img.isEmpty()) return null;
  const breite = img.getSize().width;
  for (const w of [...new Set([Math.min(breite, 1600), Math.min(breite, 2600), Math.min(breite, 900)])]) {
    const b = w < breite ? img.resize({ width: w, quality: 'good' }) : img;
    const { width, height } = b.getSize();
    const bmp = b.toBitmap();
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < rgba.length; i += 4) { rgba[i] = bmp[i + 2]; rgba[i + 1] = bmp[i + 1]; rgba[i + 2] = bmp[i]; rgba[i + 3] = 255; }
    const r = jsQR(rgba, width, height, { inversionAttempts: 'attemptBoth' });
    if (r) return r;
  }
  return null;
}
/* PDF: im unsichtbaren Fenster des eingebauten Betrachters zeigen, abfotografieren, QR suchen. */
async function qrAusPdf(buf) {
  const token = crypto.randomBytes(16).toString('hex');
  ansichten.set(token, { typ: 'application/pdf', daten: buf });
  try {
    for (const frag of ['page=1&view=Fit', 'page=1&zoom=200,0,842', 'page=1&zoom=200,0,421', 'page=1&zoom=200,297,842', 'page=1&zoom=200,297,421', 'page=2&view=Fit']) {
      const w = new BrowserWindow({ show: false, width: 1000, height: 1000, paintWhenInitiallyHidden: true,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, plugins: true, spellcheck: false, devTools: false } });
      try {
        await w.loadURL('beleg://' + token + '/beleg.pdf#toolbar=0&navpanes=0&scrollbar=0&' + frag).catch(() => {});
        await new Promise((ok) => setTimeout(ok, 1200));
        const r = qrAusBild(await w.webContents.capturePage());
        if (r) return r;
      } finally { w.destroy(); }
    }
    return null;
  } finally { ansichten.delete(token); }
}

let abgleichOffen = null;     // Vorgang → Buchungsdatum aus dem zuletzt gelesenen Kontoauszug
let ersatz = null;            // gewählte Sicherung zum Ersetzen (nur im Speicher)
function ersatzLaden(p) {
  const st = fs.statSync(p);
  if (!st.isFile()) throw new Error('Keine Datei.');
  if (st.size > 4 * 1024 * 1024 * 1024) throw new Error('Datei zu groß.');
  const buf = fs.readFileSync(p);
  Tresor.sicherungPruefen(buf);
  let info = null;
  try { info = tresor.sicherungKontrollieren(buf); } catch (e) { info = null; }
  ersatz = { buf, name: path.basename(p) };
  return { name: path.basename(p), am: st.mtime.toISOString(), groesse: st.size, gleicheKasse: !!info, info };
}
function sicherName(s) { return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'x'; }

/** Speichern-Dialog (im Test: fester Ordner). */
async function speicherOrt(vorschlag, filter) {
  if (TEST && process.env.LSV07KASSE_AUSGABE) return path.join(process.env.LSV07KASSE_AUSGABE, vorschlag);
  const r = await dialog.showSaveDialog(fenster, { defaultPath: path.join(app.getPath('documents'), vorschlag), filters: filter });
  return r.canceled ? null : r.filePath;
}
/** Öffnen-Dialog (im Test: Liste aus Umgebungsdatei). */
async function ordnerWaehlen() {
  if (TEST && process.env.LSV07KASSE_EINGABE) return (await oeffnenOrt([], false))[0] || null;
  const r = await dialog.showOpenDialog(fenster, { title: 'Speicherort für die Sicherung', properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
}
async function oeffnenOrt(filter, mehrere) {
  if (TEST && process.env.LSV07KASSE_EINGABE) {
    const liste = JSON.parse(fs.readFileSync(process.env.LSV07KASSE_EINGABE, 'utf8'));
    fs.writeFileSync(process.env.LSV07KASSE_EINGABE, JSON.stringify(liste.slice(1)));
    return liste[0] || [];
  }
  const r = await dialog.showOpenDialog(fenster, { properties: mehrere ? ['openFile', 'multiSelections'] : ['openFile'], filters: filter });
  return r.canceled ? [] : r.filePaths;
}
function schreibe(ziel, inhalt) { fs.writeFileSync(ziel, inhalt, { mode: 0o600 }); geschrieben.add(path.resolve(ziel)); }

// ── Aufrufe der Oberfläche ──────────────────────────────────────────────
const AUFRUFE = {
  status() {
    const ex = tresor.existiert();
    const s = tresor.offen() ? tresor.daten() : null;
    return { existiert: ex, offen: tresor.offen(), eingerichtet: !!(s && s.einrichtung), version: app.getVersion(), plattform: process.platform,
      app_code: s && s.einrichtung ? s.einrichtung.app_code : null, app_fp: s && s.einrichtung ? s.einrichtung.app_fp : null,
      verein_fp: s && s.einrichtung ? s.einrichtung.verein_fp : null, sperre_min: s ? s.einstellungen.sperre_min : null, wartend: wartend.length,
      sicherung_ordner: s ? (s.einstellungen.sicherung_ordner || null) : null,
      wartende_sicherung: wartendSicherung ? path.basename(wartendSicherung) : null, oberflaeche: { ...ober } };
  },
  oberflaeche() { return { ...ober }; },
  oberflaecheSetzen({ thema, zoom, verdecken }) {
    if (thema !== undefined) { if (!['system', 'hell', 'dunkel'].includes(thema)) throw new Error('Unbekanntes Design.'); ober.thema = thema; }
    if (zoom !== undefined) { const z = Number(zoom); if (!Number.isInteger(z) || z < -3 || z > 5) throw new Error('Unbekannte Größe.'); ober.zoom = z; }
    if (verdecken !== undefined) ober.verdecken = !!verdecken;
    oberAnwenden(); oberSpeichern();
    return { ...ober };
  },
  async einrichten({ passwort, verein }) {
    // Erst den Code prüfen, dann den Tresor anlegen — kein halber Zustand
    const probe = D.leer(); D.einrichten(probe, verein);
    const { notfallcode } = await tresor.einrichten(passwort, probe);
    letzteAktivitaet = Date.now();
    return { notfallcode, app_code: probe.einrichtung.app_code, app_fp: probe.einrichtung.app_fp, verein_fp: probe.einrichtung.verein_fp };
  },
  async entsperren({ passwort }) { await tresor.entsperren(passwort); letzteAktivitaet = Date.now(); tresor.daten().protokoll.push({ am: new Date().toISOString(), was: 'Entsperrt', ref: '' }); speichern(); setTimeout(abarbeiten, 300); return true; },
  async notfall({ code, passwort }) { await tresor.notfall(code, passwort); letzteAktivitaet = Date.now(); tresor.daten().protokoll.push({ am: new Date().toISOString(), was: 'Mit Notfallcode geöffnet, neues Passwort gesetzt', ref: '' }); speichern(); setTimeout(abarbeiten, 300); return true; },
  sperren() { sperren('knopf'); return true; },
  aktiv() { letzteAktivitaet = Date.now(); return true; },
  async passwortAendern({ alt, neu }) { offen(); await tresor.passwortAendern(alt, neu); tresor.daten().protokoll.push({ am: new Date().toISOString(), was: 'Passwort geändert', ref: '' }); speichern(); return true; },
  async notfallcodeErneuern({ passwort }) { offen(); const r = await tresor.notfallcodeErneuern(passwort); tresor.daten().protokoll.push({ am: new Date().toISOString(), was: 'Neuer Notfallcode erzeugt (der alte gilt nicht mehr)', ref: '' }); speichern(); return r; },
  async notfallblatt({ code }) {
    const s = offen();
    const ziel = await speicherOrt('Notfallcode-Kassen-App.pdf', [{ name: 'PDF', extensions: ['pdf'] }]);
    if (!ziel) return null;
    schreibe(ziel, await pdfAusHtml(B.notfallblatt(String(code || '').slice(0, 40), s.einrichtung.app_fp, s.einrichtung.verein_fp)));
    return { pfad: ziel };
  },
  einstellungen({ sperre_min }) { const s = offen(); const m = Math.round(Number(sperre_min)); if (!(m >= 1 && m <= 120)) throw new Error('Bitte 1 bis 120 Minuten.'); s.einstellungen.sperre_min = m; speichern(); return true; },
  uebersicht() { return D.uebersicht(offen()); },
  statistik() {
    const st = D.statistik(offen());
    const orte = sicherungOrte(tresor.daten());
    let letzte = null;
    for (const o of orte) { try { const m = fs.statSync(path.join(o, AUTO_NAME)).mtime.toISOString(); if (!letzte || m > letzte) letzte = m; } catch (e) { /* fehlt */ } }
    return { ...st, sicherung: { orte: orte.length, letzte, fehler: letzteAuto && !letzteAuto.ok ? letzteAuto.fehler : null } };
  },
  suche({ q }) { return D.suche(offen(), String(q || '').slice(0, 200)); },
  notiz({ id, text }) { offen(); D.notizSetzen(tresor, String(id), text); speichern(); return true; },
  mehrfach({ ids, aktion, wert }) { offen(); const r = D.mehrfach(tresor, (ids || []).slice(0, 500), String(aktion), wert); if (r.ok.length) speichern(); return r; },
  vorschauen({ ids }) {
    const s = offen(); const aus = {};
    for (const id of (ids || []).slice(0, 300)) { const v = s.vorgaenge.find((x) => x.id === String(id)); if (v && v.dateien[0]) aus[v.id] = vorschauFuer(v.dateien[0]); }
    return aus;
  },
  bildLaden({ pfad }) {
    offen();
    const d = dateiLesen(String(pfad || ''));
    const typ = D.dateiTyp(d.inhalt);
    if (typ !== 'image/jpeg' && typ !== 'image/png') throw new Error('Nur Fotos (JPG, PNG) lassen sich hier bearbeiten.');
    return { name: d.name, typ, daten: d.inhalt.toString('base64') };
  },
  async girocodeLesen({ pfad, daten }) {
    offen();
    const buf = typeof daten === 'string' ? Buffer.from(daten.slice(0, D.MAX_DATEI * 1.4), 'base64') : dateiLesen(String(pfad || '')).inhalt;
    const typ = D.dateiTyp(buf);
    let r = null;
    if (typ === 'application/pdf') r = await qrAusPdf(buf);
    else if (typ === 'image/jpeg' || typ === 'image/png') r = qrAusBild(nativeImage.createFromBuffer(buf));
    else return { fehler: 'Aus diesem Format lässt sich kein QR-Code lesen (nur JPG, PNG oder PDF).' };
    if (!r) return { fehler: 'Kein QR-Code gefunden. Tipp: Foto gerade und scharf, QR-Code gut sichtbar — oder die Angaben abtippen.' };
    return Q.epcLesen(r.binaryData);
  },
  async kontoauszugWaehlen() {
    const s = offen();
    const [p] = await oeffnenOrt([{ name: 'Kontoauszug (CSV, CAMT-XML, ZIP)', extensions: ['csv', 'txt', 'xml', 'zip'] }], false);
    if (!p) return null;
    const st = fs.statSync(p);
    if (!st.isFile() || st.size > 20 * 1024 * 1024) throw new Error('Die Datei ist zu groß (höchstens 20 MB).');
    const a = KA.lesen(fs.readFileSync(p), path.basename(p));
    const r = KA.abgleich(s, a.zeilen, D.heute());
    abgleichOffen = new Map(r.vorschlaege.filter((v) => !v.warnung).map((v) => [v.id, v.buchung.datum]));
    return { datei: path.basename(p), format: a.format, ...r };
  },
  kontoauszugUebernehmen({ ids }) {
    const s = offen();
    if (!abgleichOffen) throw new Error('Bitte den Kontoauszug neu einlesen.');
    const erg = { ok: [], fehler: [] };
    for (const id of [...new Set((ids || []).map(String))].slice(0, 500)) {
      const datum = abgleichOffen.get(id);
      if (!datum) { erg.fehler.push({ id, text: 'Nicht im Abgleich.' }); continue; }
      try { D.bezahlt(tresor, id, datum, 'per Kontoauszug abgeglichen'); erg.ok.push(id); } catch (e) { if (!(e instanceof D.Fehler)) throw e; erg.fehler.push({ id, text: e.message }); }
    }
    abgleichOffen = null;
    s.protokoll.push({ am: new Date().toISOString(), was: `Kontoauszug abgeglichen: ${erg.ok.length} als bezahlt abgeheftet`, ref: '' });
    speichern();
    return erg;
  },
  jahr({ jahr }) { return D.jahr(offen(), jahr); },
  detail({ id }) { return D.detail(offen(), String(id)); },
  qr({ id }) { return D.qrFuer(offen(), String(id)); },
  protokoll() { return offen().protokoll.slice().reverse(); },
  async importDialog() {
    offen();
    const pfade = await oeffnenOrt([{ name: 'Kassen-Export', extensions: ['lsv07kasse'] }], true);
    return pfade.map((p) => { try { return { datei: path.basename(p), ...importPfad(p) }; } catch (e) { return { datei: path.basename(p), fehler: e.message }; } });
  },
  importPfade({ pfade }) {
    offen();
    return (pfade || []).slice(0, 20).map((p) => {
      if (!/\.lsv07kasse$/i.test(String(p))) return { datei: path.basename(String(p)), fehler: 'Keine Kassen-Export-Datei (.lsv07kasse).' };
      try { return { datei: path.basename(p), ...importPfad(p) }; } catch (e) { return { datei: path.basename(p), fehler: e.message }; }
    });
  },
  async belegeWaehlen() {
    offen();
    const pfade = await oeffnenOrt([{ name: 'Foto oder PDF', extensions: ['pdf', 'jpg', 'jpeg', 'png', 'heic', 'heif'] }], true);
    return pfade.map((p) => ({ pfad: p, name: path.basename(p), groesse: fs.statSync(p).size }));
  },
  async rechnungAnlegen({ felder, pfade, dateien, alsPdf }) {
    offen();
    const ein = await zusammenfassen([...(pfade || []).map((p) => dateiLesen(String(p))), ...dateienLesen(dateien)], !!alsPdf);
    const v = D.rechnungAnlegen(tresor, felder || {}, ein);
    speichern();
    return { id: v.id };
  },
  rechnungAendern({ id, felder }) { offen(); D.rechnungAendern(tresor, String(id), felder || {}); speichern(); return true; },
  async dateiHinzu({ id, pfade, dateien, alsPdf }) {
    offen();
    const ein = await zusammenfassen([...(pfade || []).map((p) => dateiLesen(String(p))), ...dateienLesen(dateien)], !!alsPdf);
    for (const d of ein) D.dateiHinzufuegen(tresor, String(id), d);
    speichern(); return true;
  },
  dateiEntfernen({ id, dateiId }) { offen(); D.dateiEntfernen(tresor, String(id), String(dateiId)); speichern(); return true; },
  dateiAnsehen({ id, dateiId }) {
    const s = offen(); const v = D.finde(s, String(id));
    const d = v.dateien.find((x) => x.id === dateiId) || (v.entfernt || []).find((x) => x.id === dateiId);
    if (!d) throw new Error('Datei nicht gefunden.');
    return { name: d.name, typ: d.typ, daten: tresor.belegLesen(d.id).toString('base64') };
  },
  async pdfFenster({ id, dateiId }) {
    const s = offen(); const v = D.finde(s, String(id));
    const d = v.dateien.find((x) => x.id === dateiId) || (v.entfernt || []).find((x) => x.id === dateiId);
    if (!d || d.typ !== 'application/pdf') throw new Error('Kein PDF.');
    const token = crypto.randomBytes(16).toString('hex');
    ansichten.set(token, { typ: d.typ, daten: tresor.belegLesen(d.id) });
    const w = new BrowserWindow({ parent: fenster, width: 900, height: 1000, title: d.name, autoHideMenuBar: true, backgroundColor: '#525659',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, plugins: true, spellcheck: false, devTools: false } });
    belegFenster.add(w);
    w.on('page-title-updated', (e) => e.preventDefault());
    w.on('closed', () => { ansichten.delete(token); belegFenster.delete(w); });
    await w.loadURL('beleg://' + token + '/beleg.pdf');
    return true;
  },
  async dateiSpeichern({ id, dateiId }) {
    const s = offen(); const v = D.finde(s, String(id));
    const d = v.dateien.find((x) => x.id === dateiId); if (!d) throw new Error('Datei nicht gefunden.');
    const ziel = await speicherOrt(sicherName(d.name.replace(/\.[^.]+$/, '')) + (path.extname(d.name) || ''), []);
    if (!ziel) return null;
    schreibe(ziel, tresor.belegLesen(d.id));
    return { pfad: ziel };
  },
  bestaetigen({ id, art, wie }) { offen(); D.warnungBestaetigen(tresor, String(id), String(art), wie); speichern(); return true; },
  bezahlt({ id, datum }) { offen(); D.bezahlt(tresor, String(id), datum); speichern(); return true; },
  zuruecknehmen({ id, grund }) { offen(); D.zuruecknehmen(tresor, String(id), grund); speichern(); return true; },
  stornieren({ id, grund }) { offen(); D.stornieren(tresor, String(id), grund); speichern(); return true; },
  stornierte() { return D.stornierte(offen()); },
  endgueltigLoeschen({ id }) { offen(); D.endgueltigLoeschen(tresor, String(id)); speichern(); return true; },
  async alleDatenLoeschen({ passwort, bestaetigung }) {
    offen();
    if (String(bestaetigung || '').trim().toUpperCase() !== 'LÖSCHEN') throw new TresorFehler('Zur Bestätigung bitte LÖSCHEN eintippen.');
    if (!(await tresor.passwortPruefen(passwort))) throw new TresorFehler('Das Passwort stimmt nicht.');
    for (const w of belegFenster) if (!w.isDestroyed()) w.close();
    ansichten.clear(); await ablageLeeren().catch(() => {});
    tresor.allesLoeschen();
    return true;
  },
  async blaetterPdf({ ids }) {
    const s = offen();
    const liste = [...new Set((ids || []).map(String))].slice(0, 200).map((id) => D.finde(s, id));
    if (!liste.length) throw new Error('Nichts ausgewählt.');
    const ziel = await speicherOrt(`Kasse-${liste.length}-Blaetter.pdf`, [{ name: 'PDF', extensions: ['pdf'] }]);
    if (!ziel) return null;
    schreibe(ziel, await pdfAusHtml(B.blaetter(liste, 'LSV 07')));
    return { pfad: ziel, anzahl: liste.length };
  },
  async blattPdf({ id }) {
    const s = offen(); const v = D.finde(s, String(id));
    const ziel = await speicherOrt(`${v.nummer || v.id}_${sicherName(v.empfaenger)}.pdf`, [{ name: 'PDF', extensions: ['pdf'] }]);
    if (!ziel) return null;
    schreibe(ziel, await pdfAusHtml(B.blatt(v, 'LSV 07')));
    return { pfad: ziel };
  },
  async jahrExport({ jahr }) {
    const s = offen(); const j = Number(jahr);
    const liste = s.vorgaenge.filter((v) => v.status === 'bezahlt' && v.jahr === j).sort((a, b) => a.nummer.localeCompare(b.nummer));
    if (!liste.length) throw new Error('In diesem Jahr gibt es keine Zahlungen.');
    const ziel = await speicherOrt(`Kasse-${j}.zip`, [{ name: 'ZIP', extensions: ['zip'] }]);
    if (!ziel) return null;
    const ein = [
      { name: `Kasse-${j}/Uebersicht-${j}.pdf`, daten: await pdfAusHtml(B.jahresliste(j, liste, 'LSV 07')) },
      { name: `Kasse-${j}/Uebersicht-${j}.csv`, daten: Buffer.from(B.jahresCsv(liste)) },
      { name: `Kasse-${j}/Protokoll-${j}.csv`, daten: Buffer.from(B.protokollCsv(s.protokoll.filter((e) => e.am.startsWith(String(j))))) },
    ];
    for (const v of liste) {
      const basis = `Kasse-${j}/${v.nummer}_${sicherName(v.empfaenger)}`;
      ein.push({ name: `${basis}/Blatt.pdf`, daten: await pdfAusHtml(B.blatt(v, 'LSV 07')) });
      v.dateien.forEach((d, i) => ein.push({ name: `${basis}/Beleg-${i + 1}_${sicherName(d.name)}`, daten: tresor.belegLesen(d.id), packen: false }));
    }
    schreibe(ziel, zip.schreiben(ein));
    s.protokoll.push({ am: new Date().toISOString(), was: `Jahr ${j} exportiert (${liste.length} Zahlungen) nach ${path.basename(ziel)}`, ref: '' });
    speichern();
    return { pfad: ziel, anzahl: liste.length };
  },
  async sicherung() {
    const s = offen();
    const d = new Date(); const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    s.protokoll.push({ am: d.toISOString(), was: 'Sicherung erstellt', ref: '' }); speichern();
    const ziel = await speicherOrt(`Kasse-Sicherung-${stamp}.lsv07sicherung`, [{ name: 'Sicherung', extensions: ['lsv07sicherung'] }]);
    if (!ziel) return null;
    schreibe(ziel, tresor.sicherung());
    return { pfad: ziel };
  },
  async sicherungEinspielen({ pfad, wartende } = {}) {
    if (tresor.existiert()) throw new Error('Hier ist schon eine Kasse eingerichtet. Zum Ersetzen: Einstellungen → „Sicherung einspielen“.');
    let p = null;
    if (wartende && wartendSicherung) p = wartendSicherung;
    else if (pfad && /\.lsv07sicherung$/i.test(String(pfad))) p = String(pfad);
    else [p] = await oeffnenOrt([{ name: 'Sicherung', extensions: ['lsv07sicherung'] }, { name: 'Alle Dateien', extensions: ['*'] }], false);
    if (!p) return null;
    wartendSicherung = null;
    const st = fs.statSync(p); if (st.size > 4 * 1024 * 1024 * 1024) throw new Error('Datei zu groß.');
    tresor.sicherungEinspielen(fs.readFileSync(p));
    return true;
  },
  async sicherungOrdnerWaehlen() {
    const s = offen();
    const ordner = await ordnerWaehlen();
    if (!ordner) return null;
    ordnerPruefen(ordner);
    const vorher = s.einstellungen.sicherung_ordner || null;
    s.einstellungen.sicherung_ordner = ordner;
    if (Array.isArray(s.einstellungen.sicherung_weitere)) s.einstellungen.sicherung_weitere = s.einstellungen.sicherung_weitere.filter((o) => !gleicherPfad(o, ordner));
    s.protokoll.push({ am: new Date().toISOString(), was: 'Speicherort der automatischen Sicherung: ' + ordner + (vorher ? ' (vorher ' + vorher + ')' : ''), ref: '' });
    speichern();
    const r = autoSichern(true);
    if (r.pfad) geschrieben.add(path.resolve(r.pfad));
    return { ordner, sicherung: r };
  },
  sicherungStatus() {
    const s = offen(); const ordner = s.einstellungen.sicherung_ordner || null;
    const info = (o) => { try { const st = fs.statSync(path.join(o, AUTO_NAME)); const d = { pfad: path.join(o, AUTO_NAME), am: st.mtime.toISOString(), groesse: st.size }; geschrieben.add(path.resolve(d.pfad)); return d; } catch (e) { return null; } };
    const orte = sicherungOrte(s).map((o, i) => ({ ordner: o, haupt: i === 0 && o === ordner, datei: info(o) }));
    return { ordner, datei: ordner ? info(ordner) : null, orte, letzte: letzteAuto, name: AUTO_NAME, max_weitere: MAX_WEITERE };
  },
  async sicherungOrtHinzu() {
    const s = offen();
    if (!s.einstellungen.sicherung_ordner) throw new TresorFehler('Bitte zuerst den Haupt-Speicherort wählen.');
    const weitere = Array.isArray(s.einstellungen.sicherung_weitere) ? s.einstellungen.sicherung_weitere : [];
    if (weitere.length >= MAX_WEITERE) throw new TresorFehler(`Höchstens ${MAX_WEITERE} weitere Speicherorte.`);
    const ordner = await ordnerWaehlen();
    if (!ordner) return null;
    ordnerPruefen(ordner);
    if (sicherungOrte(s).some((o) => gleicherPfad(o, ordner))) throw new TresorFehler('Dieser Ordner ist schon eingetragen.');
    s.einstellungen.sicherung_weitere = [...weitere, ordner];
    s.protokoll.push({ am: new Date().toISOString(), was: 'Weiterer Speicherort für die Sicherung: ' + ordner, ref: '' });
    speichern();
    return { ordner, sicherung: autoSichern(true) };
  },
  sicherungOrtEntfernen({ ordner }) {
    const s = offen();
    const weitere = Array.isArray(s.einstellungen.sicherung_weitere) ? s.einstellungen.sicherung_weitere : [];
    const neu = weitere.filter((o) => o !== String(ordner));
    if (neu.length === weitere.length) throw new TresorFehler('Nur weitere Speicherorte lassen sich entfernen; den Haupt-Speicherort bitte ändern.');
    s.einstellungen.sicherung_weitere = neu;
    s.protokoll.push({ am: new Date().toISOString(), was: 'Speicherort für die Sicherung entfernt: ' + ordner + ' (die Datei dort bleibt liegen)', ref: '' });
    speichern();
    return true;
  },
  /** Lässt sich die Sicherung wirklich öffnen? (eingetragener Ort oder frei gewählte Datei) */
  async sicherungPruefen({ ordner, waehlen }) {
    const s = offen();
    let p;
    if (waehlen) { [p] = await oeffnenOrt([{ name: 'Sicherung', extensions: ['lsv07sicherung'] }, { name: 'Alle Dateien', extensions: ['*'] }], false); if (!p) return null; }
    else {
      const o = sicherungOrte(s).find((x) => x === String(ordner));
      if (!o) throw new TresorFehler('Unbekannter Speicherort.');
      p = path.join(o, AUTO_NAME);
      if (!fs.existsSync(p)) throw new TresorFehler('Dort liegt noch keine Sicherung.');
    }
    const st = fs.statSync(p);
    if (st.size > 4 * 1024 * 1024 * 1024) throw new TresorFehler('Datei zu groß.');
    const r = tresor.sicherungKontrollieren(fs.readFileSync(p));
    s.protokoll.push({ am: new Date().toISOString(), was: `Sicherung geprüft (${path.basename(p)}): ${r.vorgaenge} Vorgänge, ${r.belege} Belege lesbar` + (r.fehlen ? `, ${r.fehlen} fehlen/beschädigt` : ''), ref: '' });
    speichern();
    return { ...r, datei: path.basename(p), am: st.mtime.toISOString() };
  },
  /* Sicherung in eine eingerichtete Kasse einspielen: ersetzt alles, vorher Sicherheitskopie. */
  async sicherungErsetzenWaehlen({ wartende, pfad } = {}) {
    offen();
    let p = null;
    if (wartende && wartendSicherung) { p = wartendSicherung; wartendSicherung = null; }
    else if (pfad && /\.lsv07sicherung$/i.test(String(pfad))) p = String(pfad);
    else [p] = await oeffnenOrt([{ name: 'Sicherung', extensions: ['lsv07sicherung'] }, { name: 'Alle Dateien', extensions: ['*'] }], false);
    if (!p) return null;
    return ersatzLaden(p);
  },
  async sicherungErsetzen({ passwort, bestaetigung }) {
    offen();
    if (!ersatz) throw new TresorFehler('Bitte zuerst die Sicherung wählen.');
    if (String(bestaetigung || '').trim().toUpperCase() !== 'ERSETZEN') throw new TresorFehler('Zur Bestätigung bitte ERSETZEN eintippen.');
    if (!(await tresor.passwortPruefen(passwort))) throw new TresorFehler('Das Passwort stimmt nicht.');
    const d = new Date(); const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    const ziel = await speicherOrt(`Kasse-vor-Wiederherstellung-${stamp}.lsv07sicherung`, [{ name: 'Sicherung', extensions: ['lsv07sicherung'] }]);
    if (!ziel) return null;
    tresor.daten().protokoll.push({ am: d.toISOString(), was: 'Sicherheitskopie vor dem Einspielen einer Sicherung (' + ersatz.name + ')', ref: '' });
    speichern();
    schreibe(ziel, tresor.sicherung());
    tresor.sicherungKontrollieren(fs.readFileSync(ziel));     // Kopie lesbar? sonst Abbruch
    const buf = ersatz.buf; ersatz = null;
    for (const w of belegFenster) if (!w.isDestroyed()) w.close();
    ansichten.clear(); vorschauCache.clear(); await ablageLeeren().catch(() => {});
    tresor.allesLoeschen();
    tresor.sicherungEinspielen(buf);
    return { kopie: ziel };
  },
  sicherungJetzt() { offen(); const r = autoSichern(true); if (!r.ok && !r.teilweise) throw new TresorFehler(r.fehler); return r; },
  async kopieren({ text }) {
    // Zwischenablage wird beim Sperren und nach 2 Minuten wieder geleert (falls unverändert)
    offen();
    const t = String(text || '').slice(0, 500);
    if (/^KASSE1:[A-Za-z0-9_-]+:[0-9a-f]{6}$/.test(t)) { await clipboard.writeText(t); return true; }   // öffentlicher Schlüssel
    kopiert = t; await clipboard.writeText(kopiert);
    clearTimeout(kopiertUhr); kopiertUhr = setTimeout(ablageLeeren, 120000); kopiertUhr.unref();
    return true;
  },
  ordnerZeigen({ pfad }) { const p = path.resolve(String(pfad || '')); if (geschrieben.has(p) && fs.existsSync(p)) shell.showItemInFolder(p); return true; },
};

function aufrufeAnmelden() {
  for (const [name, fn] of Object.entries(AUFRUFE)) {
    ipcMain.handle('kasse:' + name, async (e, arg) => {
      try {
        pruefeAbsender(e);
        if (name !== 'aktiv') letzteAktivitaet = Date.now();
        return { ok: true, daten: await fn(arg && typeof arg === 'object' ? arg : {}) };
      } catch (err) {
        const bekannt = err instanceof TresorFehler || err instanceof D.Fehler || (err && err.message && !/^[A-Z_]+:|ENOENT|EACCES|Cannot|undefined/.test(err.message));
        return { ok: false, fehler: bekannt ? err.message : 'Unerwarteter Fehler.' + (TEST ? ' ' + err.stack : '') };
      }
    });
  }
}

app.whenReady().then(() => {
  haerten();
  menue();
  protocol.handle('beleg', (req) => {
    const x = ansichten.get(new URL(req.url).hostname);
    if (!x) return new Response('Nicht gefunden', { status: 404 });
    return new Response(x.daten, { headers: { 'content-type': x.typ, 'cache-control': 'no-store' } });
  });
  fs.mkdirSync(ORDNER, { recursive: true, mode: 0o700 });
  oberLaden(); oberAnwenden();
  tresor = new Tresor(ORDNER);
  aufrufeAnmelden();
  fensterAuf();
  powerMonitor.on('lock-screen', () => sperren('bildschirm'));
  powerMonitor.on('suspend', () => sperren('ruhezustand'));
  app.on('activate', () => { if (!fenster) fensterAuf(); });
});
app.on('window-all-closed', () => { if (tresor) tresor.sperren(); app.quit(); });
app.on('before-quit', (e) => {
  if (!vorDemBeenden()) { e.preventDefault(); return; }
  darfBeenden = true;
  ablageLeeren().catch(() => {}); if (tresor) tresor.sperren();
});
