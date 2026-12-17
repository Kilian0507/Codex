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
const { app, BrowserWindow, ipcMain, dialog, session, Menu, clipboard, powerMonitor, shell, protocol } = require('electron');
const crypto = require('crypto');
const { fileURLToPath } = require('url');
const fs = require('fs');
const path = require('path');
const { Tresor, TresorFehler } = require('./tresor');
const D = require('./daten');
const B = require('./berichte');
const zip = require('./zip');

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

let fenster = null;
let tresor = null;
let wartend = [];                 // per Doppelklick geöffnete Dateien, bis entsperrt
let letzteAktivitaet = Date.now();

// ── Einzelinstanz + Datei-Öffnen ───────────────────────────────────────
// Nur eine Instanz: eine zweite reicht ihre Dateien weiter und endet sofort (nie zwei Schreiber am Tresor)
if (!app.requestSingleInstanceLock()) { app.exit(0); process.exit(0); }
function dateienAusArgs(argv) { return argv.slice(1).filter((a) => /\.lsv07kasse$/i.test(a) && fs.existsSync(a)); }
app.on('second-instance', (e, argv) => {
  wartend.push(...dateienAusArgs(argv));
  if (fenster) { if (fenster.isMinimized()) fenster.restore(); fenster.focus(); }
  abarbeiten();
});
app.on('open-file', (e, p) => { e.preventDefault(); wartend.push(p); abarbeiten(); });   // macOS
wartend.push(...dateienAusArgs(process.argv));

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
    backgroundColor: '#f6f7f9',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true,
      webSecurity: true, spellcheck: false, devTools: !app.isPackaged, plugins: false, navigateOnDragDrop: false,
    },
  });
  fenster.loadFile(UI);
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
      { label: 'Sperren', accelerator: 'CmdOrCtrl+L', click: () => sperren('menue') },
      { type: 'separator' }, mac ? { role: 'close' } : { role: 'quit', label: 'Beenden' }] },
    { role: 'editMenu', label: 'Bearbeiten' },
    { label: 'Ansicht', submenu: [{ role: 'zoomIn', label: 'Größer' }, { role: 'zoomOut', label: 'Kleiner' }, { role: 'resetZoom', label: 'Normalgröße' }, { type: 'separator' }, { role: 'togglefullscreen', label: 'Vollbild' }] },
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
function autoSichern(erzwingen) {
  if (!tresor || !tresor.offen()) return { ok: true, nichts: true };
  const ordner = (tresor.daten().einstellungen || {}).sicherung_ordner;
  if (!ordner) return (letzteAuto = { ok: false, am: Date.now(), fehler: 'Es ist noch kein Speicherort für die automatische Sicherung festgelegt (Einstellungen).' });
  if (!erzwingen && !tresor.geaendert && fs.existsSync(path.join(ordner, AUTO_NAME))) return { ok: true, nichts: true };
  try { return (letzteAuto = { ok: true, am: Date.now(), pfad: tresor.sicherungSchreiben(ordner, AUTO_NAME) }); }
  catch (e) { return (letzteAuto = { ok: false, am: Date.now(), fehler: e.message }); }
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
  ansichten.clear();
  ablageLeeren().catch(() => {});
  if (tresor && tresor.offen()) {
    const sich = autoSichern(false);        // erst sichern, dann sperren
    tresor.sperren();
    senden('gesperrt', { grund: grund || '', sicherung: sich.nichts ? null : { ok: sich.ok, fehler: sich.fehler || null } });
  }
}

/* Vor dem Beenden: sichern. Klappt das nicht, fragen (z. B. USB-Stick fehlt). */
let darfBeenden = false;
function vorDemBeenden() {
  if (darfBeenden) return true;
  const r = autoSichern(false);
  if (r.ok) return true;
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
async function pdfAusHtml(html) {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false, contextIsolation: true, nodeIntegration: false, spellcheck: false } });
  try {
    await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    return await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'none' }, preferCSSPageSize: true });
  } finally { w.destroy(); }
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
      sicherung_ordner: s ? (s.einstellungen.sicherung_ordner || null) : null };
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
  rechnungAnlegen({ felder, pfade }) {
    offen();
    const v = D.rechnungAnlegen(tresor, felder || {}, (pfade || []).map(dateiLesen));
    speichern();
    return { id: v.id };
  },
  rechnungAendern({ id, felder }) { offen(); D.rechnungAendern(tresor, String(id), felder || {}); speichern(); return true; },
  dateiHinzu({ id, pfade }) { offen(); for (const p of (pfade || [])) D.dateiHinzufuegen(tresor, String(id), dateiLesen(p)); speichern(); return true; },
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
  async sicherungEinspielen() {
    if (tresor.existiert()) throw new Error('Hier ist schon eine Kasse eingerichtet.');
    const [p] = await oeffnenOrt([{ name: 'Sicherung', extensions: ['lsv07sicherung'] }], false);
    if (!p) return null;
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
    s.protokoll.push({ am: new Date().toISOString(), was: 'Speicherort der automatischen Sicherung: ' + ordner + (vorher ? ' (vorher ' + vorher + ')' : ''), ref: '' });
    speichern();
    const r = autoSichern(true);
    if (r.pfad) geschrieben.add(path.resolve(r.pfad));
    return { ordner, sicherung: r };
  },
  sicherungStatus() {
    const s = offen(); const ordner = s.einstellungen.sicherung_ordner || null;
    let datei = null;
    if (ordner) { try { const st = fs.statSync(path.join(ordner, AUTO_NAME)); datei = { pfad: path.join(ordner, AUTO_NAME), am: st.mtime.toISOString(), groesse: st.size }; geschrieben.add(path.resolve(datei.pfad)); } catch (e) { datei = null; } }
    return { ordner, datei, letzte: letzteAuto, name: AUTO_NAME };
  },
  sicherungJetzt() { offen(); const r = autoSichern(true); if (!r.ok) throw new TresorFehler(r.fehler); if (r.pfad) geschrieben.add(path.resolve(r.pfad)); return r; },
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
