/**
 * Hochzeits-Quizshow – Schnittstelle für den Fragen-Editor.
 *
 * Einrichtung (einmalig, ca. 5 Minuten):
 *  1. In der Google Tabelle: Erweiterungen › Apps Script.
 *  2. Den gesamten Inhalt dieser Datei einfügen (alten Inhalt ersetzen) und speichern.
 *  3. Unten bei PIN eine eigene Zahl eintragen.
 *  4. Bereitstellen › Neue Bereitstellung › Typ „Web-App“
 *       Ausführen als: Ich   ·   Zugriff: Jeder
 *     › Bereitstellen › Zugriff erlauben › die Web-App-URL kopieren.
 *  5. URL und PIN im Fragen-Editor (editor.html) eintragen.
 * Nach einer Änderung an diesem Skript: Bereitstellen › Bereitstellungen verwalten › Bearbeiten › Neue Version.
 */
const PIN = '2027'; // <- eigene PIN eintragen

const COLS = [['nr', 'Nr'], ['aktiv', 'Aktiv'], ['typ', 'Typ'], ['fokus', 'Fokus'], ['frage', 'Frage'], ['medien', 'Medien'],
  ['a', 'A'], ['b', 'B'], ['c', 'C'], ['d', 'D'], ['richtig', 'Richtig'], ['punkte', 'Punkte'], ['zeit', 'Zeit'], ['erklaerung', 'Erklärung']];

function norm_(s) {
  return String(s == null ? '' : s).trim().toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function sheet_() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName('Fragen') || ss.insertSheet('Fragen');
}

// Liest die Kopfzeile und ergänzt fehlende Spalten (z. B. „Fokus“ in einer älteren Tabelle)
function keys_(sh) {
  const last = sh.getLastColumn();
  const head = last ? sh.getRange(1, 1, 1, last).getValues()[0] : [];
  const keys = head.map(norm_);
  COLS.forEach(function (c) {
    if (keys.indexOf(c[0]) < 0) { sh.getRange(1, keys.length + 1).setValue(c[1]).setFontWeight('bold'); keys.push(c[0]); }
  });
  return keys;
}

function couple_() {
  const s = SpreadsheetApp.getActive().getSheetByName('Einstellungen');
  if (!s || !s.getLastRow()) return '';
  const v = s.getRange(1, 1, s.getLastRow(), 2).getValues();
  for (var i = 0; i < v.length; i++) if (norm_(v[i][0]).indexOf('brautpaar') === 0) return String(v[i][1]);
  return '';
}

function rows_(sh, keys) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  const vals = sh.getRange(2, 1, n, keys.length).getDisplayValues();
  const out = [];
  vals.forEach(function (r, i) {
    if (!r.some(function (x) { return String(x).trim() !== ''; })) return;
    const o = {};
    keys.forEach(function (k, j) { if (k) o[k] = r[j]; });
    out.push({ row: i + 2, values: o });
  });
  return out;
}

function doGet(e) {
  if (!e || !e.parameter || e.parameter.pin !== PIN) return out_({ ok: false, error: 'PIN falsch' });
  const sh = sheet_(); const keys = keys_(sh);
  return out_({ ok: true, rows: rows_(sh, keys), couple: couple_() });
}

function doPost(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'Ungültige Anfrage' }); }
  if (body.pin !== PIN) return out_({ ok: false, error: 'PIN falsch' });
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = sheet_(); const keys = keys_(sh);
    const fi = keys.indexOf('frage');
    const checkRow = function (row) {
      if (!row || row < 2 || row > sh.getLastRow()) throw new Error('Zeile nicht gefunden – bitte neu laden');
      const cur = String(sh.getRange(row, fi + 1).getDisplayValue());
      if (body.check && cur !== body.check) throw new Error('Die Tabelle wurde inzwischen geändert – bitte neu laden');
    };
    if (body.action === 'save') {
      const v = body.values || {};
      const line = keys.map(function (k) { return v[k] == null ? '' : v[k]; });
      if (body.row) {
        checkRow(body.row);
        sh.getRange(body.row, 1, 1, line.length).setValues([line]);
        return out_({ ok: true, row: body.row });
      }
      sh.appendRow(line);
      return out_({ ok: true, row: sh.getLastRow() });
    }
    if (body.action === 'delete') {
      checkRow(body.row);
      sh.deleteRow(body.row);
      return out_({ ok: true });
    }
    return out_({ ok: false, error: 'Unbekannte Aktion' });
  } catch (err) {
    return out_({ ok: false, error: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}
