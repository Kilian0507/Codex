'use strict';
/**
 * Druckseiten (HTML → PDF über das Fenster) und CSV.
 * Alles hier wird maskiert; die Seiten laden nichts nach.
 */
const { eur, ART_NAME, BEREICH_NAME } = require('./daten');
const qr = require('./qr');
const fs = require('fs');
const path = require('path');
/* Logo der Finanzabteilung auf jedem Blatt (eingebettet, lädt nichts nach) */
const LOGO = (() => { try { return 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', 'ui', 'logo.png')).toString('base64'); } catch (e) { return ''; } })();
const logoImg = (h) => (LOGO ? `<img src="${LOGO}" alt="" style="height:${h}mm;display:block">` : '');

const h = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const de = (d) => (d && /^\d{4}-\d\d-\d\d/.test(d) ? d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4) : '');
/** Zahl für die Druckseite: nur Ziffern, nie Text aus der Datei. */
const zahl = (x) => { const n = Number(x); return Number.isFinite(n) ? String(Math.round(n * 100) / 100).replace('.', ',') : '0'; };
const zeit = (iso) => { if (!iso) return ''; const d = new Date(iso); return d.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }); };

const STIL = `<style>
@page{size:A4;margin:16mm 14mm}
*{box-sizing:border-box}body{font:10.5pt/1.4 -apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#111;margin:0}
h1{font-size:16pt;margin:0 0 2mm}h2{font-size:12pt;margin:6mm 0 2mm}
.k{color:#555}.r{text-align:right}.mono{font-family:Menlo,Consolas,monospace}
table{width:100%;border-collapse:collapse;margin:2mm 0}th,td{padding:1.5mm 2mm;border-bottom:.3mm solid #ccc;vertical-align:top;text-align:left}
th{background:#f0f0f0;font-weight:600}tfoot td{font-weight:700;border-top:.5mm solid #000}
.box{border:.4mm solid #000;padding:3mm 4mm;margin:3mm 0}.stempel{display:inline-block;border:.6mm solid #0a7a2f;color:#0a7a2f;padding:1mm 3mm;font-weight:700;transform:rotate(-2deg)}
.warn{border:.4mm solid #b45309;background:#fff7ed;padding:2mm 3mm}
.kopf{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:.6mm solid #000;padding-bottom:2mm;margin-bottom:4mm}
.fuss{margin-top:8mm;font-size:8.5pt;color:#555}
</style>`;

