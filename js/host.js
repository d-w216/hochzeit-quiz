// Moderator-Ansicht: steuert den kompletten Ablauf.
import { getBackend, IS_LOCAL } from './backend.js';
import { CONFIG } from './config.js';
import {
  $, esc, clean, makeCode, LETTERS, loadSheet, demoData, computeRanking, jokerStats, remainingMs, syncClock, fmtPts,
  focusStats, focusName, FOCUS_COLOR, parseQuestions, DEFAULT_SETTINGS, ruleSlides, RULE_TITLES, computeFinale,
} from './common.js';
import { localEditorRows } from './editor-store.js';

const app = $('#app');
let be, code = null, game = null, data = null, players = [], allPlayers = [], answers = [], allAnswers = [], unsubGame = null, unsubAns = null, ansQ = null;
let busy = false, loadMsg = '';
const LS = (k) => 'qs-host:' + k;

const base = location.href.replace(/[^/]*$/, '');
const modeQ = new URLSearchParams(location.search).get('local') === '1' ? 'local=1' : '';
const link = (page, extra = '') => { const q = [extra, modeQ].filter(Boolean).join('&'); return base + page + (q ? '?' + q : ''); };

// ---------------------------------------------------------------- Fragen laden
function sheetInput() { return localStorage.getItem(LS('sheet')) ?? CONFIG.sheet ?? ''; }

async function loadData() {
  await loadRaw();
  data.all = data.questions; data.sheetSeconds = data.settings.seconds;
  applyOverrides();
}

// Anzahl Fragen + Sekunden aus der Moderation (überschreibt die Tabelle)
function getOvr() { try { return JSON.parse(localStorage.getItem(LS('ovr')) || '{}'); } catch { return {}; } }
function applyOverrides() {
  const o = getOvr();
  const n = o.count > 0 ? Math.min(o.count, data.all.length) : data.all.length;
  const sec = o.seconds > 0 ? o.seconds : data.sheetSeconds;
  data.settings.seconds = sec;
  data.settings.scoring = o.scoring === 'ladder' ? 'ladder' : 'one';
  data.questions = data.all.slice(0, n).map((q, i) => ({ ...q, seconds: q.secondsSet ? q.seconds : sec, points: o.scoring === 'ladder' ? (i + 1) * 100 : q.points }));
}

async function loadRaw() {
  const src = sheetInput();
  loadMsg = '';
  if (src) {
    try {
      const d = await loadSheet(src);
      d.source = 'Google Tabelle';
      localStorage.setItem(LS('cache'), JSON.stringify(d));
      data = d; return;
    } catch (e) {
      loadMsg = 'Google Tabelle konnte nicht geladen werden: ' + e.message;
      const c = localStorage.getItem(LS('cache'));
      if (c) { data = JSON.parse(c); data.source = 'Zwischenspeicher (letzter erfolgreicher Stand)'; return; }
    }
  }
  const local = localEditorRows();
  if (local) {
    const settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    const qs = parseQuestions(local, settings.seconds, settings.couple);
    if (qs.questions.length) { data = { settings, questions: qs.questions, warnings: qs.warnings, source: 'Fragen-Editor (nur dieser Browser)' }; return; }
  }
  data = demoData(); data.source = 'Beispielfragen';
}

const publicSettings = () => clean({ ...data.settings, onePoint: data.questions.every((q) => q.points === 1) });
const mediaList = () => [...new Set(data.questions.filter((q) => q.media).map((q) => q.media))];
const focusList = () => data.questions.map((q) => q.focus || '');
const pointsList = () => data.questions.map((q) => q.points);

function publicQ(i) {
  const q = data.questions[i];
  return clean({ n: i + 1, text: q.text, type: q.type, focus: q.focus || '', media: q.media || '', options: q.options, points: q.points, seconds: q.seconds });
}

