# Wer kennt das Brautpaar am besten? – Hochzeits-Quizshow

Quizshow im Stil von „Wer wird Millionär“ für die Hochzeit von Alena & Sven.

| Seite | Wer | Wofür |
|---|---|---|
| `show.html` | Laptop am Beamer | Zeigt alles groß an: Start mit QR-Code, Fragen, Auflösung, Finale |
| `host.html` | Moderator (Tablet oder Laptop) | Ein großer Knopf für den nächsten Schritt, dazu die richtige Antwort und wie viele schon geantwortet haben |
| `index.html` | Gäste (Handy) | Anmelden, antworten, Joker, eigene Punkte |
| `editor.html` | Ihr (Handy, Tablet, Laptop) | Fragen anlegen, ändern und löschen – schreibt direkt in die Google Tabelle |

Die Fragen kommen aus einer **Google Tabelle**. Die Live-Antworten der bis zu 100 Gäste laufen über **Firebase** (kostenlos). Eine Google Tabelle allein schafft nicht so viele Gäste, die gleichzeitig antworten.

## Vor dem Start (Moderator)
In der Lobby stellst du **Anzahl Fragen** und **Sekunden pro Frage** ein und tippst auf **Übernehmen**. Gespielt werden die ersten Fragen nach Nr. Fragen mit eigener Zeit in der Tabelle behalten diese.
Gäste brauchen keinen Code: QR-Code scannen, Namen eingeben, fertig.

## Intro-Folien
**Spielregeln zeigen** führt durch:
1. **So läuft’s:** Anzahl der Fragen, Fokus Alena/Sven/Zusammen, Sekunden, Punkte
2. **Eure Joker**
3. **Das gibt es zu gewinnen:** Podest mit den Preisen 1–3
4. **Wissenslücken werden bestraft:** die drei Strafen
5. **Alle dabei?** Großer QR-Code, Live-Zähler und alle Namen. Danach kommt Frage 1.

Alle Zahlen passen sich automatisch an. Ein kleiner QR-Code bleibt für Nachzügler stehen. **Regeln überspringen** springt direkt zur Folie „Alle dabei?“.

## Ablauf einer Frage (Moderator)
Punkteleiter → **Frage zeigen** → (bei Video/Audio: erst abspielen, dann **Antworten freigeben**) → Zeit läuft ab oder **Antworten sperren** → **Auflösen** → **Weiter**.
Nach der letzten Frage kommt das **Finale**, Folie für Folie:
1. **Statistik:** Wen kennt ihr am besten? Wo wurde gejokert?
2. **Applaus für besondere Leistungen:** Jede Auszeichnung wird erst vorgestellt, dann kommt der Name.
   - **Joker-Blitz:** hat die Joker am schnellsten eingesetzt
   - **Blitzmerker:** schnellste richtige Antwort der Show
   - **Gegen den Strom:** lag richtig, als fast alle falsch lagen
3. **Wissenslücken schließen – die Strafen:**
   - **Die Schnecke:** am langsamsten geantwortet, gibt ein Bier aus
   - **Kennt nur eine/n von beiden:** größter Unterschied zwischen Alena- und Sven-Fragen, lädt die beiden zu sich ein
   - **Die größte Wissenslücke:** am wenigsten gewusst, führt die beiden zum Essen aus

   Die Plätze 1–3 sind ausgenommen, jede Person bekommt höchstens eine Strafe, und es zählt nur, wer mindestens die Hälfte der Fragen beantwortet hat. Die Strafen-Texte lassen sich in der Tabelle ändern.
4. **Gewinner:** Erst die Top 10 als Balken ohne Namen, dann die Namen von Platz 10 bis Platz 1. Platz 1–3 stehen mit Preis auf dem Podest.

Der Moderator sieht die Namen schon vorher und kann sie spannend ankündigen. Wer eine Strafe oder Auszeichnung bekommt, sieht das in dem Moment auch auf dem eigenen Handy.
Ein Fehlklick lässt sich mit **Rückgängig** zurücknehmen.

## Fokus: Alena, Sven oder Zusammen
Jede Frage hat einen Fokus. Er erscheint überall farbig: Alena in Rosé, Sven in Blau, Zusammen in Gold mit Ringen. Ihr seht ihn als Plakette auf dem Beamer und auf dem Handy, als farbigen Punkt in der Punkteleiter und im Editor.
Die Reihenfolge legt ihr selbst über die **Nr** fest. Kommt zweimal hintereinander derselbe Fokus, warnen Editor und Moderation. Für die nächste neue Frage schlägt der Editor den Fokus vor, mit dem es abwechselnd weitergeht.
Im Finale gibt es zusätzlich die Seite **„Wen kennt ihr am besten?“**. Sie zeigt, wie viel Prozent der Antworten bei Alena-, Sven- und Zusammen-Fragen richtig waren.

## Punkte
In der Lobby wählst du zwischen zwei Varianten:
- **1 Punkt pro Frage.** Über die Spalte „Punkte“ in der Tabelle kann eine Frage auch mehr wert sein.
- **Steigend wie bei WWM:** Frage 1 bringt 100 Punkte, Frage 2 bringt 200 und so weiter. Die Punkteleiter auf dem Beamer zeigt die Werte.

Bei Gleichstand gewinnt, wer bei seinen richtigen Antworten insgesamt schneller war.

