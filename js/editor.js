// Fragen-Editor: Fragen anlegen, ändern, löschen – direkt in der Google Tabelle.
import { $, esc, norm, LETTERS, coupleNames, parseFocus, focusBadge, focusName, FOCUS_COLOR, ICON, DEFAULT_SETTINGS } from './common.js';
import { makeStore, apiConf, setApiConf } from './editor-store.js';

const app = $('#app');
let store = makeStore();
let rows = [], couple = DEFAULT_SETTINGS.couple, form = null, err = '', loading = false, connMsg = '';
const TYPES = [['text', 'Text'], ['bild', 'Bild'], ['video', 'Video'], ['audio', 'Audio']];
const ROT = { a: 'b', b: 'both', both: 'a' };

const nrOf = (r) => { const n = parseFloat(String(r.values.nr ?? '').replace(',', '.')); return isNaN(n) ? 9999 : n; };
const isActive = (r) => !['nein', 'no', 'false', '0', 'aus'].includes(norm(r.values.aktiv));
const focusOf = (r) => { const f = parseFocus(r.values.fokus, couple); return f === '?' ? '' : f; };
const typeOf = (r) => { const t = norm(r.values.typ); return ['bild', 'video', 'audio'].includes(t) ? t : 'text'; };
const sorted = () => [...rows].sort((a, b) => nrOf(a) - nrOf(b));
const fmtNr = (n) => String(n).replace('.', ',');

function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

async function load() {
  loading = true; err = ''; render();
  try {
    const r = await store.list();
    rows = (r.rows || []).filter((x) => String(x.values.frage ?? '').trim()); if (r.couple) couple = r.couple;
    connMsg = store.mode === 'sheet' ? `Verbunden – ${rows.length} Fragen in der Google Tabelle` : '';
  } catch (e) { err = 'Laden fehlgeschlagen: ' + e.message; connMsg = ''; }
  loading = false; render();
}

