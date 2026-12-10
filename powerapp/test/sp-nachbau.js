// Nachbau der SharePoint-Online-REST-Schnittstelle — nur der Teil, den das
// Einrichtungs-Skript nutzt, aber so streng wie SharePoint: unbekannte
// Spalten, fehlende Pflichtfelder, falsche Wahlwerte, kaputte Verweise und
// fehlender Digest werden abgelehnt.
//   node sp-nachbau.js [port]      Zustand: GET /_mock/state, Reset: POST /_mock/reset
'use strict';
const http = require('http');
const PORT = +(process.argv[2] || 8097);
const WEB = process.argv[3] || '/sites/intern';
const DIGEST = 'digest-123';
let S;
function reset() {
  S = {
    gruppen: [{ Id: 3, Title: 'LSV07 Intern Besitzer', Besitzer: true }], naechsteGruppe: 10,
    nutzer: { 'i:0#.f|membership|admin@verein.test': { Id: 1, Title: 'Admin', Email: 'admin@verein.test' },
              'i:0#.f|membership|teresa@verein.test': { Id: 21, Title: 'Teresa Alpha', Email: 'teresa@verein.test' },
              'i:0#.f|membership|bodo@verein.test': { Id: 22, Title: 'Bodo Beta', Email: 'bodo@verein.test' },
              'i:0#.f|membership|fiona@verein.test': { Id: 23, Title: 'Fiona Fitt', Email: 'fiona@verein.test' } },
    listen: {}, dateien: {}, ordner: new Set([WEB + '/SiteAssets']), drossel: 0, anfragen: 0, batches: 0,
  };
}
reset();
const ROLLEN = { 2: 1073741826, 3: 1073741827, 5: 1073741829, 6: 1073741830 };
const guid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });

function fehler(status, msg) { const e = new Error(msg); e.status = status; return e; }
function listeVonUrl(u) {
  for (const l of Object.values(S.listen)) if (l.url.toLowerCase() === decodeURIComponent(u).toLowerCase()) return l;
  return null;
}
function attr(xml, n) { const m = new RegExp(`\\b${n}="([^"]*)"`).exec(xml); return m ? m[1] : null; }
function feldAusXml(xml) {
  const typ = attr(xml, 'Type'), name = attr(xml, 'Name');
  if (!typ || !name) throw fehler(400, 'SchemaXml ohne Type/Name');
  const f = { InternalName: name, Title: attr(xml, 'DisplayName'), TypeAsString: typ, Required: attr(xml, 'Required') === 'TRUE', Indexed: false };
  if (typ === 'Choice' || typ === 'MultiChoice') { f.Choices = [...xml.matchAll(/<CHOICE>([^<]*)<\/CHOICE>/g)].map(m => m[1].replace(/&amp;/g, '&')); if (!f.Choices.length) throw fehler(400, 'Choice ohne Werte'); }
  if (typ === 'Lookup' || typ === 'LookupMulti') { const lid = (attr(xml, 'List') || '').replace(/[{}]/g, ''); f.LookupList = lid; if (!Object.values(S.listen).some(l => l.Id === lid)) throw fehler(400, 'Lookup auf unbekannte Liste ' + lid); }
  if (typ === 'DateTime') f.Format = attr(xml, 'Format');
  if (!['Text', 'Note', 'Number', 'Currency', 'Boolean', 'DateTime', 'Choice', 'MultiChoice', 'Lookup', 'LookupMulti', 'User', 'URL', 'Thumbnail'].includes(typ)) throw fehler(400, 'Feldtyp ' + typ);
  return f;
}
function neueListe(titel, vorlage) {
  const name = titel.replace(/[^A-Za-z0-9]/g, '');
  const url = WEB + (vorlage === 101 ? '/' : '/Lists/') + name;
  if (listeVonUrl(url)) throw fehler(500, 'Liste existiert schon');
  const l = { Id: guid(), Title: titel, url, BaseTemplate: vorlage, felder: { Title: { InternalName: 'Title', TypeAsString: 'Text', Required: vorlage !== 101 }, AltID_: null }, items: [], naechste: 1, vererbt: true, rollen: [], ReadSecurity: 1, WriteSecurity: 1, EnableAttachments: true };
  delete l.felder.AltID_;
  S.listen[l.Id] = l;
  return l;
}
function datum(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z?$/.test(v); }
function itemSetzen(l, it, body, neu, ich) {
  for (const [k, v] of Object.entries(body)) {
    let name = k, istId = false;
    if (k.endsWith('Id') && !l.felder[k] && l.felder[k.slice(0, -2)]) { name = k.slice(0, -2); istId = true; }
    const f = l.felder[name];
    if (!f) throw fehler(400, `The property '${k}' does not exist on type 'SP.Data.${l.Title}ListItem'.`);
    const t = f.TypeAsString;
    if (t === 'Lookup' || t === 'LookupMulti') {
      if (!istId) throw fehler(400, `Lookup ${name} nur als ${name}Id`);
      const ziel = S.listen[f.LookupList]; const ids = t === 'LookupMulti' ? v : [v];
      if (t === 'LookupMulti' && !Array.isArray(v)) throw fehler(400, `${k} muss eine Liste sein`);
      for (const id of ids) if (!ziel.items.some(x => x.Id === id)) throw fehler(400, `${k}: Eintrag ${id} gibt es nicht in ${ziel.Title}`);
    } else if (t === 'User') {
      if (!istId) throw fehler(400, `Person ${name} nur als ${name}Id`);
      if (!Object.values(S.nutzer).some(u => u.Id === v)) throw fehler(400, `${k}: Nutzer ${v} unbekannt`);
    } else if (istId) throw fehler(400, `The property '${k}' does not exist`);
    else if (t === 'Number' || t === 'Currency') { if (typeof v !== 'number') throw fehler(400, `${k}: Zahl erwartet`); }
    else if (t === 'Boolean') { if (typeof v !== 'boolean') throw fehler(400, `${k}: ja/nein erwartet`); }
    else if (t === 'DateTime') { if (!datum(v)) throw fehler(400, `${k}: Datum im ISO-Format erwartet, war ${v}`); }
    else if (t === 'Choice') { if (!f.Choices.includes(v)) throw fehler(400, `${k}: Wert ${v} nicht erlaubt`); }
    else if (t === 'MultiChoice') { if (!Array.isArray(v) || v.some(x => !f.Choices.includes(x))) throw fehler(400, `${k}: Werte ${v} nicht erlaubt`); }
    else if (t === 'URL') { if (!v || typeof v.Url !== 'string') throw fehler(400, `${k}: {Url, Description} erwartet`); }
    else if (t === 'Text') { if (typeof v !== 'string' || v.length > 255) throw fehler(400, `${k}: Text bis 255 Zeichen`); }
    else if (t === 'Note' || t === 'Thumbnail') { if (typeof v !== 'string') throw fehler(400, `${k}: Text erwartet`); }
    it[istId ? name + 'Id' : name] = v;   // SharePoint liefert Verweise als <Name>Id
  }
  if (neu) for (const f of Object.values(l.felder)) { const k = ['Lookup', 'LookupMulti', 'User'].includes(f.TypeAsString) ? f.InternalName + 'Id' : f.InternalName; if (f.Required && (it[k] === undefined || it[k] === '' || it[k] === null)) throw fehler(400, `Pflichtfeld ${f.InternalName} fehlt in ${l.Title}`); }
}
function itemOut(it, sel) {
  const o = { Id: it.Id };
  for (const s of sel || Object.keys(it)) if (s !== 'Id') o[s] = it[s] === undefined ? null : it[s];
  return o;
}