function seite(titel, inhalt) {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>${h(titel)}</title>${STIL}</head><body>${inhalt}</body></html>`;
}

/** Ein Blatt je Vorgang: was, an wen, wann bezahlt, Positionen, Verlauf. */
function blatt(v, verein) { return seite(`${v.nummer || v.id} ${v.empfaenger}`, blattInhalt(v, verein)); }
/** Mehrere Blätter in einer PDF-Datei, jedes auf eigener Seite. */
function blaetter(liste, verein) {
  return seite(`${liste.length} Blätter`, liste.map((v) => blattInhalt(v, verein)).join('<div style="break-after:page"></div>'));
}
/** Fotos zu einer PDF-Datei: je Foto eine Seite, eingepasst. */
function fotoSeiten(bilder) {
  const typOk = (t) => t === 'image/jpeg' || t === 'image/png';
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>Belege</title>
<style>@page{size:A4;margin:8mm}html,body{margin:0}.s{height:280mm;display:flex;align-items:center;justify-content:center;break-after:page;overflow:hidden}.s:last-child{break-after:auto}img{max-width:194mm;max-height:280mm;object-fit:contain}</style></head><body>`
    + bilder.filter((b) => typOk(b.typ)).map((b) => `<div class="s"><img src="data:${b.typ};base64,${b.inhalt.toString('base64')}" alt=""></div>`).join('') + '</body></html>';
}
function blattInhalt(v, verein) {
  const a = v.abrechnung;
  let pos = '';
  if (a) {
    const p = a.posten || {}; const sm = a.summen || {};
    const zeile = (cells) => '<tr>' + cells.map((c, i) => `<td${i === cells.length - 1 ? ' class="r"' : ''}>${c}</td>`).join('') + '</tr>';
    if ((p.training || []).length) {
      pos += `<h2>Training (${h(String(sm.training_stunden).replace('.', ','))} Std. × ${h(eur(a.stundensatz))})</h2><table><thead><tr><th>Datum</th><th>Mannschaft</th><th class="r">Stunden</th></tr></thead><tbody>`
        + p.training.map((t) => zeile([de(t.datum), h(t.mannschaft) + (t.vorbereitung ? ' <span class="k">(+15 Min. Vorb.)</span>' : ''), h(String(t.stunden).replace('.', ','))])).join('') + '</tbody></table>';
    }
    if ((p.sonder || []).length) pos += '<h2>Sonderstunden</h2><table><thead><tr><th>Datum</th><th>Beschreibung</th><th class="r">Stunden</th></tr></thead><tbody>' + p.sonder.map((t) => zeile([de(t.datum), h(t.beschreibung), h(String(t.stunden).replace('.', ','))])).join('') + '</tbody></table>';
    if ((p.wettkampf || []).length) pos += '<h2>Wettkämpfe</h2><table><thead><tr><th>Datum</th><th>Wettkampf</th><th class="r">Betrag</th></tr></thead><tbody>' + p.wettkampf.map((t) => zeile([de(t.datum), h(t.name) + ` <span class="k">(${zahl(t.abschnitte)} Abschn.)</span>`, eur(t.betrag)])).join('') + '</tbody></table>';
    if ((p.km || []).length) pos += '<h2>Fahrtkosten</h2><table><thead><tr><th>Datum</th><th>Fahrt</th><th class="r">Betrag</th></tr></thead><tbody>' + p.km.map((t) => zeile([de(t.datum), h(t.beschreibung) + ` <span class="k">(${zahl(t.km)} km${Number(t.tage) > 1 ? ' × ' + zahl(t.tage) : ''})</span>`, eur(t.betrag)])).join('') + '</tbody></table>';
    const s = [['Training', sm.training_betrag], ['Vorbereitung', sm.vorbereitung_betrag], ['Sonderstunden', sm.sonder_betrag], ['Wettkämpfe', sm.wettkampf_betrag], ['Fahrtkosten', sm.km_betrag]].filter((x) => Number(x[1]) > 0);
    pos += '<h2>Summe</h2><table><tbody>' + s.map((x) => `<tr><td>${x[0]}</td><td class="r">${eur(x[1])}</td></tr>`).join('') + `</tbody><tfoot><tr><td>Gesamt</td><td class="r">${eur(v.betrag)}</td></tr></tfoot></table>`;
    if (sm.gesamt_gerechnet !== undefined && Math.abs(Number(sm.gesamt_gerechnet) - Number(sm.gesamt)) > 0.004) pos += `<p class="warn">Hinweis: Aus den Zeilen ergäben sich ${eur(sm.gesamt_gerechnet)}; festgeschrieben und gezahlt sind ${eur(sm.gesamt)}.</p>`;
    pos += `<p class="k">Eingereicht ${de(a.eingereicht_am)} · genehmigt ${de(a.genehmigt_am)}${a.kommentar ? ' · Kommentar: ' + h(a.kommentar) : ''}</p>`;
  }
  const status = v.status === 'bezahlt' ? `<span class="stempel">BEZAHLT ${de(v.bezahlt_am)}</span>` : v.status === 'storniert' ? '<span class="stempel" style="color:#b91c1c;border-color:#b91c1c">STORNIERT</span>' : '<span class="k">offen</span>';
  const titel = (ART_NAME[v.art] || '') + (a ? (a.art === 'sonder' ? ` ${a.jahr}` : ` ${BEREICH_NAME[a.bereich] || ''} ${a.quartal}/${a.jahr}`) : '');
  return `
<div class="kopf"><div style="display:flex;gap:5mm;align-items:center">${logoImg(16)}<div><h1>${h(titel)}</h1><div class="k">${h(verein || '')} · Vorgang ${h(v.id)}${v.nummer ? ' · Belegnummer <b>' + h(v.nummer) + '</b>' : ''}</div></div></div><div>${status}</div></div>
<div class="box"><table><tbody>
<tr><td class="k">Empfänger</td><td><b>${h(v.empfaenger)}</b></td></tr>
<tr><td class="k">IBAN</td><td class="mono">${h(qr.ibanLesbar(v.iban))}${v.bic ? ' · BIC ' + h(v.bic) : ''}</td></tr>
<tr><td class="k">Betrag</td><td><b>${eur(v.betrag)}</b></td></tr>
<tr><td class="k">Verwendungszweck</td><td>${h(v.zweck)}</td></tr>
<tr><td class="k">Datum</td><td>${de(v.datum)}</td></tr>
${v.faellig ? `<tr><td class="k">Zahlungsziel</td><td>${de(v.faellig)}</td></tr>` : ''}
${v.dateien && v.dateien.length ? `<tr><td class="k">Belege</td><td>${v.dateien.map((d) => h(d.name)).join('<br>')}</td></tr>` : ''}
</tbody></table></div>
${pos}
<h2>Verlauf</h2><table><tbody>${(v.verlauf || []).map((x) => `<tr><td style="width:38mm" class="k">${h(zeit(x.am))}</td><td>${h(x.was)}</td></tr>`).join('')}</tbody></table>
<p class="fuss">Erstellt mit der LSV07 Kassen-App am ${h(zeit(new Date().toISOString()))}.</p>`;
}