// ---------------------------------------------------------------- Spiel-Aktionen
const undoKey = () => LS('undo:' + code);
const getUndo = () => { try { return JSON.parse(localStorage.getItem(undoKey()) || '[]'); } catch { return []; } };
function pushUndo() {
  if (!game) return;
  const st = getUndo(); st.push({ ...game, _rem: remainingMs(game) });
  localStorage.setItem(undoKey(), JSON.stringify(st.slice(-40)));
}

async function go(patch, { undo = true } = {}) {
  if (undo) pushUndo();
  const p = clean({ ...patch, hostNow: Date.now() });
  game = { ...game, ...p }; render();
  be.updateGame(code, p).catch((e) => { console.error(e); alert('Konnte nicht speichern: ' + e.message); });
}

async function newGame() {
  const c = makeCode();
  const g = clean({
    code: c, createdAt: Date.now(), hostNow: Date.now(), phase: 'lobby', qIndex: -1, total: data.questions.length,
    settings: publicSettings(), mediaList: mediaList(), focusList: focusList(), pointsList: pointsList(), q: null, endsAt: null, fifty: null, dist: null,
    correct: {}, points: {}, explanation: '', revealStep: 0, final: null, media: { cmd: '', n: 0 },
  });
  await be.createGame(c, g);
  await be.setCurrent(c);
  localStorage.removeItem(LS('bots'));
}

function pickFifty(correct) {
  const wrong = [0, 1, 2, 3].filter((i) => i !== correct).sort(() => Math.random() - 0.5);
  return wrong.slice(0, 2).sort();
}

async function showQuestion(i) {
  const q = data.questions[i];
  const needsIntro = q.type === 'video' || q.type === 'audio';
  await go({
    phase: needsIntro ? 'intro' : 'question', qIndex: i, q: publicQ(i), fifty: pickFifty(q.correct), dist: null, explanation: '',
    duration: q.seconds, endsAt: needsIntro ? null : Date.now() + q.seconds * 1000,
    media: { cmd: needsIntro ? 'play' : '', n: (game.media?.n || 0) + 1 },
  });
}

function distribution() {
  const d = [0, 0, 0, 0];
  answers.forEach((a) => { if (a.choice !== null && a.choice !== undefined && d[a.choice] !== undefined) d[a.choice]++; });
  return d;
}

async function reveal() {
  const i = game.qIndex; const q = data.questions[i];
  refreshAnswers();
  await go({
    phase: 'reveal', endsAt: null, dist: distribution(), explanation: q.explanation || '',
    correct: { ...(game.correct || {}), [i]: q.correct }, points: { ...(game.points || {}), [i]: q.points },
  });
}

async function toFinal() {
  const all = liveAnswers();
  const final = computeFinale(players, all, game, game.focusList || focusList());
  await go({ phase: 'finale', fstep: 0, revealStep: 0, q: null, endsAt: null, final });
}

const STEP_LABEL = (st, f) => {
  if (!st) return '';
  switch (st.k) {
    case 'focus': return 'Statistik: Wen kennt ihr am besten?';
    case 'jokers': return 'Statistik: Wo wurde gejokert?';
    case 'awardsIntro': return 'Applaus für besondere Leistungen';
    case 'award': return st.show ? `Name enthüllen: ${f.awards[st.i].title}` : `Nächste Auszeichnung: ${f.awards[st.i].title}`;
    case 'penaltyIntro': return 'Wissenslücken schließen – die Strafen';
    case 'penalty': return st.show ? `Name enthüllen: ${f.penalties[st.i].title}` : `Nächste Strafe: ${f.penalties[st.i].title}`;
    case 'bars': return `Gewinner: Top ${f.top} ohne Namen`;
    case 'reveal': { const p = f.top - st.n + 1; return p === 1 ? 'Und der Sieger ist …' : `Platz ${p} enthüllen`; }
    case 'end': return 'Abschluss zeigen';
    default: return 'Weiter';
  }
};

