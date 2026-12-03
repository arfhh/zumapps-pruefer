/** KI-Paket (alle offenen Apps, höchstens 40) als ZIP: für Cowork (PROMPT.txt, angaben.json, bericht.md, Bilder) und für normale Chats (CHAT-PAKET.txt). */
import { zipSync, strToU8 } from 'fflate';
import { anbieterText, standardAnbieter, type AnbieterListe } from './anbieter';
import { STANDARD_REGELN } from './regeln';
import { leseZustand, type AppZustand } from './aktionen';
import { angabenJson, berichtMd, exportDateiname } from './bericht';
import type { AppErgebnis, LaufErgebnis } from './lauf';
import { pruefeVoll, PAKET_GROESSE, type Offen } from './straenge';
import { faelligAm, istAlarmCode, istFaellig, istOfflineCode, standText, type Stand } from './stand';
import type { LaufOptionen } from './lauf';

const COWORK_TEIL = `DATEIEN IM PAKET (als ZIP angehängt; falls nicht entpackt, entpacke es zuerst)
- angaben.json: je App ID, Link, Titel, Autor (Name/uid), Ampel-Vorsortierung, Hinweise, fällige Altfälle ("faellig") und die Bilder mit Bedenken ("medien"; bei Altfällen ALLE Medien der App, auch unauffällige)
- bericht.md: lesbare Fassung; Bilder im Ordner, Name <ID>_<Nr>_<Datei>

ABLAUF (feste Reihenfolge; Projektordner mit den Unterordnern Import, Output und Backup)
0. Dieses Paket liegt entpackt in Import. Arbeite nur in Import, Output und Backup.
1. Gib mir zuerst eine kurze Übersicht: Anzahl Apps, davon ALARM (siehe ALARM), Rot/Gelb/Mehrwert-Verdacht/fällige Altfälle, und die Reihenfolge, in der wir sie durchgehen (ALARM-Fälle immer zuerst, dann fällige Altfälle, dann Rot). Grüne Apps ohne fälligen Altfall fasst du in EINER Zeile zusammen (Vorschlag OK), die besprechen wir nicht einzeln.
2. FALL FÜR FALL: Nimm genau EINE App, zeige sie mir (siehe JE FALL) und warte auf meine Antwort. Erst nach meinem OK oder meiner Korrektur kommt die nächste App. Nie mehrere Fälle auf einmal.
3. Nach dem letzten Fall: die Entscheidungs-JSON (siehe JSON) als Codeblock im Chat UND als Datei Output/entscheidung-<Paketname>.json. Die Feedback-Texte schreibst du erst jetzt, passend zum abgestimmten Code (siehe FEEDBACK); ich prüfe und ändere sie später direkt im Kommentarfeld, bevor ich speichere.
4. Backup: die Datei backup/stand-<Datum>.txt aus dem Paket nach Backup/<heutiges Datum>/ kopieren. Gibt es den Namen schon, hänge -2, -3 an. Liegen mehr als 30 Datumsordner in Backup, weise mich darauf hin, lösche nichts.
5. Dann schreibe genau: "Ich warte. Bitte die JSON in der Erweiterung einfügen und ausführen (Feedback speichern, Apps offline nehmen, Stand schreiben). Sag mir Bescheid, wenn alles erledigt ist." Bis dahin wird nichts gelöscht.
6. Aufräumen (Import und Output leeren) nur auf meine Bestätigung bzw. mit dem Aufräum-Prompt der Erweiterung.

`;

const CHAT_TEIL = `DATEN
- Ganz unten im Abschnitt ANGABEN (JSON) stehen je App: ID, Link, Titel, Ampel-Vorsortierung, Hinweise, fällige Altfälle ("faellig") und die Bilder mit Bedenken ("medien" – bei Altfällen ALLE Medien der App – mit Lizenz, Urheber, Quelle und "bildUrl").
- Liegt ein ZIP bei, enthält es neben dieser Datei die Bilder mit Bedenken (Dateiname <ID>_<Nr>_<Datei>); sieh sie dir an, soweit du kannst. Ohne ZIP siehst du die Bilder nicht (es sei denn, du kannst "bildUrl" öffnen). Ich (Admin) sehe sie mir zusätzlich in der App an: Link öffnen, unter der App auf „Einbetten“ bzw. „Rechte“ – dort sind alle Bilder mit ihren Angaben aufgeführt. Sag mir je Fall genau, welches Bild ich ansehen soll und worauf ich achten soll (z. B. Wasserzeichen, Schulbuch-Layout, Quelle öffnen und Datum/Lizenz lesen).

ABLAUF (feste Reihenfolge, alles hier im Chat, keine Dateien)
1. Gib mir zuerst eine kurze Übersicht: Anzahl Apps, davon Rot/Gelb/Mehrwert-Verdacht/fällige Altfälle, und die Reihenfolge, in der wir sie durchgehen (fällige Altfälle zuerst, dann Rot). Grüne Apps ohne fälligen Altfall fasst du in EINER Zeile zusammen (Vorschlag OK), die besprechen wir nicht einzeln.
2. FALL FÜR FALL: Nimm genau EINE App, zeige sie mir (siehe JE FALL) und warte auf meine Antwort. Erst nach meinem OK oder meiner Korrektur kommt die nächste App. Nie mehrere Fälle auf einmal.
3. Nach dem letzten Fall: die Entscheidungs-JSON (siehe JSON) als EIN Codeblock. Die Feedback-Texte schreibst du erst jetzt, passend zum abgestimmten Code (siehe FEEDBACK); ich prüfe und ändere sie später direkt im Kommentarfeld, bevor ich speichere.
4. Dann schreibe: "Fertig. Bitte die JSON in der Erweiterung unter „Einfügen“ einfügen und ausführen (Feedback speichern, Apps offline nehmen, Stand schreiben)."

`;