// ── Router ────────────────────────────────────────────────────────────
function bearbeiten(methode, rohPfad, kopf, body) {
  const u = new URL(rohPfad, 'http://x');
  const p = decodeURIComponent(u.pathname);
  const q = u.searchParams;
  if (!p.startsWith(WEB + '/_api/')) throw fehler(404, 'nicht gefunden');
  const r = p.slice((WEB + '/_api').length);
  if (methode !== 'GET' && r !== '/contextinfo' && kopf['x-requestdigest'] !== DIGEST) throw fehler(403, 'The security validation for this page is invalid.');
  const json = () => { if (body === undefined || body === null || !body.length) return {}; const t = Buffer.isBuffer(body) ? body.toString('utf8') : body; return JSON.parse(t); };
  const merge = (kopf['x-http-method'] || '').toUpperCase() === 'MERGE';
  if (r === '/contextinfo') return { FormDigestValue: DIGEST, FormDigestTimeoutSeconds: 1800 };
  if (r === '/web') return { Title: WEB.split('/').pop(), Url: 'http://127.0.0.1' + WEB };
  if (r === '/web/currentuser') return { Id: 1, Title: 'Admin', IsSiteAdmin: true };
  if (r === '/web/associatedownergroup') return { Id: 3 };
  let m;
  if ((m = /^\/web\/roledefinitions\/getbytype\((\d)\)$/.exec(r))) return { Id: ROLLEN[m[1]] };
  if (r === '/web/sitegroups') {
    if (methode === 'GET') { const f = /Title eq '(.*)'/.exec(q.get('$filter') || ''); return { value: S.gruppen.filter(g => !f || g.Title === f[1].replace(/''/g, "'")).map(g => ({ Id: g.Id, Title: g.Title })) }; }
    const b = json(); if (S.gruppen.some(g => g.Title === b.Title)) throw fehler(500, 'Gruppe existiert'); const g = { Id: S.naechsteGruppe++, Title: b.Title }; S.gruppen.push(g); return g;
  }
  if (r === '/web/ensureuser') { const b = json(); const n = S.nutzer[b.logonName]; if (!n) throw fehler(404, 'The specified user ' + b.logonName + ' could not be found.'); return { Id: n.Id, LoginName: b.logonName, Title: n.Title, Email: n.Email }; }
  if (r === '/web/lists' && methode === 'GET') { const f = /Title eq '(.*)'/.exec(q.get('$filter') || ''); return { value: Object.values(S.listen).filter(l => !f || l.Title === f[1].replace(/''/g, "'")).map(l => ({ Id: l.Id, Title: l.Title })) }; }
  if (r === '/web/lists' && methode === 'POST') { const b = json(); const l = neueListe(b.Title, b.BaseTemplate); return { Id: l.Id, Title: l.Title }; }
  if (r === '/web/lists/EnsureSiteAssetsLibrary') { if (!listeVonUrl(WEB + '/SiteAssets')) { const l = neueListe('SiteAssets', 101); } return { Id: listeVonUrl(WEB + '/SiteAssets').Id }; }
  if (r === '/web/folders/add(@f)') { const f = q.get('@f').replace(/^'|'$/g, '').replace(/''/g, "'"); const eltern = f.slice(0, f.lastIndexOf('/')); if (!S.ordner.has(eltern) && !listeVonUrl(eltern)) throw fehler(400, 'Elternordner fehlt: ' + eltern); S.ordner.add(f); return { ServerRelativeUrl: f }; }
  if (r === '/web/GetFolderByServerRelativeUrl(@f)/Files/add(url=@n,overwrite=true)') {
    const f = q.get('@f').replace(/^'|'$/g, '').replace(/''/g, "'"), n = q.get('@n').replace(/^'|'$/g, '').replace(/''/g, "'");
    if (!S.ordner.has(f) && !listeVonUrl(f)) throw fehler(404, 'Ordner fehlt: ' + f);
    if (!Buffer.isBuffer(body) || !body.length) throw fehler(400, 'Datei leer');
    const url = f + '/' + n; S.dateien[url] = Buffer.from(body);
    const l = listeVonUrl(f);
    if (l && l.BaseTemplate === 101 && l.url.toLowerCase() === f.toLowerCase()) { let it = l.items.find(x => x._datei === url); if (!it) { it = { Id: l.naechste++, _datei: url, AuthorId: 1 }; l.items.push(it); } }
    return { ServerRelativeUrl: url, Name: n, Length: body.length };
  }
  if (r === '/web/GetFileByServerRelativeUrl(@f)/ListItemAllFields') {
    const f = q.get('@f').replace(/^'|'$/g, '').replace(/''/g, "'");
    for (const l of Object.values(S.listen)) { const it = l.items.find(x => x._datei === f); if (it) return { Id: it.Id }; }
    throw fehler(404, 'Datei ohne Listeneintrag');
  }
  if ((m = /^\/web\/GetList\(@u\)(.*)$/.exec(r))) {
    const l = listeVonUrl(q.get('@u').replace(/^'|'$/g, '').replace(/''/g, "'"));
    if (!l) throw fehler(404, 'List does not exist.');
    const rest = m[1];
    if (rest === '') { if (methode === 'GET') return { Id: l.Id, Title: l.Title, ItemCount: l.items.length }; if (merge) { const b = json(); for (const k of Object.keys(b)) { if (!['Description', 'EnableVersioning', 'MajorVersionLimit', 'EnableAttachments', 'ReadSecurity', 'WriteSecurity'].includes(k)) throw fehler(400, 'Listeneigenschaft ' + k); if (k === 'EnableAttachments' && l.BaseTemplate === 101) throw fehler(400, 'Bibliotheken haben keine Anhänge'); if ((k === 'ReadSecurity' || k === 'WriteSecurity') && l.BaseTemplate === 101) throw fehler(400, 'Elementebene nur bei Listen'); l[k] = b[k]; } return null; } }
    if (rest === '/fields' && methode === 'GET') return { value: Object.values(l.felder).map(f => ({ InternalName: f.InternalName })) };
    if (rest === '/fields/CreateFieldAsXml') { const f = feldAusXml(json().parameters.SchemaXml); if (l.felder[f.InternalName]) throw fehler(500, 'Feld existiert: ' + f.InternalName); l.felder[f.InternalName] = f; return { InternalName: f.InternalName }; }
    if ((m = /^\/fields\/getbyinternalnameortitle\('(.+)'\)$/.exec(rest)) && merge) { const f = l.felder[m[1]]; if (!f) throw fehler(404, 'Feld fehlt: ' + m[1]); const b = json(); if (b.Indexed && f.TypeAsString === 'LookupMulti') throw fehler(400, 'Mehrfach-Verweis nicht indizierbar'); Object.assign(f, b); return null; }
    if (rest === '/breakroleinheritance(copyRoleAssignments=false,clearSubscopes=true)') { if (l.vererbt) { l.vererbt = false; l.rollen = []; } return null; }   /* wie SharePoint: schon getrennt → nichts ändern */
    if ((m = /^\/roleassignments\/addroleassignment\(principalid=(\d+),roledefid=(\d+)\)$/.exec(rest))) { if (l.vererbt) throw fehler(400, 'Rechte noch vererbt'); l.rollen = l.rollen.filter(x => x.p !== +m[1]); l.rollen.push({ p: +m[1], r: +m[2] }); return null; }
    if (rest === '/roleassignments' && methode === 'GET') { const f = /PrincipalId eq (\d+)/.exec(q.get('$filter') || ''); return { value: l.rollen.filter(x => !f || x.p === +f[1]).map(x => ({ PrincipalId: x.p })) }; }
    if ((m = /^\/roleassignments\/getbyprincipalid\((\d+)\)$/.exec(rest)) && (kopf['x-http-method'] || '').toUpperCase() === 'DELETE') { if (!l.rollen.some(x => x.p === +m[1])) throw fehler(404, 'Keine Rolle für ' + m[1]); l.rollen = l.rollen.filter(x => x.p !== +m[1]); return null; }
    if ((m = /^\/roleassignments\/removeroleassignment\(principalid=(\d+),roledefid=(\d+)\)$/.exec(rest))) { l.rollen = l.rollen.filter(x => !(x.p === +m[1] && x.r === +m[2])); return null; }
    if (rest === '/items' && methode === 'GET') {
      const top = +(q.get('$top') || 100), ab = +(q.get('ab') || 0), sel = (q.get('$select') || '').split(',').filter(Boolean);
      const seite = l.items.filter(x => x.Id > ab).sort((a, b) => a.Id - b.Id).slice(0, Math.min(top, 5000));
      const o = { value: seite.map(it => itemOut(it, sel)) };
      if (seite.length === Math.min(top, 5000) && l.items.some(x => x.Id > seite[seite.length - 1].Id)) { const nq = new URLSearchParams(q); nq.set('ab', seite[seite.length - 1].Id); o['odata.nextLink'] = 'http://127.0.0.1:' + PORT + WEB + '/_api/web/GetList(@u)/items?' + nq.toString(); }
      return o;
    }
    if (rest === '/items' && methode === 'POST') { const it = { Id: l.naechste, AuthorId: 1, EditorId: 1 }; itemSetzen(l, it, json(), true); l.naechste++; l.items.push(it); return Object.assign({ Id: it.Id }, it); }
    if ((m = /^\/items\((\d+)\)$/.exec(rest)) && merge) { const it = l.items.find(x => x.Id === +m[1]); if (!it) throw fehler(404, 'Item fehlt'); itemSetzen(l, it, json(), false); return null; }
    if ((m = /^\/items\((\d+)\)\/ValidateUpdateListItem$/.exec(rest))) {
      const it = l.items.find(x => x.Id === +m[1]); if (!it) throw fehler(404, 'Item fehlt'); const b = json();
      if (b.bNewDocumentUpdate !== true) throw fehler(400, 'bNewDocumentUpdate fehlt');
      const erg = [];
      for (const fv of b.formValues) { const k = JSON.parse(fv.FieldValue)[0].Key; const n = S.nutzer[k]; if (!n || !['Author', 'Editor'].includes(fv.FieldName)) { erg.push({ FieldName: fv.FieldName, HasException: true }); continue; } it[fv.FieldName + 'Id'] = n.Id; erg.push({ FieldName: fv.FieldName, HasException: false }); }
      return { value: erg };
    }
    if ((m = /^\/items\((\d+)\)\/AttachmentFiles\/add\(FileName=@n\)$/.exec(rest))) { if (!l.EnableAttachments) throw fehler(400, 'Anhänge abgeschaltet'); const it = l.items.find(x => x.Id === +m[1]); if (!it) throw fehler(404, 'Item fehlt'); const n = q.get('@n').replace(/^'|'$/g, '').replace(/''/g, "'"); (it._anh = it._anh || {})[n] = Buffer.from(body); return { FileName: n }; }
  }
  throw fehler(404, 'nicht nachgebaut: ' + methode + ' ' + r);
}

