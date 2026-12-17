/* LSV07 Kassen-App — Oberfläche. Kein innerHTML mit Daten: alles über el(). */
(() => {
  'use strict';
  const K = window.kasse;
  const app = document.getElementById('app');

  // ── Hilfen ───────────────────────────────────────────────────────────
  function el(tag, a, ...kinder) {
    const e = document.createElement(tag);
    if (a) for (const [k, v] of Object.entries(a)) {
      if (v == null || v === false) continue;
      if (k === 'text') e.textContent = v;
      else if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;   // CSSOM: mit strenger CSP erlaubt, style-Attribut nicht
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kinder.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
    return e;
  }
  async function ruf(name, arg) { const r = await K[name](arg); if (!r || !r.ok) throw new Error(r ? r.fehler : 'Keine Antwort.'); return r.daten; }
  let hinweisUhr = null;
  function hinweis(text, schlecht) {
    const h = document.getElementById('hinweis');
    h.textContent = text; h.className = 'an' + (schlecht ? ' schlecht' : '');
    clearTimeout(hinweisUhr); hinweisUhr = setTimeout(() => { h.className = ''; }, schlecht ? 6000 : 3500);
  }
  const eur = (n) => Number(n || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  const de = (d) => (d && /^\d{4}-\d\d-\d\d/.test(d) ? d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4) : '');
  const zeit = (iso) => (iso ? new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const heute = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const ibanLesbar = (i) => String(i || '').replace(/(.{4})/g, '$1 ').trim();
  function setze(...kinder) { app.replaceChildren(...kinder); }
  function beschaeftigt(knopf, fn) {
    return async (...x) => {
      if (knopf.disabled) return;
      knopf.disabled = true;
      try { await fn(...x); } catch (e) { hinweis(e.message, true); } finally { knopf.disabled = false; }
    };
  }
  function knopf(text, fn, cls) { const b = el('button', { class: 'knopf ' + (cls || ''), type: 'button', text }); b.addEventListener('click', beschaeftigt(b, fn)); return b; }
  function feld(label, input, hilfe) { return el('label', { class: 'feld' }, el('span', { text: label }), input, hilfe ? el('small', { class: 'leise', text: hilfe }) : null); }
  function logo(klein) {
    return el('div', { class: 'logo' + (klein ? ' klein' : '') }, el('img', { src: 'logo.png', alt: 'LSV Finanzabteilung' }));
  }
  function svgKnoten(text) {
    const d = new DOMParser().parseFromString(text, 'image/svg+xml');
    const s = d.documentElement;
    if (s.nodeName !== 'svg' || s.querySelector('script,foreignObject')) return el('div');
    return document.importNode(s, true);
  }
  function b64uZuBytes(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const b = atob(s); return Uint8Array.from(b, (c) => c.charCodeAt(0)); }
  async function fingerabdruck(code, pre) {
    const t = String(code || '').trim().split(':');
    if (t.length !== 3 || t[0] !== pre) return null;
    try { const pk = b64uZuBytes(t[1]); if (pk.length !== 32) return null;
      const h = new Uint8Array(await crypto.subtle.digest('SHA-256', pk));
      return Array.from(h.slice(0, 8), (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase().match(/.{4}/g).join(' ');
    } catch (e) { return null; }
  }

  // ── Überlagerungen ──────────────────────────────────────────────────
  let offeneUeberlagerung = null;
  function ueberlagerung(inhalt, art) {
    schliessen();
    const s = el('div', { class: 'schleier' + (art === 'dialog' ? ' mittig' : ''), onclick: (e) => { if (e.target === s) schliessen(); } }, inhalt);
    document.body.append(s); offeneUeberlagerung = s;
    const f = s.querySelector('input,textarea,button'); if (f) setTimeout(() => f.focus(), 30);
    return s;
  }
  function schliessen() { if (offeneUeberlagerung) { offeneUeberlagerung.querySelectorAll('[data-url]').forEach((x) => URL.revokeObjectURL(x.dataset.url)); offeneUeberlagerung.remove(); offeneUeberlagerung = null; } }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') schliessen(); });
  /** Rückfrage mit Pflicht-Textfeld (Grund) oder nur Ja/Nein. */
  function frage(titel, text, { okText = 'OK', mitGrund = false, platzhalter = '', gefahr = false, datum = null } = {}) {
    return new Promise((fertig) => {
      const grund = mitGrund ? el('textarea', { rows: 2, maxlength: 200, placeholder: platzhalter }) : null;
      const dat = datum ? el('input', { type: 'date', value: datum, max: heute() }) : null;
      const ok = el('button', { class: 'knopf ' + (gefahr ? '' : 'haupt'), type: 'button', text: okText });
      const ab = el('button', { class: 'knopf', type: 'button', text: 'Abbrechen' });
      const d = el('div', { class: 'dialog' }, el('h2', { text: titel }), el('p', { text }), dat ? feld('Zahldatum', dat) : null, grund ? feld('Grund', grund) : null, el('div', { class: 'zeile', style: 'justify-content:flex-end' }, ab, ok));
      ok.addEventListener('click', () => { schliessen(); fertig({ grund: grund ? grund.value : '', datum: dat ? dat.value : null }); });
      ab.addEventListener('click', () => { schliessen(); fertig(null); });
      ueberlagerung(d, 'dialog');
    });
  }

  // ── Darstellung, Verdecken ──────────────────────────────────────────
  let ober = { thema: 'system', zoom: 0, verdecken: true };
  const verdeckt = el('div', { class: 'verdeckt-hinweis', 'aria-hidden': 'true' }, el('div', null, el('b', { text: 'LSV07 Kasse' }), el('div', { text: 'Zum Weiterarbeiten ins Fenster klicken.' })));
  document.body.append(verdeckt);
  function themaSetzen() { document.documentElement.dataset.thema = ober.thema; }
  K.auf('oberflaeche', (o) => { ober = o; themaSetzen(); });
  K.auf('fokus', (an) => { document.body.classList.toggle('verdeckt', !an && ober.verdecken && !!document.querySelector('.rahmen')); });
  window.addEventListener('focus', () => document.body.classList.remove('verdeckt'));

  // ── Aktivität (für die automatische Sperre) ─────────────────────────
  let zuletzt = 0;
  for (const ev of ['mousemove', 'keydown', 'mousedown', 'wheel']) document.addEventListener(ev, () => { const j = Date.now(); if (j - zuletzt > 20000) { zuletzt = j; K.aktiv(); } }, { passive: true });

  // ── Start ───────────────────────────────────────────────────────────
  async function start(meldung) {
    schliessen();
    const s = await ruf('status');
    if (s.oberflaeche) { ober = s.oberflaeche; themaSetzen(); }
    if (!s.existiert) return willkommen(s);
    if (!s.offen) return sperre(meldung);
    return haupt();
  }

  // ── Einrichtung ─────────────────────────────────────────────────────
  function schritte(n, von) { return el('div', { class: 'schritte' }, Array.from({ length: von }, (x, i) => el('i', { class: i < n ? 'an' : '' }))); }
  async function wiederherstellen(arg) {
    const r = await ruf('sicherungEinspielen', arg || {});
    if (r) { hinweis('Sicherung übernommen. Jetzt mit dem Passwort (oder Notfallcode) der Sicherung öffnen.'); start(); }
  }
  function willkommen(st) {
    const wartet = st && st.wartende_sicherung;
    setze(el('div', { class: 'mitte', id: 'willkommen' }, el('div', { class: 'karte' }, logo(),
      el('h1', { text: 'Willkommen' }),
      wartet ? el('div', { class: 'gutbox' }, el('div', { text: `Sicherung „${wartet}“ geöffnet.` }),
        el('div', { class: 'zeile', style: 'margin-top:8px' }, knopf('Diese Sicherung wiederherstellen', async () => wiederherstellen({ wartende: true }), 'haupt'))) : null,
      el('p', { text: 'Die Kassen-App bekommt die genehmigten Abrechnungen als verschlüsselte Datei aus dem internen Bereich. Hier wird bezahlt (QR-Code), abgeheftet und nach Jahren archiviert. Die App hat keine Verbindung ins Internet; alles bleibt verschlüsselt auf diesem Computer.' }),
      el('div', { class: 'zeile' }, knopf('Neu einrichten', async () => einrichtenPasswort(), wartet ? '' : 'haupt'),
        knopf('Sicherung wiederherstellen…', async () => wiederherstellen())),
      el('p', { class: 'leise', style: 'margin-top:12px', text: 'Eine Sicherungsdatei (.lsv07sicherung) lässt sich auch einfach in dieses Fenster ziehen.' }))));
  }
  function einrichtenPasswort() {
    const p1 = el('input', { type: 'password', autocomplete: 'new-password', minlength: 10 });
    const p2 = el('input', { type: 'password', autocomplete: 'new-password' });
    const weiter = knopf('Weiter', async () => {
      if (p1.value.length < 10) throw new Error('Bitte mindestens 10 Zeichen.');
      if (p1.value !== p2.value) throw new Error('Die beiden Passwörter sind verschieden.');
      einrichtenVerein(p1.value);
    }, 'haupt');
    p2.addEventListener('keydown', (e) => { if (e.key === 'Enter') weiter.click(); });
    setze(el('div', { class: 'mitte' }, el('div', { class: 'karte' }, logo(), schritte(1, 5),
      el('h1', { text: 'Passwort festlegen' }),
      el('p', { class: 'leise', text: 'Damit wird die Kasse beim Start geöffnet. Mindestens 10 Zeichen — ein Satz aus mehreren Wörtern ist gut zu merken und sicher.' }),
      feld('Passwort', p1), feld('Passwort wiederholen', p2),
      el('div', { class: 'zeile' }, knopf('Zurück', async () => willkommen()), weiter),
      el('p', { class: 'leise', style: 'margin-top:14px' }, 'Schon eine Sicherung von einem anderen Computer? Dann nicht neu einrichten, sondern ',
        el('button', { class: 'knopf klein', type: 'button', text: 'Sicherung wiederherstellen…', onclick: () => wiederherstellen().catch((e) => hinweis(e.message, true)) })))));
    p1.focus();
  }
  function einrichtenVerein(passwort) {
    const code = el('textarea', { rows: 2, class: 'mono', placeholder: 'VEREIN1:…', spellcheck: 'false' });
    const fp = el('div', { class: 'leise', text: ' ' });
    const passt = el('input', { type: 'checkbox' });
    code.addEventListener('input', async () => {
      const f = await fingerabdruck(code.value, 'VEREIN1');
      fp.textContent = f ? 'Fingerabdruck: ' + f + ' — muss genauso im internen Bereich stehen.' : (code.value.trim() ? 'Das sieht noch nicht wie ein vollständiger Prüfschlüssel aus.' : ' ');
    });
    setze(el('div', { class: 'mitte' }, el('div', { class: 'karte' }, logo(), schritte(2, 5),
      el('h1', { text: 'Prüfschlüssel des Vereins' }),
      el('p', { text: 'Im internen Bereich unter Abrechnung → Kassenwart → Kassen-App steht der Prüfschlüssel. Kopieren und hier einfügen. Daran erkennt die App, dass eine Datei wirklich vom Verein kommt und nicht verändert wurde.' }),
      feld('Prüfschlüssel', code), fp,
      el('label', { class: 'zeile', style: 'margin:12px 0' }, passt, el('span', { text: 'Der Fingerabdruck stimmt mit dem im internen Bereich überein.' })),
      el('div', { class: 'zeile' }, knopf('Zurück', async () => einrichtenPasswort()), knopf('Einrichten', async () => {
        if (!passt.checked) throw new Error('Bitte den Fingerabdruck vergleichen und bestätigen.');
        const r = await ruf('einrichten', { passwort, verein: code.value.trim() });
        einrichtenNotfall(r);
      }, 'haupt')))));
    code.focus();
  }
  function einrichtenNotfall(r) {
    const letzte = el('input', { maxlength: 5, class: 'mono', style: 'width:120px;text-transform:uppercase' });
    setze(el('div', { class: 'mitte' }, el('div', { class: 'karte' }, logo(), schritte(3, 5),
      el('h1', { text: 'Notfallcode' }),
      el('p', { text: 'Mit diesem Code kommt man an die Kasse, wenn das Passwort vergessen ist — und auf einem neuen Computer an die Sicherung. Er wird nur jetzt angezeigt.' }),
      el('div', { class: 'code', id: 'notfallcode', text: r.notfallcode }),
      el('p', { class: 'leise', text: 'Ausdrucken und sicher verwahren (nicht fotografieren, nicht mailen). Die PDF-Datei nach dem Drucken löschen.' }),
      el('div', { class: 'zeile' }, knopf('Als PDF zum Drucken speichern', async () => { const x = await ruf('notfallblatt', { code: r.notfallcode }); if (x) hinweis('Gespeichert: ' + x.pfad); })),
      el('h3', { text: 'Zur Kontrolle: die letzten fünf Zeichen des Codes' }), letzte,
      el('div', { class: 'zeile', style: 'margin-top:14px' }, knopf('Weiter', async () => {
        if (letzte.value.trim().toUpperCase() !== r.notfallcode.slice(-5)) throw new Error('Die letzten fünf Zeichen stimmen nicht. Bitte den Code aufschreiben bzw. drucken.');
        einrichtenSicherung(r);
      }, 'haupt')))));
  }
  function einrichtenSicherung(r) {
    const stand = el('div', { class: 'leise', text: 'Noch kein Ordner gewählt.' });
    const weiter = knopf('Weiter', async () => einrichtenApp(r), 'haupt');
    weiter.disabled = true;
    setze(el('div', { class: 'mitte' }, el('div', { class: 'karte' }, logo(), schritte(4, 5),
      el('h1', { text: 'Speicherort für die Sicherung' }),
      el('p', { text: 'Hierhin legt die App automatisch eine Sicherung — jedes Mal vor dem Sperren und vor dem Beenden. Es liegt dort immer nur die neueste; die ältere wird ersetzt. Die Sicherung ist verschlüsselt.' }),
      el('p', { class: 'leise', text: 'Am besten nicht auf demselben Datenträger wie die App: z. B. ein USB-Stick, ein Netzlaufwerk oder ein Cloud-Ordner (OneDrive, Dropbox …). Öffnen lässt sie sich nur mit Passwort oder Notfallcode.' }),
      el('div', { class: 'zeile' }, knopf('Ordner wählen…', async () => {
        const x = await ruf('sicherungOrdnerWaehlen');
        if (!x) return;
        stand.textContent = x.ordner + (x.sicherung && x.sicherung.ok ? ' — erste Sicherung geschrieben.' : ' — Sicherung fehlgeschlagen: ' + ((x.sicherung && x.sicherung.fehler) || ''));
        stand.className = x.sicherung && x.sicherung.ok ? 'gutbox' : 'fehler';
        weiter.disabled = !(x.sicherung && x.sicherung.ok);
      })), stand,
      el('div', { class: 'zeile', style: 'margin-top:14px' }, weiter))));
  }
  function einrichtenApp(r) {
    setze(el('div', { class: 'mitte' }, el('div', { class: 'karte' }, logo(), schritte(5, 5),
      el('h1', { text: 'Diesen Computer im internen Bereich hinterlegen' }),
      el('p', { text: 'Den App-Schlüssel kopieren und im internen Bereich unter Kassenwart → Kassen-App → „Computer mit der Kassen-App“ einfügen. Erst dann sind Export-Dateien für diesen Computer lesbar.' }),
      el('div', { class: 'code klein mono', id: 'appcode', text: r.app_code }),
      el('p', { class: 'leise', text: 'Fingerabdruck: ' + r.app_fp + ' — muss im internen Bereich genauso erscheinen.' }),
      el('div', { class: 'zeile' }, knopf('Kopieren', async () => { await ruf('kopieren', { text: r.app_code }); hinweis('App-Schlüssel kopiert.'); }),
        knopf('Fertig', async () => haupt(), 'haupt')))));
  }

  // ── Sperre ──────────────────────────────────────────────────────────
  function sperre(info) {
    const meldung = info && typeof info === 'object' ? info.grund : info;
    const sich = info && typeof info === 'object' ? info.sicherung : null;
    const pw = el('input', { type: 'password', autocomplete: 'current-password', id: 'pw' });
    const auf = knopf('Öffnen', async () => { await ruf('entsperren', { passwort: pw.value }); pw.value = ''; haupt(); }, 'haupt');
    pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') auf.click(); });
    const texte = { zeit: 'Nach längerer Pause gesperrt.', bildschirm: 'Gesperrt, weil der Bildschirm gesperrt wurde.', ruhezustand: 'Gesperrt (Ruhezustand).', ersetzt: 'Sicherung eingespielt. Jetzt mit dem Passwort der Sicherung öffnen (oder mit deren Notfallcode).' };
    setze(el('div', { class: 'mitte' }, el('div', { class: 'karte' }, logo(),
      meldung && texte[meldung] ? el('div', { class: 'warn', text: texte[meldung] }) : null,
      sich && !sich.ok && sich.teilweise ? el('div', { class: 'warn', text: 'Gesichert, aber nicht an allen Speicherorten: ' + (sich.fehler || '') }) : null,
      sich && !sich.ok && !sich.teilweise ? el('div', { class: 'fehler', text: 'Die automatische Sicherung ist fehlgeschlagen: ' + (sich.fehler || '') + ' Nach dem Öffnen unter Einstellungen prüfen.' }) : null,
      sich && sich.ok ? el('div', { class: 'leise', style: 'margin-bottom:8px', text: '✓ Gesichert.' }) : null,
      feld('Passwort', pw),
      el('div', { class: 'zeile' }, auf, knopf('Passwort vergessen?', async () => notfallFormular())))));
    pw.focus();
  }
  function notfallFormular() {
    const code = el('input', { class: 'mono', placeholder: 'XXXXX-XXXXX-XXXXX-XXXXX-XXXXX', autocomplete: 'off', spellcheck: 'false' });
    const p1 = el('input', { type: 'password', autocomplete: 'new-password' }); const p2 = el('input', { type: 'password', autocomplete: 'new-password' });
    setze(el('div', { class: 'mitte' }, el('div', { class: 'karte' }, logo(), el('h1', { text: 'Mit Notfallcode öffnen' }),
      feld('Notfallcode', code), feld('Neues Passwort (mind. 10 Zeichen)', p1), feld('Neues Passwort wiederholen', p2),
      el('div', { class: 'zeile' }, knopf('Zurück', async () => sperre()), knopf('Öffnen', async () => {
        if (p1.value !== p2.value) throw new Error('Die beiden Passwörter sind verschieden.');
        await ruf('notfall', { code: code.value, passwort: p1.value }); hinweis('Geöffnet. Das neue Passwort gilt ab jetzt.'); haupt();
      }, 'haupt')))));
    code.focus();
  }

  // ── Hauptansicht ────────────────────────────────────────────────────
  let ansicht = { art: 'start' };
  let auswahl = new Set();
  const listenWahl = { filter: 'alle', sort: 'standard' };
  async function haupt(neu) {
    if (neu) { if (neu.art !== ansicht.art || neu.jahr !== ansicht.jahr || neu.q !== ansicht.q) auswahl = new Set(); ansicht = neu; }
    const u = await ruf('uebersicht');
    const nb = (text, an, fn, zahl, cls) => el('button', { class: (an ? 'an ' : '') + (cls || ''), onclick: fn, type: 'button' }, el('span', { text }), zahl != null ? el('span', { class: 'zahl', text: String(zahl) }) : null);
    const such = el('input', { type: 'search', id: 'suche', placeholder: 'Suchen …  (Strg+F)', 'aria-label': 'Suchen', value: ansicht.art === 'suche' ? ansicht.q : '', spellcheck: 'false', autocomplete: 'off' });
    let suchUhr = null;
    such.addEventListener('input', () => { clearTimeout(suchUhr); suchUhr = setTimeout(() => { const q = such.value.trim(); if (q) haupt({ art: 'suche', q }).then(() => { const f = document.getElementById('suche'); if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); } }); else if (ansicht.art === 'suche') haupt({ art: 'start' }); }, 300); });
    such.addEventListener('keydown', (e) => { if (e.key === 'Escape' && such.value) { e.stopPropagation(); such.value = ''; haupt({ art: 'start' }); } });
    const nav = el('nav', null, logo(true), el('div', { class: 'suchfeld' }, such),
      nb('Start', ansicht.art === 'start', () => haupt({ art: 'start' })),
      nb('Offen', ansicht.art === 'offen', () => haupt({ art: 'offen' }), u.offen.length, u.ueberfaellig ? 'rot' : ''),
      el('div', { class: 'grp', text: 'Archiv' }),
      u.jahre.length ? u.jahre.map((j) => nb(String(j.jahr), ansicht.art === 'jahr' && ansicht.jahr === j.jahr, () => haupt({ art: 'jahr', jahr: j.jahr }), j.anzahl)) : el('div', { class: 'leise', style: 'padding:4px 10px', text: 'noch leer' }),
      el('div', { class: 'grp', text: 'Mehr' }),
      nb('Kontoauszug abgleichen', false, () => kontoauszugDialog().catch((e) => hinweis(e.message, true))),
      u.storniert ? nb('Storniert', ansicht.art === 'storniert', () => haupt({ art: 'storniert' }), u.storniert) : null,
      nb('Protokoll', ansicht.art === 'protokoll', () => haupt({ art: 'protokoll' })),
      nb('Einstellungen', ansicht.art === 'einst', () => haupt({ art: 'einst' })),
      el('div', { class: 'unten' }, nb('Sperren', false, async () => { await ruf('sperren'); })));
    const main = el('main');
    const st = await ruf('status');
    if (!st.sicherung_ordner) main.append(el('div', { class: 'warn', style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' },
      el('span', { style: 'flex:1', text: 'Für die automatische Sicherung ist noch kein Speicherort festgelegt. Bis dahin wird beim Sperren und Beenden nicht gesichert.' }),
      knopf('Speicherort wählen…', async () => { const x = await ruf('sicherungOrdnerWaehlen'); if (x) { hinweis(x.sicherung.ok ? 'Gesichert nach ' + x.ordner : x.sicherung.fehler, !x.sicherung.ok); haupt(); } }, 'haupt')));
    if (st.wartende_sicherung && ansicht.art !== 'einst') main.append(el('div', { class: 'warn', style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' },
      el('span', { style: 'flex:1', text: `Sicherung „${st.wartende_sicherung}“ wurde geöffnet.` }), knopf('Ansehen / einspielen…', async () => sicherungAnsehen({ wartende: true }))));
    setze(el('div', { class: 'rahmen' }, nav, main), el('div', { class: 'ziehen', text: 'Hier loslassen: Export-Datei, Sicherung, Rechnung oder Kontoauszug' }));
    if (ansicht.art === 'start') await startAnsicht(main, u);
    else if (ansicht.art === 'offen') offenAnsicht(main, u);
    else if (ansicht.art === 'jahr') await jahrAnsicht(main, ansicht.jahr);
    else if (ansicht.art === 'suche') await suchAnsicht(main, ansicht.q);
    else if (ansicht.art === 'protokoll') await protokollAnsicht(main);
    else if (ansicht.art === 'storniert') await stornoAnsicht(main);
    else await einstAnsicht(main);
    vorschauenLaden(main);
  }
  function aktionen() {
    return el('div', { class: 'zeile' },
      knopf('Export-Datei öffnen', async () => importZeigen(await ruf('importDialog'))),
      knopf('Rechnung erfassen', async () => rechnungDialog([]), 'haupt'));
  }
  /* Vorschaubilder nachladen (nur sichtbare Liste, aus dem Speicher) */
  async function vorschauenLaden(wurzel) {
    const plaetze = Array.from(wurzel.querySelectorAll('.mini[data-vid]'));
    if (!plaetze.length) return;
    let bilder = {};
    try { bilder = await ruf('vorschauen', { ids: plaetze.map((x) => x.dataset.vid) }); } catch (e) { return; }
    for (const p of plaetze) if (bilder[p.dataset.vid]) p.replaceChildren(el('img', { src: bilder[p.dataset.vid], alt: '' }));
  }
  function mini(v) {
    if (!v.beleg1) return el('div', { class: 'mini leer-mini', title: 'Kein Beleg' });
    if (v.beleg1.typ === 'application/pdf') return el('div', { class: 'mini', title: 'PDF' }, el('span', { text: 'PDF' }));
    return el('div', { class: 'mini', 'data-vid': v.id }, el('span', { text: v.beleg1.typ === 'image/heic' ? 'HEIC' : '…' }));
  }
  function eintrag(v, klick, mitAuswahl) {
    const marken = [];
    marken.push(el('span', { class: 'marke', text: v.art_name }));
    if (v.ueberfaellig) marken.push(el('span', { class: 'marke rot', text: '⚠ überfällig seit ' + de(v.faellig) }));
    else if (v.faellig && v.status === 'offen') marken.push(el('span', { class: 'marke', text: 'fällig ' + de(v.faellig) }));
    if (v.warnung) marken.push(el('span', { class: 'marke warn', text: v.warnung.art === 'iban_ungueltig' ? 'IBAN ungültig' : 'IBAN geändert — prüfen' }));
    if (v.fehlt_seit) marken.push(el('span', { class: 'marke warn', text: 'fehlt im neuesten Export' }));
    if (v.status === 'storniert') marken.push(el('span', { class: 'marke warn', text: 'storniert' }));
    if (v.dateien) marken.push(el('span', { class: 'marke', text: v.dateien + ' Beleg' + (v.dateien > 1 ? 'e' : '') }));
    if (v.notiz) marken.push(el('span', { class: 'marke', title: v.notiz, text: '✎ Notiz' }));
    const box = mitAuswahl ? el('input', { type: 'checkbox', class: 'wahl', 'aria-label': 'Auswählen: ' + v.empfaenger }) : null;
    if (box) {
      box.checked = auswahl.has(v.id);
      box.addEventListener('click', (e) => e.stopPropagation());
      box.addEventListener('change', () => { if (box.checked) auswahl.add(v.id); else auswahl.delete(v.id); leisteZeigen(); });
    }
    const e = el('div', { class: 'eintrag' + (mitAuswahl ? ' mit-wahl' : '') + (v.ueberfaellig ? ' ueberfaellig' : ''), role: 'button', tabindex: 0, 'data-id': v.id, onclick: klick, onkeydown: (ev) => { if (ev.key === 'Enter') klick(); } },
      box, mini(v),
      el('div', { class: 'mitte-sp' },
        el('div', null, el('b', { text: v.empfaenger }), ' ', el('span', { class: 'leise', text: '· ' + v.titel })),
        el('div', null, marken, el('span', { class: 'leise', text: v.nummer ? v.nummer + ' · bezahlt ' + de(v.bezahlt_am) : de(v.datum) }))),
      el('div', { class: 'r' }, el('div', { class: 'betrag', text: eur(v.betrag) }), el('div', { class: 'leise', text: v.id })));
    return e;
  }

  // Liste mit Filter, Sortierung und Auswahl
  let aktuelleListe = [];
  const FILTER = { alle: 'Alle', ueberfaellig: 'Überfällig', faellig: 'Mit Zahlungsziel', abrechnung: 'Abrechnungen', rechnung: 'Rechnungen', warnung: 'Mit Warnung', notiz: 'Mit Notiz', ohne_beleg: 'Ohne Beleg' };
  const SORT = { standard: 'Fälligkeit / Datum', datum_neu: 'Datum (neueste zuerst)', datum_alt: 'Datum (älteste zuerst)', betrag_ab: 'Betrag (höchster zuerst)', betrag_auf: 'Betrag (kleinster zuerst)', name: 'Empfänger A–Z' };
  function filtern(l) {
    const f = listenWahl.filter;
    return l.filter((v) => f === 'alle' || (f === 'ueberfaellig' && v.ueberfaellig) || (f === 'faellig' && v.faellig) || (f === 'abrechnung' && v.art !== 'rechnung')
      || (f === 'rechnung' && v.art === 'rechnung') || (f === 'warnung' && v.warnung) || (f === 'notiz' && v.notiz) || (f === 'ohne_beleg' && !v.dateien));
  }
  function sortieren(l) {
    const k = listenWahl.sort, d = (v) => v.bezahlt_am || v.datum || '';
    const c = { datum_neu: (a, b) => d(b).localeCompare(d(a)), datum_alt: (a, b) => d(a).localeCompare(d(b)), betrag_ab: (a, b) => b.betrag - a.betrag,
      betrag_auf: (a, b) => a.betrag - b.betrag, name: (a, b) => a.empfaenger.localeCompare(b.empfaenger, 'de') }[k];
    return c ? l.slice().sort(c) : l;
  }
  function listenKopf(neuZeichnen) {
    const f = el('select', { 'aria-label': 'Filter' }, Object.entries(FILTER).map(([k, t]) => el('option', { value: k, text: t, selected: listenWahl.filter === k })));
    const so = el('select', { 'aria-label': 'Sortierung' }, Object.entries(SORT).map(([k, t]) => el('option', { value: k, text: t, selected: listenWahl.sort === k })));
    f.addEventListener('change', () => { listenWahl.filter = f.value; neuZeichnen(); });
    so.addEventListener('change', () => { listenWahl.sort = so.value; neuZeichnen(); });
    return el('div', { class: 'werkzeuge' }, el('label', null, el('span', { class: 'leise', text: 'Zeigen ' }), f), el('label', null, el('span', { class: 'leise', text: 'Sortieren ' }), so));
  }
  /** Liste zeichnen; mit Auswahl-Leiste für mehrere auf einmal. */
  function listeZeichnen(ziel, l, { auswahlArt = 'offen' } = {}) {
    const sichtbar = sortieren(filtern(l));
    aktuelleListe = sichtbar;
    for (const id of [...auswahl]) if (!sichtbar.some((v) => v.id === id)) auswahl.delete(id);
    const alle = el('input', { type: 'checkbox', 'aria-label': 'Alle auswählen' });
    alle.checked = sichtbar.length > 0 && sichtbar.every((v) => auswahl.has(v.id));
    alle.addEventListener('change', () => { for (const v of sichtbar) { if (alle.checked) auswahl.add(v.id); else auswahl.delete(v.id); } ziel.querySelectorAll('.wahl').forEach((b) => { b.checked = alle.checked; }); leisteZeigen(); });
    ziel.replaceChildren(
      el('div', { class: 'zeile', style: 'margin:0 0 8px' }, el('label', { class: 'zeile', style: 'gap:6px' }, alle, el('span', { class: 'leise', text: `Alle ${sichtbar.length} auswählen` }))),
      sichtbar.length ? el('div', { class: 'liste' }, sichtbar.map((v) => eintrag(v, () => detail(v.id), true))) : el('div', { class: 'leer', text: 'Keine Einträge für diesen Filter.' }),
      el('div', { class: 'leiste', id: 'leiste', 'data-art': auswahlArt }));
    leisteZeigen();
    vorschauenLaden(ziel);
  }
  function leisteZeigen() {
    const l = document.getElementById('leiste');
    if (!l) return;
    const gew = aktuelleListe.filter((v) => auswahl.has(v.id));
    if (!gew.length) { l.classList.remove('an'); l.replaceChildren(); return; }
    const offene = gew.filter((v) => v.status === 'offen');
    l.classList.add('an');
    l.replaceChildren(el('b', { text: `${gew.length} ausgewählt` }), el('span', { class: 'leise', text: ' · ' + eur(gew.reduce((x, v) => x + v.betrag, 0)) }), el('span', { style: 'flex:1' }),
      offene.length ? knopf(`Bezahlt (${offene.length})…`, async () => mehrfachBezahlt(offene), 'gut') : null,
      offene.length ? knopf(`Stornieren (${offene.length})…`, async () => mehrfachStornieren(offene)) : null,
      knopf('Blätter als eine PDF…', async () => { const r = await ruf('blaetterPdf', { ids: gew.map((v) => v.id) }); if (r) hinweis(`${r.anzahl} Blätter gespeichert.`); }),
      knopf('Auswahl aufheben', async () => { auswahl.clear(); document.querySelectorAll('.wahl').forEach((b) => { b.checked = false; }); leisteZeigen(); }));
  }
  function ergebnisZeigen(r, was) {
    if (!r.fehler.length) { hinweis(`${r.ok.length} ${was}.`); return; }
    ueberlagerung(el('div', { class: 'dialog' }, el('h2', { text: `${r.ok.length} ${was}, ${r.fehler.length} nicht` }),
      r.fehler.map((f) => el('div', { class: 'warn' }, el('b', { text: f.id + ': ' }), f.text)),
      el('div', { class: 'zeile', style: 'justify-content:flex-end' }, knopf('OK', async () => schliessen(), 'haupt'))), 'dialog');
  }
  async function mehrfachBezahlt(liste) {
    const summe = liste.reduce((x, v) => x + v.betrag, 0);
    const mitWarnung = liste.filter((v) => v.warnung).length;
    const r = await frage(`${liste.length} als bezahlt abheften?`, `Zusammen ${eur(summe)}. Jeder bekommt eine eigene Belegnummer.` + (mitWarnung ? ` ${mitWarnung} mit offener IBAN-Warnung werden übersprungen.` : ''), { okText: 'Bezahlt', datum: heute() });
    if (!r) return;
    const e = await ruf('mehrfach', { ids: liste.map((v) => v.id), aktion: 'bezahlt', wert: r.datum });
    auswahl.clear(); await haupt(); ergebnisZeigen(e, 'bezahlt');
  }
  async function mehrfachStornieren(liste) {
    const r = await frage(`${liste.length} stornieren?`, 'Die Vorgänge werden nicht bezahlt und bleiben mit Grund unter „Storniert“.', { okText: 'Stornieren', mitGrund: true, platzhalter: 'z. B. doppelt eingereicht', gefahr: true });
    if (!r) return;
    const e = await ruf('mehrfach', { ids: liste.map((v) => v.id), aktion: 'stornieren', wert: r.grund });
    auswahl.clear(); await haupt(); ergebnisZeigen(e, 'storniert');
  }

  // ── Startseite ──────────────────────────────────────────────────────
  async function startAnsicht(main, u) {
    const z = await ruf('statistik');
    const kachel = (titel, wert, unter, cls, klick) => el('div', { class: 'kachel ' + (cls || '') + (klick ? ' klickbar' : ''), role: klick ? 'button' : null, tabindex: klick ? 0 : null, onclick: klick || null,
      onkeydown: klick ? (e) => { if (e.key === 'Enter') klick(); } : null }, el('div', { class: 'leise', text: titel }), el('div', { class: 'wert', text: wert }), unter ? el('div', { class: 'leise klein', text: unter }) : null);
    const monat = new Date().toLocaleDateString('de-DE', { month: 'long' });
    main.append(el('div', { class: 'kopfzeile' }, el('div', null, el('h1', { text: 'Übersicht' }), el('div', { class: 'leise', text: new Date().toLocaleDateString('de-DE', { dateStyle: 'full' }) })), aktionen()));
    main.append(el('div', { class: 'kacheln' },
      kachel('Offen', eur(z.offen.summe), `${z.offen.anzahl} zu bezahlen`, '', () => haupt({ art: 'offen' })),
      kachel('Überfällig', String(z.ueberfaellig.anzahl), z.ueberfaellig.anzahl ? eur(z.ueberfaellig.summe) : 'nichts überfällig', z.ueberfaellig.anzahl ? 'rot' : '', z.ueberfaellig.anzahl ? () => { listenWahl.filter = 'ueberfaellig'; haupt({ art: 'offen' }); } : null),
      kachel('Bezahlt im ' + monat, eur(z.monat.summe), `${z.monat.anzahl} Zahlung${z.monat.anzahl === 1 ? '' : 'en'}`),
      kachel('Bezahlt ' + z.jahr.jahr, eur(z.jahr.summe), `${z.jahr.anzahl} Belegnummer${z.jahr.anzahl === 1 ? '' : 'n'}`, '', z.jahr.anzahl ? () => haupt({ art: 'jahr', jahr: z.jahr.jahr }) : null),
      kachel('Belege gespeichert', String(z.belege), 'Fotos und PDFs, verschlüsselt'),
      kachel('Letzte Sicherung', z.sicherung.letzte ? zeit(z.sicherung.letzte) : '— keine —', z.sicherung.fehler ? 'Fehler: ' + z.sicherung.fehler : (z.sicherung.orte ? `${z.sicherung.orte} Speicherort${z.sicherung.orte > 1 ? 'e' : ''}` : 'kein Speicherort'), z.sicherung.letzte && !z.sicherung.fehler ? '' : 'warn', () => haupt({ art: 'einst' }))));
    if (z.warnungen) main.append(el('div', { class: 'warn', text: `${z.warnungen} offene${z.warnungen === 1 ? 'r Vorgang hat' : ' Vorgänge haben'} eine IBAN-Warnung — vor dem Überweisen prüfen.` }));
    main.append(el('div', { class: 'karte', style: 'margin-top:14px' }, diagramm(z.monate)));
    if (z.naechste.length) {
      main.append(el('h3', { text: 'Nächste Zahlungsziele' }));
      main.append(el('div', { class: 'liste' }, z.naechste.map((v) => eintrag(v, () => detail(v.id)))));
    }
    if (u.letzter_import) main.append(el('p', { class: 'leise', text: `Letzte Export-Datei: erstellt ${zeit(u.letzter_import.erstellt)}, eingelesen ${zeit(u.letzter_import.am)}.` }));
  }
  /* Säulen je Monat (eine Reihe): ruhiges Raster, Wert am höchsten und am aktuellen Monat, Rest per Zeigen/Fokus. */
  function diagramm(monate) {
    const NS = 'http://www.w3.org/2000/svg';
    const sv = (tag, a, ...k) => { const e = document.createElementNS(NS, tag); for (const [x, y] of Object.entries(a || {})) e.setAttribute(x, y); e.append(...k); return e; };
    const B = 640, H = 220, L = 56, R = 8, O = 16, U = 28;
    const max = Math.max(...monate.map((m) => m.summe), 0);
    const schritt = (() => { if (!max) return 100; const roh = max / 3; const p = 10 ** Math.floor(Math.log10(roh)); return [1, 2, 2.5, 5, 10].map((f) => f * p).find((x) => x >= roh); })();
    const oben = Math.max(schritt * 3, schritt * Math.ceil(max / schritt));
    const y = (w) => O + (H - O - U) * (1 - w / oben);
    const band = (B - L - R) / monate.length, bw = Math.min(24, band * 0.6);
    const mn = (m) => new Date(m + '-01T12:00:00').toLocaleDateString('de-DE', { month: 'short' }).replace('.', '');
    const kurzEur = (w) => (w >= 1000 ? (w / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' T€' : Math.round(w) + ' €');
    const svg = sv('svg', { viewBox: `0 0 ${B} ${H}`, class: 'diag', role: 'img', 'aria-label': 'Auszahlungen je Monat, letzte 12 Monate' });
    for (let w = 0; w <= oben + 0.001; w += schritt) {
      svg.append(sv('line', { x1: L, x2: B - R, y1: y(w), y2: y(w), class: w === 0 ? 'achse' : 'gitter' }), sv('text', { x: L - 8, y: y(w) + 4, 'text-anchor': 'end', class: 'achs-text' }, kurzEur(w)));
    }
    const tip = el('div', { class: 'tip', role: 'status' });
    const maxI = monate.reduce((bi, m, i) => (m.summe > monate[bi].summe ? i : bi), 0);
    monate.forEach((m, i) => {
      const x = L + band * i + (band - bw) / 2, h = Math.max(0, y(0) - y(m.summe));
      const g = sv('g', { class: 'saeule', tabindex: 0, 'aria-label': `${mn(m.monat)} ${m.monat.slice(0, 4)}: ${eur(m.summe)}, ${m.anzahl} Zahlungen` });
      g.append(sv('rect', { x: L + band * i, y: O, width: band, height: H - O - U, class: 'treffer' }));
      if (h > 0) {
        const r4 = Math.min(4, h, bw / 2);
        g.append(sv('path', { class: 'balken', d: `M${x},${y(0)} V${y(m.summe) + r4} Q${x},${y(m.summe)} ${x + r4},${y(m.summe)} H${x + bw - r4} Q${x + bw},${y(m.summe)} ${x + bw},${y(m.summe) + r4} V${y(0)} Z` }));
      }
      g.append(sv('text', { x: x + bw / 2, y: H - 9, 'text-anchor': 'middle', class: 'achs-text' }, mn(m.monat)));
      if (m.summe > 0 && (i === maxI || i === monate.length - 1)) g.append(sv('text', { x: x + bw / 2, y: y(m.summe) - 6, 'text-anchor': 'middle', class: 'wert-text' }, kurzEur(m.summe)));
      const zeigen = () => { tip.replaceChildren(el('b', { text: `${mn(m.monat)} ${m.monat.slice(0, 4)}` }), el('div', { text: eur(m.summe) }), el('div', { class: 'leise', text: `${m.anzahl} Zahlung${m.anzahl === 1 ? '' : 'en'}` })); tip.classList.add('an'); tip.style.left = ((x + bw / 2) / B * 100) + '%'; };
      g.addEventListener('mouseenter', zeigen); g.addEventListener('focus', zeigen);
      g.addEventListener('mouseleave', () => tip.classList.remove('an')); g.addEventListener('blur', () => tip.classList.remove('an'));
      svg.append(g);
    });
    const tabelle = el('table', { class: 't', hidden: true }, el('thead', null, el('tr', null, el('th', { text: 'Monat' }), el('th', { class: 'r', text: 'Zahlungen' }), el('th', { class: 'r', text: 'Betrag' }))),
      el('tbody', null, monate.map((m) => el('tr', null, el('td', { text: `${mn(m.monat)} ${m.monat.slice(0, 4)}` }), el('td', { class: 'r', text: String(m.anzahl) }), el('td', { class: 'r', text: eur(m.summe) })))));
    const umschalt = el('button', { class: 'knopf klein', type: 'button', text: 'Als Tabelle' });
    const flaeche = el('div', { class: 'diag-flaeche' }, svg, tip);
    umschalt.addEventListener('click', () => { const t = tabelle.hidden; tabelle.hidden = !t; flaeche.hidden = t; umschalt.textContent = t ? 'Als Diagramm' : 'Als Tabelle'; });
    return el('div', null, el('div', { class: 'kopfzeile', style: 'margin-bottom:6px' }, el('h2', { text: 'Auszahlungen je Monat' }), umschalt), flaeche, tabelle,
      max ? null : el('p', { class: 'leise', text: 'In den letzten 12 Monaten wurde noch nichts bezahlt.' }));
  }

  function offenAnsicht(main, u) {
    main.append(el('div', { class: 'kopfzeile' },
      el('div', null, el('h1', { text: 'Offen' }), el('div', { class: 'leise' }, u.offen.length ? `${u.offen.length} zu bezahlen, zusammen ` : 'Nichts zu bezahlen.', u.offen.length ? el('b', { text: eur(u.offen_summe) }) : null,
        u.ueberfaellig ? el('span', { class: 'marke rot', style: 'margin-left:8px', text: `${u.ueberfaellig} überfällig` }) : null)),
      aktionen()));
    if (u.letzter_import) main.append(el('p', { class: 'leise', text: `Letzte Export-Datei: erstellt ${zeit(u.letzter_import.erstellt)}, eingelesen ${zeit(u.letzter_import.am)}.` }));
    if (!u.offen.length) { main.append(el('div', { class: 'leer' }, 'Export-Datei aus dem internen Bereich hier hineinziehen (oder per Doppelklick öffnen) — oder eine Rechnung erfassen.')); return; }
    const ziel = el('div');
    const zeichnen = () => listeZeichnen(ziel, u.offen);
    main.append(listenKopf(zeichnen), ziel);
    zeichnen();
  }
  async function jahrAnsicht(main, jahr) {
    const l = await ruf('jahr', { jahr });
    const summe = l.reduce((s, v) => s + v.betrag, 0);
    main.append(el('div', { class: 'kopfzeile' },
      el('div', null, el('h1', { text: 'Archiv ' + jahr }), el('div', { class: 'leise' }, `${l.length} Zahlungen, zusammen `, el('b', { text: eur(summe) }))),
      el('div', { class: 'zeile' }, knopf('Jahr als ZIP exportieren (PDF + Belege)', async () => {
        const r = await ruf('jahrExport', { jahr });
        if (r) { hinweis(`Exportiert: ${r.anzahl} Zahlungen`); await ruf('ordnerZeigen', { pfad: r.pfad }); }
      }))));
    main.append(el('div', { class: 'warn', text: 'Hinweis: Der ZIP-Export ist nicht verschlüsselt. Sicher ablegen (z. B. Vereinsordner) und nicht per E-Mail verschicken.' }));
    const ziel = el('div');
    const zeichnen = () => listeZeichnen(ziel, l, { auswahlArt: 'archiv' });
    main.append(listenKopf(zeichnen), ziel);
    zeichnen();
  }
  async function suchAnsicht(main, q) {
    const l = await ruf('suche', { q });
    main.append(el('div', { class: 'kopfzeile' }, el('div', null, el('h1', { text: 'Suche' }),
      el('div', { class: 'leise', text: l.length ? `${l.length}${l.length === 200 ? '+' : ''} Treffer für „${q}“ — über alle Jahre, auch Storniertes` : `Nichts gefunden für „${q}“.` }))));
    if (!l.length) { main.append(el('div', { class: 'leer', text: 'Gesucht wird in Name, Betrag (z. B. 49,90), IBAN, Zweck, Belegnummer, Vorgangsnummer, Datum (z. B. 03.12.2026), Notiz und Dateinamen.' })); return; }
    const ziel = el('div');
    const zeichnen = () => listeZeichnen(ziel, l, { auswahlArt: 'suche' });
    main.append(listenKopf(zeichnen), ziel);
    zeichnen();
  }
  async function loeschenFragen(text) {
    return frage('Endgültig löschen?', text + ' Das lässt sich nicht rückgängig machen. Im Protokoll bleibt nur ein Vermerk, dass gelöscht wurde. Danach lässt sich die Abrechnung aus einer Export-Datei wieder einlesen.', { okText: 'Endgültig löschen', gefahr: true });
  }
  async function stornoAnsicht(main) {
    const l = await ruf('stornierte');
    main.append(el('div', { class: 'kopfzeile' },
      el('div', null, el('h1', { text: 'Storniert' }), el('div', { class: 'leise', text: 'Stornierte Vorgänge bleiben hier, bis sie endgültig gelöscht werden. Erst danach lässt sich eine Abrechnung aus einer Export-Datei wieder einlesen.' })),
      l.length ? knopf('Alle endgültig löschen…', async () => {
        if (!await loeschenFragen(`${l.length} stornierte Vorgänge samt Belegen werden gelöscht.`)) return;
        for (const v of l) await ruf('endgueltigLoeschen', { id: v.id });
        hinweis('Gelöscht.'); haupt({ art: 'offen' });
      }) : null));
    if (!l.length) { main.append(el('div', { class: 'leer', text: 'Nichts storniert.' })); return; }
    main.append(el('div', { class: 'liste' }, l.map((v) => {
      const e = eintrag(v, () => detail(v.id));
      e.append(el('div', { class: 'leise', style: 'grid-column:1/-1', text: 'Storniert ' + zeit(v.storniert_am) + ': ' + (v.storno_grund || '') }),
        el('div', { style: 'grid-column:1/-1' }, knopf('Endgültig löschen…', async (ev) => {
          if (!await loeschenFragen(`„${v.empfaenger}“ (${v.id}, ${eur(v.betrag)}) samt Belegen wird gelöscht.`)) return;
          await ruf('endgueltigLoeschen', { id: v.id }); hinweis('Gelöscht.'); haupt({ art: l.length > 1 ? 'storniert' : 'offen' });
        })));
      e.querySelectorAll('button').forEach((b) => b.addEventListener('click', (ev) => ev.stopPropagation()));
      return e;
    })));
  }
  async function protokollAnsicht(main) {
    const l = await ruf('protokoll');
    main.append(el('div', { class: 'kopfzeile' }, el('div', null, el('h1', { text: 'Protokoll' }), el('div', { class: 'leise', text: 'Alles, was in dieser Kasse geschehen ist. Einträge lassen sich nicht ändern oder löschen.' }))));
    main.append(el('div', { class: 'karte' }, el('table', { class: 't' }, el('thead', null, el('tr', null, el('th', { text: 'Zeit' }), el('th', { text: 'Vorgang' }), el('th', { text: 'Was' }))),
      el('tbody', null, l.map((e) => el('tr', null, el('td', { class: 'leise', style: 'white-space:nowrap', text: zeit(e.am) }), el('td', { class: 'mono', text: e.ref }), el('td', { text: e.was })))))));
  }
  function pruefErgebnis(x) {
    const gut = !x.fehlen;
    ueberlagerung(el('div', { class: 'dialog' }, el('h2', { text: gut ? '✓ Sicherung lässt sich öffnen' : 'Sicherung unvollständig' }),
      el('div', { class: gut ? 'gutbox' : 'fehler', text: `${x.vorgaenge} Vorgänge und ${x.belege} Belege entschlüsselt und geprüft` + (x.fehlen ? `; ${x.fehlen} Beleg(e) fehlen oder sind beschädigt.` : '.') }),
      el('p', { class: 'leise', text: `${x.datei}, gespeichert ${zeit(x.am)}.` }),
      x.aktuell ? el('p', { text: 'Sie ist auf dem neuesten Stand.' }) : el('div', { class: 'warn', text: 'Sie ist nicht auf dem neuesten Stand (seitdem wurde etwas geändert). „Jetzt sichern“ schreibt eine neue.' }),
      x.gleichesPasswort ? el('p', { class: 'leise', text: 'Öffnen lässt sie sich mit dem jetzigen Passwort oder dem Notfallcode.' }) : el('div', { class: 'warn', text: 'Sie öffnet sich mit dem Passwort bzw. Notfallcode, die beim Sichern galten (inzwischen geändert).' }),
      el('div', { class: 'zeile', style: 'justify-content:flex-end' }, knopf('OK', async () => schliessen(), 'haupt'))), 'dialog');
  }
  function darstellungKarte() {
    const themen = { system: 'Wie das System', hell: 'Hell', dunkel: 'Dunkel' };
    const wahl = el('div', { class: 'zeile', role: 'radiogroup', 'aria-label': 'Design' }, Object.entries(themen).map(([k, t]) => {
      const b = el('input', { type: 'radio', name: 'thema', value: k }); b.checked = ober.thema === k;
      b.addEventListener('change', async () => { ober = await ruf('oberflaecheSetzen', { thema: k }); themaSetzen(); });
      return el('label', { class: 'zeile', style: 'gap:6px' }, b, el('span', { text: t }));
    }));
    const pz = el('b', { text: Math.round(100 * 1.2 ** ober.zoom) + ' %' });
    const zoom = async (z) => { ober = await ruf('oberflaecheSetzen', { zoom: Math.max(-3, Math.min(5, z)) }); pz.textContent = Math.round(100 * 1.2 ** ober.zoom) + ' %'; };
    const verd = el('input', { type: 'checkbox' }); verd.checked = ober.verdecken;
    verd.addEventListener('change', async () => { ober = await ruf('oberflaecheSetzen', { verdecken: verd.checked }); });
    return el('div', { class: 'karte', style: 'margin-top:14px', id: 'darstellung' }, el('h2', { text: 'Darstellung' }),
      el('div', { class: 'raster' },
        el('div', { text: 'Design' }), wahl,
        el('div', { text: 'Schriftgröße' }), el('div', { class: 'zeile' }, knopf('A−', async () => zoom(ober.zoom - 1), 'klein'), pz, knopf('A+', async () => zoom(ober.zoom + 1), 'klein'), knopf('Normal', async () => zoom(0), 'klein'), el('span', { class: 'leise klein', text: 'auch Strg + / Strg − / Strg 0' })),
        el('div', { text: 'Verdecken' }), el('label', { class: 'zeile', style: 'gap:6px' }, verd, el('span', { text: 'Inhalt verschwimmen lassen, wenn das Fenster nicht im Vordergrund ist (Schutz vor Blicken, z. B. beim Bildschirm-Teilen)' }))),
      el('p', { class: 'leise klein', text: 'Wird für diesen Computer gespeichert und gilt auch auf dem Sperrbildschirm.' }));
  }
  function ersetzenKarte(vorher) {
    const k = el('div', { class: 'karte', style: 'margin-top:14px', id: 'ersetzen-karte' });
    const anfang = () => k.replaceChildren(el('h2', { text: 'Sicherung einspielen' }),
      el('p', { text: 'Holt den Stand aus einer Sicherungsdatei zurück (z. B. von einem anderen Computer). Die Daten hier werden dabei ersetzt — vorher speichert die App eine Sicherheitskopie des jetzigen Stands.' }),
      knopf('Sicherungsdatei wählen…', async () => { const x = await ruf('sicherungErsetzenWaehlen'); if (x) gewaehlt(x); }));
    const gewaehlt = (x) => {
      const pw = el('input', { type: 'password', autocomplete: 'current-password' });
      const best = el('input', { placeholder: 'ERSETZEN', autocomplete: 'off', spellcheck: 'false', style: 'max-width:200px' });
      k.replaceChildren(el('h2', { text: 'Sicherung einspielen' }),
        el('div', { class: 'karte', style: 'box-shadow:none' }, el('b', { text: x.name }), el('div', { class: 'leise', text: `gespeichert ${zeit(x.am)}, ${Math.max(1, Math.round(x.groesse / 1024))} KB` }),
          x.gleicheKasse ? el('div', { class: 'gutbox', text: `Diese Kasse: ${x.info.vorgaenge} Vorgänge, ${x.info.belege} Belege lesbar` + (x.info.fehlen ? `, ${x.info.fehlen} fehlen` : '') + (x.info.aktuell ? ' — identisch mit dem jetzigen Stand.' : '.') })
            : el('div', { class: 'warn', text: 'Die Sicherung stammt von einer anderen Einrichtung (anderer Schlüssel). Nach dem Einspielen öffnet sie sich mit deren Passwort oder Notfallcode, und der App-Schlüssel im internen Bereich muss ggf. neu hinterlegt werden.' })),
        el('div', { class: 'warn', text: 'Alles, was jetzt in dieser Kasse ist, wird durch die Sicherung ersetzt. Die Sicherheitskopie wird im nächsten Schritt gespeichert.' }),
        feld('Passwort dieser Kasse', pw), feld('Zur Bestätigung ERSETZEN eintippen', best),
        el('div', { class: 'zeile' }, knopf('Abbrechen', async () => anfang()), knopf('Sicherheitskopie speichern und ersetzen…', async () => {
          if (best.value.trim().toUpperCase() !== 'ERSETZEN') throw new Error('Zur Bestätigung bitte ERSETZEN eintippen.');
          const r = await ruf('sicherungErsetzen', { passwort: pw.value, bestaetigung: best.value }); pw.value = '';
          if (!r) return;
          hinweis('Eingespielt. Sicherheitskopie: ' + r.kopie);
          start({ grund: 'ersetzt' });
        })));
    };
    if (vorher) gewaehlt(vorher); else anfang();
    return k;
  }
  async function einstAnsicht(main) {
    const s = await ruf('status');
    const min = el('input', { type: 'number', min: 1, max: 120, value: s.sperre_min, style: 'width:90px' });
    const alt = el('input', { type: 'password', autocomplete: 'current-password' }), neu1 = el('input', { type: 'password', autocomplete: 'new-password' }), neu2 = el('input', { type: 'password', autocomplete: 'new-password' });
    const ncPw = el('input', { type: 'password', autocomplete: 'current-password' });
    const ncAus = el('div');
    main.append(el('h1', { text: 'Einstellungen' }),
      el('div', { class: 'karte' }, el('h2', { text: 'Dieser Computer' }),
        el('p', { text: 'App-Schlüssel — im internen Bereich unter Kassenwart → Kassen-App hinterlegen:' }),
        el('div', { class: 'code klein mono', text: s.app_code }),
        el('p', { class: 'leise', text: 'Fingerabdruck ' + s.app_fp + ' · Prüfschlüssel des Vereins ' + s.verein_fp + ' · Version ' + s.version }),
        knopf('App-Schlüssel kopieren', async () => { await ruf('kopieren', { text: s.app_code }); hinweis('Kopiert.'); })),
      await (async () => {
        const sx = await ruf('sicherungStatus');
        const ortZeile = (o) => el('div', { class: 'ort' },
          el('div', { style: 'flex:1;min-width:220px' }, el('div', null, el('span', { class: 'marke' + (o.haupt ? ' gut' : ''), text: o.haupt ? 'Haupt' : 'Weiterer' }), el('span', { class: 'mono', text: o.ordner })),
            el('div', { class: 'leise klein', text: o.datei ? 'Sicherung vom ' + zeit(o.datei.am) + ' (' + Math.max(1, Math.round(o.datei.groesse / 1024)) + ' KB)' : 'Noch keine Sicherung dort (oder nicht erreichbar).' })),
          o.datei ? knopf('Prüfen', async () => pruefErgebnis(await ruf('sicherungPruefen', { ordner: o.ordner }))) : null,
          o.datei ? knopf('Im Ordner zeigen', async () => ruf('ordnerZeigen', { pfad: o.datei.pfad })) : null,
          o.haupt ? knopf('Ändern…', async () => { const x = await ruf('sicherungOrdnerWaehlen'); if (x) { hinweis(x.sicherung.ok ? 'Gesichert.' : x.sicherung.fehler, !x.sicherung.ok); haupt({ art: 'einst' }); } })
            : knopf('Entfernen', async () => { if (!await frage('Speicherort entfernen?', o.ordner + ' — die Sicherungsdatei dort bleibt liegen.', { okText: 'Entfernen' })) return; await ruf('sicherungOrtEntfernen', { ordner: o.ordner }); haupt({ art: 'einst' }); }));
        const weitere = sx.orte.filter((o) => !o.haupt).length;
        return el('div', { class: 'karte', style: 'margin-top:14px', id: 'sicherung-karte' }, el('h2', { text: 'Automatische Sicherung' }),
          el('p', { text: 'Vor jedem Sperren und vor dem Beenden legt die App die neueste Sicherung an jeden Speicherort; die ältere wird ersetzt. Die Datei ist verschlüsselt (öffnen nur mit Passwort oder Notfallcode). Tipp: ein zweiter Ort auf einem anderen Datenträger (USB-Stick, Cloud-Ordner).' }),
          sx.orte.length ? el('div', { class: 'orte' }, sx.orte.map(ortZeile)) : el('div', { class: 'warn', text: 'Noch kein Speicherort.' }),
          sx.letzte && !sx.letzte.ok ? el('div', { class: sx.letzte.teilweise ? 'warn' : 'fehler', text: (sx.letzte.teilweise ? 'Nicht an allen Orten gesichert: ' : 'Letzter Versuch fehlgeschlagen: ') + sx.letzte.fehler }) : null,
          el('div', { class: 'zeile', style: 'margin-top:10px' },
            sx.ordner ? null : knopf('Ordner wählen…', async () => { const x = await ruf('sicherungOrdnerWaehlen'); if (x) { hinweis(x.sicherung.ok ? 'Gesichert.' : x.sicherung.fehler, !x.sicherung.ok); haupt({ art: 'einst' }); } }, 'haupt'),
            sx.ordner ? knopf('Jetzt sichern', async () => { const x = await ruf('sicherungJetzt'); hinweis(x.ok ? 'Gesichert.' : 'Nur teilweise gesichert: ' + x.fehler, !x.ok); haupt({ art: 'einst' }); }, 'haupt') : null,
            sx.ordner && weitere < sx.max_weitere ? knopf('Weiteren Speicherort hinzufügen…', async () => { const x = await ruf('sicherungOrtHinzu'); if (x) { hinweis(x.sicherung.ok ? 'Hinzugefügt und gesichert.' : x.sicherung.fehler, !x.sicherung.ok); haupt({ art: 'einst' }); } }) : null,
            knopf('Sicherungsdatei prüfen…', async () => { const x = await ruf('sicherungPruefen', { waehlen: true }); if (x) pruefErgebnis(x); }),
            knopf('Zusätzliche Sicherung woanders…', async () => { const r = await ruf('sicherung'); if (r) { hinweis('Sicherung gespeichert.'); await ruf('ordnerZeigen', { pfad: r.pfad }); } })));
      })(),
      darstellungKarte(),
      ersetzenKarte(),
      el('div', { class: 'karte', style: 'margin-top:14px' }, el('h2', { text: 'Automatisch sperren' }),
        el('div', { class: 'zeile' }, el('span', { text: 'Nach' }), min, el('span', { text: 'Minuten ohne Bedienung' }), knopf('Speichern', async () => { await ruf('einstellungen', { sperre_min: min.value }); hinweis('Gespeichert.'); }))),
      el('div', { class: 'karte', style: 'margin-top:14px' }, el('h2', { text: 'Passwort ändern' }),
        feld('Bisheriges Passwort', alt), feld('Neues Passwort (mind. 10 Zeichen)', neu1), feld('Neues Passwort wiederholen', neu2),
        knopf('Passwort ändern', async () => { if (neu1.value !== neu2.value) throw new Error('Die beiden neuen Passwörter sind verschieden.'); await ruf('passwortAendern', { alt: alt.value, neu: neu1.value }); alt.value = neu1.value = neu2.value = ''; hinweis('Passwort geändert.'); })),
      el('div', { class: 'karte', style: 'margin-top:14px' }, el('h2', { text: 'Neuer Notfallcode' }),
        el('p', { class: 'leise', text: 'Wenn der alte Code verloren ist oder jemand ihn gesehen hat. Der alte gilt danach nicht mehr — auch nicht für ältere Sicherungsdateien ab der nächsten Sicherung.' }),
        feld('Passwort', ncPw), knopf('Neuen Notfallcode erzeugen', async () => {
          const r = await ruf('notfallcodeErneuern', { passwort: ncPw.value }); ncPw.value = '';
          ncAus.replaceChildren(el('div', { class: 'code', text: r.notfallcode }), knopf('Als PDF zum Drucken speichern', async () => { const x = await ruf('notfallblatt', { code: r.notfallcode }); if (x) hinweis('Gespeichert.'); }));
        }), ncAus),
      (() => {
        const pw = el('input', { type: 'password', autocomplete: 'current-password' });
        const best = el('input', { placeholder: 'LÖSCHEN', autocomplete: 'off', spellcheck: 'false', style: 'max-width:200px' });
        return el('div', { class: 'karte', style: 'margin-top:14px;border-color:#e5a4a0' }, el('h2', { text: 'Alle Daten löschen' }),
          el('p', { text: 'Löscht auf diesem Computer alles: Abrechnungen, Rechnungen, Belege, Archiv, Protokoll, Passwort und App-Schlüssel. Danach ist die App wie neu installiert. Das lässt sich nicht rückgängig machen.' }),
          el('div', { class: 'warn', text: 'Vorher eine Sicherung erstellen, wenn die Daten noch gebraucht werden (Aufbewahrungsfristen der Kasse!). Sicherungsdateien an anderen Orten bleiben bestehen. Im internen Bereich danach den Computer entfernen.' }),
          feld('Passwort', pw), feld('Zur Bestätigung LÖSCHEN eintippen', best),
          knopf('Alle Daten endgültig löschen', async () => {
            if (best.value.trim().toUpperCase() !== 'LÖSCHEN') throw new Error('Zur Bestätigung bitte LÖSCHEN eintippen.');
            await ruf('alleDatenLoeschen', { passwort: pw.value, bestaetigung: best.value }); pw.value = '';
            hinweis('Alle Daten sind gelöscht.'); start();
          }));
      })());
  }

  // ── Import ──────────────────────────────────────────────────────────
  function importZeigen(liste) {
    if (!liste || !liste.length) return;
    const teile = liste.map((r) => el('div', { class: 'karte', style: 'margin-bottom:10px' }, el('b', { text: r.datei }),
      r.fehler ? el('div', { class: 'fehler', text: r.fehler }) : el('div', null,
        el('div', { class: r.schon && !r.neu.length ? 'warn' : 'gutbox', text: `${r.neu.length} neu, ${r.aktualisiert.length} aktualisiert, ${r.gleich.length} unverändert` + ((r.storniert || []).length ? `, ${r.storniert.length} storniert` : '') + '.' }),
        r.hinweise.map((h) => el('div', { class: 'warn', text: h })),
        el('div', { class: 'leise', text: 'Erstellt ' + zeit(r.kopf && r.kopf.erstellt) }))));
    ueberlagerung(el('div', { class: 'dialog' }, el('h2', { text: 'Export-Datei eingelesen' }), teile,
      el('div', { class: 'zeile', style: 'justify-content:flex-end' }, knopf('OK', async () => { schliessen(); haupt({ art: 'offen' }); }, 'haupt'))), 'dialog');
  }
  K.auf('import-ergebnis', (r) => importZeigen([r]));
  K.auf('datei-wartet', (n) => hinweis(n === 1 ? 'Eine Export-Datei wartet — bitte entsperren.' : n + ' Export-Dateien warten — bitte entsperren.'));
  K.auf('gesperrt', (grund) => { schliessen(); sperre(grund); });
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    const was = { f: 'suche', n: 'neu', b: 'bezahlt', 1: 'start', 2: 'offen' }[e.key.toLowerCase()];
    if (!was || !document.querySelector('.rahmen')) return;
    e.preventDefault(); menueAktion(was);
  });
  K.auf('menue', (was) => menueAktion(was));
  async function menueAktion(was) {
    try {
      if (was === 'oeffnen') { importZeigen(await ruf('importDialog')); return; }
      if (!document.querySelector('.rahmen') || document.querySelector('.ebene2')) return;     // gesperrt, Einrichtung oder Editor offen
      if (was === 'neu') rechnungDialog([]);
      else if (was === 'kontoauszug') await kontoauszugDialog();
      else if (was === 'suche') { schliessen(); const f = document.getElementById('suche'); if (f) { f.focus(); f.select(); } }
      else if (was === 'start' || was === 'offen') { schliessen(); await haupt({ art: was }); }
      else if (was === 'bezahlt') {
        const b = document.querySelector('[data-bezahlt]');
        if (b) { b.click(); return; }
        const l = aktuelleListe.filter((v) => auswahl.has(v.id) && v.status === 'offen');
        if (l.length && document.getElementById('leiste') && !offeneUeberlagerung) await mehrfachBezahlt(l);
        else hinweis('Erst einen offenen Vorgang öffnen oder in der Liste auswählen.');
      }
    } catch (e) { hinweis(e.message, true); }
  }
  /* Sicherungsdatei per Doppelklick geöffnet */
  async function sicherungAnsehen(arg) {
    await haupt({ art: 'einst' });
    const x = await ruf('sicherungErsetzenWaehlen', arg);
    const alt = document.getElementById('ersetzen-karte');
    if (x && alt) { const neu = ersetzenKarte(x); alt.replaceWith(neu); neu.scrollIntoView({ block: 'start' }); }
  }
  K.auf('sicherung-wartet', async (name) => {
    try {
      if (document.getElementById('willkommen')) return willkommen(await ruf('status'));
      if (document.querySelector('.rahmen')) return sicherungAnsehen({ wartende: true });
      hinweis(`Sicherung „${name}“ geöffnet — nach dem Entsperren unter Einstellungen einspielen.`);
    } catch (e) { hinweis(e.message, true); }
  });

  // ── Ziehen & Ablegen ────────────────────────────────────────────────
  let ziehZaehler = 0;
  document.addEventListener('dragenter', (e) => { e.preventDefault(); ziehZaehler++; if (document.querySelector('.rahmen') || document.getElementById('willkommen')) document.body.classList.add('zieht'); });
  document.addEventListener('dragleave', () => { if (--ziehZaehler <= 0) { ziehZaehler = 0; document.body.classList.remove('zieht'); } });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', async (e) => {
    e.preventDefault(); ziehZaehler = 0; document.body.classList.remove('zieht');
    const pfade = Array.from(e.dataTransfer.files || []).map((f) => K.pfad(f)).filter(Boolean);
    const sich = pfade.filter((p) => /\.lsv07sicherung$/i.test(p));
    try {
      if (document.getElementById('willkommen')) { if (sich.length) await wiederherstellen({ pfad: sich[0] }); else if (pfade.length) hinweis('Hier lässt sich nur eine Sicherungsdatei (.lsv07sicherung) hineinziehen.', true); return; }
      if (!document.querySelector('.rahmen') || document.querySelector('.ebene2')) return;
      if (sich.length) { schliessen(); await sicherungAnsehen({ pfad: sich[0] }); return; }
      const exp = pfade.filter((p) => /\.lsv07kasse$/i.test(p));
      const auszug = pfade.filter((p) => /\.(csv|xml)$/i.test(p));
      const belege = pfade.filter((p) => !/\.(lsv07kasse|csv|xml)$/i.test(p));
      if (auszug.length) hinweis('Kontoauszüge bitte über „Kontoauszug abgleichen“ öffnen.', true);
      if (exp.length) importZeigen(await ruf('importPfade', { pfade: exp }));
      if (belege.length) {
        if (offeneUeberlagerung && offeneUeberlagerung.dataset.rechnung) offeneUeberlagerung.dispatchEvent(new CustomEvent('belege', { detail: belege }));
        else if (offeneUeberlagerung && offeneUeberlagerung.dataset.vorgang) belegeHinzuDialog(offeneUeberlagerung.dataset.vorgang, belege);
        else rechnungDialog(belege.map((p) => ({ pfad: p, name: p.split(/[\\/]/).pop() })));
      }
    } catch (x) { hinweis(x.message, true); }
  });

  // ── Zweite Ebene (über einem offenen Dialog) ────────────────────────
  function ebene2(inhalt) {
    const s = el('div', { class: 'schleier mittig ebene2' }, inhalt);
    const esc = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); zu(); } };
    const zu = () => { window.removeEventListener('keydown', esc, true); s.remove(); if (s.beiZu) s.beiZu(); };
    window.addEventListener('keydown', esc, true);
    document.body.append(s);
    s.zu = zu;
    return s;
  }
  const b64 = (blob) => new Promise((ok, nein) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1]); f.onerror = nein; f.readAsDataURL(blob); });

  /** Foto drehen und zuschneiden. → neues Foto (JPEG, ohne Metadaten wie Ort/Kamera) oder null. */
  async function bildEditor(d) {
    const b = d.daten ? { daten: d.daten, typ: d.typ || 'image/jpeg', name: d.name } : await ruf('bildLaden', { pfad: d.pfad });
    const bytes = Uint8Array.from(atob(b.daten), (c) => c.charCodeAt(0));
    const bild = await createImageBitmap(new Blob([bytes], { type: b.typ }), { imageOrientation: 'from-image' });
    return new Promise((fertig) => {
      let dreh = 0, zu = null, ziehen = null;
      const cv = el('canvas', { class: 'editor-cv', 'aria-label': 'Foto — mit der Maus einen Rahmen ziehen zum Zuschneiden' });
      const ctx = cv.getContext('2d');
      const masse = () => (dreh % 180 ? [bild.height, bild.width] : [bild.width, bild.height]);
      const malen = (c, k, W, H) => { k.save(); k.translate(W / 2, H / 2); k.rotate(dreh * Math.PI / 180); const [w, h] = dreh % 180 ? [H, W] : [W, H]; k.drawImage(bild, -w / 2, -h / 2, w, h); k.restore(); };
      const zeichnen = () => {
        const [w, h] = masse(); const f = Math.min(760 / w, (window.innerHeight * 0.6) / h, 1);
        cv.width = Math.round(w * f); cv.height = Math.round(h * f);
        malen(cv, ctx, cv.width, cv.height);
        const r = ziehen || zu;
        if (r) {
          const x = r.x * cv.width, y = r.y * cv.height, rw = r.w * cv.width, rh = r.h * cv.height;
          ctx.fillStyle = 'rgba(0,0,0,.5)';
          ctx.fillRect(0, 0, cv.width, y); ctx.fillRect(0, y + rh, cv.width, cv.height - y - rh); ctx.fillRect(0, y, x, rh); ctx.fillRect(x + rw, y, cv.width - x - rw, rh);
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(x, y, rw, rh);
        }
      };
      const punkt = (e) => { const q = cv.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - q.left) / q.width)), Math.min(1, Math.max(0, (e.clientY - q.top) / q.height))]; };
      let start = null;
      cv.addEventListener('pointerdown', (e) => { start = punkt(e); cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', (e) => { if (!start) return; const [x, y] = punkt(e); ziehen = { x: Math.min(x, start[0]), y: Math.min(y, start[1]), w: Math.abs(x - start[0]), h: Math.abs(y - start[1]) }; zeichnen(); });
      cv.addEventListener('pointerup', () => { if (ziehen && ziehen.w > 0.03 && ziehen.h > 0.03) zu = ziehen; start = null; ziehen = null; zeichnen(); });
      const drehen = (g) => { dreh = (dreh + g + 360) % 360; zu = null; zeichnen(); };
      const ebene = ebene2(el('div', { class: 'dialog breit' }, el('h2', { text: 'Foto bearbeiten' }),
        el('p', { class: 'leise', text: 'Drehen, dann mit der Maus einen Rahmen um die Rechnung ziehen. Beim Übernehmen wird das Foto neu gespeichert — ohne Ort, Kamera und andere versteckte Angaben.' }),
        el('div', { class: 'editor' }, cv),
        el('div', { class: 'zeile', style: 'margin-top:10px' },
          knopf('⟲ Links drehen', async () => drehen(-90)), knopf('⟳ Rechts drehen', async () => drehen(90)), knopf('Zuschnitt aufheben', async () => { zu = null; zeichnen(); }),
          el('span', { style: 'flex:1' }),
          knopf('Abbrechen', async () => { ebene.zu(); fertig(null); }),
          knopf('Übernehmen', async () => {
            const [w, h] = masse(); const f = Math.min(1, 3000 / Math.max(w, h));
            const voll = document.createElement('canvas'); voll.width = Math.round(w * f); voll.height = Math.round(h * f);
            malen(voll, voll.getContext('2d'), voll.width, voll.height);
            const r = zu || { x: 0, y: 0, w: 1, h: 1 };
            const aus = document.createElement('canvas'); aus.width = Math.max(1, Math.round(r.w * voll.width)); aus.height = Math.max(1, Math.round(r.h * voll.height));
            aus.getContext('2d').drawImage(voll, Math.round(r.x * voll.width), Math.round(r.y * voll.height), aus.width, aus.height, 0, 0, aus.width, aus.height);
            const blob = await new Promise((ok) => aus.toBlob(ok, 'image/jpeg', 0.9));
            ebene.zu();
            fertig({ name: String(b.name || 'Foto').replace(/\.[^.]+$/, '') + '.jpg', typ: 'image/jpeg', daten: await b64(blob), bearbeitet: true });
          }, 'haupt'))));
      ebene.beiZu = () => bild.close();
      zeichnen();
    });
  }

  /** Liste gewählter Belege: bearbeiten, QR lesen, zu einer PDF zusammenfassen. */
  function belegeAuswahl(anfang, beiQr) {
    const gewaehlt = anfang.slice();
    const liste = el('div', { class: 'dateien' });
    const zusammen = el('input', { type: 'checkbox', id: 'als-pdf' });
    const zusammenZeile = el('label', { class: 'zeile', style: 'gap:6px;margin:8px 0' }, zusammen, el('span', { text: 'Fotos zu einer PDF-Datei zusammenfassen' }));
    const istFoto = (d) => !!d.daten || /\.(jpe?g|png)$/i.test(d.name);
    const zeigen = () => {
      liste.replaceChildren(...gewaehlt.map((d, i) => el('div', { class: 'd' }, el('span', { text: d.name + (d.bearbeitet ? ' (bearbeitet)' : '') }),
        istFoto(d) ? knopf('Drehen/Zuschneiden', async () => { const neu = await bildEditor(d); if (neu) { gewaehlt[i] = neu; zeigen(); } }, 'klein') : null,
        beiQr ? knopf('QR lesen', async () => beiQr(await ruf('girocodeLesen', d.daten ? { daten: d.daten } : { pfad: d.pfad }), true), 'klein') : null,
        el('button', { class: 'knopf klein', type: 'button', text: '✕', 'aria-label': 'Entfernen', onclick: () => { gewaehlt.splice(i, 1); zeigen(); } }))));
      zusammenZeile.hidden = gewaehlt.filter(istFoto).length < 2;
    };
    zeigen();
    return {
      el: el('div', null, liste, zusammenZeile),
      hinzu(l) { const vorher = gewaehlt.length; gewaehlt.push(...l); zeigen(); return gewaehlt.slice(vorher); },
      werte() { return { dateien: gewaehlt.map((d) => (d.daten ? { name: d.name, daten: d.daten } : { pfad: d.pfad })), alsPdf: zusammen.checked && !zusammenZeile.hidden }; },
      anzahl: () => gewaehlt.length,
    };
  }
  const ausPfaden = (l) => l.map((p) => (typeof p === 'string' ? { pfad: p, name: p.split(/[\\/]/).pop() } : p));

  // ── Rechnung erfassen / bearbeiten ──────────────────────────────────
  function rechnungDialog(dateien, vorher) {
    const betrag = el('input', { inputmode: 'decimal', placeholder: '0,00', value: vorher ? String(vorher.betrag.toFixed(2)).replace('.', ',') : '' });
    const empf = el('input', { maxlength: 70, value: vorher ? vorher.empfaenger : '', placeholder: 'Firma oder Person' });
    const iban = el('input', { class: 'mono', maxlength: 42, value: vorher ? ibanLesbar(vorher.iban) : '', placeholder: 'DE.. .... .... .... .... ..', spellcheck: 'false' });
    const zweck = el('input', { maxlength: 140, value: vorher ? vorher.zweck : '', placeholder: 'z. B. Rechnung 4711 – Schwimmbretter' });
    const datum = el('input', { type: 'date', value: vorher ? vorher.datum : heute() });
    const faellig = el('input', { type: 'date', value: vorher && vorher.faellig ? vorher.faellig : '' });
    const plusTage = (n) => { const d = new Date((datum.value || heute()) + 'T12:00:00'); d.setDate(d.getDate() + n); faellig.value = d.toISOString().slice(0, 10); };
    const qrStand = el('div', { class: 'leise klein' });
    const beiQr = (r, laut) => {
      if (r.fehler) { if (laut) hinweis(r.fehler, true); qrStand.textContent = laut ? '' : ''; return; }
      if (r.betrag) betrag.value = r.betrag.toFixed(2).replace('.', ',');
      empf.value = r.empfaenger; iban.value = ibanLesbar(r.iban); if (r.zweck) zweck.value = r.zweck;
      qrStand.textContent = '✓ Aus dem QR-Code der Rechnung übernommen — bitte kurz vergleichen.'; qrStand.className = 'gutbox';
    };
    const belege = belegeAuswahl(ausPfaden(dateien), vorher ? null : beiQr);
    const automatisch = async (neu) => {
      if (!neu.length || empf.value.trim() || iban.value.trim()) return;
      qrStand.className = 'leise klein'; qrStand.textContent = 'Suche QR-Code auf der Rechnung …';
      for (const d of neu) { try { const r = await ruf('girocodeLesen', d.daten ? { daten: d.daten } : { pfad: d.pfad }); if (!r.fehler) { beiQr(r); return; } } catch (e) { /* weiter */ } }
      qrStand.textContent = '';
    };
    const d = el('div', { class: 'dialog' }, el('h2', { text: vorher ? 'Rechnung bearbeiten' : 'Rechnung erfassen' }),
      vorher ? null : el('div', null, el('h3', { style: 'margin-top:0', text: 'Foto oder PDF der Rechnung' }), belege.el,
        el('div', { class: 'zeile', style: 'margin:8px 0 6px' }, knopf('Datei wählen…', async () => { const neu = belege.hinzu(ausPfaden(await ruf('belegeWaehlen'))); automatisch(neu); }), el('span', { class: 'leise', text: 'oder hierher ziehen' })),
        qrStand),
      feld('Betrag (€)', betrag), feld('Empfänger', empf), feld('IBAN', iban), feld('Zweck', zweck), feld('Rechnungsdatum', datum),
      el('label', { class: 'feld' }, el('span', { text: 'Zahlungsziel (freiwillig)' }), el('div', { class: 'zeile' }, el('div', { style: 'flex:1;min-width:160px' }, faellig),
        knopf('+14 Tage', async () => plusTage(14), 'klein'), knopf('+30 Tage', async () => plusTage(30), 'klein'), knopf('keins', async () => { faellig.value = ''; }, 'klein'))),
      el('div', { class: 'zeile', style: 'justify-content:flex-end' }, knopf('Abbrechen', async () => schliessen()), knopf('Speichern', async () => {
        const felder = { betrag: betrag.value, empfaenger: empf.value, iban: iban.value, zweck: zweck.value, datum: datum.value, faellig: faellig.value };
        if (vorher) { await ruf('rechnungAendern', { id: vorher.id, felder }); hinweis('Gespeichert.'); detail(vorher.id); return; }
        const r = await ruf('rechnungAnlegen', { felder, ...belege.werte() });
        hinweis('Rechnung angelegt.'); await haupt({ art: 'offen' }); detail(r.id);
      }, 'haupt')));
    const s = ueberlagerung(d, 'dialog');
    s.dataset.rechnung = '1';
    s.addEventListener('belege', (e) => { automatisch(belege.hinzu(ausPfaden(e.detail))); });
    if (!vorher) automatisch(ausPfaden(dateien));
    betrag.focus();
  }
  function belegeHinzuDialog(id, anfang) {
    const belege = belegeAuswahl(ausPfaden(anfang || []));
    const d = el('div', { class: 'dialog' }, el('h2', { text: 'Belege hinzufügen' }), belege.el,
      el('div', { class: 'zeile', style: 'margin:8px 0 14px' }, knopf('Weitere wählen…', async () => belege.hinzu(ausPfaden(await ruf('belegeWaehlen')))), el('span', { class: 'leise', text: 'oder hierher ziehen' })),
      el('div', { class: 'zeile', style: 'justify-content:flex-end' }, knopf('Abbrechen', async () => detail(id)), knopf('Hinzufügen', async () => {
        if (!belege.anzahl()) throw new Error('Bitte zuerst eine Datei wählen.');
        await ruf('dateiHinzu', { id, ...belege.werte() }); hinweis('Beleg hinzugefügt.'); await haupt(); detail(id);
      }, 'haupt')));
    const s = ueberlagerung(d, 'dialog');
    s.dataset.rechnung = '1';
    s.addEventListener('belege', (e) => belege.hinzu(ausPfaden(e.detail)));
  }

  // ── Kontoauszug ─────────────────────────────────────────────────────
  async function kontoauszugDialog() {
    const r = await ruf('kontoauszugWaehlen');
    if (!r) return;
    const boxen = [];
    const ok = el('button', { class: 'knopf haupt', type: 'button' });
    const zaehlen = () => { const n = boxen.filter(([b]) => b.checked).length; ok.textContent = `${n} als bezahlt abheften`; ok.disabled = !n; };
    const zeilen = r.vorschlaege.map((v) => {
      const b = el('input', { type: 'checkbox', 'aria-label': v.empfaenger });
      b.checked = !!v.sicher; b.disabled = !!v.warnung; b.addEventListener('change', zaehlen); boxen.push([b, v]);
      return el('label', { class: 'abgleich' + (v.sicher ? ' sicher' : '') }, b,
        el('div', { style: 'flex:1' },
          el('div', null, el('b', { text: v.empfaenger }), ' · ', el('b', { text: eur(v.betrag) }), el('span', { class: 'leise', text: ' · ' + v.id })),
          el('div', { class: 'leise klein', text: `Buchung ${de(v.buchung.datum)}: ${v.buchung.name || '—'}` + (v.buchung.zweck ? ' — ' + v.buchung.zweck.slice(0, 120) : '') }),
          v.grund ? el('span', { class: 'marke gut', text: '✓ ' + v.grund }) : null,
          v.hinweis ? el('div', { class: 'warn klein', text: v.hinweis }) : null));
    });
    zaehlen();
    ok.addEventListener('click', beschaeftigt(ok, async () => {
      const ids = boxen.filter(([b]) => b.checked).map(([, v]) => v.id);
      const e = await ruf('kontoauszugUebernehmen', { ids });
      schliessen(); await haupt(); ergebnisZeigen(e, 'als bezahlt abgeheftet');
    }));
    ueberlagerung(el('div', { class: 'dialog breit' }, el('h2', { text: 'Kontoauszug abgleichen' }),
      el('p', { class: 'leise', text: `${r.datei}: ${r.zeilen} Buchungen, davon ${r.abbuchungen} Abbuchungen` + (r.zeitraum ? `, ${de(r.zeitraum.von)} bis ${de(r.zeitraum.bis)}` : '') + '. Der Kontoauszug wird nicht gespeichert.' }),
      zeilen.length ? el('p', { text: 'Diese offenen Vorgänge passen zu Abbuchungen. Sichere Treffer (Betrag + IBAN bzw. Vorgangsnummer) sind angehakt; Zahldatum wird das Buchungsdatum.' })
        : el('div', { class: 'leer', text: 'Keine offenen Vorgänge passen zu den Abbuchungen in diesem Auszug.' }),
      el('div', { class: 'abgleich-liste' }, zeilen),
      el('div', { class: 'zeile', style: 'justify-content:flex-end;margin-top:12px' }, knopf('Abbrechen', async () => schliessen()), zeilen.length ? ok : null)), 'dialog');
  }

  // ── Detail ──────────────────────────────────────────────────────────
  async function detail(id) {
    const v = await ruf('detail', { id });
    const neu = () => detail(id);
    const teile = [];
    let bezahltKnopf = null;
    const status = v.status === 'bezahlt' ? el('span', { class: 'marke gut', text: 'bezahlt ' + de(v.bezahlt_am) + ' · ' + v.nummer })
      : v.status === 'storniert' ? el('span', { class: 'marke warn', text: 'storniert' }) : el('span', { class: 'marke', text: 'offen' });
    const frist = v.ueberfaellig ? el('span', { class: 'marke rot', text: '⚠ überfällig seit ' + de(v.faellig) }) : (v.faellig && v.status === 'offen' ? el('span', { class: 'marke', text: 'Zahlungsziel ' + de(v.faellig) }) : null);
    teile.push(el('div', { class: 'kopfzeile' }, el('div', null, el('div', { class: 'leise', text: v.art_name + ' · ' + v.id }), el('h1', { text: v.empfaenger }), el('div', null, status, frist, el('span', { class: 'leise', text: v.titel }))),
      el('div', { class: 'summe', text: eur(v.betrag) })));

    for (const w of v.warnungen.filter((x) => !x.bestaetigt)) {
      const wie = el('input', { placeholder: 'Wie geprüft? z. B. „telefonisch mit Anna bestätigt“', maxlength: 200 });
      teile.push(el('div', { class: 'warn' }, el('b', { text: w.art === 'iban_ungueltig' ? 'IBAN ungültig' : 'Achtung: neue IBAN' }), el('div', { text: w.text }),
        w.art === 'iban_geaendert' ? el('div', { class: 'zeile', style: 'margin-top:8px' }, wie, knopf('Geprüft — freigeben', async () => { await ruf('bestaetigen', { id, art: w.art, wie: wie.value }); hinweis('Freigegeben.'); neu(); })) : null));
    }
    if (v.fehlt_seit) teile.push(el('div', { class: 'warn', text: 'Fehlt in der neuesten Export-Datei — vielleicht im internen Bereich schon bezahlt oder zurückgenommen. Vor dem Überweisen prüfen.' }));

    if (v.status === 'offen' && !v.warnung) {
      const q = await ruf('qr', { id });
      if (q.svg) {
        const kopier = (t, w) => el('button', { class: 'knopf klein', type: 'button', text: 'Kopieren', onclick: async () => { await ruf('kopieren', { text: w }); hinweis(t + ' kopiert.'); } });
        teile.push(el('div', { class: 'qr' }, svgKnoten(q.svg), el('div', { style: 'flex:1;min-width:220px' },
          el('h2', { text: 'Überweisen' }),
          el('p', { class: 'leise', text: 'Mit der Banking-App den QR-Code scannen (Girocode). Danach hier „Bezahlt“.' }),
          el('div', { class: 'raster' }, el('div', { text: 'Empfänger' }), el('div', null, v.empfaenger, ' ', kopier('Empfänger', v.empfaenger)),
            el('div', { text: 'IBAN' }), el('div', { class: 'mono' }, v.iban_lesbar, ' ', kopier('IBAN', v.iban)),
            el('div', { text: 'Betrag' }), el('div', null, el('b', { text: eur(v.betrag) }), ' ', kopier('Betrag', v.betrag.toFixed(2).replace('.', ','))),
            el('div', { text: 'Zweck' }), el('div', null, v.zweck, ' ', kopier('Zweck', v.zweck))),
          el('div', { class: 'zeile', style: 'margin-top:12px' }, bezahltKnopf = knopf('Bezahlt', async () => {
            const r = await frage('Als bezahlt abheften?', `${eur(v.betrag)} an ${v.empfaenger}. Danach lässt sich der Vorgang nur noch mit Begründung zurücknehmen.`, { okText: 'Bezahlt', datum: heute() });
            if (!r) return;
            await ruf('bezahlt', { id, datum: r.datum }); hinweis('Bezahlt und abgeheftet.'); await haupt(); detail(id);
          }, 'gut')))));
        bezahltKnopf.dataset.bezahlt = '1'; bezahltKnopf.title = 'Tastenkürzel: Strg+B';
      } else if (q.fehler) teile.push(el('div', { class: 'fehler', text: q.fehler }));
    }
    if (v.status !== 'offen' || v.warnung) teile.push(el('div', { class: 'karte' }, el('div', { class: 'raster' },
      el('div', { text: 'Empfänger' }), el('div', { text: v.empfaenger }), el('div', { text: 'IBAN' }), el('div', { class: 'mono', text: v.iban_lesbar }),
      el('div', { text: 'Betrag' }), el('div', { text: eur(v.betrag) }), el('div', { text: 'Zweck' }), el('div', { text: v.zweck }))));
    if (v.storno_grund) teile.push(el('div', { class: 'warn', text: 'Storniert: ' + v.storno_grund }));

    // Belege
    teile.push(el('h3', { text: 'Belege' }));
    teile.push(el('div', { class: 'dateien' }, v.dateien.length ? v.dateien.map((d) => el('div', { class: 'd' },
      el('span', { text: d.name }),
      knopf('Ansehen', async () => ansehen(id, d)), knopf('Speichern…', async () => { const r = await ruf('dateiSpeichern', { id, dateiId: d.id }); if (r) hinweis('Gespeichert.'); }),
      v.status === 'offen' ? knopf('Entfernen', async () => { if (!await frage('Beleg entfernen?', d.name, { okText: 'Entfernen', gefahr: true })) return; await ruf('dateiEntfernen', { id, dateiId: d.id }); neu(); }) : null))
      : el('span', { class: 'leise', text: 'Noch keine.' })));
    if (v.status !== 'storniert') teile.push(el('div', { class: 'zeile', style: 'margin-top:8px' }, knopf('Foto/PDF hinzufügen…', async () => {
      const g = await ruf('belegeWaehlen'); if (!g.length) return; belegeHinzuDialog(id, g);
    }), el('span', { class: 'leise', text: 'oder hierher ziehen' })));

    // Notiz
    const notiz = el('textarea', { rows: 3, maxlength: 2000, placeholder: 'z. B. „Rückfrage bei Anna wegen Fahrtkosten“ — nur hier sichtbar, nicht auf dem PDF-Blatt' });
    notiz.value = v.notiz || '';
    teile.push(el('h3', { text: 'Notiz' }), el('div', { class: 'karte notiz' }, notiz,
      el('div', { class: 'zeile', style: 'margin-top:8px' }, knopf('Notiz speichern', async () => { await ruf('notiz', { id, text: notiz.value }); hinweis('Notiz gespeichert.'); }))));

    // Positionen
    if (v.abrechnung) {
      const p = v.abrechnung.posten || {}, sm = v.abrechnung.summen || {};
      const tab = (kopf, zeilen) => el('table', { class: 't' }, el('thead', null, el('tr', null, kopf.map((k, i) => el('th', { class: i === kopf.length - 1 ? 'r' : '', text: k })))), el('tbody', null, zeilen.map((z) => el('tr', null, z.map((c, i) => el('td', { class: i === z.length - 1 ? 'r' : '', text: c }))))));
      teile.push(el('h3', { text: 'Positionen' }));
      const k = el('div', { class: 'karte' });
      if ((p.training || []).length) k.append(el('b', { text: `Training: ${String(sm.training_stunden).replace('.', ',')} Std. × ${eur(v.abrechnung.stundensatz)}` }), tab(['Datum', 'Mannschaft', 'Std.'], p.training.map((t) => [de(t.datum), t.mannschaft + (t.vorbereitung ? ' (+15 Min.)' : ''), String(t.stunden).replace('.', ',')])));
      if ((p.sonder || []).length) k.append(el('b', { text: 'Sonderstunden' }), tab(['Datum', 'Beschreibung', 'Std.'], p.sonder.map((t) => [de(t.datum), t.beschreibung, String(t.stunden).replace('.', ',')])));
      if ((p.wettkampf || []).length) k.append(el('b', { text: 'Wettkämpfe' }), tab(['Datum', 'Wettkampf', 'Betrag'], p.wettkampf.map((t) => [de(t.datum), `${t.name} (${t.abschnitte} Abschn.)`, eur(t.betrag)])));
      if ((p.km || []).length) k.append(el('b', { text: 'Fahrtkosten' }), tab(['Datum', 'Fahrt', 'Betrag'], p.km.map((t) => [de(t.datum), `${t.beschreibung} (${String(t.km).replace('.', ',')} km)`, eur(t.betrag)])));
      k.append(tab(['', 'Summe'], [['Training', eur(sm.training_betrag)], ['Vorbereitung', eur(sm.vorbereitung_betrag)], ['Sonderstunden', eur(sm.sonder_betrag)], ['Wettkämpfe', eur(sm.wettkampf_betrag)], ['Fahrtkosten', eur(sm.km_betrag)], ['Gesamt', eur(sm.gesamt)]].filter((z) => z[1] !== eur(0) || z[0] === 'Gesamt')));
      if (sm.gesamt_gerechnet !== undefined && Math.abs(sm.gesamt_gerechnet - sm.gesamt) > 0.004) k.append(el('div', { class: 'warn', text: `Aus den Zeilen ergäben sich ${eur(sm.gesamt_gerechnet)} — festgeschrieben sind ${eur(sm.gesamt)}.` }));
      k.append(el('div', { class: 'leise', text: `Eingereicht ${de(v.abrechnung.eingereicht_am)}, genehmigt ${de(v.abrechnung.genehmigt_am)}` + (v.abrechnung.kommentar ? ' · ' + v.abrechnung.kommentar : '') }));
      teile.push(k);
    }

    // Verlauf
    teile.push(el('h3', { text: 'Verlauf' }), el('div', { class: 'karte' }, el('table', { class: 't' }, el('tbody', null, v.verlauf.map((x) => el('tr', null, el('td', { class: 'leise', style: 'white-space:nowrap', text: zeit(x.am) }), el('td', { text: x.was })))))));

    // Aktionen
    const akt = [knopf('Blatt als PDF…', async () => { const r = await ruf('blattPdf', { id }); if (r) hinweis('Gespeichert.'); })];
    if (v.status === 'offen' && v.art === 'rechnung') akt.push(knopf('Bearbeiten', async () => rechnungDialog([], v)));
    if (v.status === 'offen') akt.push(knopf('Stornieren…', async () => {
      const r = await frage('Stornieren?', 'Der Vorgang bleibt mit Grund im Archiv sichtbar, wird aber nicht bezahlt.', { okText: 'Stornieren', mitGrund: true, platzhalter: 'z. B. doppelt eingereicht', gefahr: true });
      if (!r) return; await ruf('stornieren', { id, grund: r.grund }); hinweis('Storniert.'); await haupt(); detail(id);
    }));
    if (v.status === 'storniert') akt.push(knopf('Endgültig löschen…', async () => {
      if (!await loeschenFragen(`„${v.empfaenger}“ (${v.id}, ${eur(v.betrag)}) samt Belegen wird gelöscht.`)) return;
      await ruf('endgueltigLoeschen', { id }); schliessen(); hinweis('Gelöscht.');
      haupt({ art: (await ruf('stornierte')).length ? 'storniert' : 'offen' });
    }));
    if (v.status === 'bezahlt') akt.push(knopf('Zahlung zurücknehmen…', async () => {
      const r = await frage('Zahlung zurücknehmen?', 'Nur wenn die Überweisung nicht ausgeführt wurde oder zurückkam. Die alte Belegnummer bleibt im Verlauf.', { okText: 'Zurücknehmen', mitGrund: true, platzhalter: 'z. B. Überweisung kam zurück', gefahr: true });
      if (!r) return; await ruf('zuruecknehmen', { id, grund: r.grund }); hinweis('Zurückgenommen.'); await haupt(); detail(id);
    }));
    teile.push(el('div', { class: 'zeile', style: 'margin-top:16px' }, akt, el('span', { style: 'flex:1' }), knopf('Schließen', async () => schliessen())));
    const s = ueberlagerung(el('div', { class: 'schublade', 'data-detail': id }, teile));
    s.dataset.vorgang = id;
  }
  async function ansehen(id, d) {
    if (d.typ === 'application/pdf') { await ruf('pdfFenster', { id, dateiId: d.id }); return; }
    const r = await ruf('dateiAnsehen', { id, dateiId: d.id });
    const bytes = Uint8Array.from(atob(r.daten), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: r.typ }));
    let inhalt;
    if (r.typ.startsWith('image/') && r.typ !== 'image/heic') inhalt = el('img', { class: 'vorschau', src: url, alt: r.name });
    else inhalt = el('p', { text: 'Für dieses Format gibt es keine Vorschau. Bitte „Speichern…“ und mit dem Fotoprogramm öffnen.' });
    const box = el('div', { class: 'dialog', style: 'width:min(1000px,96%)', 'data-url': url }, el('div', { class: 'kopfzeile' }, el('b', { text: r.name }), knopf('Zurück', async () => detail(id))), inhalt);
    ueberlagerung(box, 'dialog');
  }

  start().catch((e) => hinweis(e.message, true));
})();