function jahresliste(jahr, liste, verein) {
  const summe = liste.reduce((s, v) => s + v.betrag, 0);
  const nachArt = {};
  for (const v of liste) nachArt[v.art] = (nachArt[v.art] || 0) + v.betrag;
  return seite(`Kassenbuch ${jahr}`, `
<div class="kopf"><div style="display:flex;gap:5mm;align-items:center">${logoImg(16)}<div><h1>Auszahlungen ${h(jahr)}</h1><div class="k">${h(verein || '')}</div></div></div><div class="r"><b>${eur(summe)}</b><br><span class="k">${liste.length} Zahlungen</span></div></div>
<table><tbody>${Object.entries(nachArt).map(([k, s]) => `<tr><td>${h(ART_NAME[k] || k)}</td><td class="r">${eur(s)}</td></tr>`).join('')}</tbody></table>
<table><thead><tr><th>Beleg-Nr.</th><th>Bezahlt</th><th>Art</th><th>Empfänger</th><th>Zweck</th><th class="r">Betrag</th></tr></thead><tbody>
${liste.map((v) => `<tr><td class="mono">${h(v.nummer)}</td><td>${de(v.bezahlt_am)}</td><td>${h(ART_NAME[v.art])}</td><td>${h(v.empfaenger)}</td><td>${h(v.zweck)}</td><td class="r">${eur(v.betrag)}</td></tr>`).join('')}
</tbody><tfoot><tr><td colspan="5">Summe</td><td class="r">${eur(summe)}</td></tr></tfoot></table>
<p class="fuss">Erstellt mit der LSV07 Kassen-App am ${h(zeit(new Date().toISOString()))}. Je Zahlung liegt ein eigenes Blatt mit Belegen bei.</p>`);
}

function notfallblatt(code, appFp, vereinFp) {
  return seite('Notfallcode Kassen-App', `
${logoImg(20)}<h1 style="margin-top:4mm">Notfallcode der LSV07 Kassen-App</h1>
<p>Mit diesem Code lässt sich die Kassen-App öffnen, wenn das Passwort vergessen ist, und eine Sicherung auf einem neuen Computer wiederherstellen.</p>
<div class="box" style="font:20pt/1.6 Menlo,Consolas,monospace;text-align:center;letter-spacing:1mm">${h(code)}</div>
<p><b>Sicher aufbewahren</b> (z. B. im Vereinstresor oder bei der Vorstandsunterlagen-Mappe). Nicht fotografieren, nicht per E-Mail verschicken.
Wer Code <i>und</i> Sicherungsdatei hat, kann die Kassendaten lesen.</p>
<table><tbody><tr><td class="k">Erstellt</td><td>${h(zeit(new Date().toISOString()))}</td></tr>
<tr><td class="k">App-Schlüssel (Fingerabdruck)</td><td class="mono">${h(appFp)}</td></tr>
<tr><td class="k">Prüfschlüssel des Vereins</td><td class="mono">${h(vereinFp)}</td></tr></tbody></table>`);
}

function csv(zeilen) {
  const zelle = (x) => { let s = String(x == null ? '' : x); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '\ufeff' + zeilen.map((z) => z.map(zelle).join(';')).join('\r\n') + '\r\n';
}
function jahresCsv(liste) {
  return csv([['Belegnummer', 'Bezahlt am', 'Art', 'Vorgang', 'Empfänger', 'IBAN', 'Verwendungszweck', 'Betrag', 'Belege'],
    ...liste.map((v) => [v.nummer, de(v.bezahlt_am), ART_NAME[v.art], v.id, v.empfaenger, v.iban, v.zweck, v.betrag.toFixed(2).replace('.', ','), (v.dateien || []).length])]);
}
function protokollCsv(eintraege) { return csv([['Zeit', 'Vorgang', 'Was'], ...eintraege.map((e) => [zeit(e.am), e.ref, e.was])]); }

module.exports = { blatt, blaetter, fotoSeiten, jahresliste, notfallblatt, jahresCsv, protokollCsv, h, de };
