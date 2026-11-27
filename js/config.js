// ============================================================
//  KONFIGURATION – nur diese Datei muss angepasst werden
// ============================================================
export const CONFIG = {
  // Firebase-Zugangsdaten (aus der Firebase-Konsole: Projekteinstellungen › Web-App).
  // Solange hier null steht, läuft die App im TESTMODUS: alles funktioniert,
  // aber nur innerhalb EINES Browsers (mehrere Tabs = mehrere Geräte).
  firebase: {
    apiKey: "AIzaSyBtU03725GSHEjJqiHgXnMvuRl2M6QT5Mc",
    authDomain: "hochzeit-quiz-d1a70.firebaseapp.com",
    projectId: "hochzeit-quiz-d1a70",
    storageBucket: "hochzeit-quiz-d1a70.firebasestorage.app",
    messagingSenderId: "125281487754",
    appId: "1:125281487754:web:70479dfe83b60e3bb0d673"
  },
  /* Beispiel:
  firebase: {
    apiKey: "AIza...",
    authDomain: "hochzeit-quiz.firebaseapp.com",
    projectId: "hochzeit-quiz",
    storageBucket: "hochzeit-quiz.appspot.com",
    messagingSenderId: "123456789",
    appId: "1:123456789:web:abcdef"
  },
  */

  // Link oder ID eurer Google Tabelle (Freigabe: „Jeder mit dem Link – Betrachter").
  // Kann auch später in der Moderator-Ansicht eingetragen werden.
  sheet: "",

  // Web-App-URL des Apps Scripts für den Fragen-Editor (siehe apps-script/Code.gs).
  // Kann auch direkt im Editor eingetragen werden. Leer = Editor speichert nur im Browser (Test).
  editorApi: "",
};
