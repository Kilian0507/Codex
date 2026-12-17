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

  // ── Aktivität (für die automatische Sperre) ─────────────────────────
  let zuletzt = 0;
  for (const ev of ['mousemove', 'keydown', 'mousedown', 'wheel']) document.addEventListener(ev, () => { const j = Date.now(); if (j - zuletzt > 20000) { zuletzt = j; K.aktiv(); } }, { passive: true });

  // ── Start ───────────────────────────────────────────────────────────
  async function start(meldung) {
    schliessen();
    const s = await ruf('status');
    if (!s.existiert) return willkommen();
    if (!s.offen) return sperre(meldung);
    return haupt();
  }

  // ── Einrichtung ─────────────────────────────────────────────────────
  function schritte(n, von) { return el('div', { class: 'schritte' }, Array.from({ length: von }, (x, i) => el('i', { class: i < n ? 'an' : '' }))); }
  function willkommen() {
    setze(el('div', { class: 'mitte' }, el('div', { class: 'karte' }, logo(),
      el('h1', { text: 'Willkommen' }),
      el('p', { text: 'Die Kassen-App bekommt die genehmigten Abrechnungen als verschlüsselte Datei aus dem internen Bereich. Hier wird bezahlt (QR-Code), abgeheftet und nach Jahren archiviert. Die App hat keine Verbindung ins Internet; alles bleibt verschlüsselt auf diesem Computer.' }),
      el('div', { class: 'zeile' }, knopf('Neu einrichten', async () => einrichtenPasswort(), 'haupt'),
        knopf('Sicherung wiederherstellen', async () => { const r = await ruf('sicherungEinspielen'); if (r) { hinweis('Sicherung übernommen. Jetzt mit Passwort oder Notfallcode öffnen.'); start(); } })))));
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
      el('div', { class: 'zeile' }, knopf('Zurück', async () => willkommen()), weiter))));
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
    const texte = { zeit: 'Nach längerer Pause gesperrt.', bildschirm: 'Gesperrt, weil der Bildschirm gesperrt wurde.', ruhezustand: 'Gesperrt (Ruhezustand).' };
    setze(el('div', { class: 'mitte' }, el('div', { class: 'karte' }, logo(),
      meldung && texte[meldung] ? el('div', { class: 'warn', text: texte[meldung] }) : null,
      sich && !sich.ok ? el('div', { class: 'fehler', text: 'Die automatische Sicherung ist fehlgeschlagen: ' + (sich.fehler || '') + ' Nach dem Öffnen unter Einstellungen prüfen.' }) : null,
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
  let ansicht = { art: 'offen' };
  async function haupt(neu) {
    if (neu) ansicht = neu;
    const u = await ruf('uebersicht');
    const nb = (text, an, fn, zahl) => el('button', { class: an ? 'an' : '', onclick: fn, type: 'button' }, el('span', { text }), zahl != null ? el('span', { class: 'zahl', text: String(zahl) }) : null);
    const nav = el('nav', null, logo(true),
      nb('Offen', ansicht.art === 'offen', () => haupt({ art: 'offen' }), u.offen.length),
      el('div', { class: 'grp', text: 'Archiv' }),
      u.jahre.length ? u.jahre.map((j) => nb(String(j.jahr), ansicht.art === 'jahr' && ansicht.jahr === j.jahr, () => haupt({ art: 'jahr', jahr: j.jahr }), j.anzahl)) : el('div', { class: 'leise', style: 'padding:4px 10px', text: 'noch leer' }),
      el('div', { class: 'grp', text: 'Mehr' }),
      u.storniert ? nb('Storniert', ansicht.art === 'storniert', () => haupt({ art: 'storniert' }), u.storniert) : null,
      nb('Protokoll', ansicht.art === 'protokoll', () => haupt({ art: 'protokoll' })),
      nb('Einstellungen', ansicht.art === 'einst', () => haupt({ art: 'einst' })),
      el('div', { class: 'unten' }, nb('Sperren', false, async () => { await ruf('sperren'); })));
    const main = el('main');
    const st = await ruf('status');
    if (!st.sicherung_ordner) main.append(el('div', { class: 'warn', style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' },
      el('span', { style: 'flex:1', text: 'Für die automatische Sicherung ist noch kein Speicherort festgelegt. Bis dahin wird beim Sperren und Beenden nicht gesichert.' }),
      knopf('Speicherort wählen…', async () => { const x = await ruf('sicherungOrdnerWaehlen'); if (x) { hinweis(x.sicherung.ok ? 'Gesichert nach ' + x.ordner : x.sicherung.fehler, !x.sicherung.ok); haupt(); } }, 'haupt')));
    setze(el('div', { class: 'rahmen' }, nav, main), el('div', { class: 'ziehen', text: 'Hier loslassen: Export-Datei einlesen oder Rechnung erfassen' }));
    if (ansicht.art === 'offen') offenAnsicht(main, u);
    else if (ansicht.art === 'jahr') await jahrAnsicht(main, ansicht.jahr);
    else if (ansicht.art === 'protokoll') await protokollAnsicht(main);
    else if (ansicht.art === 'storniert') await stornoAnsicht(main);
    else await einstAnsicht(main);
  }
  function aktionen() {
    return el('div', { class: 'zeile' },
      knopf('Export-Datei öffnen', async () => importZeigen(await ruf('importDialog'))),
      knopf('Rechnung erfassen', async () => rechnungDialog([]), 'haupt'));
  }
  function eintrag(v, klick) {
    const marken = [];
    marken.push(el('span', { class: 'marke', text: v.art_name }));
    if (v.warnung) marken.push(el('span', { class: 'marke warn', text: v.warnung.art === 'iban_ungueltig' ? 'IBAN ungültig' : 'IBAN geändert — prüfen' }));
    if (v.fehlt_seit) marken.push(el('span', { class: 'marke warn', text: 'fehlt im neuesten Export' }));
    if (v.dateien) marken.push(el('span', { class: 'marke', text: v.dateien + ' Beleg' + (v.dateien > 1 ? 'e' : '') }));
    return el('div', { class: 'eintrag', role: 'button', tabindex: 0, 'data-id': v.id, onclick: klick, onkeydown: (e) => { if (e.key === 'Enter') klick(); } },
      el('div', null, el('b', { text: v.empfaenger }), ' ', el('span', { class: 'leise', text: '· ' + v.titel })),
      el('div', { class: 'betrag', text: eur(v.betrag) }),
      el('div', null, marken, el('span', { class: 'leise', text: v.nummer ? v.nummer + ' · bezahlt ' + de(v.bezahlt_am) : de(v.datum) })),
      el('div', { class: 'leise r', text: v.id }));
  }
  function offenAnsicht(main, u) {
    main.append(el('div', { class: 'kopfzeile' },
      el('div', null, el('h1', { text: 'Offen' }), el('div', { class: 'leise' }, u.offen.length ? `${u.offen.length} zu bezahlen, zusammen ` : 'Nichts zu bezahlen.', u.offen.length ? el('b', { text: eur(u.offen_summe) }) : null)),
      aktionen()));
    if (u.letzter_import) main.append(el('p', { class: 'leise', text: `Letzte Export-Datei: erstellt ${zeit(u.letzter_import.erstellt)}, eingelesen ${zeit(u.letzter_import.am)}.` }));
    if (!u.offen.length) main.append(el('div', { class: 'leer' }, 'Export-Datei aus dem internen Bereich hier hineinziehen (oder per Doppelklick öffnen) — oder eine Rechnung erfassen.'));
    else main.append(el('div', { class: 'liste' }, u.offen.map((v) => eintrag(v, () => detail(v.id)))));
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
    main.append(el('div', { class: 'liste' }, l.map((v) => eintrag(v, () => detail(v.id)))));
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
        const zeile = (k, v) => el('div', null, el('span', { class: 'leise', text: k + ': ' }), v);
        return el('div', { class: 'karte', style: 'margin-top:14px', id: 'sicherung-karte' }, el('h2', { text: 'Automatische Sicherung' }),
          el('p', { text: 'Vor jedem Sperren und vor dem Beenden legt die App die neueste Sicherung in diesen Ordner; die ältere wird ersetzt. Die Datei ist verschlüsselt (öffnen nur mit Passwort oder Notfallcode). Auf einem neuen Computer: App installieren → „Sicherung wiederherstellen“.' }),
          zeile('Ordner', el('span', { class: 'mono', text: sx.ordner || '— noch keiner —' })),
          zeile('Letzte Sicherung', el('span', { text: sx.datei ? zeit(sx.datei.am) + ' (' + Math.max(1, Math.round(sx.datei.groesse / 1024)) + ' KB)' : '— noch keine —' })),
          sx.letzte && !sx.letzte.ok ? el('div', { class: 'fehler', text: 'Letzter Versuch fehlgeschlagen: ' + sx.letzte.fehler }) : null,
          el('div', { class: 'zeile', style: 'margin-top:10px' },
            knopf(sx.ordner ? 'Ordner ändern…' : 'Ordner wählen…', async () => { const x = await ruf('sicherungOrdnerWaehlen'); if (x) { hinweis(x.sicherung.ok ? 'Gesichert.' : x.sicherung.fehler, !x.sicherung.ok); haupt({ art: 'einst' }); } }, sx.ordner ? '' : 'haupt'),
            sx.ordner ? knopf('Jetzt sichern', async () => { await ruf('sicherungJetzt'); hinweis('Gesichert.'); haupt({ art: 'einst' }); }, 'haupt') : null,
            sx.datei ? knopf('Im Ordner zeigen', async () => ruf('ordnerZeigen', { pfad: sx.datei.pfad })) : null,
            knopf('Zusätzliche Sicherung woanders…', async () => { const r = await ruf('sicherung'); if (r) { hinweis('Sicherung gespeichert.'); await ruf('ordnerZeigen', { pfad: r.pfad }); } })));
      })(),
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
  K.auf('menue', async (was) => { if (was === 'oeffnen') { try { importZeigen(await ruf('importDialog')); } catch (e) { hinweis(e.message, true); } } });

  // ── Ziehen & Ablegen ────────────────────────────────────────────────
  let ziehZaehler = 0;
  document.addEventListener('dragenter', (e) => { e.preventDefault(); ziehZaehler++; if (document.querySelector('.rahmen')) document.body.classList.add('zieht'); });
  document.addEventListener('dragleave', () => { if (--ziehZaehler <= 0) { ziehZaehler = 0; document.body.classList.remove('zieht'); } });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', async (e) => {
    e.preventDefault(); ziehZaehler = 0; document.body.classList.remove('zieht');
    if (!document.querySelector('.rahmen')) return;
    const pfade = Array.from(e.dataTransfer.files || []).map((f) => K.pfad(f)).filter(Boolean);
    const exp = pfade.filter((p) => /\.lsv07kasse$/i.test(p)), belege = pfade.filter((p) => !/\.lsv07kasse$/i.test(p));
    try {
      if (exp.length) importZeigen(await ruf('importPfade', { pfade: exp }));
      if (belege.length) {
        if (offeneUeberlagerung && offeneUeberlagerung.dataset.rechnung) offeneUeberlagerung.dispatchEvent(new CustomEvent('belege', { detail: belege }));
        else if (offeneUeberlagerung && offeneUeberlagerung.dataset.vorgang) { await ruf('dateiHinzu', { id: offeneUeberlagerung.dataset.vorgang, pfade: belege }); hinweis('Beleg hinzugefügt.'); detail(offeneUeberlagerung.dataset.vorgang); }
        else rechnungDialog(belege.map((p) => ({ pfad: p, name: p.split(/[\\/]/).pop() })));
      }
    } catch (x) { hinweis(x.message, true); }
  });

  // ── Rechnung erfassen / bearbeiten ──────────────────────────────────
  function rechnungDialog(dateien, vorher) {
    const betrag = el('input', { inputmode: 'decimal', placeholder: '0,00', value: vorher ? String(vorher.betrag.toFixed(2)).replace('.', ',') : '' });
    const empf = el('input', { maxlength: 70, value: vorher ? vorher.empfaenger : '', placeholder: 'Firma oder Person' });
    const iban = el('input', { class: 'mono', maxlength: 42, value: vorher ? ibanLesbar(vorher.iban) : '', placeholder: 'DE.. .... .... .... .... ..', spellcheck: 'false' });
    const zweck = el('input', { maxlength: 140, value: vorher ? vorher.zweck : '', placeholder: 'z. B. Rechnung 4711 – Schwimmbretter' });
    const datum = el('input', { type: 'date', value: vorher ? vorher.datum : heute() });
    const liste = el('div', { class: 'dateien' });
    const gewaehlt = dateien.slice();
    const zeigen = () => liste.replaceChildren(...gewaehlt.map((d, i) => el('div', { class: 'd' }, d.name, el('button', { class: 'knopf klein', type: 'button', text: '✕', 'aria-label': 'Entfernen', onclick: () => { gewaehlt.splice(i, 1); zeigen(); } }))));
    zeigen();
    const d = el('div', { class: 'dialog' }, el('h2', { text: vorher ? 'Rechnung bearbeiten' : 'Rechnung erfassen' }),
      feld('Betrag (€)', betrag), feld('Empfänger', empf), feld('IBAN', iban), feld('Zweck', zweck), feld('Rechnungsdatum', datum),
      vorher ? null : el('div', null, el('h3', { text: 'Foto oder PDF der Rechnung' }), liste,
        el('div', { class: 'zeile', style: 'margin:8px 0 14px' }, knopf('Datei wählen…', async () => { gewaehlt.push(...await ruf('belegeWaehlen')); zeigen(); }), el('span', { class: 'leise', text: 'oder hierher ziehen' }))),
      el('div', { class: 'zeile', style: 'justify-content:flex-end' }, knopf('Abbrechen', async () => schliessen()), knopf('Speichern', async () => {
        const felder = { betrag: betrag.value, empfaenger: empf.value, iban: iban.value, zweck: zweck.value, datum: datum.value };
        if (vorher) { await ruf('rechnungAendern', { id: vorher.id, felder }); hinweis('Gespeichert.'); detail(vorher.id); return; }
        const r = await ruf('rechnungAnlegen', { felder, pfade: gewaehlt.map((x) => x.pfad) });
        hinweis('Rechnung angelegt.'); await haupt({ art: 'offen' }); detail(r.id);
      }, 'haupt')));
    const s = ueberlagerung(d, 'dialog');
    s.dataset.rechnung = '1';
    s.addEventListener('belege', (e) => { gewaehlt.push(...e.detail.map((p) => ({ pfad: p, name: p.split(/[\\/]/).pop() }))); zeigen(); });
    betrag.focus();
  }

  // ── Detail ──────────────────────────────────────────────────────────
  async function detail(id) {
    const v = await ruf('detail', { id });
    const neu = () => detail(id);
    const teile = [];
    const status = v.status === 'bezahlt' ? el('span', { class: 'marke gut', text: 'bezahlt ' + de(v.bezahlt_am) + ' · ' + v.nummer })
      : v.status === 'storniert' ? el('span', { class: 'marke warn', text: 'storniert' }) : el('span', { class: 'marke', text: 'offen' });
    teile.push(el('div', { class: 'kopfzeile' }, el('div', null, el('div', { class: 'leise', text: v.art_name + ' · ' + v.id }), el('h1', { text: v.empfaenger }), el('div', null, status, el('span', { class: 'leise', text: v.titel }))),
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
          el('div', { class: 'zeile', style: 'margin-top:12px' }, knopf('Bezahlt', async () => {
            const r = await frage('Als bezahlt abheften?', `${eur(v.betrag)} an ${v.empfaenger}. Danach lässt sich der Vorgang nur noch mit Begründung zurücknehmen.`, { okText: 'Bezahlt', datum: heute() });
            if (!r) return;
            await ruf('bezahlt', { id, datum: r.datum }); hinweis('Bezahlt und abgeheftet.'); await haupt(); detail(id);
          }, 'gut')))));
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
      const g = await ruf('belegeWaehlen'); if (!g.length) return; await ruf('dateiHinzu', { id, pfade: g.map((x) => x.pfad) }); hinweis('Beleg hinzugefügt.'); neu();
    }), el('span', { class: 'leise', text: 'oder hierher ziehen' })));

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