function nextAction() {
  if (!game) return null;
  const i = game.qIndex; const last = i >= game.total - 1;
  switch (game.phase) {
    case 'lobby': return game.total ? { label: 'Spielregeln zeigen', fn: () => go({ phase: 'rules', ruleStep: 0 }) } : null;
    case 'rules': {
      const sl = ruleSlides(game.settings); const st = game.ruleStep || 0;
      if (st < sl.length - 1) return { label: 'Weiter: ' + RULE_TITLES[sl[st + 1]], fn: () => go({ ruleStep: st + 1 }) };
      return { label: 'Show starten – Frage 1', fn: () => go({ phase: 'ladder', qIndex: 0, q: null }) };
    }
    case 'ladder': return { label: `Frage ${i + 1} zeigen`, fn: () => showQuestion(i) };
    case 'intro': return { label: 'Antworten freigeben', fn: () => go({ phase: 'question', endsAt: Date.now() + (game.duration || 30) * 1000 }) };
    case 'question': return { label: 'Antworten sperren', fn: () => go({ phase: 'locked', endsAt: Date.now() }) };
    case 'locked': return { label: 'Auflösen', fn: reveal };
    case 'reveal': return last ? { label: 'Zum großen Finale', fn: toFinal } : { label: `Weiter zu Frage ${i + 2}`, fn: () => go({ phase: 'ladder', qIndex: i + 1, q: null, dist: null, fifty: null, explanation: '' }) };
    case 'finale': {
      const f = game.final; const n = (game.fstep || 0) + 1; const st = f.seq[n];
      if (!st) return null;
      return { label: STEP_LABEL(st, f), fn: () => go({ fstep: n, revealStep: st.k === 'reveal' ? st.n : game.revealStep || 0 }) };
    }
    default: return null;
  }
}

async function undo() {
  const st = getUndo(); const prev = st.pop();
  if (!prev) return;
  localStorage.setItem(undoKey(), JSON.stringify(st));
  const rem = prev._rem; delete prev._rem;
  prev.hostNow = Date.now();
  if (prev.phase === 'question') prev.endsAt = Date.now() + Math.max(rem || 0, 8000);
  game = prev; render();
  be.createGame(code, clean(prev)).catch((e) => console.error(e));
}

const PHASE = {
  lobby: 'Lobby – Gäste melden sich an', rules: 'Spielregeln', ladder: 'Punkteleiter', intro: 'Medium läuft – Antworten noch gesperrt', question: 'Frage läuft',
  locked: 'Antworten gesperrt', reveal: 'Auflösung', finale: 'Finale',
};

// ---------------------------------------------------------------- Testspieler (Bots)
let bots = [];
const botTimers = [];
function loadBots() { try { bots = JSON.parse(localStorage.getItem(LS('bots')) || '[]'); } catch { bots = []; } }
function saveBots() { localStorage.setItem(LS('bots'), JSON.stringify(bots)); }
async function addBots(n) {
  const start = bots.length;
  for (let k = 0; k < n; k++) {
    const b = { pid: 'bot' + Math.random().toString(36).slice(2, 8), name: 'Testspieler ' + (start + k + 1), skill: 0.35 + Math.random() * 0.55, used: {} };
    bots.push(b);
    await be.setPlayer(code, b.pid, { name: b.name, joinedAt: Date.now(), bot: true });
  }
  saveBots();
}
let lastBotQ = null;
function botsReact() {
  if (!bots.length || !game || game.phase !== 'question') return;
  if (lastBotQ === game.qIndex) return;
  lastBotQ = game.qIndex;
  const q = data.questions[game.qIndex]; const rem = remainingMs(game);
  botTimers.forEach(clearTimeout); botTimers.length = 0;
  const qi = game.qIndex;
  bots.forEach((b) => {
    botTimers.push(setTimeout(() => {
      if (!game || game.phase !== 'question' || game.qIndex !== qi) return;
      const j = {};
      for (const k of ['fifty', 'audience', 'double']) if (game.settings.jokers[k] && !b.used[k] && Math.random() < 0.12) { j[k] = true; b.used[k] = true; }
      let choice = Math.random() < b.skill ? q.correct : Math.floor(Math.random() * 4);
      if (j.fifty && game.fifty.includes(choice)) choice = q.correct;
      saveBots();
      be.setAnswer(code, qi, b.pid, { choice, ms: Math.round(Math.random() * rem), at: Date.now(), j });
    }, 600 + Math.random() * Math.max(1000, rem * 0.8)));
  });
}

