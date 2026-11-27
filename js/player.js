// Handy-Ansicht der Gäste: anmelden, antworten, Joker, eigene Punkte.
import { getBackend, IS_LOCAL } from './backend.js';
import { $, esc, clean, uid, LETTERS, syncClock, remainingMs, scoreOf, usedJokers, fmtPts, ptsWord, ICON, focusBadge, ruleSlides, RULE_TITLES, JOKER_INFO } from './common.js';

const app = $('#app');
let be, code = new URLSearchParams(location.search).get('g'), game = null, me = null;
const mine = new Map(); // qIndex -> Antwort
let audienceView = null; // { q, dist }
let viewKey = '', joining = false, err = '';

// ?p=2 usw. erlaubt mehrere Testspieler im selben Browser
const slot = new URLSearchParams(location.search).get('p') || '';
const store = () => 'qs-player:' + code + (slot ? ':' + slot : '');
const loadMe = () => { try { return JSON.parse(localStorage.getItem(store()) || 'null'); } catch { return null; } };

// ---------- Bildschirm wach halten
let wake = null;
async function keepAwake() { try { if ('wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch { /* egal */ } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });

const myScore = () => { let s = 0; for (const a of mine.values()) s += scoreOf(a, game); return s; };
const used = () => usedJokers([...mine.values()]);
const cur = () => (game ? mine.get(game.qIndex) : null);
const canAnswer = () => game && game.phase === 'question' && remainingMs(game) > 0;

async function save(patch) {
  const q = game.qIndex; const prev = mine.get(q) || { q, pid: me.pid, choice: null, j: {} };
  const next = { ...prev, ...patch, j: { ...(prev.j || {}), ...(patch.j || {}) } };
  mine.set(q, next); render(true);
  try { await be.setAnswer(code, q, me.pid, clean({ choice: next.choice ?? null, ms: next.ms ?? null, jms: next.jms ?? null, at: Date.now(), j: next.j })); }
  catch (e) { console.error(e); err = 'Antwort konnte nicht gesendet werden – bitte nochmal tippen'; render(true); }
}

// ---------- Ansichten
function top(extra = '') {
  return `<div class="top"><span>${me ? `Hallo, <strong style="color:#fff">${esc(me.name)}</strong>` : ''}</span>${extra}</div>`;
}
const ptsPill = () => `<span class="pill">${fmtPts(myScore())} ${ptsWord(myScore())}</span>`;

function viewJoin() {
  const s = game?.settings || {};
  app.innerHTML = `
    <p class="kicker" style="text-align:center;margin-top:18px;font-size:12px">Die große Hochzeits-Quizshow</p>
    <h1>${esc(s.title || 'Wer kennt das Brautpaar am besten?')}</h1>
    <p class="serif gold" style="text-align:center;font-size:20px;margin:10px 0 0">${esc(s.couple || '')}</p>
    <form id="join" autocomplete="off">
      <label for="name">Dein Name oder Teamname</label>
      <input type="text" id="name" maxlength="30" placeholder="z. B. Tante Gabi oder Tisch 4" required>
      <button class="btn" type="submit">Mitspielen</button>
      <p class="err" id="err">${esc(err)}</p>
    </form>
    <p class="foot">Pro Handy ein Mitspieler – als Team einfach gemeinsam auf ein Handy schauen.</p>`;
  $('#join').onsubmit = async (e) => {
    e.preventDefault();
    const name = $('#name').value.trim().replace(/\s+/g, ' ');
    if (!name) return;
    if (joining) return; joining = true;
    try {
      me = { pid: uid(), name };
      await be.setPlayer(code, me.pid, { name, joinedAt: Date.now() });
      localStorage.setItem(store(), JSON.stringify(me)); err = '';
      keepAwake(); window.__watchMe && window.__watchMe();
      render();
    } catch (e2) { me = null; err = 'Anmeldung fehlgeschlagen – Internet prüfen und nochmal versuchen'; joining = false; viewKey = ''; render(); }
    joining = false;
  };
}

function prizesHtml() {
  const p = (game.settings.prizes || []).map((x, i) => [i + 1, x]).filter(([, x]) => x);
  if (!p.length) return '';
  return `<div style="margin-top:22px;border:1px solid rgba(232,198,106,.4);border-radius:14px;padding:14px 16px;text-align:left">
    <p class="kicker" style="font-size:11px;margin-bottom:8px">Zu gewinnen</p>${p.map(([i, x]) => `<p style="margin:4px 0"><b class="gold serif">${i}.</b> ${esc(x)}</p>`).join('')}</div>`;
}

function viewMessage(big, small, extra = '') {
  app.innerHTML = `${top(ptsPill())}<div class="msg"><p class="big">${big}</p><p class="muted">${small}</p>${extra}</div>`;
}

function optionButtons(mode) {
  const q = game.q; const a = cur(); const hidden = a?.j?.fifty ? game.fifty || [] : [];
  const correct = game.correct ? game.correct[game.qIndex] : undefined;
  const aud = audienceView && audienceView.q === game.qIndex ? audienceView.dist : null;
  const tot = aud ? aud.reduce((x, y) => x + y, 0) : 0;
  return `<div class="answers">${q.options.map((o, i) => {
    const cls = ['ans', a && a.choice === i ? 'sel' : '', hidden.includes(i) ? 'gone' : '', mode === 'reveal' && i === correct ? 'right' : ''].join(' ');
    const dis = mode !== 'answer' || hidden.includes(i) ? 'disabled' : '';
    const bar = aud && !hidden.includes(i) ? `<span class="bar">${tot ? Math.round((aud[i] / tot) * 100) : 0} %</span>` : '';
    return `<button type="button" class="${cls}" data-i="${i}" ${dis}><b>${LETTERS[i]}</b><span>${esc(o)}</span>${bar}</button>`;
  }).join('')}</div>`;
}

function jokerButtons() {
  const jk = game.settings.jokers || {}; const u = used(); const a = cur() || { j: {} };
  const list = [['fifty', '50:50', ICON.half], ['audience', 'Publikum', ICON.people], ['double', 'Doppelt', ICON.double]].filter(([k]) => jk[k]);
  if (!list.length) return '';
  return `<div class="jokers">${list.map(([k, l, ic]) => {
    const onNow = a.j && a.j[k];
    const dis = onNow || u[k] || !canAnswer() ? 'disabled' : '';
    return `<button type="button" class="joker ${onNow ? 'on' : ''}" data-j="${k}" ${dis} aria-label="Joker ${l}">${ic}<span>${onNow ? (k === 'double' ? 'Doppelt aktiv' : l) : u[k] ? 'verbraucht' : l}</span></button>`;
  }).join('')}</div>`;
}

function viewQuestion() {
  const q = game.q; const ph = game.phase; const a = cur();
  const mode = ph === 'question' && canAnswer() ? 'answer' : ph === 'reveal' ? 'reveal' : 'locked';
  let foot = '';
  if (ph === 'intro') foot = q.type === 'video' ? 'Schau aufs Video – gleich kannst du antworten' : 'Hör gut zu – gleich kannst du antworten';
  else if (mode === 'answer') foot = a && a.choice !== null && a.choice !== undefined ? `Antwort ${LETTERS[a.choice]} eingeloggt – änderbar bis die Zeit abläuft` : 'Tippe auf deine Antwort';
  else if (ph !== 'reveal') foot = a && a.choice !== null && a.choice !== undefined ? `Antwort ${LETTERS[a.choice]} ist eingeloggt` : 'Leider keine Antwort abgegeben';
  let verdict = '';
  if (ph === 'reveal' && game.correct && game.correct[game.qIndex] !== undefined) {
    const c = game.correct[game.qIndex]; const got = a ? scoreOf(a, game) : 0;
    if (!a || a.choice === null || a.choice === undefined) verdict = `<div class="verdict none"><p class="v">Keine Antwort</p><p>Richtig war ${LETTERS[c]}</p></div>`;
    else if (got > 0) verdict = `<div class="verdict ok"><p class="v">Richtig! +${fmtPts(got)} ${ptsWord(got)}</p><p>Du hast jetzt ${fmtPts(myScore())} ${ptsWord(myScore())}</p></div>`;
    else verdict = `<div class="verdict no"><p class="v">Leider falsch</p><p>Richtig war ${LETTERS[c]} · Du hast ${fmtPts(myScore())} ${ptsWord(myScore())}</p></div>`;
  }
  app.innerHTML = `${top(`<span class="pill">Frage ${q.n}/${game.total}</span>`)}
    ${q.focus ? `<div class="fwrap">${focusBadge(q.focus, game.settings.couple)}</div>` : ''}
    ${ph === 'question' ? `<div class="ptimer" id="pt"></div>` : ''}
    <p class="qtext">${esc(q.text)}</p>
    ${q.type !== 'text' ? `<p class="muted" style="text-align:center;font-size:13px;margin:6px 0 0">${q.type === 'bild' ? 'Das Bild' : q.type === 'video' ? 'Das Video' : 'Den Ton'} gibt es auf dem großen Bildschirm</p>` : ''}
    ${verdict}
    ${optionButtons(mode)}
    ${ph === 'question' ? jokerButtons() : ''}
    <p class="err">${esc(err)}</p>
    <p class="foot">${foot}${ph !== 'reveal' ? ` · ${fmtPts(myScore())} ${ptsWord(myScore())}` : ''}</p>`;
  tick();
}

function viewRules() {
  const st = game.settings; const sl = ruleSlides(st); const k = sl[Math.min(game.ruleStep || 0, sl.length - 1)];
  let body = '';
  if (k === 'qr') body = `<p>Gleich geht’s los mit Frage 1 – lass diese Seite offen.</p><p class="muted" style="margin-top:12px">Sitzt jemand neben dir, der noch nicht mitspielt? Der QR-Code steht auf dem Beamer.</p>`;
  else if (k === 'strafen') {
    const P = st.penalties || {};
    body = `<p>Wer das Brautpaar nicht gut kennt, muss es besser kennenlernen:</p>
      <p style="margin-top:12px"><b>Die Schnecke</b> (am langsamsten) ${esc(P.slow || '')}</p>
      <p style="margin-top:8px"><b>Kennt nur eine/n</b> ${esc(P.onesided || '')}</p>
      <p style="margin-top:8px"><b>Größte Wissenslücke</b> ${esc(P.none || '')}</p>
      <p class="muted" style="margin-top:12px">Plätze 1–3 sind ausgenommen.</p>`;
  } else if (k === 'ablauf') body = `<p>Frage erscheint auf dem Beamer – du tippst hier A, B, C oder D. ${st.seconds || 30} Sekunden Zeit, Antwort änderbar.</p><p style="margin-top:12px">${st.scoring === 'ladder' && game.pointsList ? `Steigende Punkte wie bei WWM: von ${fmtPts(game.pointsList[0])} bis ${fmtPts(game.pointsList[game.pointsList.length - 1])} Punkte.` : st.onePoint !== false ? '1 Punkt pro richtiger Antwort.' : 'Punkte für jede richtige Antwort.'}</p>`;
  else if (k === 'joker') {
    const icons = { fifty: ICON.half, audience: ICON.people, double: ICON.double };
    body = ['fifty', 'audience', 'double'].filter((x) => st.jokers[x]).map((x) => `<div style="display:flex;gap:12px;align-items:flex-start;text-align:left;margin-top:14px"><span style="width:26px;color:var(--gold);flex-shrink:0">${icons[x]}</span><span><b>${JOKER_INFO[x].name}</b><br><span class="muted">${JOKER_INFO[x].text}</span></span></div>`).join('') + '<p class="muted" style="margin-top:14px">Jeder Joker einmal pro Spiel.</p>';
  } else body = prizesHtml() || '<p class="muted">Die Top 3 gewinnen!</p>';
  app.innerHTML = `${top(ptsPill())}<div class="msg"><p class="kicker" style="font-size:11px">Bevor es losgeht</p><p class="big" style="margin-top:8px">${k === 'qr' ? 'Du bist dabei!' : RULE_TITLES[k]}</p><div style="font-size:16px;line-height:1.45">${body}</div></div>`;
}

function viewFinale() {
  const f = game.final || {}; const st = (f.seq || [])[game.fstep || 0] || { k: 'end' };
  if (st.k === 'end') return viewEnd();
  if (st.k === 'penalty' && st.show && f.penalties[st.i].pid === me.pid) {
    const x = f.penalties[st.i];
    return viewMessage('Oh oh …', `${esc(x.title)}: ${esc(me.name)} ${esc(x.penalty)}.`, '<p class="muted" style="margin-top:16px">Wissenslücken schließen – viel Spaß!</p>');
  }
  if (st.k === 'award' && st.show && f.awards[st.i].pid === me.pid) {
    const x = f.awards[st.i];
    return viewMessage('Applaus für dich!', `${esc(x.title)} – ${esc(x.detail)}`);
  }
  const what = { focus: 'Statistik', jokers: 'Statistik', awardsIntro: 'Applaus für besondere Leistungen', award: 'Applaus für besondere Leistungen', penaltyIntro: 'Wissenslücken schließen', penalty: 'Wissenslücken schließen', bars: 'Die Gewinner', reveal: 'Die Gewinner' }[st.k] || 'Das Finale';
  viewMessage(what, 'Schau zum Beamer!', `<p class="score" style="margin-top:24px">${fmtPts(myScore())}</p><p class="muted">${ptsWord(myScore())} hast du gesammelt</p>`);
}

function viewEnd() {
  const r = (game.final?.ranking || []).find((x) => x.pid === me.pid);
  const prize = r && r.place <= 3 ? (game.settings.prizes || [])[r.place - 1] : '';
  if (!r) return viewMessage('Danke fürs Mitspielen!', 'Du hast keine Frage beantwortet.');
  viewMessage(`Platz ${r.place}`, `von ${game.final.ranking.length} · ${fmtPts(r.score)} ${ptsWord(r.score)} · ${r.right} richtig`,
    `${r.place <= 3 ? `<p class="serif gold" style="font-size:22px;margin-top:20px">Glückwunsch!${prize ? '<br>' + esc(prize) : ''}</p>` : ''}<p class="muted" style="margin-top:20px">Danke fürs Mitspielen – und jetzt: auf ${esc(game.settings.couple)}!</p>`);
}

function render(force) {
  if (!game) { app.innerHTML = `<div class="msg"><p class="big">Noch kein Spiel</p><p class="muted">Gleich geht es los – Seite offen lassen.</p></div>`; viewKey = ''; return; }
  if (!me) { if (viewKey !== 'join') { viewKey = 'join'; viewJoin(); } return; }
  const a = cur();
  const key = [game.phase, game.qIndex, game.ruleStep, game.fstep, game.revealStep >= (game.final?.top || 0), a ? JSON.stringify([a.choice, a.j]) : '', audienceView ? audienceView.q : '', canAnswer(), err].join('|');
  if (!force && key === viewKey) return;
  viewKey = key;
  const ph = game.phase;
  if (ph === 'rules') viewRules();
  else if (ph === 'lobby') viewMessage(`Du bist dabei!`, 'Gleich geht es los – schau zum Beamer.', prizesHtml());
  else if (ph === 'ladder') viewMessage(`Frage ${game.qIndex + 1}`, `von ${game.total} kommt gleich …`, (game.focusList || [])[game.qIndex] ? `<div style="margin-top:18px">${focusBadge(game.focusList[game.qIndex], game.settings.couple)}</div>` : '');
  else if (['intro', 'question', 'locked', 'reveal'].includes(ph) && game.q) viewQuestion();
  else if (ph === 'finale') viewFinale();
  else viewMessage('Das große Finale!', 'Schau zum Beamer – gleich wird enthüllt, wer das Brautpaar am besten kennt.', `<p class="score" style="margin-top:24px">${fmtPts(myScore())}</p><p class="muted">${ptsWord(myScore())} hast du gesammelt</p>`);
}

function tick() {
  const el = $('#pt'); if (!el || !game) return;
  const s = Math.ceil(remainingMs(game) / 1000);
  el.textContent = s; el.classList.toggle('low', s <= 5);
  if (s <= 0) render();
}
setInterval(tick, 250);

app.addEventListener('click', async (e) => {
  if (!game || !me) return;
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  err = '';
  if (b.dataset.i !== undefined && canAnswer()) {
    const ms = Math.max(0, (game.duration || 30) * 1000 - remainingMs(game));
    await save({ choice: +b.dataset.i, ms });
  } else if (b.dataset.j && canAnswer()) {
    const k = b.dataset.j;
    if (used()[k]) return;
    if (!(cur() || {}).jms) { const prev = mine.get(game.qIndex) || { q: game.qIndex, pid: me.pid, choice: null, j: {} }; mine.set(game.qIndex, { ...prev, jms: Math.max(0, (game.duration || 30) * 1000 - remainingMs(game)) }); }
    if (k === 'fifty') {
      const a = cur(); const patch = { j: { fifty: true } };
      if (a && (game.fifty || []).includes(a.choice)) patch.choice = null;
      await save(patch);
    } else if (k === 'audience') {
      await save({ j: { audience: true } });
      try {
        const list = await be.getAnswers(code, game.qIndex);
        const d = [0, 0, 0, 0]; list.forEach((x) => { if (x.pid !== me.pid && x.choice !== null && x.choice !== undefined) d[x.choice]++; });
        audienceView = { q: game.qIndex, dist: d }; render(true);
      } catch (e2) { err = 'Publikum gerade nicht erreichbar'; render(true); }
    } else if (k === 'double') {
      if (confirm('Doppelte Punkte für diese Frage? Der Joker ist dann verbraucht.')) await save({ j: { double: true } });
    }
  }
});

// ---------- Verbindungsfehler sichtbar machen
window.addEventListener('qs-error', (e) => {
  const d = String(e.detail || '');
  app.innerHTML = `<div class="msg"><p class="big">Keine Verbindung</p><p class="muted">${d.includes('permission') ? 'Zugriff verweigert – bitte die Firestore-Regeln prüfen.' : 'Bitte Internet prüfen und die Seite neu laden.'}</p><p class="muted" style="font-size:12px;margin-top:16px">${esc(d)}</p></div>`;
  viewKey = '';
});

// ---------- Start
(async function start() {
  if (IS_LOCAL) { const b = document.createElement('div'); b.className = 'testbadge'; b.textContent = 'TESTMODUS'; document.body.appendChild(b); }
  be = await getBackend();
  let unsubMe = null;
  const watchMe = () => {
    unsubMe && unsubMe();
    unsubMe = be.watchPlayer(code, me.pid, (p) => {
      if (p && p.removed && me && p.pid === me.pid) {
        localStorage.removeItem(store()); me = null; mine.clear();
        err = 'Du wurdest von der Moderation entfernt. Du kannst dich neu anmelden.';
        viewKey = ''; render();
      }
    });
  };
  window.__watchMe = watchMe;
  const follow = async (c) => {
    if (!c || c === game?.code) return;
    code = c; me = loadMe(); mine.clear(); audienceView = null; viewKey = '';
    if (me) {
      try {
        const p = await be.getPlayer(code, me.pid);
        if (p && p.removed) { localStorage.removeItem(store()); me = null; }
        else if (!p) await be.setPlayer(code, me.pid, { name: me.name, joinedAt: Date.now() });
        if (me) (await be.getMyAnswers(code, me.pid)).forEach((a) => mine.set(a.q, a));
      } catch (e) { console.error(e); }
      if (me) { keepAwake(); watchMe(); }
    }
    be.watchGame(code, (g) => {
      if (!g) { game = null; render(); return; }
      syncClock(g);
      const changedQ = !game || game.qIndex !== g.qIndex;
      game = g; if (changedQ) audienceView = null;
      render();
    });
  };
  if (code) follow(code.toUpperCase());
  else be.watchCurrent((c) => { if (c) follow(c); else { game = null; render(); } });
})();
