// Beamer-Ansicht: zeigt alles groß an. Steuert nichts selbst – folgt nur dem Moderator.
import { getBackend, IS_LOCAL } from './backend.js';
import {
  $, esc, LETTERS, syncClock, remainingMs, mediaPut, mediaAll, mediaKey, fmtPts, ptsWord, ICON,
  focusBadge, focusName, FOCUS_COLOR, coupleNames, ruleSlides, RULE_TITLES, JOKER_INFO, PENALTY_META, DEFAULT_SETTINGS,
} from './common.js';

const stage = $('#stage');
let be, code = null, game = null, players = [], answers = [], ansQ = null, unsubAns = null;
let media = new Map(); const urls = new Map();
let viewKey = '', lastMediaN = null, sound = true, lastRevealStep = -1, lastFstep = null;

const base = location.href.replace(/[^/]*$/, '');
const modeQ = new URLSearchParams(location.search).get('local') === '1' ? '&local=1' : '';
const joinUrl = () => base + 'index.html?g=' + code + modeQ;

// ---------------------------------------------------------------- Töne (WebAudio, keine Dateien nötig)
let ac = null;
function audio() { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { ac = null; } } return ac; }
function tone(freq, dur, type = 'sine', vol = 0.18, when = 0) {
  const a = audio(); if (!a || !sound) return;
  const o = a.createOscillator(); const g = a.createGain(); const t = a.currentTime + when;
  o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
}
const sfx = {
  lock: () => { tone(330, 0.5, 'triangle', 0.2); tone(247, 0.7, 'triangle', 0.15, 0.12); },
  correct: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.9, 'triangle', 0.16, i * 0.09)),
  tick: () => tone(880, 0.08, 'square', 0.05),
  applause: (len = 3) => {
    const a = audio(); if (!a || !sound) return;
    const buf = a.createBuffer(1, a.sampleRate * len, a.sampleRate); const d = buf.getChannelData(0);
    for (let c = 0; c < 260; c++) {
      const start = Math.floor(Math.random() * (d.length - 2000)); const l = 300 + Math.random() * 900; const amp = 0.3 + Math.random() * 0.7;
      for (let i = 0; i < l; i++) d[start + i] += (Math.random() * 2 - 1) * amp * Math.exp(-i / (l / 4));
    }
    for (let i = 0; i < d.length; i++) d[i] *= Math.min(1, i / (a.sampleRate * 0.3), (d.length - i) / (a.sampleRate * 0.8));
    const src = a.createBufferSource(); const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2000; f.Q.value = 0.6;
    const g = a.createGain(); g.gain.value = 0.5; src.buffer = buf; src.connect(f).connect(g).connect(a.destination); src.start();
  },
  fail: () => [392, 370, 349, 311].forEach((f, i) => tone(f, i === 3 ? 1.1 : 0.4, 'sawtooth', 0.07, i * 0.42)),
  drum: (len = 1.6) => {
    const a = audio(); if (!a || !sound) return;
    const buf = a.createBuffer(1, a.sampleRate * len, a.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) { const t = i / a.sampleRate; d[i] = (Math.random() * 2 - 1) * (0.25 + 0.6 * t / len) * (0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 28)); }
    const s = a.createBufferSource(); const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const g = a.createGain(); g.gain.value = 0.35; s.buffer = buf; s.connect(f).connect(g).connect(a.destination); s.start();
    tone(1568, 1.2, 'triangle', 0.12, len); tone(1047, 1.4, 'triangle', 0.14, len);
  },
};

// ---------------------------------------------------------------- Medien
function mediaUrl(name) {
  if (!name) return null;
  if (/^https?:\/\//i.test(name)) return name;
  const k = mediaKey(name);
  if (urls.has(k)) return urls.get(k);
  const f = media.get(k); if (!f) return null;
  const u = URL.createObjectURL(f); urls.set(k, u); return u;
}

async function refreshMedia() {
  try { media = await mediaAll(); } catch (e) { console.error(e); }
  updateSetup();
}

async function ingest(fileList) {
  const files = [...fileList].filter((f) => /^(image|video|audio)\//.test(f.type) || /\.(jpe?g|png|gif|webp|heic|mp4|mov|m4v|webm|mp3|m4a|wav|ogg|aac)$/i.test(f.name));
  $('#t-media').textContent = `Speichere ${files.length} Dateien …`;
  await mediaPut(files, (i, n) => { $('#t-media').textContent = `Speichere ${i} von ${n} …`; });
  await refreshMedia();
}

// ---------------------------------------------------------------- Setup-Übersicht
function updateSetup() {
  const setDot = (id, cls) => { $(id).className = 'dot ' + cls; };
  setDot('#d-conn', 'ok');
  $('#t-conn').textContent = IS_LOCAL ? 'Testmodus – funktioniert nur mit Tabs in diesem Browser' : (navigator.onLine ? 'Online verbunden' : 'Gerade offline');
  if (!IS_LOCAL && !navigator.onLine) setDot('#d-conn', 'warn');
  setDot('#d-game', game ? 'ok' : 'warn');
  $('#t-game').textContent = game ? `Spiel ${code} · ${game.total} Fragen · ${players.length} Mitspieler` : 'Noch kein Spiel – in der Moderation „Neues Spiel anlegen“';
  const need = (game?.mediaList || []).filter((n) => !/^https?:/i.test(n));
  const missing = need.filter((n) => !media.has(mediaKey(n)));
  setDot('#d-media', missing.length ? 'warn' : 'ok');
  $('#t-media').textContent = need.length
    ? `${need.length - missing.length} von ${need.length} benötigten Dateien sind gespeichert (${media.size} insgesamt im Browser)`
    : `Keine Medien in den Fragen (${media.size} Dateien im Browser gespeichert)`;
  $('#t-missing').textContent = missing.length ? 'Fehlt noch: ' + missing.join(', ') : '';
}

function startShow(fs) {
  audio() && ac.resume && ac.resume();
  sound = $('#c-sound').checked;
  $('#setup').classList.add('hidden');
  if (fs && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
}
$('#b-start').onclick = () => startShow(true);
$('#b-nofs').onclick = () => startShow(false);
$('#f-dir').onchange = (e) => ingest(e.target.files);
$('#f-files').onchange = (e) => ingest(e.target.files);
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); }
  if (e.key === 's' || e.key === 'S') { $('#setup').classList.toggle('hidden'); updateSetup(); }
});