// ---------------------------------------------------------------- Ergebnisse
async function exportCSV() {
  const all = liveAnswers();
  const r = computeRanking(players, all, game);
  const rows = [['Platz', 'Name', 'Punkte', 'Richtig', 'Zeit richtige Antworten (s)']].concat(r.map((x) => [x.place, x.name, fmtPts(x.score), x.right, (x.timeMs / 1000).toFixed(1).replace('.', ',')]));
  const csv = '﻿' + rows.map((row) => row.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(';')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `ergebnisse-${code}.csv`; a.click();
}

// ---------------------------------------------------------------- Anzeige
let detailsOpen = null, qKey = '';
function render() {
  if (!app.dataset.ready) {
    app.innerHTML = '<header id="hdr"></header><div id="status"></div><section class="panel" id="ppanel"></section><section class="panel" id="qpanel"></section><section class="panel" id="extra"></section>';
    app.dataset.ready = '1';
  }
  renderHeader(); renderStatus(); renderPlayers(); renderQuestions(); renderExtra();
}

function renderHeader() {
  $('#hdr').innerHTML = `<h1>Moderation</h1>
    <div class="meta">
      <span class="tag">${IS_LOCAL ? 'Testmodus (nur dieser Browser)' : 'Live'}</span>
      <span class="tag">${players.length} Mitspieler</span>
    </div>`;
}

function renderStatus() {
  const el = $('#status');
  const ae = document.activeElement; if (ae && ae.tagName === 'INPUT' && el.contains(ae)) return; // nicht beim Tippen überschreiben
  if (!game) {
    el.innerHTML = `<section class="panel"><p class="phase">Noch kein Spiel</p>
      <p class="cur">Lege ein neues Spiel an. Danach den Beamer öffnen – der QR-Code für die Gäste erscheint dort.</p>
      <button class="btn main-btn" data-act="new">Neues Spiel anlegen</button></section>`;
    return;
  }
  const q = game.qIndex >= 0 ? data.questions[game.qIndex] : null;
  const nx = nextAction();
  const answered = answers.filter((a) => a.choice !== null && a.choice !== undefined).length;
  const showQ = ['ladder', 'intro', 'question', 'locked', 'reveal'].includes(game.phase) && q;
  const hasMedia = showQ && (q.type === 'video' || q.type === 'audio') && game.phase !== 'ladder';
  const rem = Math.ceil(remainingMs(game) / 1000);
  el.innerHTML = `<section class="panel">
    <p class="phase">${esc(PHASE[game.phase] || game.phase)}${showQ ? ` · Frage ${game.qIndex + 1} von ${game.total}` : ''}</p>
    ${showQ ? `<p class="cur">${esc(q.text)}</p>
      <p class="solution">${q.focus ? `<span class="fdot" style="background:${FOCUS_COLOR[q.focus]}"></span> ${esc(focusName(q.focus, data.settings.couple))} · ` : ''}Richtig: <b>${LETTERS[q.correct]}</b> – ${esc(q.options[q.correct])}${q.points !== 1 ? ` · ${fmtPts(q.points)} Punkte` : ''}${q.media ? ` · Medium: ${esc(q.media)}` : ''}</p>` : ''}
    ${game.phase === 'lobby' ? `<p class="cur">${game.total} Fragen bereit. Wenn alle angemeldet sind: erst die Spielregeln zeigen, dann starten.</p>` : ''}
    ${game.phase === 'rules' ? `<p class="cur">Folie ${(game.ruleStep || 0) + 1} von ${ruleSlides(game.settings).length}: ${esc(RULE_TITLES[ruleSlides(game.settings)[game.ruleStep || 0]])}</p><p class="small">Nachzügler können sich weiter über den kleinen QR-Code anmelden.</p>` : ''}
    ${game.phase === 'finale' ? finaleStatus() : ''}
    ${game.phase === 'lobby' ? lobbySettings() : ''}
    <div class="counts">
      ${['intro', 'question', 'locked', 'reveal'].includes(game.phase) ? `<div><b>${answered} / ${players.length}</b><span>haben geantwortet</span></div>` : ''}
      ${game.phase === 'question' ? `<div><b class="timerbig" id="htimer">${rem}</b><span>Sekunden übrig</span></div>` : ''}
      ${game.phase === 'reveal' && game.dist && q ? `<div><b>${game.dist[q.correct]}</b><span>richtig</span></div>` : ''}
    </div>
    ${nx ? `<button class="btn main-btn" data-act="next">${esc(nx.label)}</button>` : ''}
    <div class="row">
      ${game.phase === 'question' ? `<button class="btn ghost" data-act="plus">+15 Sekunden</button>` : ''}
      ${game.phase === 'lobby' && game.total ? `<button class="btn ghost" data-act="skiprules">Regeln überspringen</button>` : ''}
      ${hasMedia ? `<button class="btn ghost" data-act="m-play">Abspielen</button><button class="btn ghost" data-act="m-pause">Pause</button><button class="btn ghost" data-act="m-restart">Von vorn</button>` : ''}
      <button class="btn ghost" data-act="undo" ${getUndo().length ? '' : 'disabled'}>Rückgängig</button>
    </div>
  </section>`;
}

function finaleStatus() {
  const f = game.final; const i = game.fstep || 0; const st = f.seq[i];
  let now = STEP_LABEL(st, f).replace(/^(Nächste Auszeichnung|Nächste Strafe|Name enthüllen): /, '');
  let who = '';
  if (st.k === 'award' || st.k === 'penalty') {
    const x = st.k === 'award' ? f.awards[st.i] : f.penalties[st.i];
    who = `<p class="solution">${st.show ? 'Auf dem Beamer: ' : 'Noch geheim: '}<b>${esc(x.name)}</b> – ${esc(x.detail)}${x.penalty ? ` · Strafe: ${esc(x.penalty)}` : ''}</p>`;
  }
  if (st.k === 'reveal') { const p = f.top - st.n + 1; const r = f.ranking[p - 1]; now = `Platz ${p}`; who = r ? `<p class="solution">${esc(r.name)} – ${fmtPts(r.score)} Punkte</p>` : ''; }
  const upcoming = f.seq.slice(i + 1).filter((x) => x.k === 'bars' || x.k === 'penaltyIntro' || x.k === 'awardsIntro').map((x) => ({ bars: 'Gewinner', penaltyIntro: 'Strafen', awardsIntro: 'Applaus' }[x.k]));
  return `<p class="cur">Folie ${i + 1} von ${f.seq.length}: ${esc(now)}</p>${who}${upcoming.length ? `<p class="small">Danach: ${upcoming.join(' → ')}</p>` : ''}${!f.top ? '<p class="warn">Niemand hat eine Frage beantwortet – keine Rangliste.</p>' : ''}`;
}

function lobbySettings() {
  const o = getOvr();
  return `<div class="counts" style="align-items:flex-end">
    <div><label class="small" for="o-count">Anzahl Fragen (von ${data.all.length})</label><input type="number" id="o-count" min="1" max="${data.all.length}" value="${data.questions.length}" style="width:100%;font-size:20px;padding:8px 10px;border-radius:10px;border:1px solid rgba(232,198,106,.5);background:rgba(5,8,34,.6);color:#fff"></div>
    <div><label class="small" for="o-sec">Sekunden pro Frage</label><input type="number" id="o-sec" min="5" max="300" value="${data.settings.seconds}" style="width:100%;font-size:20px;padding:8px 10px;border-radius:10px;border:1px solid rgba(232,198,106,.5);background:rgba(5,8,34,.6);color:#fff"></div>
    <div style="flex:0 0 auto;background:none;padding:0"><button class="btn ghost" data-act="ovr">Übernehmen</button></div>
  </div>
  <p class="small" style="margin:14px 0 6px">Punkte</p>
  <div class="row" style="margin-top:0">
    <button class="btn ${data.settings.scoring === 'ladder' ? 'ghost' : ''}" data-act="score-one">1 Punkt pro Frage</button>
    <button class="btn ${data.settings.scoring === 'ladder' ? '' : 'ghost'}" data-act="score-ladder">Steigend wie bei WWM (100 bis ${fmtPts(data.questions.length * 100)})</button>
  </div>
  <p class="small" style="margin-top:8px">Es werden die ersten Fragen nach Nr gespielt. Fragen mit eigener Zeit in der Tabelle behalten diese. Die Intro-Folien passen sich automatisch an.${o.count || o.seconds || o.scoring ? ' <a href="#" data-act="ovr-reset">Zurück auf die Werte aus der Tabelle</a>' : ''}</p>`;
}

let playersOpen = false, pKey = '';
function renderPlayers() {
  const el = $('#ppanel');
  if (!code) { el.classList.add('hidden'); return; } el.classList.remove('hidden');
  const r = game ? computeRanking(players, liveAnswers(), game) : [];
  const pts = new Map(r.map((x) => [x.pid, x.score]));
  const list = [...players].sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
  const k = JSON.stringify([playersOpen, list.map((p) => [p.pid, p.name, pts.get(p.pid)])]);
  if (k === pKey) return; pKey = k;
  el.innerHTML = `<details ${playersOpen ? 'open' : ''}><summary class="gold" style="cursor:pointer;font-weight:600;min-height:32px">Mitspieler (${list.length}) – anzeigen &amp; entfernen</summary>
    ${list.length ? `<ul class="qlist">${list.map((p) => `<li><span class="t">${esc(p.name)}${p.bot ? ' <span class="small">(Test)</span>' : ''}</span><span class="small">${fmtPts(pts.get(p.pid) || 0)} P</span>
      <button class="btn danger" style="min-height:36px;padding:4px 14px;font-size:13px" data-act="kick" data-pid="${esc(p.pid)}" aria-label="${esc(p.name)} entfernen">Entfernen</button></li>`).join('')}</ul>` : '<p class="small">Noch niemand angemeldet.</p>'}
    ${list.some((p) => p.bot) ? '<div class="row"><button class="btn ghost" data-act="kickbots">Alle Testspieler entfernen</button></div>' : ''}
    <p class="small">Entfernte Mitspieler verschwinden vom Beamer und aus der Wertung. Auf ihrem Handy können sie sich neu anmelden, z. B. mit korrigiertem Namen.</p></details>`;
  $('#ppanel details').addEventListener('toggle', (e) => { playersOpen = e.target.open; });
}

function renderQuestions() {
  const k = JSON.stringify([data.source, data.questions.length, data.warnings, loadMsg, game?.qIndex, game?.phase === 'lobby']);
  if (k === qKey) return; qKey = k;
  $('#qpanel').innerHTML = `
    <p class="phase">Fragen · ${data.questions.length} gespielt${data.all && data.all.length !== data.questions.length ? ` (von ${data.all.length})` : ''} · Quelle: ${esc(data.source)}</p>
    ${loadMsg ? `<p class="warn">${esc(loadMsg)}</p>` : ''}
    ${(data.warnings || []).map((w) => `<p class="warn">⚠ ${esc(w)}</p>`).join('')}
    <ul class="qlist">${data.questions.map((x, i) => `<li class="${game && game.qIndex === i ? 'now' : ''}"><span>${i + 1}.</span><span class="fdot" style="background:${FOCUS_COLOR[x.focus] || 'transparent'}" title="${esc(focusName(x.focus, data.settings.couple))}"></span><span class="t">${esc(x.text)}</span><span class="small">${esc(focusName(x.focus, data.settings.couple))}</span><span class="small">${x.type}${x.points !== 1 ? ' · ' + fmtPts(x.points) + ' P' : ''} · ${x.seconds}s · ${LETTERS[x.correct]}</span></li>`).join('')}</ul>
    <label class="small" for="sheet" style="display:block;margin-top:14px">Link zur Google Tabelle</label>
    <input type="text" id="sheet" value="${esc(sheetInput())}" placeholder="https://docs.google.com/spreadsheets/d/…">
    <div class="row"><button class="btn ghost" data-act="reload">Fragen neu laden</button></div>
    ${game && game.phase !== 'lobby' ? `<p class="small">Neu geladene Fragen gelten ab der nächsten Frage. Wenn sich die Anzahl der Fragen ändert, lieber ein neues Spiel anlegen.</p>` : ''}`;
}

function renderExtra() {
  if (detailsOpen === null) detailsOpen = !game;
  $('#extra').innerHTML = `<details ${detailsOpen ? 'open' : ''}>
      <summary>Links, Test &amp; neues Spiel</summary>
      <p class="small">Fragen-Editor: <a href="${link('editor.html')}" target="_blank">${esc(link('editor.html'))}</a></p>
      <p class="small">Beamer (auf dem Laptop öffnen): <a href="${link('show.html')}" target="_blank">${esc(link('show.html'))}</a></p>
      ${code ? `<p class="small">Gäste (steht als QR-Code auf dem Beamer): <a href="${link('index.html', 'g=' + code)}" target="_blank">${esc(link('index.html', 'g=' + code))}</a></p>` : ''}
      <div class="row">
        ${code ? `<button class="btn ghost" data-act="bots">10 Testspieler hinzufügen</button>` : ''}
        ${code ? `<button class="btn ghost" data-act="csv">Ergebnisse als CSV</button>` : ''}
        <button class="btn danger" data-act="new">Neues Spiel anlegen</button>
      </div>
      ${bots.length ? `<p class="small">${bots.length} Testspieler antworten automatisch mit.</p>` : ''}
    </details>`;
  $('#extra details').addEventListener('toggle', (e) => { detailsOpen = e.target.open; });
}

app.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b || busy) return;
  if (b.tagName === 'A') e.preventDefault();
  const act = b.dataset.act;
  busy = true; b.disabled = true;
  try {
    if (act === 'next') { const nx = nextAction(); nx && (await nx.fn()); }
    else if (act === 'new') {
      if (!game || game.phase === 'lobby' || (game.phase === 'finale' && game.final?.seq[game.fstep]?.k === 'end') || confirm('Wirklich ein neues Spiel anlegen? Das laufende Spiel wird beendet.')) { await newGame(); }
    }
    else if (act === 'plus') await go({ endsAt: (game.endsAt || Date.now()) + 15000 }, { undo: false });
    else if (act.startsWith('m-')) await go({ media: { cmd: act.slice(2), n: (game.media?.n || 0) + 1 } }, { undo: false });
    else if (act === 'undo') await undo();
    else if (act === 'skiprules') await go({ phase: 'rules', ruleStep: ruleSlides(game.settings).length - 1 });
    else if (act === 'score-one' || act === 'score-ladder') {
      localStorage.setItem(LS('ovr'), JSON.stringify({ ...getOvr(), scoring: act === 'score-ladder' ? 'ladder' : 'one' })); applyOverrides(); qKey = '';
      if (game && ['lobby', 'rules'].includes(game.phase)) await go({ total: data.questions.length, settings: publicSettings(), mediaList: mediaList(), focusList: focusList(), pointsList: pointsList() }, { undo: false });
    }
    else if (act === 'kick') {
      const p = allPlayers.find((x) => x.pid === b.dataset.pid);
      if (p && confirm(`${p.name} aus dem Spiel entfernen? Die Punkte zählen dann nicht mehr.`)) {
        await be.setPlayer(code, p.pid, { name: p.name, removed: true });
        bots = bots.filter((x) => x.pid !== p.pid); saveBots();
      }
    }
    else if (act === 'kickbots') {
      for (const p of players.filter((x) => x.bot)) await be.setPlayer(code, p.pid, { name: p.name, removed: true });
      bots = []; saveBots();
    }
    else if (act === 'ovr' || act === 'ovr-reset') {
      const o = act === 'ovr' ? { ...getOvr(), count: parseInt($('#o-count').value, 10) || 0, seconds: parseInt($('#o-sec').value, 10) || 0 } : {};
      localStorage.setItem(LS('ovr'), JSON.stringify(o)); applyOverrides(); qKey = '';
      if (game && ['lobby', 'rules'].includes(game.phase)) await go({ total: data.questions.length, settings: publicSettings(), mediaList: mediaList(), focusList: focusList(), pointsList: pointsList() }, { undo: false });
    }
    else if (act === 'bots') await addBots(10);
    else if (act === 'csv') await exportCSV();
    else if (act === 'reload') {
      localStorage.setItem(LS('sheet'), $('#sheet').value.trim());
      await loadData();
      if (game && game.phase === 'lobby') await go({ total: data.questions.length, settings: publicSettings(), mediaList: mediaList(), focusList: focusList(), pointsList: pointsList() }, { undo: false });
      else if (game) await go({ settings: publicSettings(), mediaList: mediaList(), focusList: focusList(), pointsList: pointsList() }, { undo: false });
    }
  } catch (err) { console.error(err); alert('Fehler: ' + err.message); }
  busy = false; render();
});

