// Ende-zu-Ende: echte Electron-App, gesteuert per Playwright.
const { _electron: electron } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs'), path = require('path');
const jsQR = require('jsqr');
const { PNG } = require('pngjs');
const zip = require('../src/zip.js');
const Q = require('../src/qr.js');
const APP = path.join(__dirname, '..');
let ok = 0, f = [];
const zus = (b, t) => { if (b) { ok++; console.log('✓ ' + t); } else { f.push(t); console.log('✗ ' + t); } };
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const bauen = (o) => JSON.parse(execSync('php ' + __dirname + '/bauen.php', { input: JSON.stringify(o) }).toString());
const abr = (id, name, iban, gesamt, extra = {}) => ({ id, art: 'quartal', bereich: 'schwimmen', quartal: 'Q3', jahr: 2026, trainer: { name, email: name.toLowerCase().replace(/\W/g, '') + '@x.de' },
  zahlung: { empfaenger: name, iban, bic: '', strasse: '', plz: '', ort: '' }, stundensatz: 20,
  summen: { training_stunden: 3.5, training_betrag: 70, vorbereitung_stunden: 0.25, vorbereitung_betrag: 5, wettkampf_betrag: 0, km_betrag: 12.6, sonder_stunden: 0, sonder_betrag: 0, gesamt, gesamt_gerechnet: gesamt },
  posten: { training: [{ datum: '2026-07-01', mannschaft: 'Delfine', stunden: 1.5, vorbereitung: 1 }, { datum: '2026-07-08', mannschaft: 'Delfine', stunden: 2, vorbereitung: 0 }], wettkampf: [], km: [{ datum: '2026-07-20', beschreibung: 'Fahrt WK', km: 42, tage: 1, betrag: 12.6 }], sonder: [] },
  eingereicht_am: '2026-10-01', genehmigt_am: '2026-10-05 10:00:00', kommentar: '', ...extra });
const BASIS = fs.mkdtempSync(path.join(require('os').tmpdir(), 'e2e-'));
const DATEN = path.join(BASIS, 'daten'), AUS = path.join(BASIS, 'aus'), EIN = path.join(BASIS, 'ein.json');
const STICK = path.join(BASIS, 'usb-stick');   // Speicherort der automatischen Sicherung
fs.mkdirSync(STICK);
const AUTO = path.join(STICK, 'LSV07-Kasse-Sicherung.lsv07sicherung');
const STICK2 = path.join(BASIS, 'cloud-ordner'); fs.mkdirSync(STICK2);
fs.mkdirSync(AUS);
const env = { ...process.env, NODE_OPTIONS: '', LSV07KASSE_TEST: '1', LSV07KASSE_DATEN: DATEN, LSV07KASSE_AUSGABE: AUS, LSV07KASSE_EINGABE: EIN };
const eingabe = (liste) => fs.writeFileSync(EIN, JSON.stringify(liste));
async function starten(extra = []) {
  const a = await electron.launch({ executablePath: APP + '/node_modules/electron/dist/electron', args: ['--no-sandbox', APP, ...extra], env, cwd: APP });
  const p = await a.firstWindow(); p.FEHLER = [];
  p.on('pageerror', (e) => p.FEHLER.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/127\.0\.0\.1/.test(m.text())) p.FEHLER.push(m.text().slice(0, 120) + ' @' + JSON.stringify(m.location())); });
  await p.waitForLoadState('domcontentloaded'); await W(600);
  return { a, p };
}
const klick = async (p, text) => { await p.getByRole('button', { name: text, exact: true }).first().click(); await W(500); };
function qrPng(text) {
  const m = Q.matrix(text); const s = 8, rand = 4, n = m.groesse, w = (n + 2 * rand) * s;
  const png = new PNG({ width: w, height: w });
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const mx = Math.floor(x / s) - rand, my = Math.floor(y / s) - rand;
    const c = mx >= 0 && my >= 0 && mx < n && my < n && m.module[my][mx] ? 0 : 255;
    const i = (y * w + x) * 4; png.data[i] = png.data[i + 1] = png.data[i + 2] = c; png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}