// ---------------------------------------------------------------- Bausteine
const answeredCount = () => { const ok = new Set(players.map((p) => p.pid)); return answers.filter((a) => ok.has(a.pid) && a.choice !== null && a.choice !== undefined).length; };

function ladderHtml(big) {
  const n = game.total; const cur = game.qIndex;
  let rows = '';
  for (let i = n - 1; i >= 0; i--) {
    const cls = ['step', i === cur ? 'cur' : '', i < cur ? 'done' : '', (i + 1) % 5 === 0 ? 'milestone' : ''].join(' ');
    const f = (game.focusList || [])[i];
    const dot = f ? `<i class="fd" style="background:${FOCUS_COLOR[f]}"></i>` : '';
    const pts = game.settings.scoring === 'ladder' && game.pointsList ? game.pointsList[i] : null;
    rows += `<div class="${cls}"><span>${i + 1}</span><span class="tag">${dot}${f ? esc(focusName(f, game.settings.couple)) : 'Frage ' + (i + 1)}</span>${pts !== null ? `<span class="lp">${fmtPts(pts)}</span>` : ''}</div>`;
  }
  if (big) return `<div class="bigladder" style="font-size:${n > 10 ? Math.max(0.55, 1.35 * 10.5 / n) : 1.35}rem">${rows}</div>`;
  return `<aside class="ladder" style="font-size:${n > 15 ? Math.max(0.6, 0.95 * 15 / n) : 0.95}rem"><p class="lt">PUNKTELEITER</p>${rows}</aside>`;
}

function timerHtml() {
  return `<div class="timer" id="timer"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="6"/><circle id="ring" cx="50" cy="50" r="46" fill="none" stroke="#E8C66A" stroke-width="6" stroke-linecap="round" stroke-dasharray="289" stroke-dashoffset="0"/></svg><span class="num" id="tnum"></span></div>`;
}

function mediaHtml(q) {
  if (!q.media || q.type === 'text') return '';
  const u = mediaUrl(q.media);
  if (!u) return `<div class="media"><div class="missing">Medium fehlt: <b>${esc(q.media)}</b><br>Am Beamer: Taste S › Medienordner einlesen</div></div>`;
  if (q.type === 'bild') return `<div class="media"><img src="${esc(u)}" alt="Bild zur Frage"></div>`;
  if (q.type === 'video') return `<div class="media"><video id="mel" src="${esc(u)}" playsinline preload="auto"></video></div>`;
  return `<div class="media paused" id="mwrap"><div class="audio"><div class="bars">${Array.from({ length: 16 }, (_, i) => `<i style="animation-delay:${(i * 0.13) % 1}s"></i>`).join('')}</div><span>Hört genau hin …</span></div><audio id="mel" src="${esc(u)}" preload="auto"></audio></div>`;
}