// ---------------------------------------------------------------- Timer: automatisch sperren
setInterval(() => {
  if (!game) return;
  if (game.phase === 'question') {
    const el = $('#htimer'); if (el) el.textContent = Math.ceil(remainingMs(game) / 1000);
    if (game.endsAt && Date.now() > game.endsAt + 400 && !busy) { busy = true; go({ phase: 'locked' }).finally(() => { busy = false; }); }
  }
}, 250);

// Alle Antworten des Spiels laufend mitlesen – kein extra Abruf beim Auflösen nötig
function refreshAnswers() {
  const i = game && ['intro', 'question', 'locked', 'reveal'].includes(game.phase) ? game.qIndex : -1;
  const ok = new Set(players.map((p) => p.pid));
  answers = i >= 0 ? allAnswers.filter((a) => a.q === i && ok.has(a.pid)) : [];
}
const liveAnswers = () => { const ok = new Set(players.map((p) => p.pid)); return allAnswers.filter((a) => ok.has(a.pid)); };

// ---------------------------------------------------------------- Start
window.addEventListener('qs-error', (e) => {
  let b = document.getElementById('qs-err');
  if (!b) { b = document.createElement('div'); b.id = 'qs-err'; b.className = 'offline'; b.style.cssText = 'position:fixed;left:50%;top:12px;right:auto;bottom:auto;transform:translateX(-50%);font-size:14px;padding:8px 16px;z-index:99;max-width:90vw'; document.body.appendChild(b); }
  const d = String(e.detail || '');
  b.textContent = (d.includes('permission') ? 'Firebase: Zugriff verweigert – Firestore-Regeln prüfen' : 'Firebase-Verbindung gestört – Internet prüfen') + ' (' + d + ')';
});

(async function start() {
  be = await getBackend();
  await loadData();
  loadBots();
  render();
  let unsubPlayers = null;
  be.watchCurrent((c) => {
    if (c === code) return;
    code = c; game = null; ansQ = null; lastBotQ = null; allAnswers = []; answers = [];
    unsubGame && unsubGame(); unsubPlayers && unsubPlayers(); unsubAns && unsubAns();
    unsubAns = be.watchAnswers(c, null, (list) => { allAnswers = list; refreshAnswers(); render(); });
    if (!c) { render(); return; }
    if (localStorage.getItem(LS('botsFor')) !== c) { bots = []; saveBots(); localStorage.setItem(LS('botsFor'), c); }
    unsubPlayers = be.watchPlayers(c, (list) => { allPlayers = list; players = list.filter((p) => !p.removed); refreshAnswers(); render(); });
    unsubGame = be.watchGame(c, (g) => {
      if (!g) return;
      // Eigene Schreibvorgänge kommen als Echo zurück – nur übernehmen, wenn neuer
      if (game && g.hostNow < game.hostNow) return;
      game = g; syncClock({ hostNow: Date.now() });
      refreshAnswers();
      botsReact();
      render();
    });
  });
})();
