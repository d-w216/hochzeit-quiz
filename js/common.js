// Gemeinsame Hilfsfunktionen: Tabelle laden, Punkte, Rangliste, Uhrzeit, Medien.
export const LETTERS = ['A', 'B', 'C', 'D'];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const clean = (o) => JSON.parse(JSON.stringify(o)); // entfernt undefined (Firestore mag das nicht)

export function makeCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = ''; for (let i = 0; i < 4; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

// ---------- Uhr: jede Schreibaktion des Moderators enthält hostNow, damit alle Geräte denselben Timer zeigen
let clockOffset = 0;
export function syncClock(game) { if (game && game.hostNow) clockOffset = game.hostNow - Date.now(); }
export const hostTime = () => Date.now() + clockOffset;
export function remainingMs(game) {
  if (!game || !game.endsAt) return 0;
  return Math.max(0, game.endsAt - hostTime());
}

// ---------- CSV
export function parseCSV(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

export const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');

export function sheetIdFrom(input) {
  const s = String(input || '').trim();
  const m = s.match(/\/d\/([a-zA-Z0-9-_]{20,})/);
  if (m) return m[1];
  return /^[a-zA-Z0-9-_]{20,}$/.test(s) ? s : '';
}

async function fetchTab(id, name) {
  const url = `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(name)}&t=${Date.now()}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('Tabelle nicht erreichbar (HTTP ' + r.status + ')');
  const t = await r.text();
  if (t.trim().startsWith('<')) throw new Error('Tabelle ist nicht freigegeben („Jeder mit dem Link – Betrachter“)');
  return parseCSV(t);
}

export const DEFAULT_SETTINGS = {
  title: 'Wer kennt das Brautpaar am besten?',
  couple: 'Alena & Sven',
  date: '',
  seconds: 30,
  jokers: { fifty: true, audience: true, double: false },
  top: 10,
  prizes: ['', '', ''],
  penalties: { slow: 'gibt dem Brautpaar ein Bier aus', onesided: 'lädt das Brautpaar zu sich zum Essen & Trinken ein', none: 'führt das Brautpaar zum Essen aus' },
};

const yes = (v, d) => { const n = norm(v); if (!n) return d; return ['ja', 'yes', 'true', '1', 'an', 'x', 'wahr'].includes(n); };

export function parseSettings(rows) {
  const s = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  for (const r of rows) {
    const k = norm(r[0]); const v = String(r[1] ?? '').trim();
    if (!k) continue;
    if (k.startsWith('titel')) { if (v) s.title = v; }
    else if (k.startsWith('brautpaar')) { if (v) s.couple = v; }
    else if (k.startsWith('datum')) s.date = v;
    else if (k.startsWith('zeit')) { const n = parseInt(v, 10); if (n > 0) s.seconds = n; }
    else if (k.includes('5050') || k.includes('fifty')) s.jokers.fifty = yes(v, s.jokers.fifty);
    else if (k.includes('publikum')) s.jokers.audience = yes(v, s.jokers.audience);
    else if (k.includes('doppel')) s.jokers.double = yes(v, s.jokers.double);
    else if (k.startsWith('plaetze') || k.startsWith('platze') || k.includes('finale')) { const n = parseInt(v, 10); if (n > 0) s.top = Math.min(n, 50); }
    else if (k.startsWith('strafe')) {
      if (!v) continue;
      if (k.includes('langsam') || k.includes('bier')) s.penalties.slow = v;
      else if (k.includes('einseitig') || k.includes('nureine') || k.includes('einen')) s.penalties.onesided = v;
      else if (k.includes('wenigsten') || k.includes('keine') || k.includes('wissen')) s.penalties.none = v;
    }
    else if (k.startsWith('preis')) { const m = k.match(/(\d)/); const i = m ? parseInt(m[1], 10) - 1 : -1; if (i >= 0 && i < 3) s.prizes[i] = v; }
  }
  return s;
}

// ---------- Fokus: Frage über die Braut, den Bräutigam oder beide
export const FOCUS_COLOR = { a: '#E3A6B4', b: '#8DB8FF', both: '#E8C66A' };
export function coupleNames(couple) {
  const p = String(couple || '').split(/\s*(?:&|\+|\bund\b)\s*/i).map((x) => x.trim()).filter(Boolean);
  return [p[0] || 'Braut', p[1] || 'Bräutigam'];
}
export function focusName(f, couple) { const [a, b] = coupleNames(couple); return f === 'a' ? a : f === 'b' ? b : f === 'both' ? 'Zusammen' : ''; }
export function focusLabel(f, couple) { const [a, b] = coupleNames(couple); return f === 'a' ? 'Frage zu ' + a : f === 'b' ? 'Frage zu ' + b : f === 'both' ? 'Frage zu euch beiden' : ''; }
export function parseFocus(v, couple) {
  const n = norm(v); if (!n) return '';
  const [a, b] = coupleNames(couple).map(norm);
  if (n === a || n === 'braut') return 'a';
  if (n === b || n === 'braeutigam') return 'b';
  if (['zusammen', 'beide', 'paar', 'brautpaar', 'together', 'both', 'wir'].includes(n)) return 'both';
  return '?';
}
export function focusBadge(f, couple, cls = '') {
  if (!f || f === '?') return '';
  const icon = f === 'both' ? ICON.rings : ICON.person;
  return `<span class="focus ${cls}" style="--fc:${FOCUS_COLOR[f]}">${icon}<span>${esc(focusLabel(f, couple))}</span></span>`;
}
export function focusSequenceWarnings(questions, couple) {
  const w = [];
  for (let i = 1; i < questions.length; i++) {
    const f = questions[i].focus;
    if (f && f !== '?' && f === questions[i - 1].focus) w.push(`Frage ${i} und ${i + 1}: zweimal hintereinander ${focusName(f, couple)}`);
  }
  return w;
}

const TYPES = { text: 'text', bild: 'bild', foto: 'bild', image: 'bild', video: 'video', audio: 'audio', ton: 'audio', musik: 'audio' };

export function parseQuestions(rows, defaultSeconds, couple = DEFAULT_SETTINGS.couple) {
  if (!rows.length) return { questions: [], warnings: ['Blatt „Fragen“ ist leer'] };
  const head = rows[0].map(norm);
  const col = (...names) => {
    const exact = head.findIndex((h) => names.includes(h));
    if (exact >= 0) return exact;
    return head.findIndex((h) => names.some((n) => n.length >= 3 && h.startsWith(n)));
  };
  const c = {
    nr: col('nr', 'nummer'), aktiv: col('aktiv', 'mitspielen'), typ: col('typ', 'art'), fokus: col('fokus', 'ueber', 'person'), frage: col('frage'),
    medien: col('medien', 'medium', 'datei'), a: col('a', 'antworta'), b: col('b', 'antwortb'), cc: col('c', 'antwortc'), d: col('d', 'antwortd'),
    richtig: col('richtig', 'loesung', 'korrekt'), punkte: col('punkte'), zeit: col('zeit', 'sekunden'), erkl: col('erklaerung', 'anekdote', 'info'),
  };
  const warnings = [];
  if (c.frage < 0) warnings.push('Spalte „Frage“ nicht gefunden');
  const get = (r, i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
  const out = [];
  rows.slice(1).forEach((r, idx) => {
    const text = get(r, c.frage);
    if (!text) return;
    if (c.aktiv >= 0 && get(r, c.aktiv) && !yes(get(r, c.aktiv), true)) return;
    const options = [get(r, c.a), get(r, c.b), get(r, c.cc), get(r, c.d)];
    const rc = get(r, c.richtig).toUpperCase().replace(/[^A-D]/g, '').charAt(0);
    const correct = LETTERS.indexOf(rc);
    const line = idx + 2;
    if (correct < 0) warnings.push(`Zeile ${line}: keine richtige Antwort (A–D) angegeben`);
    if (options.some((o) => !o)) warnings.push(`Zeile ${line}: nicht alle 4 Antworten ausgefüllt`);
    const type = TYPES[norm(get(r, c.typ))] || (get(r, c.medien) ? 'bild' : 'text');
    const media = get(r, c.medien);
    if (type !== 'text' && !media) warnings.push(`Zeile ${line}: Typ „${type}“, aber kein Medium angegeben`);
    const focus = parseFocus(get(r, c.fokus), couple);
    if (focus === '?') warnings.push(`Zeile ${line}: Fokus „${get(r, c.fokus)}“ unbekannt – erlaubt: ${coupleNames(couple).join(', ')}, Zusammen`);
    else if (!focus && c.fokus >= 0) warnings.push(`Zeile ${line}: kein Fokus (${coupleNames(couple).join(' / ')} / Zusammen) angegeben`);
    out.push({ focus: focus === '?' ? '' : focus,
      nr: parseFloat(get(r, c.nr).replace(',', '.')) || 1000 + idx, text, type: media ? type : 'text', media, options,
      correct: correct < 0 ? 0 : correct,
      points: parseFloat(get(r, c.punkte).replace(',', '.')) || 1,
      seconds: parseInt(get(r, c.zeit), 10) || defaultSeconds, secondsSet: parseInt(get(r, c.zeit), 10) > 0,
      explanation: get(r, c.erkl),
    });
  });
  out.sort((a, b) => a.nr - b.nr);
  return { questions: out, warnings: warnings.concat(focusSequenceWarnings(out, couple)) };
}

export async function loadSheet(sheetInput) {
  const id = sheetIdFrom(sheetInput);
  if (!id) throw new Error('Kein gültiger Link zur Google Tabelle');
  let settings = DEFAULT_SETTINGS;
  const warnings = [];
  try { settings = parseSettings(await fetchTab(id, 'Einstellungen')); }
  catch (e) { warnings.push('Blatt „Einstellungen“ nicht gelesen – Standardwerte (' + e.message + ')'); }
  const qs = parseQuestions(await fetchTab(id, 'Fragen'), settings.seconds, settings.couple);
  return { settings, questions: qs.questions, warnings: warnings.concat(qs.warnings) };
}

// Beispielfragen für den Testmodus
export function demoData() {
  const s = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  s.seconds = 20; s.prizes = ['[Preis für Platz 1]', '[Preis für Platz 2]', '[Preis für Platz 3]'];
  const q = (text, options, correct, extra = {}) => ({ text, options, correct, focus: '', type: 'text', media: '', points: 1, seconds: 20, explanation: '', ...extra });
  const questions = [
    q('Beispielfrage: In welcher Stadt ist Alena aufgewachsen?', ['Hamburg', 'München', 'Köln', 'Berlin'], 2, { focus: 'a', explanation: 'Hier steht die Anekdote aus der Spalte „Erklärung“.' }),
    q('Beispielfrage: Was ist Svens Lieblingsessen?', ['Pizza', 'Lasagne', 'Sushi', 'Currywurst'], 0, { focus: 'b' }),
    q('Beispielfrage: Wie lange sind die beiden schon ein Paar?', ['2 Jahre', '4 Jahre', '6 Jahre', '8 Jahre'], 1, { focus: 'both' }),
    q('Beispielfrage: Welches Hobby hatte Alena als Kind?', ['Reiten', 'Ballett', 'Fußball', 'Klavier'], 3, { focus: 'a' }),
    q('Beispielfrage: Wovor hat Sven am meisten Angst?', ['Spinnen', 'Höhe', 'Zahnarzt', 'Tanzen'], 0, { focus: 'b' }),
    q('Beispielfrage: Wo war der erste gemeinsame Urlaub?', ['Italien', 'Spanien', 'Kroatien', 'Dänemark'], 1, { focus: 'both' }),
  ];
  questions.forEach((x, i) => (x.nr = i + 1));
  return { settings: s, questions, warnings: ['Beispielfragen – noch keine Google Tabelle verbunden'] };
}

// ---------- Intro-Folien vor der ersten Frage
export const JOKER_INFO = {
  fifty: { name: '50:50', text: 'Zwei falsche Antworten verschwinden von deinem Handy.' },
  audience: { name: 'Publikum', text: 'Zeigt dir, was die anderen Gäste bisher getippt haben – in Prozent.' },
  double: { name: 'Doppelt', text: 'Vor dem Antworten einsetzen: Ist deine Antwort richtig, zählt sie doppelt.' },
};
export function ruleSlides(settings) {
  const s = settings || {}; const j = s.jokers || {};
  const out = ['ablauf'];
  if (j.fifty || j.audience || j.double) out.push('joker');
  out.push('preise', 'strafen', 'qr');
  return out;
}
export const RULE_TITLES = { ablauf: 'So läuft’s', joker: 'Eure Joker', preise: 'Das gibt es zu gewinnen', strafen: 'Wissenslücken werden bestraft', qr: 'Alle dabei?' };
export const PENALTY_META = {
  slow: { title: 'Die Schnecke', desc: 'Hat am längsten für die Antworten gebraucht' },
  onesided: { title: 'Kennt nur eine/n von beiden', desc: 'Der größte Unterschied zwischen den Fragen zu {a} und zu {b}' },
  none: { title: 'Die größte Wissenslücke', desc: 'Wusste am wenigsten über die beiden' },
};

// ---------- Punkte & Rangliste
export function scoreOf(answer, game) {
  const c = game.correct || {};
  if (answer.choice === null || answer.choice === undefined) return 0;
  if (c[answer.q] === undefined || c[answer.q] !== answer.choice) return 0;
  const p = (game.points || {})[answer.q] ?? 1;
  return p * (answer.j && answer.j.double ? 2 : 1);
}

export function computeRanking(players, answers, game) {
  const by = new Map(players.map((p) => [p.pid, { pid: p.pid, name: p.name, score: 0, right: 0, timeMs: 0, answered: 0 }]));
  for (const a of answers) {
    const r = by.get(a.pid); if (!r) continue;
    if (a.choice !== null && a.choice !== undefined) r.answered++;
    const s = scoreOf(a, game);
    if (s > 0) { r.score += s; r.right++; r.timeMs += a.ms || 0; }
  }
  const list = [...by.values()].filter((r) => r.answered > 0);
  list.sort((a, b) => b.score - a.score || b.right - a.right || a.timeMs - b.timeMs || a.name.localeCompare(b.name));
  list.forEach((r, i) => { r.place = i + 1; r.score = Math.round(r.score * 100) / 100; });
  return list;
}

const secs = (ms) => (Math.round((ms || 0) / 100) / 10).toString().replace('.', ',');
const hasChoice = (a) => a.choice !== null && a.choice !== undefined;

// Alles, was im Finale gezeigt wird: Statistik, Applaus, Strafen, Gewinner
export function computeFinale(players, answers, game, focusList) {
  const st = game.settings || {}; const correct = game.correct || {};
  const ranking = computeRanking(players, answers, game);
  const top = Math.min(st.top || 10, ranking.length);
  const nameOf = new Map(players.map((p) => [p.pid, p.name]));
  const revealed = Object.keys(correct).map(Number);
  const isRight = (a) => hasChoice(a) && correct[a.q] !== undefined && a.choice === correct[a.q];
  const byPid = new Map();
  for (const a of answers) { if (!byPid.has(a.pid)) byPid.set(a.pid, []); byPid.get(a.pid).push(a); }
  const [na, nb] = coupleNames(st.couple);

  // ---- Applaus
  const awards = [];
  const enabled = ['fifty', 'audience', 'double'].filter((k) => (st.jokers || {})[k]);
  if (enabled.length) {
    let best = null;
    for (const [pid, l] of byPid) {
      const uses = [];
      for (const a of l) if (a.j) for (const k of enabled) if (a.j[k]) uses.push({ q: a.q, ms: a.jms ?? a.ms ?? 0 });
      if (!uses.length) continue;
      uses.sort((x, y) => x.q - y.q || x.ms - y.ms);
      const all = uses.length >= enabled.length;
      const ref = all ? uses[uses.length - 1] : uses[0];
      const key = [all ? 0 : 1, ref.q, ref.ms];
      if (!best || key[0] < best.key[0] || (key[0] === best.key[0] && (key[1] < best.key[1] || (key[1] === best.key[1] && key[2] < best.key[2])))) best = { pid, key, all, ref };
    }
    if (best) awards.push({ id: 'jokerblitz', title: 'Joker-Blitz', desc: 'Wer hat seine Joker am schnellsten eingesetzt?', pid: best.pid, name: nameOf.get(best.pid) || '?',
      detail: best.all ? (enabled.length > 1 ? `Alle ${enabled.length} Joker schon bei Frage ${best.ref.q + 1} verbraten` : `Joker schon bei Frage ${best.ref.q + 1} gezogen`) : `Ersten Joker schon bei Frage ${best.ref.q + 1} gezogen` });
  }
  let fast = null;
  for (const a of answers) if (isRight(a) && typeof a.ms === 'number' && (!fast || a.ms < fast.ms)) fast = a;
  if (fast) awards.push({ id: 'blitz', title: 'Blitzmerker', desc: 'Die schnellste richtige Antwort der ganzen Show', pid: fast.pid, name: nameOf.get(fast.pid) || '?', detail: `Frage ${fast.q + 1} in ${secs(fast.ms)} Sekunden richtig` });
  const qs = {};
  for (const a of answers) if (hasChoice(a) && correct[a.q] !== undefined) { qs[a.q] = qs[a.q] || { n: 0, r: 0 }; qs[a.q].n++; if (isRight(a)) qs[a.q].r++; }
  const minN = players.length >= 6 ? 3 : 2;
  const hard = new Set(Object.keys(qs).map(Number).filter((q) => qs[q].n >= minN && qs[q].r / qs[q].n <= 1 / 3));
  if (hard.size) {
    let best = null;
    for (const [pid, l] of byPid) {
      const hits = l.filter((a) => hard.has(a.q) && isRight(a));
      if (!hits.length) continue;
      const t = hits.reduce((x, a) => x + (a.ms || 0), 0);
      if (!best || hits.length > best.n || (hits.length === best.n && t < best.t)) best = { pid, n: hits.length, t };
    }
    if (best) awards.push({ id: 'strom', title: 'Gegen den Strom', desc: 'Lag richtig, als fast alle danebenlagen', pid: best.pid, name: nameOf.get(best.pid) || '?',
      detail: best.n === 1 ? 'Richtig bei einer Frage, die kaum jemand wusste' : `${best.n}× richtig bei Fragen, die kaum jemand wusste` });
  }

  // ---- Strafen (Gewinner Platz 1–3 sind ausgenommen, jede Person höchstens eine Strafe)
  const minAns = Math.ceil(revealed.length / 2);
  let elig = ranking.filter((r) => r.place > 3 && r.answered >= minAns);
  if (!elig.length) elig = ranking.filter((r) => r.place > 3);
  const used = new Set(); const pen = {};
  const worst = [...elig].reverse().find((r) => !used.has(r.pid));
  if (worst) { used.add(worst.pid); pen.none = { pid: worst.pid, detail: `Nur ${worst.right} von ${revealed.length} Fragen richtig` }; }
  const cntA = revealed.filter((q) => (focusList || [])[q] === 'a').length;
  const cntB = revealed.filter((q) => (focusList || [])[q] === 'b').length;
  if (cntA && cntB) {
    let best = null;
    for (const r of elig) {
      if (used.has(r.pid)) continue;
      const l = byPid.get(r.pid) || [];
      const ra = l.filter((a) => focusList[a.q] === 'a' && isRight(a)).length / cntA;
      const rb = l.filter((a) => focusList[a.q] === 'b' && isRight(a)).length / cntB;
      const d = Math.abs(ra - rb);
      if (d > 0 && (!best || d > best.d)) best = { pid: r.pid, d, ra, rb };
    }
    if (best) { used.add(best.pid); pen.onesided = { pid: best.pid, detail: `${na}: ${Math.round(best.ra * 100)} % richtig · ${nb}: ${Math.round(best.rb * 100)} % richtig` }; }
  }
  let slow = null;
  for (const r of elig) {
    if (used.has(r.pid)) continue;
    const l = (byPid.get(r.pid) || []).filter((a) => hasChoice(a) && typeof a.ms === 'number');
    if (!l.length) continue;
    const avg = l.reduce((x, a) => x + a.ms, 0) / l.length;
    if (!slow || avg > slow.avg) slow = { pid: r.pid, avg };
  }
  if (slow) { used.add(slow.pid); pen.slow = { pid: slow.pid, detail: `Im Schnitt ${secs(slow.avg)} Sekunden pro Antwort` }; }
  const P = st.penalties || DEFAULT_SETTINGS.penalties;
  const penalties = ['slow', 'onesided', 'none'].filter((k) => pen[k]).map((k) => ({
    id: k, title: PENALTY_META[k].title, desc: PENALTY_META[k].desc.replace('{a}', na).replace('{b}', nb), penalty: P[k] || DEFAULT_SETTINGS.penalties[k],
    pid: pen[k].pid, name: nameOf.get(pen[k].pid) || '?', detail: pen[k].detail,
  }));

  // ---- Reihenfolge der Folien
  const focus = focusStats(answers, game, focusList);
  const seq = [];
  if (focus.a.total || focus.b.total || focus.both.total) seq.push({ k: 'focus' });
  if (enabled.length) seq.push({ k: 'jokers' });
  if (awards.length) { seq.push({ k: 'awardsIntro' }); awards.forEach((_, i) => seq.push({ k: 'award', i, show: false }, { k: 'award', i, show: true })); }
  if (penalties.length) { seq.push({ k: 'penaltyIntro' }); penalties.forEach((_, i) => seq.push({ k: 'penalty', i, show: false }, { k: 'penalty', i, show: true })); }
  if (top) { seq.push({ k: 'bars' }); for (let n = 1; n <= top; n++) seq.push({ k: 'reveal', n }); }
  seq.push({ k: 'end' });
  return {
    ranking: ranking.map((r) => ({ pid: r.pid, name: r.name, score: r.score, right: r.right, place: r.place })),
    top, jokers: jokerStats(answers, game.total), focus, awards, penalties, seq,
  };
}

export function jokerStats(answers, total) {
  const st = Array.from({ length: total }, (_, q) => ({ q, fifty: 0, audience: 0, double: 0 }));
  for (const a of answers) {
    const s = st[a.q]; if (!s || !a.j) continue;
    if (a.j.fifty) s.fifty++; if (a.j.audience) s.audience++; if (a.j.double) s.double++;
  }
  return st;
}

export function focusStats(answers, game, focusList) {
  const st = { a: { right: 0, total: 0 }, b: { right: 0, total: 0 }, both: { right: 0, total: 0 } };
  const c = game.correct || {};
  for (const a of answers) {
    const f = (focusList || [])[a.q];
    if (!st[f] || c[a.q] === undefined || a.choice === null || a.choice === undefined) continue;
    st[f].total++; if (a.choice === c[a.q]) st[f].right++;
  }
  return st;
}

export function usedJokers(myAnswers) {
  const u = { fifty: false, audience: false, double: false };
  for (const a of myAnswers) if (a.j) for (const k of Object.keys(u)) if (a.j[k]) u[k] = true;
  return u;
}

export const fmtPts = (n) => Number(Math.round(n * 100) / 100).toLocaleString('de-DE', { maximumFractionDigits: 2 });
export const ptsWord = (n) => (n === 1 ? 'Punkt' : 'Punkte');

// ---------- Medien im Browser speichern (IndexedDB), damit Bilder/Videos offline sofort da sind
const DB = 'quizshow-media';
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
export const mediaKey = (name) => String(name || '').split(/[\\/]/).pop().trim().toLowerCase();
export async function mediaPut(files, onProgress) {
  const db = await idb(); let i = 0;
  for (const f of files) {
    await new Promise((res, rej) => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').put(f, mediaKey(f.name)); t.oncomplete = res; t.onerror = () => rej(t.error); });
    onProgress && onProgress(++i, files.length);
  }
}
export async function mediaAll() {
  const db = await idb();
  return new Promise((res, rej) => {
    const out = new Map(); const t = db.transaction('files', 'readonly'); const st = t.objectStore('files');
    const cur = st.openCursor();
    cur.onsuccess = () => { const c = cur.result; if (c) { out.set(c.key, c.value); c.continue(); } else res(out); };
    cur.onerror = () => rej(cur.error);
  });
}
export async function mediaClear() {
  const db = await idb();
  return new Promise((res) => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').clear(); t.oncomplete = res; });
}

// ---------- Icons (inline SVG)
export const ICON = {
  rings: '<svg viewBox="0 0 44 28" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="16" cy="14" r="11"/><circle cx="28" cy="14" r="11"/></svg>',
  people: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M15.5 14.2c3 .2 5.5 2.6 5.5 5.8"/></svg>',
  half: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>',
  double: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 12h14M12 5v14"/><circle cx="12" cy="12" r="9.5"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',
  restart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v5h5"/></svg>',
  person: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5c0-4.1 3.4-7.2 7.5-7.2s7.5 3.1 7.5 7.2"/></svg>',
  beer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 8h10v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M15 11h2.5a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H15"/><path d="M5 8c0-2 1.5-3.5 3.5-3 .8-1.4 3.6-1.6 4.6 0 1.6-.3 2.9.9 1.9 3"/></svg>',
  house: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></svg>',
  dinner: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 3v8a2 2 0 0 0 2 2v8M9 3v8a2 2 0 0 1-2 2M7 3v6"/><path d="M17 21V3c-2 1.5-3 4-3 7v3h3"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
  wave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 15c2.5 0 2.5-3 5-3s2.5 3 5 3 2.5-3 5-3 2.5 3 3 3"/><path d="M14 4l3 3-3 3"/><path d="M17 7H9"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4M8 20h8M9 17h6"/></svg>',
};