// ---------------------------------------------------------------- Seiten
function viewLobby() {
  const s = game.settings; const prizes = (s.prizes || []).map((p, i) => [i + 1, p]).filter(([, p]) => p);
  stage.className = 'stage center';
  stage.innerHTML = `
    <div class="halo" style="width:46rem;height:46rem"></div><div class="halo" style="width:36rem;height:36rem"></div>
    <p class="kicker">Die große Hochzeits-Quizshow</p>
    <h1 class="title">${esc(s.title)}</h1>
    <div class="divider"><span></span><div class="rings">${ICON.rings}</div><span></span></div>
    <p class="couple">${esc(s.couple)}${s.date ? ' · ' + esc(s.date) : ''}</p>
    <div class="lobby-bottom">
      <div class="joinbox"><div class="qr" id="qr"></div><div>
        <p class="muted" style="margin:0;font-size:1rem">Mitspielen? Handy zücken:</p>
        <p style="margin:.4rem 0 0;font-size:1.6rem;font-weight:600">QR-Code scannen</p>
        <p class="muted" style="margin:.3rem 0 0;font-size:1rem">Einzeln oder als Team – einfach Namen eingeben</p>
      </div></div>
      ${prizes.length ? `<div class="prizes"><p class="kicker" style="font-size:.75rem;margin-bottom:.3rem">Zu gewinnen</p>${prizes.map(([i, p]) => `<div class="row"><b>${i}.</b><span>${esc(p)}</span></div>`).join('')}</div>` : ''}
      <div style="text-align:right"><p class="muted" style="margin:0;font-size:1rem">Schon dabei</p><p class="count-big" id="pcount">0</p><div class="chips" id="chips"></div></div>
    </div>`;
  try {
    const qr = qrcode(0, 'M'); qr.addData(joinUrl()); qr.make();
    $('#qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  } catch (e) { $('#qr').textContent = joinUrl(); }
  updateLobby();
}
function updateLobby() {
  const pc = $('#pcount'); if (!pc) return;
  pc.textContent = players.length;
  const list = [...players].sort((a, b) => (b.joinedAt || 0) - (a.joinedAt || 0));
  const show = list.slice(0, 18);
  $('#chips').innerHTML = show.map((p) => `<span class="chip">${esc(p.name)}</span>`).join('') + (list.length > show.length ? `<span class="chip">+${list.length - show.length}</span>` : '');
}

function miniQr() {
  return `<div class="miniqr"><div class="qr" id="qr"></div><div><b>Noch nicht dabei?</b><span>QR-Code scannen</span></div></div>`;
}
function drawQr() {
  const el = $('#qr'); if (!el) return;
  try { const qr = qrcode(0, 'M'); qr.addData(joinUrl()); qr.make(); el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }
  catch (e) { el.textContent = joinUrl(); }
}

const PICON = { slow: ICON.beer, onesided: ICON.house, none: ICON.dinner };
function penaltyCards(st) {
  const P = st.penalties || DEFAULT_SETTINGS.penalties; const [na, nb] = coupleNames(st.couple);
  return `<div class="rjokers" style="grid-template-columns:repeat(3,minmax(0,1fr))">${['slow', 'onesided', 'none'].map((k) => `<div class="rcard center pen">
    <div class="jicon">${PICON[k]}</div><h3>${PENALTY_META[k].title}</h3><p>${esc(PENALTY_META[k].desc.replace('{a}', na).replace('{b}', nb))}</p>
    <p class="ptext">… ${esc(P[k] || DEFAULT_SETTINGS.penalties[k])}</p></div>`).join('')}</div>`;
}

function viewCheckin() {
  stage.className = 'stage';
  stage.innerHTML = `<div class="checkin">
      <div class="ci-qr"><div class="qr" id="qr"></div></div>
      <div class="ci-side">
        <p class="kicker">Gleich geht’s los mit Frage 1</p>
        <h1 class="title" style="font-size:3.6rem;margin-top:.4rem">Alle dabei?</h1>
        <p class="ci-cap">Jetzt noch schnell scannen – einzeln oder als Team</p>
        <div class="ci-count"><span class="count-big" id="ccount">0</span><span class="muted">sind dabei</span></div>
        <div class="ci-names" id="cnames"></div>
      </div>
    </div>`;
  drawQr(); updateCheckin();
}
function updateCheckin() {
  const c = $('#ccount'); if (!c) return;
  c.textContent = players.length;
  const list = [...players].sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
  const max = 84; const shown = list.slice(0, max);
  const el = $('#cnames');
  el.style.fontSize = list.length > 40 ? '.75rem' : list.length > 20 ? '.9rem' : '1.05rem';
  el.innerHTML = shown.map((p) => `<span class="chip">${esc(p.name)}</span>`).join('') + (list.length > max ? `<span class="chip">+${list.length - max}</span>` : '') + (list.length ? '' : '<span class="muted">Noch niemand – QR-Code scannen!</span>');
}

function viewRules() {
  const st = game.settings; const sl = ruleSlides(st); const i = Math.min(game.ruleStep || 0, sl.length - 1); const k = sl[i];
  if (k === 'qr') return viewCheckin();
  const [na, nb] = coupleNames(st.couple);
  let body = '';
  if (k === 'ablauf') {
    const steps = [
      ['Die Frage', `${game.total} Fragen – erst leicht, dann immer schwerer. Jede Frage dreht sich um eine Person:`,
        `<div class="rchips">${focusBadge('a', st.couple)}${focusBadge('b', st.couple)}${focusBadge('both', st.couple)}</div>`],
      ['Antworten', `Auf dem Handy A, B, C oder D antippen. Ihr habt ${st.seconds || 30} Sekunden – bis dahin könnt ihr eure Antwort noch ändern.`, ''],
      ['Punkte', st.scoring === 'ladder' && game.pointsList ? `Wie bei „Wer wird Millionär“: Frage 1 bringt ${fmtPts(game.pointsList[0])} Punkte, jede weitere mehr – die letzte ${fmtPts(game.pointsList[game.pointsList.length - 1])}. Bei Gleichstand gewinnt, wer schneller war.` : st.onePoint !== false ? 'Jede richtige Antwort bringt 1 Punkt. Bei Gleichstand gewinnt, wer schneller war.' : 'Jede richtige Antwort bringt Punkte – schwere Fragen mehr. Bei Gleichstand gewinnt, wer schneller war.', ''],
    ];
    body = `<div class="rgrid three">${steps.map(([t, d, x], n) => `<div class="rcard"><span class="rnum">${n + 1}</span><h3>${t}</h3><p>${d}</p>${x}</div>`).join('')}</div>`;
  } else if (k === 'joker') {
    const icons = { fifty: ICON.half, audience: ICON.people, double: ICON.double };
    const js = ['fifty', 'audience', 'double'].filter((x) => st.jokers[x]);
    body = `<p class="rlead">Jeder hat jeden Joker <b>einmal</b> im ganzen Spiel – gut überlegen, wann!</p>
      <div class="rjokers" style="grid-template-columns:repeat(${js.length},minmax(0,1fr))">${js.map((x) => `<div class="rcard center"><div class="jicon">${icons[x]}</div><h3>${JOKER_INFO[x].name}</h3><p>${JOKER_INFO[x].text}</p></div>`).join('')}</div>
      <p class="rlead" style="margin-top:1.6rem;font-size:1.1rem">Die Joker-Knöpfe findet ihr während jeder Frage unten auf dem Handy.</p>`;
  } else if (k === 'strafen') {
    body = `<p class="rlead">Wer das Brautpaar nicht gut kennt, muss es jetzt besser kennenlernen:</p>${penaltyCards(st)}
      <p class="rlead" style="margin-top:1.4rem;font-size:1.05rem;color:var(--muted)">Ausgewertet wird am Ende – die Plätze 1 bis 3 sind von den Strafen ausgenommen.</p>`;
  } else {
    const pr = st.prizes || [];
    const has = pr.some(Boolean);
    body = `<div class="podium" style="margin-top:1rem;flex:none">${[2, 1, 3].map((p) => `<div class="pc on"><div class="pz" style="font-size:1.35rem;min-height:3.2em;display:flex;align-items:flex-end;justify-content:center">${pr[p - 1] ? esc(pr[p - 1]) : has ? '' : '[Preis]'}</div>
      <div class="blk" style="height:${p === 1 ? 13 : p === 2 ? 9.5 : 7}rem">${p}</div></div>`).join('')}</div>
      <p class="rlead" style="margin-top:1.4rem">Es gewinnt, wer ${esc(na)} &amp; ${esc(nb)} am besten kennt!</p>`;
  }
  stage.className = 'stage';
  stage.innerHTML = `<p class="kicker" style="text-align:center">Bevor es losgeht · ${i + 1} / ${sl.length}</p>
    <h1 class="title" style="text-align:center;font-size:3.6rem;margin-top:.5rem">${RULE_TITLES[k]}</h1>
    <div class="rbody">${body}</div>${miniQr()}`;
  drawQr();
}

function viewLadder() {
  stage.className = 'stage center';
  stage.innerHTML = `<div style="display:flex;gap:5rem;align-items:center">
      <div style="text-align:left"><p class="kicker">Gleich geht es weiter</p><h1 class="title" style="font-size:5.5rem">Frage ${game.qIndex + 1}</h1>
      <p class="couple" style="font-size:1.6rem">von ${game.total}</p>
      ${(game.focusList || [])[game.qIndex] ? `<div style="margin-top:1.6rem">${focusBadge(game.focusList[game.qIndex], game.settings.couple, 'big')}</div>` : ''}</div>${ladderHtml(true)}</div>`;
}

function viewQuestion() {
  const q = game.q; const hasMedia = q.media && q.type !== 'text';
  stage.className = 'stage';
  stage.innerHTML = `<div class="qlayout ${hasMedia ? 'with-media' : ''}">
    <div class="qmain">
      <div class="qhead"><div style="display:flex;align-items:center;gap:1.2rem"><p class="kicker">Frage ${q.n} von ${game.total}${q.points !== 1 ? ' · ' + fmtPts(q.points) + ' ' + ptsWord(q.points) : ''}</p>${focusBadge(q.focus, game.settings.couple)}</div><p class="muted" style="margin:0" id="acount"></p></div>
      ${timerHtml()}
      ${mediaHtml(q)}
      <div class="qbox"><div class="lozenge"><div class="in">${esc(q.text)}</div></div></div>
      <div class="opts">${q.options.map((o, i) => `<div class="opt" data-i="${i}"><div class="in"><span class="L">${LETTERS[i]}:</span><span>${esc(o)}</span><span class="cnt"></span></div></div>`).join('')}</div>
      <div id="below"><p class="statusline" id="status"></p></div>
    </div>
    ${ladderHtml(false)}
  </div>`;
  const el = $('#mel'); const w = $('#mwrap');
  if (el) { el.onplay = () => w && w.classList.remove('paused'); el.onpause = () => w && w.classList.add('paused'); el.onended = el.onpause; }
  updateQuestion(true);
}

function updateQuestion(first) {
  if (!$('#acount')) return;
  const q = game.q; const ph = game.phase;
  $('#acount').innerHTML = `<b style="color:#fff">${answeredCount()}</b> von ${players.length} haben geantwortet`;
  $('#timer').style.visibility = ph === 'question' || ph === 'locked' ? 'visible' : 'hidden';
  tickTimer();
  const st = $('#status');
  if (ph === 'intro') st.innerHTML = q.type === 'video' ? 'Erst das Video anschauen – gleich geht es los' : 'Erst gut zuhören – gleich geht es los';
  else if (ph === 'question') st.innerHTML = 'Jetzt auf dem Handy antworten!';
  else if (ph === 'locked') st.innerHTML = '<b>Alle Antworten sind eingeloggt</b>';
  if (ph === 'reveal' && game.correct && game.correct[game.qIndex] !== undefined) {
    const c = game.correct[game.qIndex]; const d = game.dist || [0, 0, 0, 0]; const tot = d.reduce((a, b) => a + b, 0);
    document.querySelectorAll('.opt').forEach((el) => {
      const i = +el.dataset.i;
      el.classList.toggle('correct', i === c); el.classList.toggle('dim', i !== c);
      el.querySelector('.cnt').textContent = d[i] ? d[i] + '×' : '';
    });
    const below = $('#below');
    if (!below.dataset.rev) {
      below.dataset.rev = '1';
      below.innerHTML = `<div class="reveal-info"><div class="stat"><b>${d[c]} / ${tot}</b>lagen richtig</div>${game.explanation ? `<div class="story">${esc(game.explanation)}</div>` : ''}</div>`;
      if (!first) sfx.correct();
    }
  } else {
    document.querySelectorAll('.opt').forEach((el) => { el.classList.remove('correct', 'dim'); el.querySelector('.cnt').textContent = ''; });
    const below = $('#below'); if (below.dataset.rev) { delete below.dataset.rev; below.innerHTML = '<p class="statusline" id="status"></p>'; updateQuestion(true); }
  }
}

let lastTick = null;
function tickTimer() {
  const n = $('#tnum'); if (!n || !game) return;
  const total = (game.duration || game.q?.seconds || 30) * 1000;
  const r = game.phase === 'question' ? remainingMs(game) : 0;
  const s = Math.ceil(r / 1000);
  n.textContent = s;
  $('#timer').classList.toggle('low', s <= 5);
  $('#ring').setAttribute('stroke-dashoffset', String(289 * (1 - Math.min(1, r / total))));
  if (game.phase === 'question' && s <= 5 && s > 0 && lastTick !== s) { lastTick = s; sfx.tick(); }
}

function finalTop() { const f = game.final; return f ? f.ranking.slice(0, f.top) : []; }

function viewFinalBars() {
  const top = finalTop();
  stage.className = 'stage';
  if (!top.length) { stage.className = 'stage center'; stage.innerHTML = `<h1 class="title">Niemand hat mitgespielt</h1>`; return; }
  const max = Math.max(...top.map((r) => r.score), 1);
  const cols = [...top].reverse();
  stage.innerHTML = `
    <p class="kicker" style="text-align:center">Die Gewinner · Teil 1</p>
    <h1 class="title" style="text-align:center;font-size:3rem;margin-top:.6rem">${esc(game.settings.title)}</h1>
    <p class="muted" style="text-align:center;margin:.5rem 0 0;font-size:1.1rem">Die Top ${top.length} – noch ohne Namen</p>
    <div class="final-bars">${cols.map((r) => `<div class="col"><div class="who">?</div><div class="bar ${r.place <= 3 ? 'top3' : ''}" data-h="${10 + 72 * r.score / max}"><b>${fmtPts(r.score)}</b><small>${ptsWord(r.score)}</small></div></div>`).join('')}</div>
    <div class="final-places">${cols.map((r) => `<span>Platz ${r.place}</span>`).join('')}</div>`;
  const els = [...stage.querySelectorAll('.final-bars .col')];
  els.forEach((c, i) => setTimeout(() => { c.classList.add('grown'); c.querySelector('.bar').style.height = c.querySelector('.bar').dataset.h + '%'; sfx.tick(); }, 500 + i * 650));
  setTimeout(() => sfx.correct(), 700 + els.length * 650);
}

function viewFinalReveal() {
  const top = finalTop(); const n = top.length; const s = game.revealStep || 0;
  const isOn = (p) => p > n - s;
  const prizes = game.settings.prizes || [];
  const listRows = top.filter((r) => r.place > 3);
  const fresh = n - s + 1;
  stage.className = 'stage';
  const podium = [2, 1, 3].filter((p) => p <= n).map((p) => {
    const r = top[p - 1]; const on = isOn(p);
    return `<div class="pc ${on ? 'on' : ''}"><div class="av">${on ? esc(r.name.trim().charAt(0).toUpperCase()) : '?'}</div>
      <div class="nm">${on ? esc(r.name) : '? ? ?'}</div><div class="muted">${on ? fmtPts(r.score) + ' ' + ptsWord(r.score) : 'noch geheim'}</div>
      <div class="pz">${prizes[p - 1] ? esc(prizes[p - 1]) : ''}</div>
      <div class="blk" style="height:${p === 1 ? 15 : p === 2 ? 11 : 8}rem">${p}</div></div>`;
  }).join('');
  stage.innerHTML = `<div class="reveal-layout">
    <div class="reveal-list" style="font-size:${listRows.length > 8 ? Math.max(0.55, 8 / listRows.length) : 1}em">
      <p class="kicker">Die Gewinner · Teil 2</p>
      <h2 class="serif" style="font-size:2.2rem;margin:.4rem 0 1rem;line-height:1.15">Die Namen werden enthüllt</h2>
      ${listRows.map((r) => isOn(r.place)
    ? `<div class="row" style="${r.place === fresh ? '' : 'animation:none'}"><span class="p">${r.place}.</span><span class="n">${esc(r.name)}</span><span class="s">${fmtPts(r.score)} ${ptsWord(r.score)}</span></div>`
    : `<div class="row pending"><span class="p">${r.place}.</span><span class="n">? ? ?</span></div>`).join('')}
    </div>
    <div class="podium">${podium}</div>
  </div>`;
  stage.querySelectorAll('.podium .pc.on').forEach((el) => {
    const p = +el.querySelector('.blk').textContent;
    if (p !== fresh) { el.querySelector('.av').style.animation = 'none'; el.querySelector('.nm').style.animation = 'none'; }
  });
  if (lastRevealStep !== -1 && s > lastRevealStep) { fresh <= 3 ? sfx.drum(fresh === 1 ? 2.4 : 1.6) : sfx.tick(); }
  lastRevealStep = s;
}

function viewJokers() {
  const st = game.final?.jokers || []; const jk = game.settings.jokers || {};
  const kinds = [['fifty', '50:50', '#E8C66A'], ['audience', 'Publikum', '#7FB8FF'], ['double', 'Doppelte Punkte', '#E3A6B4']].filter(([k]) => jk[k]);
  const sum = (x) => kinds.reduce((a, [k]) => a + (x[k] || 0), 0);
  const max = Math.max(1, ...st.map(sum));
  const best = st.reduce((b, x) => (sum(x) > sum(b) ? x : b), st[0] || { q: 0 });
  const totals = kinds.map(([k, l]) => `${l}: ${st.reduce((a, x) => a + (x[k] || 0), 0)}×`).join(' · ');
  stage.className = 'stage';
  stage.innerHTML = `<p class="kicker" style="text-align:center">Statistik</p>
    <h1 class="title" style="text-align:center;font-size:3rem;margin-top:.6rem">Wo wurde am meisten gejokert?</h1>
    <p class="couple" style="text-align:center;font-size:1.5rem">${sum(best) ? `Bei Frage ${best.q + 1} – ${sum(best)} Joker` : 'Niemand hat einen Joker benutzt'}</p>
    <div class="jstats">${st.map((x) => `<div class="col ${x === best && sum(x) ? 'max' : ''}"><span class="num">${sum(x) || ''}</span>
      <div class="stack" style="height:${(sum(x) / max) * 85}%">${kinds.map(([k, , c]) => `<i style="background:${c};height:${sum(x) ? (x[k] || 0) / sum(x) * 100 : 0}%"></i>`).join('')}</div><span class="lbl">F${x.q + 1}</span></div>`).join('')}</div>
    <div class="legend">${kinds.map(([, l, c]) => `<span><i style="background:${c}"></i>${l}</span>`).join('')}<span>${totals}</span></div>`;
}

function viewFocus() {
  const st = game.final?.focus || {}; const [na, nb] = coupleNames(game.settings.couple);
  const items = [['a', na, ICON.person], ['b', nb, ICON.person], ['both', 'Zusammen', ICON.rings]].map(([k, l, ic]) => {
    const x = st[k] || { right: 0, total: 0 }; return { k, l, ic, pct: x.total ? Math.round((x.right / x.total) * 100) : null, ...x };
  });
  const valid = items.filter((i) => i.pct !== null);
  const best = valid.reduce((b, i) => (b && b.pct >= i.pct ? b : i), null);
  const tie = best && valid.filter((i) => i.pct === best.pct).length > 1;
  const headline = !best ? '' : tie ? 'Gleichstand – ihr kennt beide gleich gut!' : best.k === 'both' ? 'Als Paar kennt ihr sie am besten' : `Die Gäste kennen ${esc(best.l)} am besten`;
  stage.className = 'stage';
  stage.innerHTML = `<p class="kicker" style="text-align:center">Statistik</p>
    <h1 class="title" style="text-align:center;font-size:3rem;margin-top:.6rem">Wen kennt ihr am besten?</h1>
    <p class="couple" style="text-align:center;font-size:1.5rem">${headline}</p>
    <div class="fstats">${items.map((i) => `<div class="fc ${best && !tie && i === best ? 'win' : ''}" style="--fc:${FOCUS_COLOR[i.k]}">
      <div class="fill" data-h="${i.pct || 0}"></div>
      <span class="pct">${i.pct === null ? '–' : i.pct + ' %'}</span>
      <span class="nm">${i.ic}${esc(i.l)}</span>
      <span class="sub">${i.total ? `${i.right} von ${i.total} Antworten richtig` : 'keine Fragen'}</span></div>`).join('')}</div>`;
  setTimeout(() => stage.querySelectorAll('.fstats .fill').forEach((f) => { f.style.height = f.dataset.h + '%'; }), 300);
  setTimeout(() => sfx.correct(), 1600);
}

const AICON = { jokerblitz: ICON.half, blitz: ICON.bolt, strom: ICON.wave };
function viewAwardsIntro() {
  const f = game.final;
  stage.className = 'stage center';
  stage.innerHTML = `<p class="kicker">Die Auswertung</p><h1 class="title" style="font-size:4rem">Applaus für besondere Leistungen</h1>
    <div class="rjokers" style="grid-template-columns:repeat(${f.awards.length},minmax(0,1fr));max-width:60rem;margin-top:2.6rem">${f.awards.map((a) => `<div class="rcard center"><div class="jicon">${AICON[a.id] || ICON.trophy}</div><h3>${esc(a.title)}</h3><p>${esc(a.desc)}</p></div>`).join('')}</div>`;
}
function viewPenaltyIntro() {
  stage.className = 'stage center';
  stage.innerHTML = `<p class="kicker">Jetzt wird’s ernst</p><h1 class="title" style="font-size:4rem">Wissenslücken schließen</h1>
    <p class="rlead" style="margin-top:1rem">Diese drei lernen das Brautpaar jetzt besser kennen:</p>${penaltyCards(game.settings)}`;
}
function viewCard(kind, i, show, fresh) {
  const f = game.final; const list = kind === 'award' ? f.awards : f.penalties; const x = list[i];
  const icon = kind === 'award' ? AICON[x.id] || ICON.trophy : PICON[x.id];
  stage.className = 'stage center';
  stage.innerHTML = `<p class="kicker">${kind === 'award' ? 'Applaus für besondere Leistungen' : 'Wissenslücken schließen'} · ${i + 1} / ${list.length}</p>
    <div class="acard ${kind}">
      <div class="jicon big">${icon}</div>
      <h1 class="title" style="font-size:4rem;margin-top:1rem">${esc(x.title)}</h1>
      <p class="rlead">${esc(x.desc)}</p>
      <div class="awho ${show ? 'on' : ''} ${show && fresh ? 'fresh' : ''}">${show ? esc(x.name) : '? ? ?'}</div>
      <p class="adetail">${show ? esc(x.detail) : kind === 'award' ? 'Trommelwirbel …' : 'Wer ist es wohl …'}</p>
      ${kind === 'penalty' ? `<div class="ptag">${PICON[x.id]}<span>${show ? esc(x.name) + ' ' : '… '}${esc(x.penalty)}</span></div>` : ''}
    </div>`;
  if (show && fresh) { if (kind === 'award') { sfx.correct(); setTimeout(() => sfx.applause(), 300); } else sfx.fail(); }
  else if (!show && fresh) sfx.drum(1.2);
}

function viewEnd() {
  const top = finalTop().slice(0, 3); const prizes = game.settings.prizes || [];
  stage.className = 'stage center';
  stage.innerHTML = `<div class="halo" style="width:46rem;height:46rem"></div>
    <p class="kicker">Danke fürs Mitspielen!</p>
    <h1 class="title">${esc(game.settings.couple)}</h1>
    <div class="divider"><span></span><div class="rings">${ICON.rings}</div><span></span></div>
    <div style="display:flex;gap:2rem;margin-top:2.5rem">${top.map((r) => `<div class="prizes" style="min-width:16rem;align-items:center;text-align:center">
      <span class="serif gold" style="font-size:2.6rem">${r.place}.</span><b style="font-size:1.5rem">${esc(r.name)}</b><span class="muted">${fmtPts(r.score)} ${ptsWord(r.score)}</span>${prizes[r.place - 1] ? `<span class="gold">${esc(prizes[r.place - 1])}</span>` : ''}</div>`).join('')}</div>
    <p class="couple" style="font-size:1.4rem;margin-top:2.5rem">Und jetzt: auf das Brautpaar!</p>`;
}

function viewWaiting(msg) {
  stage.className = 'stage center';
  stage.innerHTML = `<p class="kicker">Hochzeits-Quizshow</p><h1 class="title" style="font-size:3rem">${esc(msg)}</h1>`;
}

// ---------------------------------------------------------------- Steuerung
function render() {
  updateSetup();
  if (!game) { viewKey = 'none'; viewWaiting('Warte auf die Moderation …'); return; }
  const ph = game.phase;
  const qPhases = ['intro', 'question', 'locked', 'reveal'];
  const key = qPhases.includes(ph) ? 'q' + game.qIndex : ph === 'finale' ? 'f' + game.fstep : ph === 'rules' ? 'r' + game.ruleStep : ph + game.qIndex;
  if (key !== viewKey) {
    viewKey = key;
    if (ph === 'lobby') viewLobby();
    else if (ph === 'rules') viewRules();
    else if (ph === 'ladder') viewLadder();
    else if (qPhases.includes(ph)) viewQuestion();
    else if (ph === 'finale') {
      const st = (game.final?.seq || [])[game.fstep || 0] || { k: 'end' };
      const fresh = lastFstep !== null && (game.fstep || 0) > lastFstep; lastFstep = game.fstep || 0;
      if (st.k === 'focus') viewFocus();
      else if (st.k === 'jokers') viewJokers();
      else if (st.k === 'awardsIntro') viewAwardsIntro();
      else if (st.k === 'award') viewCard('award', st.i, st.show, fresh);
      else if (st.k === 'penaltyIntro') viewPenaltyIntro();
      else if (st.k === 'penalty') viewCard('penalty', st.i, st.show, fresh);
      else if (st.k === 'bars') viewFinalBars();
      else if (st.k === 'reveal') viewFinalReveal();
      else viewEnd();
    }
  } else if (qPhases.includes(ph)) updateQuestion(false);
  else if (ph === 'lobby') updateLobby();
  handleMedia();
}

let lastPhase = null;
function handleMedia() {
  const el = $('#mel');
  const m = game.media || { n: 0 };
  if (lastPhase !== game.phase) {
    if (game.phase === 'locked' && lastPhase === 'question') sfx.lock();
    lastPhase = game.phase;
  }
  if (lastMediaN === null) { lastMediaN = m.n; return; }
  if (m.n === lastMediaN) return;
  lastMediaN = m.n;
  if (!el) return;
  if (m.cmd === 'play') el.play().catch((e) => console.warn(e));
  else if (m.cmd === 'pause') el.pause();
  else if (m.cmd === 'restart') { el.currentTime = 0; el.play().catch(() => {}); }
}

function watchAnswersFor(i) {
  if (ansQ === i) return;
  unsubAns && unsubAns(); answers = []; ansQ = i;
  if (i >= 0) unsubAns = be.watchAnswers(code, i, (list) => { answers = list; if (game && ['intro', 'question', 'locked', 'reveal'].includes(game.phase)) updateQuestion(false); });
}

setInterval(() => { if (game && game.phase === 'question') tickTimer(); }, 200);
window.addEventListener('online', updateSetup); window.addEventListener('offline', updateSetup);

window.addEventListener('qs-error', (e) => {
  let b = document.getElementById('qs-err');
  if (!b) { b = document.createElement('div'); b.id = 'qs-err'; b.className = 'offline'; b.style.cssText = 'position:fixed;left:50%;top:12px;right:auto;bottom:auto;transform:translateX(-50%);font-size:14px;padding:8px 16px;z-index:99;max-width:90vw'; document.body.appendChild(b); }
  const d = String(e.detail || '');
  b.textContent = (d.includes('permission') ? 'Firebase: Zugriff verweigert – Firestore-Regeln prüfen' : 'Firebase-Verbindung gestört – Internet prüfen') + ' (' + d + ')';
});

(async function start() {
  if (IS_LOCAL) { const b = document.createElement('div'); b.className = 'testbadge'; b.textContent = 'TESTMODUS'; document.body.appendChild(b); }
  be = await getBackend();
  await refreshMedia();
  render();
  let unsubGame = null, unsubPlayers = null;
  be.watchCurrent((c) => {
    if (c === code) return;
    code = c; game = null; viewKey = ''; ansQ = null; lastMediaN = null; lastRevealStep = -1; lastFstep = null;
    unsubGame && unsubGame(); unsubPlayers && unsubPlayers(); unsubAns && unsubAns();
    if (!c) { render(); return; }
    unsubPlayers = be.watchPlayers(c, (l) => { players = l.filter((p) => !p.removed); if (game && game.phase === 'rules') updateCheckin(); if (game && game.phase === 'lobby') updateLobby(); else if (game) updateQuestion(false); updateSetup(); });
    unsubGame = be.watchGame(c, (g) => {
      game = g; if (!g) { render(); return; }
      syncClock(g);
      watchAnswersFor(['intro', 'question', 'locked', 'reveal'].includes(g.phase) ? g.qIndex : -1);
      render();
    });
  });
})();
