'use strict';
/* Die einzige Brücke zwischen Oberfläche und Rechner: feste Liste von Aufrufen. */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const AUFRUFE = ['status', 'einrichten', 'entsperren', 'notfall', 'sperren', 'aktiv', 'passwortAendern', 'notfallcodeErneuern', 'notfallblatt',
  'einstellungen', 'uebersicht', 'jahr', 'detail', 'qr', 'protokoll', 'importDialog', 'importPfade', 'belegeWaehlen', 'rechnungAnlegen',
  'rechnungAendern', 'dateiHinzu', 'dateiEntfernen', 'dateiAnsehen', 'pdfFenster', 'dateiSpeichern', 'bestaetigen', 'bezahlt', 'zuruecknehmen', 'stornieren',
  'stornierte', 'endgueltigLoeschen', 'alleDatenLoeschen', 'sicherungOrdnerWaehlen', 'sicherungStatus', 'sicherungJetzt', 'blattPdf', 'jahrExport', 'sicherung', 'sicherungEinspielen', 'kopieren', 'ordnerZeigen',
  'oberflaeche', 'oberflaecheSetzen', 'statistik', 'suche', 'notiz', 'mehrfach', 'vorschauen', 'bildLaden', 'girocodeLesen', 'kontoauszugWaehlen',
  'kontoauszugUebernehmen', 'blaetterPdf', 'sicherungOrtHinzu', 'sicherungOrtEntfernen', 'sicherungPruefen', 'sicherungErsetzenWaehlen', 'sicherungErsetzen'];
const EREIGNISSE = ['gesperrt', 'import-ergebnis', 'datei-wartet', 'menue', 'fokus', 'oberflaeche', 'sicherung-wartet'];

const api = {};
for (const a of AUFRUFE) api[a] = (arg) => ipcRenderer.invoke('kasse:' + a, arg || {});
api.auf = (kanal, fn) => { if (EREIGNISSE.includes(kanal)) ipcRenderer.on(kanal, (e, d) => fn(d)); };
/* Pfad einer hineingezogenen Datei (nur Datei-Objekte aus dem Ziehen). */
api.pfad = (datei) => { try { return webUtils.getPathForFile(datei) || ''; } catch (e) { return ''; } };

contextBridge.exposeInMainWorld('kasse', api);