const hauptFenster = `(${(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('file:'))).toString()})`;
const heuteDe = () => { const d = new Date(); return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear(); };
async function qrLesen(p) {
  const buf = await p.locator('.qr svg').screenshot();
  const png = PNG.sync.read(buf);
  const d = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  return d ? Buffer.from(d.binaryData).toString('utf8') : null;
}
(async () => {
  let A;
  try {
    for (const x of fs.readdirSync(require('os').tmpdir())) if (x === 'lsv07kasse-test-verein-e2e.key') fs.unlinkSync(path.join(require('os').tmpdir(), x));
    const { verein } = bauen({ apps: [], abrechnungen: [], schluessel: 'e2e' });
    A = await starten(); let p = A.p;
    console.log('— Einrichtung —');
    zus(await p.getByText('Willkommen').isVisible(), 'Willkommen');
    await klick(p, 'Neu einrichten');
    zus(await p.getByRole('button', { name: 'Sicherung wiederherstellen…' }).isVisible(), 'Auch beim Neu-Einrichten: Sicherung wiederherstellen angeboten');
    const pw = p.locator('input[type=password]');
    await pw.nth(0).fill('kurz'); await pw.nth(1).fill('kurz'); await klick(p, 'Weiter');
    zus(/mindestens 10/.test(await p.locator('#hinweis').innerText()), 'Kurzes Passwort abgelehnt');
    await pw.nth(0).fill('Fahrrad-Keller-2026'); await pw.nth(1).fill('Fahrrad-Keller-2026'); await klick(p, 'Weiter');
    await p.locator('textarea').fill(verein); await W(300);
    zus(/Fingerabdruck: [0-9A-F]{4} /.test(await p.locator('.karte').innerText()), 'Fingerabdruck des Prüfschlüssels angezeigt');
    await klick(p, 'Einrichten');
    zus(/vergleichen/.test(await p.locator('#hinweis').innerText()), 'Ohne Bestätigung kein Einrichten');
    await p.locator('input[type=checkbox]').check(); await klick(p, 'Einrichten'); await W(1500);
    const nc = (await p.locator('#notfallcode').innerText()).trim();
    zus(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){4}$/.test(nc), 'Notfallcode angezeigt');
    await klick(p, 'Als PDF zum Drucken speichern'); await W(1500);
    const nb = path.join(AUS, 'Notfallcode-Kassen-App.pdf');
    zus(fs.existsSync(nb) && fs.readFileSync(nb).subarray(0, 5).toString() === '%PDF-', 'Notfallblatt als PDF');
    await p.locator('input.mono').fill('XXXXX'); await klick(p, 'Weiter');
    zus(/stimmen nicht/.test(await p.locator('#hinweis').innerText()), 'Falsche Kontrolle abgelehnt');
    await p.locator('input.mono').fill(nc.slice(-5).toLowerCase()); await klick(p, 'Weiter');
    zus(await p.getByRole('heading', { name: 'Speicherort für die Sicherung' }).isVisible() && await p.getByRole('button', { name: 'Weiter' }).isDisabled(), 'Schritt Speicherort: ohne Ordner kein Weiter');
    eingabe([[DATEN]]); await klick(p, 'Ordner wählen…'); await W(800);
    zus(/außerhalb der App-Daten/.test(await p.locator('#hinweis').innerText()), 'Ordner in den App-Daten abgelehnt');
    eingabe([[STICK]]); await klick(p, 'Ordner wählen…'); await W(1200);
    zus(/erste Sicherung geschrieben/.test(await p.locator('.gutbox').innerText().catch(() => '')) && fs.existsSync(AUTO), 'Ordner gewählt, erste Sicherung liegt dort');
    zus(!fs.readFileSync(AUTO).includes('KASSE1'), 'Sicherung verschlüsselt');
    await klick(p, 'Weiter');
    const appCode = (await p.locator('#appcode').innerText()).trim();
    zus(/^KASSE1:[A-Za-z0-9_-]{43}:[0-9a-f]{6}$/.test(appCode), 'App-Schlüssel angezeigt');
    await klick(p, 'Kopieren');
    zus((await A.a.evaluate(({ clipboard }) => clipboard.readText())) === appCode, 'App-Schlüssel in der Zwischenablage');
    await klick(p, 'Fertig');
    zus(await p.getByRole('heading', { name: 'Übersicht' }).isVisible(), 'Hauptansicht: Startseite');
    const tresorDateien = fs.readdirSync(path.join(DATEN, 'tresor'));
    zus(tresorDateien.includes('kopf.json') && tresorDateien.includes('daten.bin'), 'Tresor angelegt');
    zus(!fs.readFileSync(path.join(DATEN, 'tresor', 'daten.bin')).includes('KASSE1'), 'Tresor verschlüsselt');

    console.log('— Netz —');
    // Lokaler Lauscher: zählt jeden Zugriff (nichts geht nach draußen)
    let treffer = 0;
    const srv = require('http').createServer((q, r) => { treffer++; r.end('ok'); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const ziel = 'http://127.0.0.1:' + srv.address().port + '/';
    const netz = await p.evaluate((u) => fetch(u).then(() => 'durch', () => 'blockiert'), ziel);
    zus(netz === 'blockiert', 'Oberfläche kommt nicht ins Netz');
    const netzMain = await A.a.evaluate(async ({ net }, u) => { try { await net.fetch(u); return 'durch'; } catch (e) { return 'blockiert'; } }, ziel);
    await p.evaluate((u) => { const i = new Image(); i.src = u + 'bild.png'; document.body.append(i); }, ziel); await W(500);
    zus(netzMain === 'blockiert' && treffer === 0, 'Kein einziger Zugriff kommt an (auch nicht aus dem Hauptprozess) — Treffer: ' + treffer);
    srv.close();
    zus(await p.evaluate(() => typeof require === 'undefined' && typeof process === 'undefined'), 'Kein Node in der Oberfläche');
    const neuFenster = await p.evaluate(() => { const w = window.open('https://example.com'); return w === null; });
    zus(neuFenster, 'Keine neuen Fenster');

    console.log('— Import —');
    const ex = bauen({ apps: [appCode], export_id: 'X1', schluessel: 'e2e', abrechnungen: [abr('A1', 'Anna Muster', 'DE89370400440532013000', 87.6), abr('A2', 'Bob <img src=x onerror=alert(1)> Bau', 'DE89370400440532013001', 50), abr('A3', 'Carl', 'DE02120300000000202051', 30, { art: 'sonder', bereich: 'sonder' })] }).datei;
    const exPfad = path.join(BASIS, 'LSV07-Kasse-2026-12-17-1000.lsv07kasse'); fs.writeFileSync(exPfad, ex);
    eingabe([[exPfad]]); await klick(p, 'Export-Datei öffnen'); await W(800);
    const dtx = await p.locator('.dialog').innerText().catch(() => '(kein Dialog) ' + p.FEHLER.join('|')); zus(/3 neu/.test(dtx), 'Import: 3 neu — ' + dtx.slice(0, 300));
    await klick(p, 'OK');
    zus(await p.locator('.eintrag').count() === 3, 'Drei offene Einträge');
    zus(/IBAN ungültig/.test(await p.locator('.eintrag[data-id=A2]').innerText()), 'Ungültige IBAN markiert');
    zus((await p.locator('.eintrag[data-id=A2]').innerText()).includes('<img src=x') && await p.locator('.eintrag img').count() === 0, 'HTML im Namen wird als Text gezeigt');
    zus(/167,60/.test(await p.locator('main').innerText()), 'Summe offen 167,60 €');
    eingabe([[exPfad]]); await klick(p, 'Export-Datei öffnen'); await W(800);
    const zw = await p.locator('.dialog').innerText();
    zus(/schon am .* eingelesen/.test(zw) && /0 neu/.test(zw) && await p.locator('.eintrag').count() === 3, 'Zweites Einlesen: nichts doppelt');
    await klick(p, 'OK');
    const fremd = bauen({ apps: [appCode], schluessel: 'fremd2', abrechnungen: [abr('A9', 'Mallory', 'DE02120300000000202051', 999)] }).datei;
    const fp = path.join(BASIS, 'boese.lsv07kasse'); fs.writeFileSync(fp, fremd);
    eingabe([[fp]]); await klick(p, 'Export-Datei öffnen'); await W(800);
    zus(/nicht vom hinterlegten Verein/.test(await p.locator('.dialog').innerText()), 'Gefälschte Datei abgelehnt (Meldung)');
    await klick(p, 'OK');
    zus(await p.locator('.eintrag').count() === 3, 'Nichts von der Fälschung übernommen');

    console.log('— QR + bezahlt —');
    await p.locator('.eintrag[data-id=A1]').click(); await W(800);
    const qt = await qrLesen(p);
    zus(qt && qt.startsWith('BCD\n002\n1\nSCT') && qt.includes('DE89370400440532013000') && qt.includes('EUR87.60') && qt.includes('Anna Muster'), 'QR in der App scannbar: ' + JSON.stringify(qt && qt.slice(0, 60)));
    zus(/Delfine/.test(await p.locator('.schublade').innerText()), 'Positionen sichtbar');
    await p.locator('.qr .raster button').nth(1).click(); await W(300);
    zus((await A.a.evaluate(({ clipboard }) => clipboard.readText())) === 'DE89370400440532013000', 'IBAN kopiert');
    await p.locator('.schublade').screenshot({ path: path.join(BASIS, 'detail.png') });
    await klick(p, 'Bezahlt'); await klick(p, 'Bezahlt'); await W(600);
    zus(/bezahlt .* 2026-001/.test(await p.locator('.schublade').innerText()), 'Bezahlt, Belegnummer');
    zus(await p.locator('.qr').count() === 0, 'Kein QR mehr');
    await klick(p, 'Schließen');
    await p.locator('.eintrag[data-id=A2]').click(); await W(600);
    zus(await p.locator('.qr').count() === 0 && /ungültig/.test(await p.locator('.schublade').innerText()), 'A2: kein QR wegen ungültiger IBAN');
    await klick(p, 'Schließen');

    console.log('— Rechnung —');
    const pdf = path.join(BASIS, 'Rechnung Sporthaus.pdf'); fs.writeFileSync(pdf, fs.readFileSync(nb));
    await klick(p, 'Rechnung erfassen');
    const dl = p.locator('.dialog');
    await dl.locator('input[placeholder="0,00"]').fill('49,90'); await dl.locator('input[placeholder="Firma oder Person"]').fill('Sporthaus Nord');
    await dl.locator('input.mono').fill('DE02 1203 0000 0000 2020 51'); await dl.locator('input[maxlength="140"]').fill('Rechnung 4711 Schwimmbretter');
    zus(await dl.locator('input[type=date]').first().inputValue() === new Date().toISOString().slice(0, 10), 'Datum vorbelegt mit heute');
    eingabe([[pdf]]); await klick(p, 'Datei wählen…');
    zus(/Rechnung Sporthaus\.pdf/.test(await dl.innerText()), 'Datei gewählt');
    await klick(p, 'Speichern'); await W(900);
    zus(/Sporthaus Nord/.test(await p.locator('.schublade').innerText()), 'Rechnung angelegt, Detail offen');
    const qr2 = await qrLesen(p);
    zus(qr2 && qr2.includes('EUR49.90') && qr2.includes('DE02120300000000202051'), 'QR der Rechnung');
    await klick(p, 'Ansehen'); await W(2500);
    const fenster = A.a.windows(); const pv = fenster.find((w) => w.url().startsWith('beleg://'));
    zus(!!pv, 'PDF-Vorschau in eigenem Fenster (beleg://)');
    if (pv) { await A.a.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().startsWith('beleg://')); w.focus(); w.webContents.focus(); }); await W(400); }
    zus(!(await p.evaluate(() => document.body.classList.contains('verdeckt'))), 'Eigenes PDF-Fenster vorne: Kasse bleibt sichtbar');
    if (pv) { await pv.screenshot({ path: path.join(BASIS, 'vorschau.png') }); }
    const kopien = fs.readdirSync(BASIS, { recursive: true }).filter((x) => !/^aus\/|Rechnung Sporthaus\.pdf$/.test(x)).filter((x) => { const q = path.join(BASIS, x); try { return fs.statSync(q).isFile() && fs.readFileSync(q).includes('%PDF-'); } catch (e) { return false; } });
    zus(!kopien.length, 'Keine entschlüsselte PDF-Kopie auf der Platte (auch kein Cache) ' + kopien.join(','));
    await klick(p, 'Bezahlt'); await klick(p, 'Bezahlt'); await W(600);
    await klick(p, 'Schließen');

    console.log('— Archiv —');
    const jahr = String(new Date().getFullYear());
    await p.locator('nav button', { hasText: jahr }).click(); await W(800);
    zus(await p.locator('.eintrag').count() === 2 && /137,50/.test(await p.locator('main').innerText()), 'Archiv: 2 Zahlungen, 137,50 €');
    await p.screenshot({ path: path.join(BASIS, 'archiv.png') });
    await klick(p, 'Jahr als ZIP exportieren (PDF + Belege)'); await W(3000);
    const zp = path.join(AUS, `Kasse-${jahr}.zip`);
    zus(fs.existsSync(zp), 'ZIP erstellt');
    if (fs.existsSync(zp)) {
      const m = zip.lesen(fs.readFileSync(zp)); const n = [...m.keys()];
      zus(n.includes(`Kasse-${jahr}/Uebersicht-${jahr}.pdf`) && m.get(`Kasse-${jahr}/Uebersicht-${jahr}.pdf`).subarray(0, 5).toString() === '%PDF-', 'Übersicht-PDF');
      zus(n.some((x) => /\/2026-001_Anna-Muster\/Blatt\.pdf$/.test(x)) && n.some((x) => /2026-002_Sporthaus-Nord\/Beleg-1_Rechnung-Sporthaus\.pdf$/.test(x)), 'Blätter + Beleg nach Nummer abgeheftet: ' + n.length + ' Dateien');
      const c = m.get(`Kasse-${jahr}/Uebersicht-${jahr}.csv`).toString();
      zus(/2026-001;.*Anna Muster;DE89370400440532013000;.*;87,60/.test(c), 'CSV');
      fs.writeFileSync(path.join(BASIS, 'blatt.pdf'), m.get(n.find((x) => /2026-001.*Blatt\.pdf$/.test(x))));
      fs.writeFileSync(path.join(BASIS, 'uebersicht.pdf'), m.get(`Kasse-${jahr}/Uebersicht-${jahr}.pdf`));
    }
    await p.locator('nav button', { hasText: 'Protokoll' }).click(); await W(600);
    zus(/bezahlt/.test(await p.locator('main').innerText()) && /eingelesen/.test(await p.locator('main').innerText()), 'Protokoll zeigt Vorgänge');

    console.log('— Zweite Instanz —');
    const ex3 = bauen({ apps: [appCode], export_id: 'X3', schluessel: 'e2e', abrechnungen: [abr('A5', 'Eva', 'DE02120300000000202051', 15)] }).datei;
    const ex3p = path.join(BASIS, 'zweit.lsv07kasse'); fs.writeFileSync(ex3p, ex3);
    const zweit = require('child_process').spawn(APP + '/node_modules/electron/dist/electron', ['--no-sandbox', APP, ex3p], { env, stdio: 'ignore' });
    const ende2 = await new Promise((r) => { const u = setTimeout(() => r(null), 15000); zweit.on('exit', (c) => { clearTimeout(u); r(c); }); });
    await W(1500);
    zus(ende2 === 0, 'Zweite Instanz endet sofort');
    zus(/1 neu/.test(await p.locator('.dialog').innerText().catch(() => '')), 'Ihre Datei landet in der laufenden App');
    await klick(p, 'OK');

    console.log('— Storno + endgültig löschen —');
    await p.locator('.eintrag[data-id=A3]').click(); await W(600);
    await klick(p, 'Stornieren…'); await p.locator('.dialog textarea').fill('Doppelt eingereicht'); await klick(p, 'Stornieren'); await W(600);
    await klick(p, 'Schließen');
    zus(await p.locator('nav button', { hasText: 'Storniert' }).count() === 1 && await p.locator('.eintrag[data-id=A3]').count() === 0, 'Storniert: aus „Offen“ verschwunden, eigener Punkt in der Leiste');
    eingabe([[exPfad]]); await klick(p, 'Export-Datei öffnen'); await W(800);
    zus(/A3.*storniert/.test(await p.locator('.dialog').innerText()), 'Erneut einlesen: Hinweis, A3 bleibt storniert');
    await klick(p, 'OK');
    await p.locator('nav button', { hasText: 'Storniert' }).click(); await W(600);
    zus(/Doppelt eingereicht/.test(await p.locator('main').innerText()), 'Ansicht „Storniert“ zeigt Grund');
    await p.locator('main .eintrag[data-id=A3]').getByRole('button', { name: 'Endgültig löschen…' }).click(); await W(300);
    await klick(p, 'Endgültig löschen'); await W(800);
    zus(await p.locator('nav button', { hasText: 'Storniert' }).count() === 0, 'Endgültig gelöscht (Leistenpunkt weg)');
    eingabe([[exPfad]]); await klick(p, 'Export-Datei öffnen'); await W(800);
    zus(/1 neu/.test(await p.locator('.dialog').innerText()), 'Dieselbe Datei bringt A3 wieder');
    await klick(p, 'OK');
    zus(await p.locator('.eintrag[data-id=A3]').count() === 1, 'A3 wieder offen');

    console.log('— Startseite, Suche, Filter —');
    await p.locator('nav button', { hasText: 'Start' }).click(); await W(900);
    zus(await p.getByRole('heading', { name: 'Übersicht' }).isVisible() && await p.locator('.kachel').count() === 6, 'Startseite mit 6 Kacheln');
    zus(await p.locator('svg.diag .saeule').count() === 12, 'Diagramm: 12 Monate');
    await p.locator('svg.diag .saeule').last().hover(); await W(300);
    zus(/137,50/.test(await p.locator('.tip').innerText()) && await p.locator('.tip.an').count() === 1, 'Zeigen auf die Säule des Monats: Betrag');
    await p.screenshot({ path: path.join(BASIS, 'start.png') });
    await klick(p, 'Als Tabelle');
    zus(await p.locator('main table.t tbody tr').count() === 12, 'Diagramm auch als Tabelle');
    await p.locator('#suche').fill('sporthaus'); await W(1000);
    zus(await p.getByRole('heading', { name: 'Suche' }).isVisible() && await p.locator('.eintrag').count() === 1, 'Suche: Name (auch im Archiv)');
    await p.locator('#suche').fill('87,60'); await W(1000);
    zus(await p.locator('.eintrag[data-id=A1]').count() === 1 && await p.locator('.eintrag').count() === 1, 'Suche: Betrag');
    await p.keyboard.press('Escape'); await W(600);
    await p.locator('nav button', { hasText: 'Offen' }).click(); await W(700);
    await p.locator('.werkzeuge select').first().selectOption('warnung'); await W(300);
    zus(await p.locator('.eintrag').count() === 1 && await p.locator('.eintrag[data-id=A2]').count() === 1, 'Filter: nur mit Warnung');
    await p.locator('.werkzeuge select').first().selectOption('alle'); await W(200);
    await p.locator('.werkzeuge select').nth(1).selectOption('betrag_auf'); await W(300);
    const reihe = (await p.locator('.eintrag').evaluateAll((l) => l.map((e) => e.dataset.id))).join();
    zus(reihe === 'A5,A3,A2', 'Sortierung nach Betrag: ' + reihe);
    await p.locator('.werkzeuge select').nth(1).selectOption('standard'); await W(200);

    console.log('— Tastenkürzel —');
    await p.keyboard.press('Control+f'); await W(400);
    zus(await p.evaluate(() => document.activeElement && document.activeElement.id === 'suche'), 'Strg+F: Suchfeld');
    await p.keyboard.press('Control+n'); await W(600);
    zus(await p.getByRole('heading', { name: 'Rechnung erfassen' }).isVisible(), 'Strg+N: Rechnung erfassen');
    await p.keyboard.press('Escape'); await W(300);
    await A.a.evaluate(({ Menu }) => Menu.getApplicationMenu().items.find((i) => i.label === 'Kasse').submenu.items.find((i) => i.label === 'Startseite').click());
    await W(700);
    zus(await p.getByRole('heading', { name: 'Übersicht' }).isVisible(), 'Menü „Kasse → Startseite“');
    await p.locator('nav button', { hasText: 'Offen' }).click(); await W(600);

    console.log('— Rechnung per Foto: QR lesen, Editor, zusammenfassen, Zahlungsziel, Notiz —');
    const foto = path.join(BASIS, 'rechnung-foto.png'); fs.writeFileSync(foto, qrPng(Q.epc({ name: 'Getränke Huber', iban: 'DE02500105170137075030', betrag: 23.4, zweck: 'RE-2026-88' }).text));
    await klick(p, 'Rechnung erfassen');
    const dl2 = p.locator('.dialog');
    eingabe([[foto]]); await klick(p, 'Datei wählen…'); await W(3000);
    zus(await dl2.locator('input[placeholder="Firma oder Person"]').inputValue() === 'Getränke Huber' && await dl2.locator('input[placeholder="0,00"]').inputValue() === '23,40'
      && await dl2.locator('input[maxlength="140"]').inputValue() === 'RE-2026-88' && /DE02 5001/.test(await dl2.locator('input.mono').inputValue()), 'Girocode vom Foto gelesen, Felder ausgefüllt');
    await dl2.getByRole('button', { name: 'Drehen/Zuschneiden' }).click(); await W(900);
    zus(await p.locator('.ebene2 canvas').isVisible(), 'Foto-Editor offen');
    await klick(p, '⟳ Rechts drehen');
    const cb = await p.locator('.ebene2 canvas').boundingBox();
    await p.mouse.move(cb.x + 8, cb.y + 8); await p.mouse.down(); await p.mouse.move(cb.x + cb.width - 8, cb.y + cb.height - 8, { steps: 6 }); await p.mouse.up();
    await p.screenshot({ path: path.join(BASIS, 'editor.png') });
    await klick(p, 'Übernehmen'); await W(900);
    zus(/\(bearbeitet\)/.test(await dl2.innerText()) && await p.locator('.ebene2').count() === 0, 'Foto gedreht, zugeschnitten, übernommen');
    const foto2 = path.join(BASIS, 'seite2.png'); fs.writeFileSync(foto2, qrPng('Seite 2 der Rechnung'));
    eingabe([[foto2]]); await klick(p, 'Datei wählen…'); await W(800);
    await p.locator('#als-pdf').check();
    await dl2.locator('input[type=date]').nth(1).fill('2026-01-15');
    await klick(p, 'Speichern'); await W(3000);
    const det = await p.locator('.schublade').innerText();
    zus(/Getränke Huber/.test(det) && /überfällig seit 15\.01\.2026/.test(det), 'Rechnung mit überfälligem Zahlungsziel');
    zus(/Belege-2-Fotos\.pdf/.test(det) && await p.locator('.schublade .dateien .d').count() === 1, 'Zwei Fotos zu einer PDF zusammengefasst');
    await p.locator('.notiz textarea').fill('Lieferung unvollständig, Rückruf Huber'); await klick(p, 'Notiz speichern');
    const huber = await p.locator('.schublade').getAttribute('data-detail');
    await klick(p, 'Schließen'); await W(400);
    zus(await p.locator('main .eintrag').first().getAttribute('data-id') === huber && await p.locator(`.eintrag[data-id=${huber}].ueberfaellig`).count() === 1, 'Überfällige oben, rot markiert');
    await p.locator('#suche').fill('rückruf'); await W(1000);
    zus(await p.locator('.eintrag').count() === 1 && /Notiz/.test(await p.locator('.eintrag').innerText()), 'Suche findet die Notiz');

    console.log('— Girocode aus PDF —');
    const qrSvg = Q.svg(Q.epc({ name: 'Bäderbetrieb GmbH', iban: 'DE89370400440532013000', betrag: 312, zweck: 'Bahnmiete Q4' }).text, 300);
    const pdfB64 = await A.a.evaluate(async ({ BrowserWindow }, svg) => {
      const w = new BrowserWindow({ show: false }); await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<h1>Rechnung</h1><p>Bitte zahlen.</p><div style="margin:140mm 0 0 110mm;width:45mm">' + svg + '</div>'));
      const b = await w.webContents.printToPDF({}); w.destroy(); return Buffer.from(b).toString('base64');
    }, qrSvg);
    const qrPdf = path.join(BASIS, 'rechnung-qr.pdf'); fs.writeFileSync(qrPdf, Buffer.from(pdfB64, 'base64'));
    const gp = await p.evaluate((pf) => window.kasse.girocodeLesen({ pfad: pf }), qrPdf);
    zus(gp.ok && gp.daten.empfaenger === 'Bäderbetrieb GmbH' && gp.daten.betrag === 312 && gp.daten.iban === 'DE89370400440532013000', 'Girocode aus PDF gelesen: ' + JSON.stringify(gp).slice(0, 120));

    console.log('— Vorschaubild, Mehrfachauswahl —');
    await p.keyboard.press('Escape'); await W(500);
    await p.locator('nav button', { hasText: 'Offen' }).click(); await W(700);
    await p.locator('.eintrag[data-id=A5]').click(); await W(700);
    eingabe([[foto2]]); await klick(p, 'Foto/PDF hinzufügen…'); await W(500);
    zus(await p.getByRole('heading', { name: 'Belege hinzufügen' }).isVisible(), 'Belege-Dialog mit Bearbeiten');
    await klick(p, 'Hinzufügen'); await W(900);
    await klick(p, 'Schließen'); await W(900);
    zus(await p.locator('.eintrag[data-id=A5] .mini img').count() === 1, 'Vorschaubild in der Liste');
    await p.locator('.eintrag[data-id=A3] .wahl').check(); await p.locator('.eintrag[data-id=A5] .wahl').check(); await W(200);
    zus(/2 ausgewählt/.test(await p.locator('#leiste').innerText()) && /45,00/.test(await p.locator('#leiste').innerText()), 'Auswahl-Leiste mit Summe');
    await klick(p, 'Bezahlt (2)…'); await klick(p, 'Bezahlt'); await W(1200);
    zus(await p.locator('.eintrag[data-id=A3]').count() === 0 && await p.locator('.eintrag[data-id=A5]').count() === 0, 'Zwei auf einmal bezahlt');
    await p.locator('nav button', { hasText: jahr }).click(); await W(800);
    await p.getByText(/^Alle \d+ auswählen$/).click(); await W(200);
    await klick(p, 'Blätter als eine PDF…'); await W(3000);
    const bl = fs.readdirSync(AUS).find((x) => /^Kasse-4-Blaetter\.pdf$/.test(x));
    zus(!!bl && fs.readFileSync(path.join(AUS, bl)).subarray(0, 5).toString() === '%PDF-', 'Mehrere Blätter in einer PDF');

    console.log('— Kontoauszug —');
    const csv = 'Auftragskonto;Buchungstag;Valutadatum;Buchungstext;Verwendungszweck;Beguenstigter/Zahlungspflichtiger;Kontonummer/IBAN;Betrag;Waehrung\n'
      + `DE00;${heuteDe()};${heuteDe()};ONLINE-UEBERWEISUNG;RE-2026-88;Getränke Huber;DE02500105170137075030;-23,40;EUR\n`
      + `DE00;${heuteDe()};${heuteDe()};LASTSCHRIFT;Strom;Stadtwerke;DE89370400440532013000;-80,00;EUR\n`;
    const csvP = path.join(BASIS, 'umsaetze.csv'); fs.writeFileSync(csvP, Buffer.from(csv, 'latin1'));
    eingabe([[csvP]]); await p.locator('nav button', { hasText: 'Kontoauszug abgleichen' }).click(); await W(1200);
    const ka = p.locator('.dialog');
    zus(/2 Abbuchungen/.test(await ka.innerText()) && await ka.locator('.abgleich input:checked').count() === 1, 'Kontoauszug: Huber sicher erkannt, angehakt');
    await klick(p, '1 als bezahlt abheften'); await W(1200);
    const hd = await p.evaluate((id) => window.kasse.detail({ id }), huber);
    zus(hd.daten.status === 'bezahlt' && /per Kontoauszug/.test(hd.daten.verlauf.slice(-1)[0].was), 'Per Kontoauszug als bezahlt abgeheftet');
    zus(!fs.readdirSync(path.join(DATEN, 'tresor'), { recursive: true }).some((x) => /csv/i.test(x)), 'Kontoauszug nicht gespeichert');

    console.log('— Sicherung + Sperre —');
    await p.locator('nav button', { hasText: 'Einstellungen' }).click(); await W(600);
    zus((await p.locator('#sicherung-karte').innerText()).includes(STICK), 'Einstellungen zeigen den Speicherort');
    eingabe([[STICK2]]); await klick(p, 'Weiteren Speicherort hinzufügen…'); await W(1500);
    zus(fs.existsSync(path.join(STICK2, 'LSV07-Kasse-Sicherung.lsv07sicherung')) && await p.locator('.ort').count() === 2, 'Zweiter Speicherort, dort sofort gesichert');
    await p.locator('.ort').first().getByRole('button', { name: 'Prüfen' }).click(); await W(1500);
    const pt = await p.locator('.dialog').innerText();
    zus(/lässt sich öffnen/.test(pt) && /neuesten Stand/.test(pt), 'Sicherung prüfen: lässt sich öffnen, aktuell');
    await klick(p, 'OK');
    await p.locator('#darstellung label', { hasText: 'Dunkel' }).click(); await W(500);
    zus(await p.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgb(18, 21, 26)' && await A.a.evaluate(({ nativeTheme }) => nativeTheme.themeSource) === 'dark', 'Dunkles Design');
    await klick(p, 'A+'); await W(400);
    const zl = await A.a.evaluate(async (e, f) => eval(f)(e).webContents.getZoomLevel(), hauptFenster);
    zus(zl === 1 && JSON.parse(fs.readFileSync(path.join(DATEN, 'oberflaeche.json'))).zoom === 1, 'Schrift größer, gemerkt');
    await p.locator('nav button', { hasText: 'Start' }).click(); await W(800);
    await p.screenshot({ path: path.join(BASIS, 'dunkel.png') });
    await p.locator('nav button', { hasText: 'Einstellungen' }).click(); await W(600);
    await p.locator('#darstellung label', { hasText: 'Wie das System' }).click(); await klick(p, 'Normal'); await W(300);
    await A.a.evaluate(async (e, f) => eval(f)(e).emit('blur'), hauptFenster); await W(300);
    zus(await p.evaluate(() => document.body.classList.contains('verdeckt')), 'Fenster im Hintergrund: Inhalt verdeckt');
    await A.a.evaluate(async (e, f) => eval(f)(e).emit('focus'), hauptFenster); await W(300);
    zus(!(await p.evaluate(() => document.body.classList.contains('verdeckt'))), 'Wieder vorne: sichtbar');
    await klick(p, 'Zusätzliche Sicherung woanders…'); await W(1000);
    const sich = fs.readdirSync(AUS).find((x) => x.endsWith('.lsv07sicherung'));
    zus(!!sich, 'Zusätzliche Sicherung erstellt');
    const vorSperre = fs.statSync(AUTO).mtimeMs;
    await W(1100);
    await p.locator('nav button', { hasText: 'Sperren' }).click(); await W(900);
    zus(await p.locator('#pw').isVisible(), 'Gesperrt');
    zus(fs.statSync(AUTO).mtimeMs > vorSperre && fs.readdirSync(STICK).length === 1, 'Vor dem Sperren gesichert, nur die neueste Datei im Ordner');
    zus(/Gesichert/.test(await p.locator('.karte').innerText()), 'Sperrbildschirm meldet „Gesichert“');
    const ablage = await A.a.evaluate(({ clipboard }) => clipboard.readText()); zus(ablage === '', 'Sperren leert (war: ' + JSON.stringify(ablage) + ')  die kopierte IBAN aus der Zwischenablage');
    zus(A.a.windows().filter((w) => w.url().startsWith('beleg://')).length === 0, 'Sperren schließt PDF-Fenster');
    zus(!(await p.locator('body').innerText()).includes('Anna'), 'Gesperrt: keine Daten sichtbar');
    const gesperrt = await p.evaluate(() => window.kasse.uebersicht().then((r) => r.ok));
    zus(gesperrt === false, 'Gesperrt: Brücke liefert nichts');
    await p.locator('#pw').fill('falsch-falsch-1'); await klick(p, 'Öffnen'); await W(400);
    zus(/stimmt nicht/.test(await p.locator('#hinweis').innerText()), 'Falsches Passwort');
    await p.locator('#pw').fill('Fahrrad-Keller-2026'); await klick(p, 'Öffnen');
    const entsp = await p.locator('.rahmen').waitFor({ timeout: 8000 }).then(() => true, () => false);
    if (!entsp) { await p.screenshot({ path: path.join(BASIS, 'entsperren.png') }); console.log('   Hinweis: ' + await p.locator('#hinweis').innerText()); }
    zus(entsp, 'Entsperrt');
    zus(!p.FEHLER.length, 'Keine Fehler in der Oberfläche ' + p.FEHLER.join(' | '));
    await A.a.close();

    console.log('— Doppelklick-Öffnen (gesperrt) + Notfallcode —');
    const ex2 = bauen({ apps: [appCode], export_id: 'X2', schluessel: 'e2e', abrechnungen: [abr('A4', 'Dora', 'DE02120300000000202051', 20)] }).datei;
    const ex2p = path.join(BASIS, 'neu.lsv07kasse'); fs.writeFileSync(ex2p, ex2);
    A = await starten([ex2p]); p = A.p;
    zus(await p.locator('#pw').isVisible(), 'Start: gesperrt');
    await klick(p, 'Passwort vergessen?');
    const ins = p.locator('input');
    await ins.nth(0).fill(nc.toLowerCase().replace(/-/g, ' ')); await ins.nth(1).fill('Neues-Passwort-99'); await ins.nth(2).fill('Neues-Passwort-99');
    await klick(p, 'Öffnen'); await W(2000);
    zus(/1 neu/.test(await p.locator('.dialog').innerText().catch(() => '')), 'Per Doppelklick übergebene Datei nach Entsperren eingelesen');
    await klick(p, 'OK');
    zus(await p.locator('.eintrag[data-id=A4]').count() === 1, 'A4 offen');
    await A.a.close();
    A = await starten(); p = A.p;
    await p.locator('#pw').fill('Neues-Passwort-99'); await klick(p, 'Öffnen'); await W(800);
    zus(await p.getByRole('heading', { name: 'Übersicht' }).isVisible(), 'Neues Passwort gilt nach Neustart');
    await A.a.close();

    console.log('— Wiederherstellen auf „neuem Computer“ —');
    const D2 = path.join(BASIS, 'daten2');
    // Beim Beenden gesichert? (letzte Änderung: A4 aus der Doppelklick-Datei)
    const ausAuto = fs.mkdtempSync(path.join(BASIS, 'auto-')); const tAuto = new (require('../src/tresor').Tresor)(ausAuto);
    tAuto.sicherungEinspielen(fs.readFileSync(AUTO)); await tAuto.entsperren('Neues-Passwort-99');
    zus(tAuto.daten().vorgaenge.some((v) => v.id === 'A4'), 'Automatische Sicherung beim Beenden enthält den letzten Stand');
    // USB-Stick „abgezogen“: Sperren klappt trotzdem, mit Fehlermeldung
    fs.renameSync(STICK, STICK + '-weg'); fs.renameSync(STICK2, STICK2 + '-weg');
    A = await starten(); p = A.p;
    await p.locator('#pw').fill('Neues-Passwort-99'); await klick(p, 'Öffnen'); await W(800);
    await p.locator('nav button', { hasText: 'Sperren' }).click(); await W(900);
    zus(await p.locator('#pw').isVisible() && /Sicherung ist fehlgeschlagen.*nicht erreichbar/.test(await p.locator('.karte').innerText()), 'Kein Speicherort erreichbar: gesperrt, mit klarer Fehlermeldung');
    fs.renameSync(STICK2 + '-weg', STICK2);
    await p.locator('#pw').fill('Neues-Passwort-99'); await klick(p, 'Öffnen'); await W(800);
    await p.locator('nav button', { hasText: 'Sperren' }).click(); await W(900);
    zus(/nicht an allen Speicherorten.*nicht erreichbar/.test(await p.locator('.karte').innerText()), 'Nur der Cloud-Ordner da: „nicht an allen Speicherorten“');
    await A.a.close(); fs.renameSync(STICK + '-weg', STICK);

    env.LSV07KASSE_DATEN = D2;
    A = await starten(); p = A.p;
    eingabe([[path.join(AUS, sich)]]); await klick(p, 'Sicherung wiederherstellen…'); await W(1500);
    await p.locator('#pw').fill('Fahrrad-Keller-2026'); await klick(p, 'Öffnen'); await W(800);
    zus(await p.locator('nav button', { hasText: jahr }).count() === 1, 'Sicherung: Archiv da');

    console.log('— Sicherung einspielen (ersetzt die Kasse) —');
    await p.locator('nav button', { hasText: 'Einstellungen' }).click(); await W(600);
    eingabe([[AUTO]]); await klick(p, 'Sicherungsdatei wählen…'); await W(1500);
    const ek = p.locator('#ersetzen-karte');
    zus(/Diese Kasse: \d+ Vorgänge/.test(await ek.innerText()), 'Gewählte Sicherung geprüft (gleiche Kasse)');
    const kopfVorher = fs.readFileSync(path.join(D2, 'tresor', 'kopf.json'));
    await ek.locator('input[type=password]').fill('falsch-falsch-1'); await ek.locator('input').nth(1).fill('ERSETZEN');
    await klick(p, 'Sicherheitskopie speichern und ersetzen…'); await W(1500);
    zus(/stimmt nicht/.test(await p.locator('#hinweis').innerText()) && fs.readFileSync(path.join(D2, 'tresor', 'kopf.json')).equals(kopfVorher), 'Ersetzen: falsches Passwort → nichts geändert');
    await ek.locator('input[type=password]').fill('Fahrrad-Keller-2026'); await ek.locator('input').nth(1).fill('ersetzen');
    await klick(p, 'Sicherheitskopie speichern und ersetzen…'); await W(2500);
    const kopie = fs.readdirSync(AUS).find((x) => x.startsWith('Kasse-vor-Wiederherstellung-'));
    zus(!!kopie && await p.locator('#pw').isVisible() && /Sicherung eingespielt/.test(await p.locator('.karte').innerText()), 'Sicherheitskopie gespeichert, Sicherung eingespielt, gesperrt');
    await p.locator('#pw').fill('Neues-Passwort-99'); await klick(p, 'Öffnen'); await W(1000);
    await p.locator('#suche').fill('Dora'); await W(1000);
    zus(await p.locator('.eintrag[data-id=A4]').count() === 1, 'Mit dem Passwort der Sicherung geöffnet, Stand der Sicherung (A4 da)');
    await p.keyboard.press('Escape'); await W(500);

    console.log('— Alle Daten löschen —');
    await p.locator('nav button', { hasText: 'Einstellungen' }).click(); await W(600);
    const karte = p.locator('.karte', { hasText: 'Alle Daten löschen' });
    await karte.locator('input[type=password]').fill('falsch-falsch-1'); await karte.locator('input').nth(1).fill('LÖSCHEN');
    await karte.getByRole('button', { name: 'Alle Daten endgültig löschen' }).click(); await W(1200);
    zus(/stimmt nicht/.test(await p.locator('#hinweis').innerText()) && fs.existsSync(path.join(D2, 'tresor', 'kopf.json')), 'Falsches Passwort: nichts gelöscht');
    await karte.locator('input[type=password]').fill('Neues-Passwort-99'); await karte.locator('input').nth(1).fill('loeschen');
    await karte.getByRole('button', { name: 'Alle Daten endgültig löschen' }).click(); await W(800);
    zus(fs.existsSync(path.join(D2, 'tresor', 'kopf.json')), 'Ohne korrektes LÖSCHEN: nichts gelöscht');
    await karte.locator('input').nth(1).fill('LÖSCHEN');
    await karte.getByRole('button', { name: 'Alle Daten endgültig löschen' }).click(); await W(1500);
    const uebrig = fs.readdirSync(path.join(D2, 'tresor'), { recursive: true }).filter((x) => fs.statSync(path.join(D2, 'tresor', x)).isFile());
    zus(await p.getByText('Willkommen').isVisible() && uebrig.length === 0, 'Alle Daten gelöscht, App wie neu (übrig: ' + uebrig.join(',') + ')');
    zus(!p.FEHLER.length, 'Keine Fehler ' + p.FEHLER.join(' | '));
    await A.a.close();

    console.log('— Sicherung per Doppelklick auf „neuem Computer“ —');
    env.LSV07KASSE_DATEN = path.join(BASIS, 'daten3');
    A = await starten([AUTO]); p = A.p;
    zus(/Sicherung „LSV07-Kasse-Sicherung\.lsv07sicherung“ geöffnet/.test(await p.locator('.karte').innerText()), 'Willkommen bietet die geöffnete Sicherung an');
    await klick(p, 'Diese Sicherung wiederherstellen'); await W(1500);
    await p.locator('#pw').fill('Neues-Passwort-99'); await klick(p, 'Öffnen'); await W(1200);
    zus(await p.locator('.rahmen').count() === 1, 'Per Doppelklick wiederhergestellt und geöffnet');
    zus(!p.FEHLER.length, 'Keine Fehler ' + p.FEHLER.join(' | '));
    await A.a.close(); A = null;
  } catch (e) { zus(false, 'Abbruch: ' + e.stack); }
  finally { if (A) await A.a.close().catch(() => {}); }
  console.log(`\n${ok} bestanden, ${f.length} fehlgeschlagen`); f.forEach((x) => console.log('✗ ' + x)); process.exitCode = f.length ? 1 : 0;
})();
