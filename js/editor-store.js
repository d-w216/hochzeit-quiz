// Speicher für den Fragen-Editor: Google Tabelle (über Apps Script) oder lokal im Browser (Testmodus).
import { CONFIG } from './config.js';

// Spalten der Tabelle (Schlüssel = vereinfachter Spaltenname)
export const COLS = [['nr', 'Nr'], ['aktiv', 'Aktiv'], ['typ', 'Typ'], ['fokus', 'Fokus'], ['frage', 'Frage'], ['medien', 'Medien'],
  ['a', 'A'], ['b', 'B'], ['c', 'C'], ['d', 'D'], ['richtig', 'Richtig'], ['punkte', 'Punkte'], ['zeit', 'Zeit'], ['erklaerung', 'Erklärung']];

const LKEY = 'qs-editor:local';
export function localList() { try { return JSON.parse(localStorage.getItem(LKEY) || '[]'); } catch { return []; } }
function saveLocal(list) { localStorage.setItem(LKEY, JSON.stringify(list)); }

// Für die Moderation: lokale Editor-Fragen im Tabellenformat (nur Testmodus)
export function localEditorRows() {
  const l = localList(); if (!l.length) return null;
  return [COLS.map((c) => c[1])].concat(l.map((r) => COLS.map(([k]) => String(r.values[k] ?? ''))));
}

export function apiConf() {
  return { url: (localStorage.getItem('qs-editor:url') ?? CONFIG.editorApi ?? '').trim(), pin: localStorage.getItem('qs-editor:pin') || '' };
}
export function setApiConf(url, pin) { localStorage.setItem('qs-editor:url', url.trim()); localStorage.setItem('qs-editor:pin', pin.trim()); }

export function makeStore() {
  const { url, pin } = apiConf();
  if (!url) {
    return {
      mode: 'local',
      async list() { return { rows: localList(), couple: '' }; },
      async save(item) {
        const l = localList();
        if (item.row) { const i = l.findIndex((x) => x.row === item.row); if (i >= 0) l[i] = { row: item.row, values: item.values }; }
        else l.push({ row: Date.now(), values: item.values });
        saveLocal(l);
      },
      async remove(item) { saveLocal(localList().filter((x) => x.row !== item.row)); },
    };
  }
  const call = async (body) => {
    // text/plain verhindert die CORS-Vorabfrage – so funktioniert Apps Script direkt aus dem Browser
    const r = await fetch(url, { method: 'POST', body: JSON.stringify({ ...body, pin }) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'Unbekannter Fehler');
    return j;
  };
  return {
    mode: 'sheet',
    async list() {
      const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'pin=' + encodeURIComponent(pin) + '&t=' + Date.now());
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'Unbekannter Fehler');
      return j;
    },
    save: (item) => call({ action: 'save', row: item.row || null, check: item.check || '', values: item.values }),
    remove: (item) => call({ action: 'delete', row: item.row, check: item.check || '' }),
  };
}
