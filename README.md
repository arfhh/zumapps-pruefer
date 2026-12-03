# ZUMApps-Prüfer 0.15.6

Chrome-Erweiterung (Manifest V3, gebaut mit WXT) für die **Admins von ZUMApps** (`apps.zum.de`).
Sie prüft veröffentlichte H5P-Apps im eingeloggten Browser auf Bilder-Lizenzen (Ampel Rot/Gelb/Grün), arbeitet **in zwei Strängen** (Komplett und Aktuell), führt den gemeinsamen **Arbeitsstand** in einer Stand-App und setzt Entscheidungen aus Cowork (offline nehmen, löschen) **erst nach deiner Bestätigung** um.

## Download (immer die neueste Version)

| Datei | Link |
|---|---|
| **Chrome und Firefox** (ZIP mit beiden Fassungen und dieser README) | [zumapps-pruefer.zip](https://github.com/arfhh/zumapps-pruefer/raw/main/dist/zumapps-pruefer.zip) |
| **Nur Firefox** (von Mozilla signierte Datei) | [zumapps-pruefer-firefox.xpi](https://github.com/arfhh/zumapps-pruefer/raw/main/dist/zumapps-pruefer-firefox.xpi) |
| **Skill für Claude** (Prüfregeln, Codes, Feedback) | [3-zumapps-pruefung.zip](https://github.com/arfhh/zumapps-pruefer/raw/main/dist/3-zumapps-pruefung.zip) |

Die Links ändern sich nie und liefern immer den aktuellen Stand. Frühere Fassungen stehen unter [Releases](https://github.com/arfhh/zumapps-pruefer/releases).

**Chrome – installieren:** ZIP entpacken, Ordner `zumapps-pruefer-chrom` an einen festen Ort legen → in Chrome `chrome://extensions` → Entwicklermodus → „Entpackte Erweiterung laden“ → diesen Ordner wählen.

**Chrome – aktualisieren:** neue ZIP laden, entpacken, den Ordner `zumapps-pruefer-chrom` über den alten kopieren, in `chrome://extensions` beim Prüfer auf ↻ klicken und die offene apps.zum.de-Seite neu laden.

**Firefox – installieren:** Datei `zumapps-pruefer-firefox.xpi` herunterladen (liegt auch in der ZIP), in Firefox `about:addons` öffnen → Zahnrad → „Add-on aus Datei installieren…“ → die `.xpi` wählen. Ab Firefox 128. Ein Update installierst du genauso über die alte Version. Hinweis: In Firefox gibt es keine Projektordner-Auswahl, die Pakete landen im Download-Ordner.

Aktuelle Versionsnummer: siehe Kopf dieser Datei.

> **Vorsortierung, keine Rechtsprüfung.** Die Erweiterung urteilt nicht; sie zeigt „verdächtig“ oder „unklar“ mit Begründung. Die Entscheidung trifft immer ein Mensch (mit Cowork als Hilfe).

## Neu in 0.15.6

- **Firefox-Fassung** (ab Firefox 128): gleiche Funktionen; die Ordnerauswahl für Import/Output gibt es dort nicht, Pakete gehen in den Download-Ordner. Bau: `npm run paket-firefox`.
- Intern: alle `innerHTML`-Zuweisungen laufen über `lib/html.ts` (DOMParser), damit die Firefox-Prüfung (addons.mozilla.org) keine Warnung mehr meldet. Keine Änderung für Chrome-Nutzer.

## Neu in 0.15.5

- Der Update-Hinweis im Panel verweist jetzt auf das GitHub-Repo (arfhh/zumapps-pruefer) statt auf eine Mail. Download immer über den festen Link oben.

## Neu in 0.15.4

- Nach dem Feedback-Schritt springt der Prüfer zuverlässig zurück: auch aus dem eingebetteten Fenster auf admin/content (Tab kommt jetzt vom Hintergrund); ist kein Prüfer-Tab bekannt, öffnet er sich als eigener Tab.
- Ergebnis und Aufräum-Kasten erscheinen in JEDEM offenen Prüfer-Fenster, nicht nur in dem, das ausgeführt hat. Vorher stand in den anderen weiter „Ausführen und speichern“, obwohl alles erledigt war.
- „Fertig – Kasten schließen“ bzw. Aufräum-Prompt kopieren schließt den Kasten in allen Fenstern.

## Neu in 0.15.0

- **Dritter Strang „Komplett nur ©“** (Knopf im Reiter Komplett): liest ab ID 0 mit eigener Position und zählt nur Fälle, die sofort offline gehen (A1): Verlag/Lehrwerk, Pixabay und andere Eigen-Lizenz-Anbieter (auch „vor 2019?“), Bezahl-Anbieter/Wasserzeichen, Lizenz „C“ (Bild oder App). Nicht: NC/ND/GPL und fehlende Pflichtangaben – die findet die normale Komplett-Prüfung. Extremismus-Verdacht kommt immer mit.
- Stand-App: neue Zeilen „©-Prüfung bis ID“ und „Anzahl ©-Prüfung“. Unbekannte Kopfzeilen werden ab jetzt übersprungen statt mit Fehler abzubrechen.
- Extremismus-Scan: Begleitwörter (z. B. „ah“ bei „18“) zählen nur noch als eigenes Wort, nicht mehr in „Jahr“, „Zahl“, „nahe“.

## Neu in 0.14.0

- Projektordner: Pakete werden unsichtbar über ein Offscreen-Dokument abgelegt (neues Recht `offscreen`), ohne Hilfs-Tab. Nur wenn Chrome nach einem Neustart neu fragt, öffnet sich kurz ein Tab: dort klicken und „Bei jedem Besuch zulassen“ wählen.
- „Import ist nicht leer“ fragt jetzt mit Knöpfen im Panel statt mit einem Browser-Dialog.

## Neu in 0.13.3

- Eingebettetes Panel erkennt den gewählten Projektordner jetzt zuverlässig (fragt den Hintergrund, der das Handle aus IndexedDB liest); vorher landete das Paket dort im Download-Ordner, wenn das Panel nicht vorher einmal als eigener Tab geöffnet war.

## Neu in 0.13.2

- Ist ein Projektordner gewählt, landet das KI-Paket **immer** dort, auch aus dem eingebetteten Fenster auf apps.zum.de: Die Erweiterung öffnet kurz einen eigenen Tab (`ablage.html`), legt das Paket entpackt in Import ab, schließt den Tab und holt apps.zum.de wieder nach vorn. Nach einem Chrome-Neustart bleibt der Tab offen, bis du einmal „Zugriff erlauben“ klickst.

## Neu in 0.13.1

- Projektordner: Chrome erlaubt Ordnerauswahl und -zugriff nicht im eingebetteten Fenster auf apps.zum.de (iframe). Der Knopf öffnet dann das Panel als eigenen Tab; dort wählen und Pakete herunterladen. Fehlermeldung zeigt jetzt den echten Grund statt „Keine Auswahl“.

## Neu in 0.13.0

- **Projektordner für Pakete** (Einstellungen → „Projektordner wählen …“): einmal den Ordner mit Import/Output/Backup wählen; „KI-Paket herunterladen“ legt das ZIP dann direkt in Import ab und entpackt es daneben. Liegt in Import noch etwas, fragt die Erweiterung nach. Ohne gewählten Ordner, ohne Recht oder bei Fehlern: wie bisher Download-Ordner. Zugriff über die File System Access API (Handle in IndexedDB); nach einem Chrome-Neustart fragt Chrome beim ersten Paket einmal nach.

## Neu in 0.12.2

- **Kasten „Ergebnis der KI einfügen“ nach dem Ausführen:** JSON-Feld wird geleert und eingeklappt; es bleiben Ergebnis-Tabelle, Aufräum-Prompt und der neue Knopf **„Fertig – Kasten schließen“**, der den Kasten ausblendet (beim nächsten Paket erscheint er wieder). Auch „Prompt zum Aufräumen … kopieren“ schließt den Kasten nach dem Kopieren.

## Neu in 0.12.1

- **Altfälle im KI-Paket:** Für Apps mit Eintrag im Stand liegen jetzt **alle** Medien in `angaben.json` (auch grüne) samt Bildern, dazu `aktuellerBefund` (heutiger Zustand in einem Satz) und `notizVom` (Datum der alten Notiz). Der Prompt stellt klar: Die Notiz beschreibt den Zustand von damals; „ohne Korrektur“ (X) nur, wenn das Problem in den heutigen Medien noch besteht. (Anlass: Eine KI hatte „ohne Korrektur wieder online“ aus der alten Notiz als heutigen Befund gelesen und AX statt OK vorgeschlagen.)
- **Historische Werke:** Lizenz PD + Autor „Unbekannt/anonym“ + Quelle auf Dateiseite/Bilddatei ist nicht mehr Gelb, sondern ein Hinweis. Der Prompt erklärt, dass „Unbekannt“ bei alten anonymen Werken korrekt ist.
- **Verlagsmaterial mit offener Lizenz:** Tipp ergänzt, dass die Quelle direkt auf das Originalbild beim Verlag führen muss.

## Neu in 0.12.0

- **KI direkt im Panel** (Reiter „Einstellungen“ → „KI direkt im Panel“): Claude oder OpenAI mit eigenem API-Schlüssel, oder eine **Offline-KI** auf dem eigenen Rechner (Ollama, LM Studio; OpenAI-kompatible Adresse). Schlüssel nur lokal im Browser.
- Neuer Knopf **„Paket laden + KI im Panel prüfen“** (erscheint, sobald die KI eingerichtet ist): Chat-Paket und Bilder mit Bedenken gehen an die KI, Fall-für-Fall-Dialog im Panel, das Entscheidungs-JSON landet automatisch im Feld „Ergebnis der KI einfügen“.
- **Internet für die KI** (auch für die Offline-KI): Werkzeuge „seite_lesen“ (Quelle öffnen, z. B. Pixabay-Datum) und „suchen“ (DuckDuckGo); die Erweiterung führt sie aus. Rechte werden erst beim Speichern angefragt (optional_host_permissions).
- „Verbindung testen“, Unterhaltung als Text herunterladen.

## Neu in 0.11.2

- Zwei feste Knöpfe für das Paket: **„Paket laden + Claude-Prompt (Cowork)“** (ZIP + Cowork-Prompt wie bisher) und **„Paket laden + Chat-Prompt (ChatGPT/Claude.ai)“** für Admins ohne Cowork: lädt ein schlankes `chat-paket-<Paket>.zip` (nur `CHAT-PAKET.txt` und Bilder mit Bedenken, kein Backup, kein Cowork-Prompt) und kopiert einen kurzen Startprompt. Im Chat ZIP hochladen und Startprompt einfügen; ohne ZIP-Upload „Chat-Paket als Text kopieren“; Bilder in der App unter „Einbetten“/„Rechte“ ansehen; am Ende JSON unter „Einfügen“.

## Neu in 0.11.1

- Feedback-Text mit minimalem HTML: nur <p> (kein <br>, keine Link-Tags, keine Formatierung), beim Speichern Leerzeilen zwischen den Absätzen. Grund: ZUMApps verschickt den Kommentar unverändert als Mail; sie ist damit lesbarer.
- Neue Fristen: 12 Wochen für A1, A2, B1, B2, B3, C1; 8 Wochen für AX/BX/CX. Neuer Strang A1 → A2 (zweiter Hinweis, bleibt offline) → A3 (löschen). Nach X wird eine erneut veröffentlichte App sofort gelöscht, auch unverändert.

- Der Reiter „Einfügen“ entfällt: Das Feld „Ergebnis der KI einfügen“ erscheint unter dem Paket-Kasten, sobald ein Paket offen ist.
- „Fälle zur manuellen Prüfung“: 1–30, die zuletzt benutzte Zahl wird gemerkt, ungültige Werte werden sichtbar korrigiert.
- Jeder Knopf gibt eine Rückmeldung: Hinweis am unteren Bildschirmrand, Häkchen am Knopf beim Kopieren, Fortschrittsleiste immer sichtbar.
- Die Anbieterlisten-Verwaltung in den Einstellungen entfällt: Pflege von Hand in der Stand-App; neue Anbieter trägt die KI weiter per JSON (anbieterNeu) nach Bestätigung ein.

## Neu in 0.11.0

- **Extremismus-Scan (Verdacht):** Bei jeder Prüfung wird der Text jeder App gegen eine großzügige Wortliste gelesen (`extremismus.json`, lesbar in `Wortliste-Extremismus.md`). Treffer stehen mit Fundstelle im Paket; bei Treffern liegen auch die Bilder der App bei. Die Erweiterung stuft **nie selbst** ein: Die KI prüft und entscheidet mit dem Admin.
- **Neue Codes:** `EX` = eindeutiger Extremismus, stiller Alarm (App bleibt online, Vorstand prüft); `E1` = sofort offline, Admins beraten; `E2` = sofort löschen. Ohne Frist, immer „fällig“, stehen bei jedem Scan ganz oben im Paket (Alarmblock).
- `OK` bei einem E1-Fall stellt die App wieder online und nimmt sie aus dem Stand (falscher Verdacht, nach Bestätigung).
- Der Prompt verlangt bei EX eine kurze Umschreibung ohne Zitat (steht für alle Admins im Stand) und eine Meldung für den Vorstand als Datei; vor E2 wird ein Nachweis gesichert.

## Neu in 0.10.0

- **Metadaten der App** (Button „Metadaten“ neben dem Titel) werden mitgelesen. Zulässig: CC0, CC BY, CC BY-SA. „C“ (alle Rechte vorbehalten) = Rot (Vorschlag A1), NC/ND/GPL = Gelb (Vorschlag B1); beides geht ins KI-Paket (`metadaten` in angaben.json).
- Fehlt die Lizenzangabe („U“), hängt die Erweiterung an jedes Feedback (außer OK) automatisch einen Absatz mit Beispiel (Author's name / License / Source) an.
- **Versionshinweis**: In der Beschreibung der Stand-App können die Zeilen `Aktuelle Version: x.y.z`, `Mindestversion: x.y.z` und `Was ist neu: …` stehen. Unter der Mindestversion steht statt „Prüfung starten“ nur „Update benötigt“; fehlt die Zeile, wird nie gesperrt.
- Standard bei „Fälle zur manuellen Prüfung“: 5.
- Prompt: keine Einladung mehr, im Kommentar zu antworten.

## Ablauf

1. **Aktuell** oder **Komplett** wählen, Anzahl (Standard 50) und „Nächste Apps prüfen“. Schnellprüfung: nur Seite und Lizenztexte, keine Bilder.
   - *Komplett*: IDs aufsteigend ab Stand (leere und unveröffentlichte IDs werden übersprungen).
   - *Aktuell*: nach „Aktualisiert“ ab Stand-Datum (bei leerem Stand: Startdatum eingeben).
   - **Fällige Altfälle** (A/B/C: Aktion vor 12 Wochen, X: vor 8 Wochen) stehen immer vorn im nächsten Paket.
2. Grün und „nur Text“ sind erledigt. Gelb, Rot und nicht Lesbares bleiben **offen**.
3. **Paket laden + Claude-Prompt (Cowork)**: ZIP mit `angaben.json`, `bericht.md`, Bildern (nur Gelb/Rot) und `PROMPT.txt`. Das ZIP (mit dem Prompt) in Cowork geben, Fälle im Chat besprechen. Ohne Cowork: **Paket laden + Chat-Prompt (ChatGPT/Claude.ai)** – schlankes `chat-paket-….zip` mit Startprompt, in einen normalen Chat geben.
4. Cowork liefert ein **JSON** (`zps-entscheidung-1`). Unter **Einfügen**: „Prüfen (Trockenlauf)“ zeigt je App die Aktion oder den Ablehnungsgrund (Link zu jeder App). „Plan ausführen“ fragt nach (Löschen zweimal) und führt aus.
5. Sind alle offenen Apps entschieden, schiebt die Erweiterung den Stand weiter (Komplett-ID, Aktuell-Datum) und lädt beim nächsten Mal die nächsten.
6. Für die Mail-Entwürfe: **mails.json** (Autor, Mailadresse, Frist je App), nur für diesen Schritt, danach löschen.

## Codes im JSON

| Code | Bedeutung | Wirkung der Erweiterung | Frist |
|---|---|---|---|
| OK | in Ordnung/erledigt | aus „Ausstehend“ entfernen | – |
| A1 | eindeutiger Urheberrechtsverstoß: anschreiben UND offline | App **offline nehmen** und vermerken | 12 Wochen |
| A2 | zweiter Hinweis, App bleibt offline | im Stand vermerken | 12 Wochen |
| A3 | nach Fristende löschen | **löschen** (nur mit Schutzbedingungen), aus dem Stand entfernen | – |
| B1 | kleinerer Fehler, Hinweis-Mail, App bleibt online | im Stand vermerken | 12 Wochen |
| B2 | nachgefasst/behoben | im Stand vermerken | 8 Wochen |
| C1 | unnütze App: anschreiben UND offline | App **offline nehmen** und vermerken | 12 Wochen |
| C2 | unnütze App: nach Fristende löschen | **löschen** (nur mit Schutzbedingungen) | – |

Löschen (A3/B4/C2) wird abgelehnt, wenn die ID nicht im offenen Paket steht, die App nicht im Stand als A2/B3/C1 (oder X) eingetragen ist, die Frist von 12 Wochen (X: 8) nicht abgelaufen ist, die App wieder veröffentlicht oder seit der Aktion verändert wurde.

## Stand-App (Format ZPS1)

```
ZPS1
KOMPLETT 160
AKTUELL 2026-10-03T12:05:00.000Z:47351
AUSSTEHEND
45663 A2 2026-10-06 1791354659
```

Nur IDs, Codes, Daten und der „geändert“-Stempel. Keine Namen, keine Mailadressen. Die ID der Stand-App steht unter **Einstellungen**. Vor jedem Schreiben wird die App frisch gelesen und danach kontrolliert; veraltete Formulare weist Drupal selbst ab, die Erweiterung versucht es dann neu. So können mehrere Admins nacheinander arbeiten, ohne einander zu überschreiben.

## Schreibzugriffe (Sicherheit)

- Geschrieben wird **nur** über `lib/schreiben.ts`: POST an `https://apps.zum.de/apps/<ID>/edit` (Stand-App) und `/apps/<ID>/delete`, dazu der GET-Link `/apps/<ID>/toggleStatus?token=…` (Offline nehmen, nur wenn der Link „Veröffentlichung zurücknehmen“ heißt), sonst nichts (Tests in `tests/stufe2.test.ts`).
- Gelesen wird weiterhin nur per GET (`lib/fetch-lesen.ts`).
- Das JSON aus Cowork gilt als **nicht vertrauenswürdig**: strenge Prüfung (Schema, IDs, feste Codeliste, höchstens 50 Einträge), nur IDs aus dem offenen Paket, Aktion ergibt sich allein aus dem Code.
- Jede Aktion wird durch erneutes Lesen kontrolliert; ein **Protokoll** (Zeit, ID, Code, Ergebnis) liegt lokal und lässt sich herunterladen.
- Keine Zugangsdaten werden gelesen oder gespeichert. Es zählt nur die Browser-Sitzung des Admins.

## Berechtigungen

| Berechtigung | Wofür |
|---|---|
| `host_permissions: https://apps.zum.de/*` | Lesen, Stand-App und Aktionen |
| `storage` | Einstellungen, offene Liste, Protokoll (lokal im Browser) |
| `downloads` | Pakete, mails.json und Protokoll speichern |

Sonst nichts (kein `tabs`, kein `sidePanel`, kein `scripting`). Das kleine Inhaltsskript auf `apps.zum.de` (Schaltfläche oben rechts) liest nichts von der Seite und ändert nichts an ihr; es öffnet nur das Panel.

## Installation

1. `npm install` und `npm run paket` oder die fertige ZIP entpacken.
2. Chrome: `chrome://extensions` → Entwicklermodus → „Entpackte Erweiterung laden“ → Ordner `Erweiterung/zumapps-pruefer-chrom`. Bei einem Update dort auf „Neu laden“ klicken und das Panel mit F5 neu laden.
3. Bei `https://apps.zum.de` als Admin einloggen. Das Panel öffnet sich per Klick auf die **Schaltfläche oben rechts auf der Seite** oder auf das Symbol in der Chrome-Leiste (eigener Tab, ein zweiter Klick holt ihn wieder nach vorn).
4. Unter **Einstellungen** die ID der Stand-App eintragen.

## Regeln

`regeln.json`: Verlage, Eigen-Lizenz-Anbieter, Bezahl-Anbieter, zulässige Lizenzen, Platzhalter, generische Titel. Unter „Einstellungen → Regeln überschreiben“ kann eine JSON-Überschreibung gespeichert werden.

## Selbsttest und Bau

```bash
npm install
npm test            # Selbsttest ohne Netz (Vitest, simulierter Drupal-Server)
npm run lint        # TypeScript-Prüfung
npm run paket       # baut, packt dist/zumapps-pruefer.zip
```

## Grenzen

- Vorsortierung, keine Rechtsprüfung; ein Verdacht ist kein Beweis. Doppelbilder werden bewusst nicht mehr geprüft.
- Mail-Versand macht die Erweiterung nicht; Cowork schreibt die Entwürfe (mit mails.json), der Admin sendet.
- Offene Liste und Protokoll liegen **pro Browser**; gemeinsam ist nur die Stand-App.
- „Aktuell“ liest die Liste von der neuesten Seite rückwärts bis zum Stand-Datum (höchstens 700 Seiten); bei sehr altem Stand dauert das.
- Die Seite apps.zum.de gehört nicht uns: ändert sich ihr HTML oder die Drupal-Formulare, kann das Lesen oder Schreiben ausfallen. Das Ergebnis jeder Aktion wird geprüft; bei Abweichung meldet die Erweiterung einen Fehler statt weiterzumachen.
- Das Löschen ist an einer echten App noch nicht erprobt (nur gegen einen simulierten Server).

## Änderungen

- **0.5.5** – Das Startdatum für „Aktuell“ liegt jetzt in den Einstellungen und erscheint nur bei leerem Stand; hidden-Elemente werden sicher ausgeblendet.
- **0.5.4** – Fehlerbehebung: `web_accessible_resources` darf nur Muster mit Pfad `/*` tragen (0.5.2 und 0.5.3 ließen sich nicht laden). Der Reiter erscheint weiterhin nur auf `admin/content` (Content-Script).
- **0.5.3** – Stand-Backup im Paket (`backup/stand-<Datum>.txt`), fester Ablauf im Prompt (Import → Output → Backup → warten → Aufräumen), Einstellungen: Name des Prüfers für die Mail-Signatur und Stand-App-ID ändern (doppelte Eingabe plus Rückfrage), Button „Prompt zum Aufräumen“.
- **0.5.2** – Erweiterung erscheint nur noch auf apps.zum.de/admin/content. Prüfzähler im Stand („GEPRUEFT <Komplett> <Aktuell>“, alle Admins zusammen) und im Panel: „Apps geprüft: N · Aktuell geprüft: M“.
- **0.5.1** – Quellenregel: Ein Medium muss einer wieder aufrufbaren Quelle zugeordnet sein. Nur Domain/Startseite oder Suchergebnis = Gelb; Link auf Bilddatei (.jpg, .png, Wikipedia „Datei:“) gilt als zuordenbar; Prompt um Quellenregel und Pixabay-Regel ergänzt.
- **0.5.0** – Knöpfe umbenannt („JSON prüfen“, „Ausführen und speichern“). Paket-ZIP enthält jetzt eine mails.json (Autor, Mailadresse, uid) für Apps mit Bedenken oder fälligem Altfall; Prompt angepasst. Der Knopf „mails.json für die Entwürfe“ im Panel entfällt.
- **0.4.8** – Frist für A/C auf 6 Wochen.
- **0.4.7** – Codes vereinfacht: A1 = anschreiben + offline nehmen, A2 = löschen; C1 = anschreiben + offline, C2 = löschen (A3/C3 entfallen). Frist für A/C 6 Wochen, B 8 Wochen. Mails.json für A1, B1, C1, B2.
- **0.4.6** – B1/B2 haben 8 Wochen Frist (A/C bleiben 6). Im Reiter „Einfügen“ erklärt „Was bedeuten die Codes?“ alle Codes. Der Prompt verlangt vollständige App-URLs, Nennung des beanstandeten Bildes und der Quelle, das JSON als Codeblock und freundliche Mail-Vorgaben für B1 (Bitte, in den nächsten 2 Monaten anzupassen).
- **0.4.5** – Ampel: „Bild ohne eigene Lizenz, Element-Lizenz vorhanden“ ist nicht mehr Gelb, wenn das Element eine offene Lizenz, einen Autor und einen Quellenlink hat (Maßstab: der Link führt zum Bild, z. B. Wikimedia Commons oder die eigene App). Startseite statt Direktlink, fehlende Quelle/Autor/Lizenz bleiben Gelb; Verlags- und Anbieterregeln machen Rot.
- **0.4.3** – Fehlerkorrektur: „Veröffentlicht“ liegt auf apps.zum.de außerhalb des Bearbeiten-Formulars (gesperrt). Der Zustand wurde dadurch immer als „unveröffentlicht“ gelesen, und Offline-Nehmen hätte nicht funktioniert. Jetzt wird der Status richtig gelesen und offline genommen wird über den Drupal-Link „Veröffentlichung zurücknehmen“.
- **0.4.2** – Solange Fälle offen sind, verschwinden die Reiter Aktuell/Komplett und „Einfügen“ ist aktiv. Ein Knopf „Paket laden + Prompt kopieren“ (nach 4 s öffnet sich „Einfügen“). Reiter „Einstellungen“ entfernt (Stand-App 48601 fest; Benutzername nur eine Beschriftung im Bericht; Regel-Überschreibung ungenutzt).
- **0.4.1** – Statt „Anzahl Apps“ jetzt „Fälle zur manuellen Prüfung“ (Standard 15, 5–30): die Prüfung liest weiter, bis so viele Gelb/Rot-Fälle beisammen sind (Grüne zählen nicht). Nach dem Lauf steht „1 · KI-Paket herunterladen“ mit den drei Schritten oben; neue Läufe sind gesperrt, solange Fälle offen sind. Der HTML-Bericht ist nur noch ein optionaler Zusatz. Paket nimmt alle offenen Fälle (höchstens 40).
- **0.4.0** – Prüfer-Fenster öffnet sich jetzt über der Seite (ca. 1/3 der Breite, mit ×) statt als eigener Tab; oben rechts nur noch ein schmaler Icon-Reiter ohne Text. Klick auf das Chrome-Symbol blendet es ebenfalls ein/aus.
- **0.3.1** – Die Schaltfläche ist jetzt eine schmale Leiste oben rechts über dem Benutzernamen, anfangs offen, mit „–“ zuklappbar (dann nur das Icon; Zustand wird gemerkt).
- **0.3.0** – Schaltfläche oben rechts auf apps.zum.de (Inhaltsskript), die das Panel öffnet; vorhandener Panel-Tab wird wiederverwendet.
- **0.2.1** – Neues Symbol (Bildkarte mit Prüf-Lupe, Rand in Ampelfarben); Quelle `assets/icon.svg`.
- **0.2.0** – Stufe 2: Reiter Aktuell/Komplett/Einfügen/Einstellungen, Stand-App lesen und schreiben, Schnellprüfung, 15er-KI-Pakete mit Prompt, JSON-Import mit Trockenlauf, Offline-Nehmen und Löschen mit Schutzregeln, Protokoll, mails.json. Doppelbild-Prüfung entfernt.
- **0.1.0** – Erste Fassung (Stufe 1): Liste lesen, Besitzer-Regel, Ampel, Mehrwert-Hinweise, Bericht, Bilder-ZIP, Pad-Zeile.

© 2026 A. Spielhoff — lizenziert unter CC BY 4.0

Version 0.3.1