// ---------------------------------------------------------------- Formular
function suggestFocus() {
  const act = sorted().filter(isActive);
  const last = act.length ? focusOf(act[act.length - 1]) : '';
  return last ? ROT[last] : 'a';
}
function newForm() {
  const maxNr = rows.reduce((m, r) => Math.max(m, nrOf(r) === 9999 ? 0 : nrOf(r)), 0);
  form = { row: null, check: '', v: { nr: Math.floor(maxNr) + 1, aktiv: true, fokus: suggestFocus(), typ: 'text', frage: '', medien: '', a: '', b: '', c: '', d: '', richtig: '', punkte: '', zeit: '', erklaerung: '' }, suggested: true };
  render(); $('#form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function editForm(r) {
  const v = r.values;
  form = { row: r.row, check: String(v.frage ?? ''), suggested: false, v: {
    nr: v.nr ?? '', aktiv: isActive(r), fokus: focusOf(r), typ: typeOf(r), frage: v.frage ?? '', medien: v.medien ?? '',
    a: v.a ?? '', b: v.b ?? '', c: v.c ?? '', d: v.d ?? '', richtig: String(v.richtig ?? '').trim().toUpperCase().charAt(0),
    punkte: v.punkte ?? '', zeit: v.zeit ?? '', erklaerung: v.erklaerung ?? '' } };
  render(); $('#form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function validate(v) {
  const e = [];
  if (!v.fokus) e.push('Fokus wählen');
  if (!String(v.frage).trim()) e.push('Frage eintragen');
  if (['a', 'b', 'c', 'd'].some((k) => !String(v[k]).trim())) e.push('alle vier Antworten eintragen');
  if (!v.richtig) e.push('richtige Antwort antippen');
  if (v.typ !== 'text' && !String(v.medien).trim()) e.push('Dateinamen für das Medium eintragen');
  return e;
}

async function saveForm() {
  const v = form.v; const e = validate(v);
  if (e.length) { err = 'Bitte noch: ' + e.join(', '); renderForm(); return; }
  const [na, nb] = coupleNames(couple);
  const values = {
    nr: parseFloat(String(v.nr).replace(',', '.')) || '', aktiv: v.aktiv ? 'ja' : 'nein', typ: TYPES.find((t) => t[0] === v.typ)[1],
    fokus: v.fokus === 'a' ? na : v.fokus === 'b' ? nb : 'Zusammen', frage: String(v.frage).trim(), medien: v.typ === 'text' ? '' : String(v.medien).trim(),
    a: v.a.trim(), b: v.b.trim(), c: v.c.trim(), d: v.d.trim(), richtig: v.richtig,
    punkte: v.punkte === '' ? '' : parseFloat(String(v.punkte).replace(',', '.')) || '', zeit: v.zeit === '' ? '' : parseInt(v.zeit, 10) || '',
    erklaerung: String(v.erklaerung).trim(),
  };
  loading = true; err = ''; renderForm();
  try {
    await store.save({ row: form.row, check: form.check, values });
    form = null; toast('Gespeichert'); await load();
  } catch (e2) { loading = false; err = 'Speichern fehlgeschlagen: ' + e2.message; renderForm(); }
}

async function deleteForm() {
  if (!confirm('Diese Frage wirklich löschen?')) return;
  loading = true; renderForm();
  try { await store.remove({ row: form.row, check: form.check }); form = null; toast('Gelöscht'); await load(); }
  catch (e) { loading = false; err = 'Löschen fehlgeschlagen: ' + e.message; renderForm(); }
}

// ---------------------------------------------------------------- Anzeige
function render() {
  if (!app.dataset.ready) {
    app.innerHTML = '<header id="hdr"></header><section class="panel" id="conn"></section><section class="panel" id="over"></section><section class="panel hidden" id="form"></section><section class="panel" id="list"></section>';
    app.dataset.ready = '1';
  }
  renderHeader(); renderConn(); renderOverview(); renderForm(); renderList();
}

function renderHeader() {
  $('#hdr').innerHTML = `<h1>Fragen-Editor</h1><div style="display:flex;gap:8px;flex-wrap:wrap">
    <span class="tag" style="padding:5px 12px;border-radius:999px;background:${store.mode === 'sheet' ? 'var(--green)' : 'var(--orange)'};color:${store.mode === 'sheet' ? '#fff' : '#1A0E00'};font-size:13px;font-weight:600">${store.mode === 'sheet' ? 'Google Tabelle' : 'Testmodus: nur dieser Browser'}</span>
    <a href="host.html${location.search}" style="font-size:14px;align-self:center">Zur Moderation</a></div>`;
}

let connOpen = null;
function renderConn() {
  const c = apiConf(); if (connOpen === null) connOpen = store.mode !== 'sheet';
  $('#conn').innerHTML = `<details ${connOpen ? 'open' : ''}><summary class="gold" style="cursor:pointer;font-weight:600">Verbindung zur Google Tabelle</summary>
    ${store.mode === 'local' ? `<p class="hint">Noch nicht verbunden: Fragen werden nur in diesem Browser gespeichert. Die Moderation im selben Browser nutzt sie zum Testen. Einrichtung: README › „Fragen-Editor“.</p>` : ''}
    <label class="l" for="c-url">Web-App-URL (aus Apps Script)</label><input type="text" id="c-url" value="${esc(c.url)}" placeholder="https://script.google.com/macros/s/…/exec">
    <label class="l" for="c-pin">PIN</label><input type="password" id="c-pin" value="${esc(c.pin)}" inputmode="numeric" autocomplete="off">
    <div class="row"><button class="btn" data-act="connect">Verbinden</button>${c.url ? '<button class="btn ghost" data-act="disconnect">Trennen</button>' : ''}</div>
    ${connMsg ? `<p class="hint" style="color:var(--green-l)">${esc(connMsg)}</p>` : ''}</details>`;
  $('#conn details').addEventListener('toggle', (e) => { connOpen = e.target.open; });
}

function renderOverview() {
  const act = sorted();
  const cnt = { a: 0, b: 0, both: 0, none: 0 };
  let prev = null;
  const chips = act.map((r) => {
    const f = focusOf(r); const on = isActive(r);
    if (on) cnt[f || 'none']++;
    const rep = on && f && prev === f; if (on) prev = f;
    return `<button type="button" class="s ${rep ? 'rep' : ''} ${on ? '' : 'off'}" style="--fc:${FOCUS_COLOR[f] || '#8F9AD6'}" data-edit="${r.row}" title="${esc(focusName(f, couple) || 'ohne Fokus')}: ${esc(r.values.frage)}" aria-label="Frage ${fmtNr(nrOf(r))}, ${esc(focusName(f, couple) || 'ohne Fokus')}">${fmtNr(nrOf(r) === 9999 ? '?' : nrOf(r))}<small style="font-size:10px;font-weight:600;display:block;line-height:1">${esc((focusName(f, couple) || '–').charAt(0))}</small></button>`;
  }).join('');
  const reps = act.filter(isActive).reduce((n, r, i, arr) => n + (i && focusOf(r) && focusOf(r) === focusOf(arr[i - 1]) ? 1 : 0), 0);
  const [na, nb] = coupleNames(couple);
  $('#over').innerHTML = `<p class="phase">Reihenfolge in der Show</p>
    ${loading && !rows.length ? '<p class="muted">Lädt …</p>' : act.length ? `<div class="seq">${chips}</div>` : '<p class="muted">Noch keine Fragen – leg die erste an.</p>'}
    <div class="counts">
      <span><i class="fdot" style="background:${FOCUS_COLOR.a}"></i>${esc(na)}: <b>${cnt.a}</b></span>
      <span><i class="fdot" style="background:${FOCUS_COLOR.b}"></i>${esc(nb)}: <b>${cnt.b}</b></span>
      <span><i class="fdot" style="background:${FOCUS_COLOR.both}"></i>Zusammen: <b>${cnt.both}</b></span>
      ${cnt.none ? `<span>ohne Fokus: <b>${cnt.none}</b></span>` : ''}
    </div>
    ${reps ? `<p class="err" style="color:#FFD08A">Rot umrandet: gleicher Fokus wie die Frage davor. Tauscht die Nr, damit es abwechselt.</p>` : act.length ? `<p class="hint">Alena, Sven und Zusammen wechseln sich ab.</p>` : ''}
    ${err && !form ? `<p class="err">${esc(err)}</p>` : ''}
    <div class="row"><button class="btn" data-act="new" style="min-height:56px;font-size:18px">+ Neue Frage</button><button class="btn ghost" data-act="reload">Neu laden</button></div>`;
}

function previewHtml(v) {
  const opts = ['a', 'b', 'c', 'd'].map((k, i) => `<div class="opt ${v.richtig === LETTERS[i] ? 'correct' : ''}" style="animation:none"><div class="in"><span class="L">${LETTERS[i]}:</span><span>${esc(v[k] || '…')}</span></div></div>`).join('');
  return `<div class="preview"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span class="kicker" style="font-size:1.3em">Frage ${esc(fmtNr(v.nr))}</span>${focusBadge(v.fokus, couple)}</div>
    ${v.typ !== 'text' ? `<div style="margin:1em auto 0;width:40%;aspect-ratio:16/9;border:1px dashed var(--gold);border-radius:6px;display:grid;place-items:center;color:var(--muted);font-size:1.3em">${esc(v.medien || TYPES.find((t) => t[0] === v.typ)[1])}</div>` : ''}
    <div class="qbox" style="margin-top:1.2em"><div class="lozenge"><div class="in">${esc(v.frage || 'Deine Frage …')}</div></div></div>
    <div class="opts">${opts}</div></div>`;
}

function renderForm() {
  const el = $('#form');
  if (!form) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  el.classList.remove('hidden');
  const v = form.v; const [na, nb] = coupleNames(couple);
  const fb = (f, label, icon) => `<button type="button" class="fbtn ${v.fokus === f ? 'on' : ''}" style="--fc:${FOCUS_COLOR[f]}" data-focus="${f}">${icon}${esc(label)}</button>`;
  const act = sorted().filter(isActive).filter((r) => r.row !== form.row);
  const prev = act.filter((r) => nrOf(r) < (parseFloat(String(v.nr).replace(',', '.')) || 0)).pop();
  const next = act.find((r) => nrOf(r) > (parseFloat(String(v.nr).replace(',', '.')) || 0));
  const clash = [prev, next].filter((r) => r && v.fokus && focusOf(r) === v.fokus);
  el.innerHTML = `<p class="phase">${form.row ? 'Frage bearbeiten' : 'Neue Frage'}</p>
    <label class="l">Um wen geht es?</label>
    <div class="seg">${fb('a', na, ICON.person)}${fb('b', nb, ICON.person)}${fb('both', 'Zusammen', ICON.rings)}</div>
    ${form.suggested && v.fokus ? `<p class="hint">Vorschlag zum Abwechseln: ${esc(focusName(v.fokus, couple))}</p>` : ''}
    ${clash.length ? `<p class="hint" style="color:#FFD08A">Achtung: Frage ${clash.map((r) => fmtNr(nrOf(r))).join(' und ')} davor/danach ist auch ${esc(focusName(v.fokus, couple))}.</p>` : ''}
    <div class="grid2">
      <div><label class="l" for="f-nr">Nr (Reihenfolge, z. B. 4,5 zum Dazwischenschieben)</label><input type="text" inputmode="decimal" id="f-nr" data-f="nr" value="${esc(v.nr)}"></div>
      <div><label class="l">Spielt mit?</label><div class="seg"><button type="button" class="${v.aktiv ? 'on' : ''}" data-aktiv="1">Ja</button><button type="button" class="${v.aktiv ? '' : 'on'}" data-aktiv="0">Nein, pausiert</button></div></div>
    </div>
    <label class="l">Art der Frage</label>
    <div class="seg">${TYPES.map(([k, l]) => `<button type="button" class="${v.typ === k ? 'on' : ''}" data-typ="${k}">${l}</button>`).join('')}</div>
    ${v.typ !== 'text' ? `<label class="l" for="f-medien">Dateiname von ${v.typ === 'bild' ? 'Bild' : v.typ === 'video' ? 'Video' : 'Audio'}</label>
      <div style="display:flex;gap:8px"><input type="text" id="f-medien" data-f="medien" value="${esc(v.medien)}" placeholder="z. B. kinderfoto.jpg">
      <label class="btn ghost" style="display:inline-flex;align-items:center;white-space:nowrap">Datei wählen<input type="file" id="f-file" accept="image/*,video/*,audio/*" hidden></label></div>
      <p class="hint">Nur der Name wird gespeichert. Die Datei selbst kommt in den Medienordner auf dem Beamer-Laptop.</p>` : ''}
    <label class="l" for="f-frage">Frage</label><textarea id="f-frage" data-f="frage" maxlength="200">${esc(v.frage)}</textarea>
    <label class="l">Antworten – Buchstaben antippen, um die richtige zu markieren</label>
    ${['a', 'b', 'c', 'd'].map((k, i) => `<div class="ansrow"><button type="button" class="let ${v.richtig === LETTERS[i] ? 'ok' : ''}" data-richtig="${LETTERS[i]}" aria-label="${LETTERS[i]} ist richtig">${LETTERS[i]}</button><input type="text" data-f="${k}" value="${esc(v[k])}" maxlength="80" aria-label="Antwort ${LETTERS[i]}"></div>`).join('')}
    <div class="grid2">
      <div><label class="l" for="f-punkte">Punkte (leer = 1)</label><input type="text" inputmode="decimal" id="f-punkte" data-f="punkte" value="${esc(v.punkte)}"></div>
      <div><label class="l" for="f-zeit">Zeit in Sekunden (leer = Standard)</label><input type="text" inputmode="numeric" id="f-zeit" data-f="zeit" value="${esc(v.zeit)}"></div>
    </div>
    <label class="l" for="f-erkl">Erklärung / Anekdote bei der Auflösung (optional)</label><textarea id="f-erkl" data-f="erklaerung" maxlength="300">${esc(v.erklaerung)}</textarea>
    <label class="l">So sieht es auf dem Beamer aus</label><div id="pv">${previewHtml(v)}</div>
    ${err ? `<p class="err">${esc(err)}</p>` : ''}
    <div class="row">
      <button class="btn" data-act="save" ${loading ? 'disabled' : ''}>${loading ? 'Speichert …' : 'Speichern'}</button>
      <button class="btn ghost" data-act="cancel">Abbrechen</button>
      ${form.row ? '<button class="btn danger" data-act="delete">Löschen</button>' : ''}
    </div>`;
  const file = $('#f-file');
  if (file) file.onchange = () => { if (file.files[0]) { form.v.medien = file.files[0].name; renderForm(); } };
}

function renderList() {
  const list = sorted();
  let prev = null;
  $('#list').innerHTML = `<p class="phase">Alle Fragen (${list.length})</p><ul class="list">${list.map((r) => {
    const v = r.values; const f = focusOf(r); const on = isActive(r);
    const w = [];
    if (!String(v.richtig || '').trim()) w.push('keine richtige Antwort');
    if (['a', 'b', 'c', 'd'].some((k) => !String(v[k] || '').trim())) w.push('Antworten fehlen');
    if (!f) w.push('kein Fokus');
    if (on && f && prev === f) w.push('gleicher Fokus wie davor');
    if (on) prev = f;
    return `<li><button type="button" class="item ${on ? '' : 'off'}" data-edit="${r.row}"><span class="nr">${esc(fmtNr(nrOf(r) === 9999 ? '?' : nrOf(r)))}</span><span class="t">${esc(v.frage)}
      <span class="meta">${focusBadge(f, couple)}<span>${esc(TYPES.find((t) => t[0] === typeOf(r))[1])}</span>${String(v.richtig || '').trim() ? `<span>Richtig: ${esc(String(v.richtig).toUpperCase())}</span>` : ''}${on ? '' : '<span>pausiert</span>'}</span>
      ${w.length ? `<span class="w" style="display:block">⚠ ${esc(w.join(' · '))}</span>` : ''}</span></button></li>`;
  }).join('')}</ul>`;
}

// ---------------------------------------------------------------- Ereignisse
app.addEventListener('input', (e) => {
  const k = e.target.dataset.f; if (!k || !form) return;
  form.v[k] = e.target.value;
  $('#pv').innerHTML = previewHtml(form.v);
});

app.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.edit) { const r = rows.find((x) => String(x.row) === b.dataset.edit); if (r) { err = ''; editForm(r); } return; }
  if (form && b.dataset.focus) { form.v.fokus = b.dataset.focus; form.suggested = false; renderForm(); return; }
  if (form && b.dataset.typ) { form.v.typ = b.dataset.typ; renderForm(); return; }
  if (form && b.dataset.richtig) { form.v.richtig = b.dataset.richtig; renderForm(); return; }
  if (form && b.dataset.aktiv) { form.v.aktiv = b.dataset.aktiv === '1'; renderForm(); return; }
  const act = b.dataset.act;
  if (act === 'new') { err = ''; newForm(); }
  else if (act === 'reload') load();
  else if (act === 'cancel') { form = null; err = ''; render(); }
  else if (act === 'save') saveForm();
  else if (act === 'delete') deleteForm();
  else if (act === 'connect') { setApiConf($('#c-url').value, $('#c-pin').value); store = makeStore(); connOpen = store.mode !== 'sheet'; await load(); if (err) connOpen = true; render(); }
  else if (act === 'disconnect') { setApiConf('', ''); store = makeStore(); connMsg = ''; connOpen = true; await load(); }
});

render();
load();