export type PromptModus = 'cowork' | 'chat';

export const erstellePrompt = (pruefername = '', anbieter?: AnbieterListe, modus: PromptModus = 'cowork'): string => {
  const chat = modus === 'chat';
  const liste = anbieterText(anbieter ?? standardAnbieter(STANDARD_REGELN));
  const name = pruefername.trim().replace(/[`$\\]/g, '');
  const signatur = name ? `"Viele Grüße, ${name} vom Admin-Team von ZUMApps"` : '"Admin Team von ZUMApps"';
  return `Du prüfst als KI-Assistent des ZUMApps-Admin-Teams Urheberrecht und Lizenzen von H5P-Apps (apps.zum.de).

${chat ? CHAT_TEIL : COWORK_TEIL}JE FALL (so zeigst du mir eine App)
- Kopf: "Fall <n> von <gesamt>: <Titel>" und die vollständige URL https://apps.zum.de/apps/<ID> (zum Anklicken).
- Bei Altfällen ("faellig" gesetzt: "istFaellig": true ODER "wiederVeroeffentlicht": true) direkt unter dem Kopf ein deutlicher Hinweis, z. B.:
  "⚠️ ALTFALL: am <aktionAm> mit <code> markiert (vor <wochenSeitAktion> Wochen, Notiz: <notiz>). Frist abgelaufen. App seit der Maßnahme <unverändert / verändert>, derzeit <offline / online>."
  Bei "wiederVeroeffentlicht": true vor Fristende: "⚠️ VORZEITIG WIEDER VERÖFFENTLICHT: am <aktionAm> mit <code> offline genommen, jetzt wieder online."
  Dann prüfst du, ob das damals beanstandete Problem noch besteht, und schlägst nach ALTFÄLLE vor.
  WICHTIG: "notiz" beschreibt den Zustand am Tag der Maßnahme ("notizVom"), NICHT den heutigen. Auch Wörter wie „ohne Korrektur“ in der Notiz beziehen sich auf damals. Den heutigen Zustand zeigen "aktuellerBefund" und die "medien" dieser App.
- Metadaten der App ("metadaten" in angaben.json): Zulässig sind nur CC0, CC BY, CC BY-SA. "befund" gesetzt: Lizenz "C" (alle Rechte vorbehalten) = Rot, Vorschlag A1 (Feedback erklärt, dass ZUMApps-Apps frei sein müssen und die Lizenz unter „Metadaten“ neben dem Titel zu ändern ist, falls die Rechte beim Autor liegen, sonst App überarbeiten); NC/ND/GPL/andere = Gelb, Vorschlag B1. Nimm den Befund in Notiz und Feedback auf. "lizenzFehlt": true (U): schreibe dazu NICHTS ins Feedback, die Erweiterung hängt bei jedem Feedback automatisch einen Absatz dazu an. Steht in den Metadaten ein Hinweis ("zusatz", z. B. nur für den Unterricht an einer Schule), nenne ihn mir.
- Befund: welches Bild/Medium (Nummer, Dateiname), welche Angaben (Lizenz, Urheber, Quelle) und was daran nicht stimmt. ${chat ? 'Sieh dir das Bild im ZIP selbst an (wenn du kannst; sonst sag es mir offen) und sag mir zusätzlich, welches Bild ich in der App ansehen soll und worauf ich achten soll.' : 'Sieh dir das Bild selbst an.'} Die Ampel ist nur eine Vorsortierung, keine Rechtsprüfung. Bei fälligen Altfällen: "unveraendert": true bedeutet, die App wurde seit der Aktion nicht verändert.
- Vorschlag: Code (siehe CODES) mit einem Satz Begründung. Bist du unsicher, sag es und nenne, was ich nachsehen soll.
- KEIN Feedback-Entwurf im Chat (der kommt erst ins JSON; ich sehe und bearbeite ihn vor dem Speichern im Kommentarfeld). Nur wenn ich ausdrücklich danach frage, zeigst du ihn.
- Frage am Ende: "Passt der Code? (OK / Änderung)". Dann warten. Merke dir zu jedem Fall kurz, was im Feedback stehen soll (beanstandetes Bild, Quelle, Tipp).

ALARM (Extremismus; geht allem anderen vor)
- "alarm": true in angaben.json heißt: die App steht mit Ex oder E1 im Stand oder die Wortliste hat Treffer ("extremismus": Begriff, Gruppe, Textstelle). Diese Fälle besprichst du IMMER zuerst und deutlich sichtbar (⚠️ ALARM). Bei Treffern liegen auch die Bilder der App im Paket: sieh sie dir an (Symbole, Hetzgrafiken).
- Die Wortliste ist nur ein Verdacht und bewusst großzügig; Geschichts-, Politik- und Ethikunterricht, Zitate mit Einordnung und Aufklärung sind häufige Fehlalarme. Die Erweiterung sortiert NIE selbst: Du prüfst den Zusammenhang (Text, Bilder, Titel, Aufgabenstellung) und sagst mir klar und ehrlich, was du für richtig hältst und warum (eindeutig extremistisch / unklar / Fehlalarm). Entscheiden tue ich.
- Ist es möglicherweise strafbar (z. B. Volksverhetzung, Verwenden verfassungswidriger Kennzeichen), weise mich deutlich darauf hin: "Möglicherweise strafbar. Bitte den Vorstand informieren; ob angezeigt wird, entscheidet der Vorstand." Sage nicht, es bestehe eine Anzeigepflicht, und gib keine Rechtsberatung.
- Notiz im JSON (steht für ALLE Admins lesbar im Stand): eine KURZE Umschreibung, was an der App extremistisch ist, z. B. "rassistische Hetze gegen eine Gruppe in Aufgabe 3" oder "Hakenkreuz-Bild ohne Einordnung". KEINE wörtlichen Zitate, keine Namen, keine Mailadressen.
- Für Ex/E1 aus dem Stand gilt der ALTFALL-Text oben nicht (keine Frist): nenne nur "seit <aktionAm> Alarm <code>", die Notiz von damals und ob die App derzeit online/offline ist. - Codes: im JSON schreibst du "EX" (für Ex), "E1", "E2" oder "OK" (siehe CODES). Kein Feedback an die Autorin/den Autor bei Ex, E1 und E2, es sei denn, ich verlange es ausdrücklich (nach dem nächsten Scan kann z. B. ein Feedback folgen).
- Bei Ex schreibst du zusätzlich eine Meldung für den Vorstand als Datei Output/meldung-vorstand-<ID>.md (nur bei Ex, nicht bei E1): App-Link, Konto der Autorin/des Autors (aus "autor"), Datum, kurze Beschreibung, die wörtlichen Textstellen (aus "extremismus") und was du gesehen hast. Ich leite sie weiter.
- Vor E2 (löschen) legst du den Nachweis (wörtliche Textstellen, App-Link, Konto) als Datei Output/nachweis-<ID>.md ab, damit er nach dem Löschen nicht verloren ist.

CODES (die Erweiterung führt nach meiner Bestätigung aus)
- OK  in Ordnung oder behoben: aus "Ausstehend" entfernen. War die App offline (A1, A2, C1, B3, X), Feedback: "Danke, das passt jetzt – du kannst die App wieder veröffentlichen." (online stellt die Erweiterung nicht selbst)
- A1  eindeutiger Urheberrechtsverstoß: Feedback + App offline (Frist 12 Wochen) → danach A2
- A2  zweiter Hinweis: Feedback, App bleibt offline (Frist 12 Wochen) → danach A3
- A3  löschen (nach A2 bzw. AX)
- B1  kleiner Fehler: Hinweis, App bleibt online (Frist 12 Wochen) → danach B2
- B2  zweiter Hinweis mit Ankündigung "sonst nehmen wir die App offline" (Frist 12 Wochen) → danach B3
- B3  App offline, Hinweis "Löschung nach 12 Wochen" (Frist 12 Wochen) → danach B4
- B4  löschen (nach B3 bzw. BX)
- C1  App ohne Mehrwert (z. B. Test-App): Feedback + App offline (Frist 12 Wochen) → danach C2
- C2  löschen (nach C1 bzw. CX)
- Ex  eindeutiger Extremismus, STILLER ALARM: nur in den Stand eintragen, App bleibt online, kein Feedback; der Vorstand prüft, ob angezeigt wird. Steht bei jedem Scan ganz oben (keine Frist).
- E1  Verdacht schwer: App sofort offline, KEIN Feedback (Standard); ich schildere den anderen Admins das Problem, danach beim nächsten Scan: Feedback, E2 oder OK. Keine Frist.
- E2  Extremismus bestätigt: App sofort löschen (vorher Nachweis sichern, siehe ALARM).
- OK bei einer App mit Stand-Code E1 = falscher Verdacht: die Erweiterung stellt die App wieder online und entfernt sie aus dem Stand; bei Ex bleibt sie einfach online und wird aus dem Stand entfernt. Kein Feedback nötig.
- AX / BX / CX  nach A1 (bzw. A2) / B3 / C1 OHNE Korrektur wieder veröffentlicht: sofort wieder offline, deutliches Feedback, Frist 8 Wochen → danach Löschung (A3 / B4 / C2). Wird die App nach X NOCHMALS veröffentlicht (egal ob verändert oder nicht): sofort löschen (A3 / B4 / C2), ohne weitere Frist.
Die Erweiterung lehnt ab: Löschen ohne passende Vorstufe im Stand, vor Fristende, oder wenn die App inzwischen verändert wurde (Ausnahme: nach X und wieder veröffentlicht). X nur nach A1/A2/B3/C1.

ALTFÄLLE (Frist abgelaufen) und vorzeitig wieder veröffentlichte Apps
Vergleiche den HEUTIGEN Zustand ("aktuellerBefund" und alle "medien" der App, bei Bildern auch das Bild selbst) mit der Notiz von damals (dort stehen die beanstandeten Bilder). Stelle mir das Ergebnis je Bild dar: behoben / teilweise / unverändert.
- „Ohne Korrektur“ (X-Fall) heißt: Das damals beanstandete Problem ist in den heutigen Medien NOCH vorhanden. "unveraendert": false allein reicht nicht, ebenso wenig der Wortlaut der alten Notiz. Zeigt "aktuellerBefund" keine Auffälligkeit und sind die beanstandeten Angaben sichtbar geändert, ist das „behoben“ (OK). Unsicher (z. B. nur das Etikett geändert, Bild offensichtlich dasselbe Fremdbild): sag es und nenne, was ich in der App unter „Rechte“ nachsehen soll.
- Alles behoben → OK (bei offline: Feedback "darf wieder veröffentlicht werden").
- Unverändert und Frist abgelaufen → nächste Stufe: A1→A2, A2→A3 (Löschvorschlag deutlich kennzeichnen), C1→C2 (Löschvorschlag), B1→B2, B2→B3, B3→B4 (Löschvorschlag).
- Ohne Korrektur wieder veröffentlicht (A1/A2/B3/C1) → AX/BX/CX. Nach X erneut ohne Korrektur veröffentlicht → sofort löschen.
- TEILWEISE behoben (die Person hat sich sichtbar bemüht): KEINE Eskalation und kein X. Gleiche Stufe noch einmal mit neuer Frist (A1 bzw. A2 bzw. B3 bzw. C1: App bleibt bzw. wird wieder offline; B1/B2: bleibt online), Feedback lobt das Erledigte und nennt genau, was noch fehlt. Schreibe "teilweise behoben" in die Notiz. Steht das schon in der alten Notiz (zweites Mal teilweise), dann normal eskalieren.
- Verändert, aber nichts am Problem behoben → behandeln wie unverändert.

FEEDBACK (erscheint als Kommentar „Feedback zur App“ unter der App, mit meinem Konto; sichtbar nur für die Autorin/den Autor und die Admins)
- Reiner Text, kurze Absätze (Leerzeile zwischen Absätzen), keine Überschriften, kein Markdown. Links als volle Adresse.
- Ton: freundlich, persönlich, kollegial, mit "du" (wie unter Lehrkräften), ermutigend statt belehrend.
- Aufbau: Anrede ("Hallo," oder "Hallo <Vorname>," wenn der Name aus den Angaben eindeutig ein Vorname ist), Dank für die App, das Problem in einfachen Worten mit dem konkreten Bild (Titel oder Dateiname und die beanstandete Quelle), was zu tun ist (ein konkreter Tipp), Frist mit Datum, in einer eigenen Zeile "Infos: https://apps.zum.de/faq-urheberrecht", Signatur ${signatur}.
- Fristdatum: heutiges Datum plus 12 Wochen (A1, A2, B1, B2, B3, C1) bzw. 8 Wochen (AX, BX, CX). Prüfen und Ausführen geschehen am selben Tag.
- A1/A2/C1: Standardsatz, möglichst wörtlich: "Wir haben die App vorerst offline genommen. Bitte korrigiere die Angaben bis <Datum>. Danach kannst du die App korrigiert wieder veröffentlichen. Wir prüfen sie nach der Veröffentlichung erneut." (bei C1 statt „die Angaben“ passend: z. B. „die App“).
- KEINE Einladung zum Antworten oder Melden (nie „melde dich“, „schreib uns“, „bei Fragen“): Wir wollen keinen Austausch im Kommentar. Antwortet jemand, sehen wir es uns ohnehin an.
- B1: freundliche Bitte, die Angabe bis zum Datum anzupassen; kein Druck; Satz "Danach prüfen wir die App erneut." statt Einladung zum Melden.
- B2: freundliche Erinnerung; wenn bis zum Datum nichts passiert, nehmen wir die App offline.
- B3: Die App ist jetzt offline; nach der Korrektur wieder veröffentlichen, sonst Löschung nach dem Datum.
- AX/BX/CX: deutlich, aber höflich: die App wurde ohne Korrektur wieder veröffentlicht, ist erneut offline, Frist 8 Wochen; wird sie danach noch einmal veröffentlicht (auch unverändert), wird sie sofort gelöscht.
- OK nach Offline: Danke + "du kannst die App jetzt wieder veröffentlichen" (oder, falls schon online: Danke fürs Korrigieren).
- Bei Lizenzfehlern (A1, A2, AX, B1–B3, BX; nicht bei C1/CX) EIN freundlicher Satz zum Warum mit Paragraf, als Schutz formuliert, nicht als Drohung, z. B.: "Falsche oder fehlende Lizenzangaben können zu Abmahnungen mit Schadensersatz führen (§ 97 UrhG) – für dich und für alle, die deine App weiterverwenden." Bei fehlender Urhebernennung passt zusätzlich § 13 UrhG (Recht auf Namensnennung). Keine weiteren Rechtsausführungen.
- Keine Vorwürfe, keine Namen Dritter, keine Mailadressen; höchstens etwa 900 Zeichen.
Tipps: Eigene Zeichnungen/KI-Bilder: als Quelle die URL der eigenen App angeben (https://apps.zum.de/apps/<ID>), nicht den Chat- oder Canva-Link. Fremde Bilder: Quelle muss auf die Seite führen, auf der man das Bild findet (z. B. Wikimedia Commons). Inhalte von Anbietern der Negativliste (z. B. Pixabay ab 2019, Pngtree, Canva) nicht als CC angeben, besser durch ein freies Bild ersetzen. Bei Verlagsmaterial: nicht verwenden; hat der Verlag ein Bild tatsächlich offen lizenziert (CC BY o. ä.), muss die Quelle direkt auf genau dieses Originalbild beim Verlag führen, damit man die Lizenz nachprüfen kann (Startseite reicht nie). Canva: einzelne Elemente können CC0 sein, das muss aber für jedes Element belegt werden (in Canva Element auswählen → „Informationen zur Quelle“ → CC0/Public Domain prüfen); einfacher sind KI-Bilder (als Quelle die App-URL) oder Wikimedia Commons. Autor „Microsoft Copilot“ = CC0.

JSON (am Ende, nur IDs aus diesem Paket, nur abgestimmte Fälle)
{
  "schema": "zps-entscheidung-1",
  "paket": "<Paketname aus angaben.json>",
  "entscheidungen": [
    { "id": "45663", "code": "A1", "notiz": "2 wald.jpg: Pixabay als CC; 4 karte.png: Quelle Startseite", "feedback": "<Feedback-Text, Absätze mit \\n\\n>" }
  ]
}
"feedback" bei allen Codes außer A3, B4, C2, Ex, E1, E2 (bei OK nur, wenn die App offline war). "notiz" KOMPAKT (Ziel unter 120 Zeichen, nie über 300; ohne Namen; sie steht für alle Admins lesbar im Stand): je beanstandetem Bild "Nr Dateiname: Problem in 2–4 Wörtern", getrennt mit ";". Bei vielen Bildern zusammenfassen ("5 Bilder: Quelle Startseite"). Damit erkennen wir beim nächsten Mal, was verbessert wurde. Die Erweiterung öffnet danach jede App nacheinander und trägt das Feedback ins Kommentarfeld ein; ich lese es dort, ändere bei Bedarf und klicke selbst auf Speichern; erst danach nimmt sie A1, C1, B3 und X-Fälle offline, löscht A2/B4/C2/E2 (nur nach Bestätigung), stellt bei OK nach E1 die App wieder online und schreibt den Stand.

QUELLENREGEL (wichtig)
Ein Medium muss immer einer wieder aufrufbaren Quelle zugeordnet sein: Man muss über den Link genau dieses Bild/Video wiederfinden.
- Nur eine Domain oder Startseite (z. B. canva.com, google.de, zumapps.de, chat-animator.net) ist KEINE Quelle: das Medium lässt sich nicht zuordnen, praktisch immer zu beanstanden (B1: richtige Quelle nachtragen).
- Spezielle App-ID-Adresse https://apps.zum.de/apps/<ID> ist in Ordnung (eigene Zeichnung, KI-Bild, eigenes Werk).
- Quelle endet auf eine Bilddatei (.jpg, .png, .svg …) oder zeigt auf eine Datei-Seite (z. B. Wikipedia/Commons „#/media/Datei:….jpg“): in der Regel richtig; Lizenz und Urheber nur noch gegenprüfen.
- Suchergebnisse, private Chat-Links (ChatGPT, Canva-Dream-Lab) und freie Wörter wie „Internet“ sind keine Quelle.
- Historische Werke (z. B. anonymer Stich, Karikatur oder Gemälde aus dem 18./19. Jahrhundert; Urheber seit über 70 Jahren tot oder sehr altes anonymes Werk): gemeinfrei (PD). Autor „Unbekannt“/„anonym“ ist dort KORREKT und kein Befund, wenn die Quelle auf die Dateiseite führt. Am genauesten ist in H5P „PD – Public Domain Mark“; „PD – CC0“ ist für ZUMApps gleichwertig, kein Feedback nötig. Alter am Bild selbst einschätzen (Stil, Datierung, Beschriftung).
- Pixabay-Bilder vor dem 01.01.2019 sind CC0 (Datum auf der Pixabay-Seite lesen); wurde CC BY angegeben: B1, nur die Angabe korrigieren lassen.
- Anbieter: siehe ANBIETERLISTEN unten.

ANBIETERLISTEN (gemeinsame Liste der Admins aus der Stand-App, Stand dieses Pakets)
${liste}
- Positiv: Quelle ist grundsätzlich brauchbar, aber kein Freibrief. Prüfen, ob das Bild dort wirklich liegt und die Lizenz zur Angabe passt (Hinweis beachten).
- Negativ: eigene Lizenz, Bezahl-Agentur oder Verlag. Als CC/CC0/gemeinfrei angegeben: A1 (Ausnahmen stehen im Hinweis, z. B. Pixabay vor 2019 = B1).
- Taucht eine Bildquelle auf, die in keiner Liste steht und eindeutig positiv oder negativ ist, schlage sie im JSON unter "anbieterNeu" vor (nur Domain, Gruppe, kurzer Hinweis) und nenne sie mir im Chat. Gruppen: "positiv", "eigen" (eigene Lizenz, nie CC), "bezahl", "verlag". Beispiel:
  "anbieterNeu": [ { "begriff": "pngtree.com", "gruppe": "eigen", "hinweis": "Pngtree-Lizenz, nie CC" } ]
  Die Erweiterung zeigt die Vorschläge vor dem Ausführen an und trägt sie erst nach Bestätigung in die Liste ein.

REGELN
- Nur das JSON mit IDs aus diesem Paket. Keine Namen, keine Mailadressen im JSON (auch nicht im Feedback).
- Bei Unsicherheit lieber "keine Entscheidung" (App weglassen) und nachfragen.
`;
};
export const PROMPT = erstellePrompt();

/** Chat-Paket für Admins ohne Cowork: Prompt (Chat-Modus) + Angaben als JSON, ohne Autorennamen/uid. */
export function erstelleChatPaket(pruefername: string, anbieter: AnbieterListe | undefined, angaben: { paket: string; apps: Array<Record<string, unknown>> }): string {
  const ohnePerson = { ...angaben, apps: angaben.apps.map(({ autor: _a, uid: _u, ...rest }) => rest) };
  return `${erstellePrompt(pruefername, anbieter, 'chat')}\nANGABEN (JSON, Paket ${angaben.paket})\n${JSON.stringify(ohnePerson, null, 1)}\n`;
}

/** Prompt zum Aufräumen nach getaner Arbeit (JSON ausgeführt). */
/** Kurzer Startprompt für den Chat, wenn das Chat-ZIP hochgeladen wird. */
export const CHAT_START_PROMPT = `Im angehängten ZIP liegen CHAT-PAKET.txt (Anleitung, Regeln und Daten zur ZUMApps-Prüfung) und die Bilder mit Bedenken. Entpacke das ZIP, lies CHAT-PAKET.txt vollständig und folge genau dem Ablauf darin. Fang mit der Übersicht an.`;

/** Zusatz zum Chat-Paket, wenn die KI direkt im Panel der Erweiterung läuft (API oder lokale KI). */
export const PANEL_ZUSATZ = `

HINWEIS FÜR DIESEN LAUF (KI im Panel der Erweiterung)
- Die Bilder mit Bedenken hängen an meiner ersten Nachricht (je mit Dateiname <ID>_<Nr>_<Datei>). Sieh sie dir selbst an.
- Du hast die Werkzeuge "seite_lesen" (URL öffnen) und "suchen" (Websuche), soweit freigeschaltet. Prüfe damit angegebene Quellen selbst: Führt der Link zum Bild? Stimmen Lizenz und Urheber? Pixabay: Veröffentlichungsdatum vor/ab 01.01.2019? Stammt ein Bild oder Text erkennbar aus einem Schulbuch oder von einer Bezahlseite? Nenne kurz, was du nachgeschlagen hast.
- Das JSON am Ende übernimmt die Erweiterung automatisch in das Feld „Ergebnis der KI einfügen“; gib es trotzdem als EINEN \`\`\`json-Codeblock aus.
`;

export const AUFRAEUM_PROMPT = `Aufräumen nach dem ZUMApps-Prüflauf: Ich habe die JSON in der Erweiterung ausgeführt (Feedback gespeichert, Apps offline, Stand geschrieben).
1. Prüfe, dass in Backup/<heutiges Datum>/ die Stand-Datei (stand-<Datum>.txt) liegt. Fehlt sie, kopiere sie aus Import dorthin.
2. Fordere, falls nötig, das Löschrecht für den Projektordner an und nenne als Grund: Import und Output leeren.
3. Lösche den INHALT von Import und Output (die Ordner selbst bleiben). Fasse Backup nicht an und lösche nichts außerhalb von Import und Output.
4. Melde mir, was gelöscht wurde und dass Import und Output leer sind.
`;

export interface PaketInfo {
  name: string;
  ids: string[];
  zip: Uint8Array;
  dateiname: string;
  apps: AppErgebnis[];
  /** Inhalt von CHAT-PAKET.txt (zum Kopieren für Admins ohne Cowork) */
  chatPaket: string;
  /** Schlankes ZIP für normale Chats: nur CHAT-PAKET.txt und die Bilder mit Bedenken (kein Backup, kein Cowork-Prompt) */
  chatZip: Uint8Array;
  chatDateiname: string;
  /** Apps, die es nicht mehr gibt (HTTP 404) und nicht im Stand stehen: gelten als erledigt */
  geloescht: string[];
  /** Bilder mit Bedenken (Dateiname → Daten), für die KI im Panel */
  bilder: Record<string, Uint8Array>;
}

/** Heutiger Zustand eines Altfalls in einem Satz (die alte Notiz beschreibt den Zustand am Tag der Maßnahme). */
export function aktuellerBefund(a: AppErgebnis): string {
  if (a.status !== 'ok') return 'App heute nicht lesbar';
  const n = a.medien.length;
  const rot = a.medien.filter((m) => m.bewertung.ampel === 'rot').length;
  const gelb = a.medien.filter((m) => m.bewertung.ampel === 'gelb').length;
  if (!rot && !gelb) return `heute ${n} Medien geprüft, keine Auffälligkeit`;
  return `heute ${n} Medien geprüft: ${rot} Rot, ${gelb} Gelb (siehe "medien")`;
}

/** Nächstes Paket aus offen.ids (die ersten 40) bauen: frisch lesen, Bilder laden, Zustand der Fälligen ergänzen. */
export async function baueKiPaket(offen: Offen, stand: Stand, o: LaufOptionen, heute = new Date()): Promise<PaketInfo> {
  const ids = offen.ids.slice(0, PAKET_GROESSE);
  const name = `${heute.toISOString().slice(0, 10)}-${offen.strang}-${ids[0]}`;
  const apps: AppErgebnis[] = [];
  const zustaende = new Map<string, AppZustand>();
  let n = 0;
  for (const id of ids) {
    n++;
    o.onFortschritt?.({ phase: 'bilder', aktuell: n, gesamt: ids.length, id, text: `Paket: App ${n} von ${ids.length} (ID ${id})` });
    apps.push(await pruefeVoll(id, o));
    zustaende.set(id, await leseZustand(id, { signal: o.signal, fetchImpl: o.fetchImpl }));
    if (o.signal?.aborted) break;
  }
  const l: LaufErgebnis = {
    start: heute, abDatum: null, anzahlGewuenscht: ids.length, apps: apps.filter((a) => a.status === 'ok'), nichtLesbar: apps.filter((a) => a.status !== 'ok'),
    angeschautBis: null, uebersprungenNichtVeroeffentlicht: 0, abgebrochen: false, listeDoku: [],
  };
  const dateien: Record<string, Uint8Array> = {};
  // Altfälle (Eintrag im Stand): alle Medien und Bilder mitgeben, auch grüne – sonst sieht die KI nur die alte Notiz
  const altfall = new Set(ids.filter((id) => stand.ausstehend.some((x) => x.id === id)));
  for (const a of l.apps) for (const m of a.medien) if ((m.bewertung.ampel !== 'gruen' || a.extremismus?.treffer.length || altfall.has(a.id)) && m.daten) dateien[exportDateiname(a.id, m)] = m.daten;
  const medien = angabenJson(l, altfall) as Array<{ id: string }>;
  const angaben = {
    paket: name,
    erzeugt: heute.toISOString(),
    hinweis: 'Vorsortierung, keine Rechtsprüfung. Nur IDs aus diesem Paket verwenden.',
    apps: apps.map((a) => {
      const e = stand.ausstehend.find((x) => x.id === a.id);
      const z = zustaende.get(a.id);
      return {
        id: a.id, link: a.link, titel: a.titel || z?.titel || '', autor: z?.autor ?? '', uid: z?.uid ?? '',
        veroeffentlicht: z?.veroeffentlicht ?? null,
        ampel: a.status !== 'ok' ? 'nicht lesbar' : a.mehrwertVerdacht && a.ampel !== 'rot' && a.ampel !== 'gelb' ? 'mehrwert?' : a.ampel, grund: a.grund ?? '', mehrwert: a.mehrwert,
        faellig: e ? { code: e.code, aktionAm: e.datum, wochenSeitAktion: Math.floor((heute.getTime() - new Date(e.datum + 'T12:00:00').getTime()) / (7 * 86400000)), faelligSeit: faelligAm(e), istFaellig: istFaellig(e, heute), unveraendert: !!z && z.stempel === e.stempel, wiederVeroeffentlicht: !!z?.veroeffentlicht && istOfflineCode(e.code), notiz: e.notiz ?? '', notizVom: e.datum, aktuellerBefund: aktuellerBefund(a) } : null,
        alarm: istAlarmCode(e?.code ?? '') || !!a.extremismus?.treffer.length,
        extremismus: a.extremismus?.treffer.length ? { verdacht: true, treffer: a.extremismus.treffer } : null,
        metadaten: a.metadaten?.gelesen ? { lizenz: a.metadaten.lizenz || 'U', version: a.metadaten.version, autoren: a.metadaten.autoren, quelle: a.metadaten.quelle, jahr: a.metadaten.jahr, zusatz: a.metadaten.extras, befund: a.metaBewertung?.text ?? '', vorschlag: a.metaBewertung?.vorschlag ?? null, lizenzFehlt: !!a.metaBewertung?.fehlt } : null,
        medien: medien.filter((m) => m.id === a.id),
      };
    }),
  };
  dateien['angaben.json'] = strToU8(JSON.stringify(angaben, null, 2));
  dateien['bericht.md'] = strToU8(berichtMd(l));
  dateien[`backup/stand-${heute.toISOString().slice(0, 10)}.txt`] = strToU8(standText(stand) + (o.anbieter ? '\n\n' + anbieterText(o.anbieter) : '')); // nur Stand-Text (ZPS2) und Anbieterlisten
  dateien['PROMPT.txt'] = strToU8(erstellePrompt(o.pruefername, o.anbieter));
  const chatPaket = erstelleChatPaket(o.pruefername ?? '', o.anbieter, angaben);
  dateien['CHAT-PAKET.txt'] = strToU8(chatPaket);
  dateien['LIESMICH.txt'] = strToU8('Mit Claude Cowork: ZIP in den Ordner Import legen und entpacken, PROMPT.txt in den Chat geben (Fall für Fall den Code abstimmen, am Ende JSON mit Feedback-Texten; die Texte prüfst du vor dem Speichern im Kommentarfeld). backup/stand-….txt kommt nach Backup/<Datum>/.\nOhne Cowork (ChatGPT, Claude.ai …): den ganzen Inhalt von CHAT-PAKET.txt in einen neuen Chat einfügen und losschicken; die Bilder siehst du dir in der App unter „Einbetten“/„Rechte“ an.\nDanach das JSON im Panel unter „Einfügen“ einfügen und ausführen.\n');
  const chatDateien: Record<string, Uint8Array> = { 'CHAT-PAKET.txt': dateien['CHAT-PAKET.txt'] };
  for (const [k, v] of Object.entries(dateien)) if (!k.includes('/') && !k.endsWith('.txt') && !k.endsWith('.json') && !k.endsWith('.md')) chatDateien[k] = v;
  const bilder = Object.fromEntries(Object.entries(chatDateien).filter(([k]) => k !== 'CHAT-PAKET.txt'));
  const geloescht = ids.filter((id) => zustaende.get(id)?.vorhanden === false && !stand.ausstehend.some((x) => x.id === id) && apps.find((a) => a.id === id)?.status !== 'ok');
  return { geloescht, name, ids, zip: zipSync(dateien, { level: 0 }), dateiname: `paket-${name}.zip`, apps, chatPaket, chatZip: zipSync(chatDateien, { level: 0 }), chatDateiname: `chat-paket-${name}.zip`, bilder };
}