// $batch: multipart/mixed mit changeset
function batchBearbeiten(body, boundary) {
  S.batches++;
  const text = body.toString('utf8');
  const cs = /boundary=(changeset_[^\r\n;]+)/.exec(text);
  if (!cs) throw fehler(400, 'changeset fehlt');
  const teile = text.split('--' + cs[1]).slice(1).filter(t => !t.startsWith('--'));
  let aus = '';
  for (const t of teile) {
    const zeilen = t.split('\r\n'); const i = zeilen.findIndex(z => /^(GET|POST|PATCH|DELETE) /.test(z));
    const [methode, url] = zeilen[i].split(' ');
    const kopf = { 'x-requestdigest': DIGEST }; let j = i + 1;
    for (; zeilen[j] !== ''; j++) { const [k, ...v] = zeilen[j].split(':'); kopf[k.toLowerCase()] = v.join(':').trim(); }
    const b = zeilen.slice(j + 1).join('\r\n').trim();
    let st = 201, erg;
    try { erg = bearbeiten(methode, new URL(url).pathname + new URL(url).search, kopf, b); if (erg === null) st = 204; else if (methode === 'POST' && /\/items$/.test(new URL(url).pathname)) st = 201; else st = 200; }
    catch (e) { st = e.status || 500; erg = { 'odata.error': { message: { value: e.message } } }; }
    aus += `--changesetresponse\r\nContent-Type: application/http\r\nContent-Transfer-Encoding: binary\r\n\r\nHTTP/1.1 ${st} X\r\nContent-Type: application/json;odata=nometadata\r\n\r\n${erg === null ? '' : JSON.stringify(erg)}\r\n`;
  }
  return `--batchresponse\r\nContent-Type: multipart/mixed; boundary=changesetresponse\r\n\r\n${aus}--changesetresponse--\r\n--batchresponse--\r\n`;
}