## Mitspieler entfernen
In der Moderation listet „Mitspieler – anzeigen & entfernen“ alle Gäste mit ihren Punkten. Über **Entfernen** verschwindet jemand vom Beamer und aus der Wertung, etwa bei einem Tippfehler im Namen oder bei Doppel-Anmeldungen. Auf dem eigenen Handy kann sich die Person danach neu anmelden. Testspieler lassen sich alle auf einmal entfernen.

## Joker (jeder Gast einmal, in der Tabelle an/aus)
- **50:50**: zwei falsche Antworten verschwinden
- **Publikum**: zeigt, was die anderen Gäste bisher getippt haben
- **Doppelt**: eine richtige Antwort zählt doppelt (standardmäßig aus)

## Fragen pflegen
**Am einfachsten im Fragen-Editor (`editor.html`):** Fokus antippen, Frage und Antworten eintippen, den richtigen Buchstaben antippen, speichern. Eine Vorschau zeigt, wie die Frage auf dem Beamer aussieht. Wollt ihr eine Frage zwischen zwei andere schieben, gebt eine Nr wie `4,5` ein.
Bis der Editor mit der Tabelle verbunden ist, speichert er nur in diesem Browser. Zum Testen reicht das: Die Moderation im selben Browser verwendet diese Fragen dann.

Oder direkt in der Tabelle:
1. `vorlage/quizshow-fragen-vorlage.xlsx` in Google Drive hochladen und öffnen, dann **Datei › Als Google Tabellen speichern**.
2. **Freigeben › Allgemeiner Zugriff: Jeder mit dem Link › Betrachter**.
3. Den Link in der Moderation unter „Link zur Google Tabelle“ eintragen und dann **Fragen neu laden**.

Blatt „Fragen“: Fokus ist Alena, Sven oder Zusammen. Mit `Aktiv = nein` wird eine Frage übersprungen. Typ ist Text, Bild, Video oder Audio. Bei „Medien“ steht der Dateiname, bei „Richtig“ A–D.
Blatt „Einstellungen“: Titel, Zeit pro Frage, Joker, Plätze im Finale, Preise 1–3, Texte der drei Strafen.

## Medien (Bilder, Videos, Audio)
Alle Dateien in einen Ordner auf dem Beamer-Laptop legen. In `show.html` auf **Medienordner einlesen** klicken. Die Dateien bleiben im Browser gespeichert und laufen dann auch ohne Internet sofort. Die Übersicht zeigt, welche Dateien noch fehlen. Mit der Taste **S** öffnet sie sich wieder.
Bitte immer denselben Browser auf demselben Laptop benutzen (Chrome oder Edge).

## Testen
Ohne Firebase läuft alles im **Testmodus**. `host.html`, `show.html` und `index.html?p=1`, `index.html?p=2` … in Tabs **desselben Browsers** öffnen (jedes `p=` ist ein anderer Testspieler). In der Moderation fügt **10 Testspieler hinzufügen** Spieler hinzu, die automatisch mitspielen.

## Einmalige Einrichtung
### Firebase (ca. 5 Minuten)
1. <https://console.firebase.google.com> › **Projekt erstellen** (z. B. `hochzeit-quiz`, Google Analytics aus).
2. **Firestore Database › Datenbank erstellen** › Standort `europe-west3 (Frankfurt)` › Produktionsmodus.
3. Tab **Regeln** › den Inhalt von `firestore.rules` einfügen › **Veröffentlichen**.
4. Projektübersicht › **Web-App hinzufügen** (`</>`) › registrieren › den Block `firebaseConfig` in `js/config.js` bei `firebase:` eintragen.

Der kostenlose Tarif (Spark) reicht für eine Show mit 100 Gästen gut aus.

### Fragen-Editor mit der Tabelle verbinden (ca. 5 Minuten)
1. In der Google Tabelle: **Erweiterungen › Apps Script**.
2. Den Inhalt von `apps-script/Code.gs` einfügen und bei `PIN` eine eigene Zahl eintragen. Speichern.
3. **Bereitstellen › Neue Bereitstellung › Web-App**, Ausführen als **Ich**, Zugriff **Jeder** › Bereitstellen › Zugriff erlauben.
4. Die Web-App-URL und die PIN im Editor unter „Verbindung zur Google Tabelle“ eintragen und dann **Verbinden**.

Ohne PIN kann niemand Fragen lesen oder ändern. Gibt es in einer älteren Tabelle noch keine Spalte „Fokus“, legt das Skript sie selbst an.

### GitHub Pages
Repository anlegen, alle Dateien hochladen, dann **Settings › Pages › Deploy from branch › main / root**. Danach ist die App unter `https://<name>.github.io/<repo>/` erreichbar, und der QR-Code auf dem Beamer zeigt automatisch dorthin.

## Am Hochzeitstag
- Laptop: `show.html` öffnen, prüfen, ob alle Medien grün sind, dann **Beamer starten**. Ton an, Energiesparmodus aus.
- Moderator: `host.html`, **Neues Spiel anlegen** (frisches Spiel ohne Testdaten).
- Gäste scannen den QR-Code. Das Handy braucht Internet (WLAN oder mobile Daten).
- Lädt eine Seite neu, macht sie genau dort weiter, wo die Show gerade ist.

## Technik
Statische Seite ohne Build-Schritt. Firebase SDK 10.12.2 und qrcode-generator liegen unter `vendor/`.