http.createServer((req, res) => {
  const teile = []; req.on('data', c => teile.push(c)); req.on('end', () => {
    const body = Buffer.concat(teile);
    try {
      if (req.url === '/_mock/state') { const o = { gruppen: S.gruppen, batches: S.batches, listen: {} }; for (const l of Object.values(S.listen)) o.listen[l.url] = { Title: l.Title, Id: l.Id, felder: l.felder, items: l.items.map(it => { const c = { ...it }; if (c._anh) c._anh = Object.fromEntries(Object.entries(c._anh).map(([k, v]) => [k, v.toString('base64')])); return c; }), vererbt: l.vererbt, rollen: l.rollen, ReadSecurity: l.ReadSecurity, WriteSecurity: l.WriteSecurity, EnableAttachments: l.EnableAttachments, BaseTemplate: l.BaseTemplate, Description: l.Description, EnableVersioning: l.EnableVersioning, MajorVersionLimit: l.MajorVersionLimit }; o.dateien = Object.fromEntries(Object.entries(S.dateien).map(([k, v]) => [k, v.toString('base64')])); res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(o)); }
      if (req.url === '/_mock/reset') { reset(); res.writeHead(204); return res.end(); }
      if (req.url.startsWith('/_mock/drossel')) { S.drossel = +new URL(req.url, 'http://x').searchParams.get('n'); res.writeHead(204); return res.end(); }
      if (req.method === 'GET' && (req.url === WEB + '/' || req.url === WEB + '/SitePages/Home.aspx')) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<!doctype html><html><head><meta charset="utf-8"><title>LSV07 Intern</title></head><body><h1>LSV07 Intern</h1></body></html>'); }
      S.anfragen++;
      if (S.drossel > 0 && req.url.includes('/_api/') && !req.url.includes('contextinfo')) { S.drossel--; res.writeHead(429, { 'Retry-After': '1' }); return res.end('{}'); }
      let aus, typ = 'application/json;odata=nometadata', st = 200;
      if (req.url === WEB + '/_api/$batch') {
        if (req.headers['x-requestdigest'] !== DIGEST) throw fehler(403, 'digest');
        const b = /boundary=(batch_[^;\s]+)/.exec(req.headers['content-type'] || ''); if (!b) throw fehler(400, 'boundary fehlt');
        aus = batchBearbeiten(body, b[1]); typ = 'multipart/mixed; boundary=batchresponse';
      } else {
        const erg = bearbeiten(req.method, req.url, req.headers, body);
        if (erg === null) { res.writeHead(204); return res.end(); }
        aus = JSON.stringify(erg);
      }
      res.writeHead(st, { 'Content-Type': typ }); res.end(aus);
    } catch (e) {
      res.writeHead(e.status || 500, { 'Content-Type': 'application/json;odata=nometadata' });
      res.end(JSON.stringify({ 'odata.error': { message: { value: e.message } } }));
    }
  });
}).listen(PORT, '127.0.0.1', () => console.log('SharePoint-Nachbau auf ' + PORT));
