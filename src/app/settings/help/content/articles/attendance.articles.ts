import { HelpArticle } from '../types';

export const ATTENDANCE_ARTICLES: HelpArticle[] = [
  {
    id: 'att-list-layout',
    title: 'Die Terminübersicht lesen',
    categoryId: 'attendance',
    keywords: ['terminliste', 'termine übersicht', 'ablaufplan öffnen', 'anstehende termine', 'vergangene termine', 'nächster termin', 'prozent', 'durchschnitt', 'monat'],
    body: `Unter "Termine" siehst du als Dirigent oder Helfer oben den Termin von heute (oder den nächsten Termin) als große Karte, mit erwarteter Anwesenheit und wie viele Personen anwesend, entschuldigt oder abwesend sind. Tippe auf die Karte, um die Anwesenheit zu erfassen. Hat der Termin einen Ablaufplan, öffnest du ihn über „Ablaufplan“ direkt in der Karte; läuft der Termin gerade, startet der Plan im Live-Modus. Vor dem ersten Punkt ist dort noch nichts markiert, stattdessen zählt neben „Start“ die Zeit bis zum Beginn herunter. Über den Stift oben rechts kommst du direkt in den Editor, um den Plan zu bearbeiten. In der Liste der anstehenden Termine führt das Plan-Symbol ebenfalls direkt zum Ablaufplan.

Darunter folgen die anstehenden Termine, nach Monaten gruppiert. Links steht das Datum, hervorgehobene Termin-Typen haben eine farbige Datumskachel. Rechts siehst du die Anwesenheit in Prozent: grün ab 75 %, gelb ab 50 %, sonst rot.

Unter „Vergangen“ stehen der Durchschnitt und die letzten drei Termine; mit „Alle anzeigen“ klappst du die ganze Liste auf. Dirigenten können einen Termin wie bisher durch Wischen nach links löschen.`,
  },
  {
    id: 'att-mark-status',
    title: 'Anwesenheit markieren',
    categoryId: 'attendance',
    keywords: ['status ändern', 'anwesend', 'abwesend', 'entschuldigt', 'verspätet'],
    body: `Öffne einen Termin im Bereich "Anwesenheit" und tippe auf den Status neben einer Person, um ihn weiterzuschalten. Der [[Anwesenheitsstatus]] wechselt dabei in einer festen Reihenfolge, z. B. Neutral → Anwesend → Entschuldigt → Verspätet → Abwesend.

Welche Stufen im Zyklus vorkommen, lässt sich pro Termin-Typ in den Einstellungen unter "Allgemein" konfigurieren (z. B. ohne "Verspätet", wenn das für eine Instanz nicht relevant ist).`,
  },
  {
    id: 'att-excuse-reason',
    title: 'Abwesenheit mit Grund entschuldigen',
    categoryId: 'attendance',
    keywords: ['ausfallgrund', 'krank', 'entschuldigung', 'grund auswählen'],
    body: `Beim Setzen des Status "Entschuldigt" oder "Verspätet" kannst du einen [[Ausfallgrund]] bzw. [[Verspätungsgrund]] aus einer vordefinierten Liste auswählen (z. B. "Krankheitsbedingt", "Urlaubsbedingt"). Diese Liste kann pro Instanz in den Einstellungen angepasst werden.`,
  },
  {
    id: 'att-change-date',
    title: 'Termin auf einen anderen Tag verschieben',
    categoryId: 'attendance',
    keywords: ['datum ändern', 'verschieben', 'verlegen', 'anderer tag', 'termin verschieben', 'datum', 'status zurücksetzen'],
    body: `Öffne den Termin, klappe **Allgemein** auf und tippe auf **Datum**. Wähle den neuen Tag und bestätige. Für einen Termin mit Tagesordnung geht das auch in der Teamorganisation im Reiter **Themen** über **Ändern → Datum dieses Termins ändern**.

Haben schon Personen einen anderen Status als den Standardstatus des Typs, fragt Attendix nach: **Zurücksetzen** setzt alle wieder auf den Standardstatus, **Behalten** lässt die bisherigen Rückmeldungen stehen.

Beim Verschieben passiert außerdem:
- Anmeldefrist und Fristen der [[Checkliste]] wandern um dieselbe Zahl an Tagen mit.
- Die Werke des Termins bekommen in der [[Historie]] das neue Datum.
- Schichten werden für den neuen Tag neu geprüft, und eingetragene Abwesenheiten am neuen Tag entschuldigen die betroffenen Personen.`,
  },
  {
    id: 'att-checklist',
    title: 'Checkliste für einen Termin',
    categoryId: 'attendance',
    keywords: ['aufgaben', 'todo', 'frist', 'deadline'],
    body: `Zu jedem Termin kannst du eine [[Checkliste]] mit Aufgaben hinterlegen, z. B. "Noten mitbringen" oder "Raum reservieren". Jeder Punkt kann optional eine Frist relativ zum Termin bekommen (1 Stunde, 1 Tag, 2 Tage oder 1 Woche vorher), damit rechtzeitig erinnert wird.`,
  },
  {
    id: 'att-checklist-deadlines',
    title: 'Fristen bei der Checkliste erkennen',
    categoryId: 'attendance',
    keywords: ['überfällig', 'frist abgelaufen', 'checkliste rot', 'warnung'],
    body: `Hat ein Punkt der [[Checkliste]] eine Frist, zeigt Attendix im Termin sowohl die genaue Uhrzeit als auch eine relative Angabe (z. B. "in 3 Stunden") an. Ist die Frist überschritten und der Punkt noch nicht erledigt, wird er farblich hervorgehoben (Gelb = bald fällig, Rot = überfällig), damit nichts vergessen wird.`,
  },
  {
    id: 'att-songs-plan',
    title: 'Werke zu einem Termin hinzufügen',
    categoryId: 'attendance',
    keywords: ['werke auswählen', 'programm', 'dirigent'],
    body: `Im Termin-Detail kannst du über den Bereich "Werke" gespielte oder geplante [[Werk|Werke]] hinzufügen und eine Leitung (Dirigent/Chorleiter) zuordnen. Diese Einträge landen automatisch in der [[Historie]] und stehen im [[Ablaufplan]] zur Auswahl.`,
  },
  {
    id: 'att-reminder',
    title: 'Erinnerung an Mitglieder senden (Ad-hoc-Erinnerung)',
    categoryId: 'attendance',
    keywords: ['erinnerung', 'reminder', 'ad-hoc', 'adhoc', 'benachrichtigung senden', 'email', 'push', 'neutral', 'ohne status', 'rückmeldung fehlt', 'einzelne person erinnern'],
    body: `Zusätzlich zu den automatischen Terminerinnerungen kannst du jederzeit von Hand an einen Termin erinnern. Das dürfen Admins, Verantwortliche und Stimmführer-Helfer, und zwar nur für Termine ihrer eigenen Instanz. [[Helfer]] können nur eine einzelne Person erinnern (siehe unten). Andere Rollen, zum Beispiel [[Beobachter]], sehen die Erinnerung im Menü gar nicht.

**An alle erinnern**
Öffne den Termin, tippe auf das Menü (⋮) und dann auf "Erinnerung versenden". Betreff und Nachricht sind mit Termintyp, Datum und Uhrzeit vorausgefüllt und lassen sich frei anpassen. Sind noch Personen ohne Status ("Neutral") im Termin, kannst du mit **"Nur Personen ohne Status"** nur diejenigen erinnern, die sich noch nicht zurückgemeldet haben.

**Eine einzelne Person erinnern**
Wische im Termin eine Person nach links, tippe auf die drei Punkte und wähle "Erinnerung senden". Die Erinnerung geht dann nur an diese Person. Das geht auch als [[Helfer]].

**So kommt die Erinnerung an**
- Per Push (oder Telegram) an alle mit App-Konto, die Benachrichtigungen und "Terminerinnerungen" aktiviert haben. [[Beobachter]] bekommen sie nicht.
- Per E-Mail an Personen des Termins mit hinterlegter E-Mail-Adresse, außer an die [[Hauptgruppe]] und ausgetretene Personen. Ohne "Nur Personen ohne Status" gilt das nur für Personen, die schon einen Status haben. Die E-Mail enthält einen Link direkt zum Termin.
- Wer per E-Mail erinnert wurde und ein App-Konto hat, sieht die Erinnerung auch in der Glocke.

Für allgemeine Nachrichten ohne Terminbezug nutze stattdessen die Mitteilungen (Einstellungen → Kommunikation → Mitteilungen).`,
  },
  {
    id: 'att-telegram-card',
    title: 'Termin als Karte in eine Telegram-Gruppe senden',
    categoryId: 'attendance',
    keywords: ['telegram', 'telegram gruppe', 'gruppenchat', 'karte', 'telegram karte', 'bot', 'attendix_bot', 'zusagen', 'absagen', 'später', 'anmelden', 'abmelden', 'mini app'],
    body: `Du kannst einen Termin als Karte in eine Telegram-Gruppe schicken. Alle in der Gruppe sehen dort Datum, Uhrzeit und Ort und können sich direkt in Telegram an- oder abmelden. Wie viele zugesagt oder abgesagt haben, steht nicht auf der Karte.

**Karte senden**
Öffne den Termin, tippe auf das Menü (⋮) und dann auf "Als Telegram-Karte senden". Tippe auf "Telegram öffnen" und wähle die Gruppe aus. Der @attendix_bot wird dabei zur Gruppe hinzugefügt, falls er noch nicht drin ist, und postet die Karte. Das können Admins, Verantwortliche und Stimmführer-Helfer, Helfer nicht.

**Was die Mitglieder auf der Karte tun können**
- **✅ Zusagen**: meldet dich sofort an.
- **⏰ Später** und **❌ Absagen**: öffnet ein kleines Fenster in Telegram, in dem du einen Grund auswählst oder eintippst.
- **👤 Mein Status**: zeigt nur dir deinen aktuellen Status. Leitung und Verantwortliche sehen dort zusätzlich, wie viele zugesagt, später, abgesagt oder noch nicht geantwortet haben, ebenso im Fenster für Später und Absagen.

Es gelten dieselben Regeln wie in der App: Nach dem Anmeldeschluss ist kein Zusagen mehr möglich, Absagen und Später schon. Die Leitung bekommt die gewohnte Benachrichtigung.

**Telegram verknüpfen**
Damit Attendix weiß, wer getippt hat, muss jede Person ihr Telegram einmal verknüpfen: in der App unter Einstellungen → Benachrichtigungen → Telegram. Wer noch nicht verknüpft ist, bekommt beim Tippen einen kurzen Hinweis, der nur für sie selbst sichtbar ist. Personen ohne App-Konto können die Karte nicht nutzen.`,
  },
  {
    id: 'att-gemeinde-app-chat',
    title: 'Anwesenheit, Ablaufpläne und Dateien in die Gemeinde App senden',
    categoryId: 'attendance',
    keywords: ['gemeinde app', 'fecg', 'chat', 'gruppenchat', 'gruppe', 'karte', 'anwesenheit senden', 'ablaufplan senden', 'pdf senden', 'datei senden', 'werk senden', 'noten senden', 'link senden', 'alle', 'verantwortliche', 'speyer', 'schwegenheim', 'telegram', 'verbinden', 'verknüpfen', 'konto verbinden', 'andere e-mail', 'code'],
    body: `Für FECG Speyer und FECG Schwegenheim kannst du die Anwesenheit eines Termins, Ablaufpläne, Dateien und Werke direkt in einen Chat der verknüpften Gruppe in der Gemeinde App schicken, so wie bisher an Telegram.

**Wer das kann**
Admins, Verantwortliche, Stimmführer und Helfer. Du brauchst ein Konto in der Gemeinde App und Schreibrechte im Chat. Die Gruppe muss dort mit der Attendix-Gruppe verknüpft sein; das richtet die Leitung in der Gemeinde App ein.

**Wo du „In die Gemeinde App senden“ findest**
- **Termin**: Menü (⋮) → „In die Gemeinde App senden“. Dort wählst du Anwesenheit (Karte), PDF, PDF A5 oder Bild des Ablaufplans.
- **Ablaufplan**: beim Teilen-Knopf des Ablaufplans, beim Ansehen und beim Bearbeiten. Bei mehreren Plänen eines Termins wählst du „Nur dieser“ oder alle. Beim Ansehen gibt es zusätzlich „Karte“: Der Chat zeigt dann den Plan selbst mit seinem aktuellen Stand statt einer Datei, und alle im Chat können ihn lesen.
- **ORG-Ablaufpläne**: in der Liste neben jedem Plan (Sprechblasen-Symbol). Gibt es einen öffentlichen Link, kannst du auch ihn senden.
- **Dateiablage** (Einstellungen → Dateien): Menü einer Datei.
- **Werk**: oben das Sprechblasen-Symbol schickt den Link zum Werk, im Menü einer Datei (Noten, Audio, SongBeamer) die Datei selbst.

**So läuft das Senden**
Es öffnet sich ein Fenster: oben, was gesendet wird, darunter die Chats der Gruppe (meist „Alle“ und „Verantwortliche“). Der zuletzt benutzte Chat ist schon ausgewählt. Wenn du magst, schreibst du eine Nachricht dazu. Dann tippst du auf „Senden“. Die Mitglieder des Chats bekommen eine Mitteilung.

**Mit der Gemeinde App verbinden**
Die Gemeinde App erkennt dich meist von selbst: über dein Microsoft-Konto, über die Zuordnung deiner Person in der Gruppe oder über deine E-Mail-Adresse, auch wenn sie in beiden Apps verschieden ist. Klappt das nicht, zeigt das Fenster „Mit der Gemeinde App verbinden“:
- Am Handy tippst du auf „In der Gemeinde App bestätigen“. Die Gemeinde App öffnet sich, dort tippst du auf „Verbinden“.
- Am PC scannst du den Code mit dem Handy oder gibst die 6 Ziffern in der Gemeinde App unter „Mein Profil › Verknüpfte Konten“ ein. Der Code gilt 10 Minuten.
Danach geht es in Attendix von selbst weiter. Das musst du nur einmal machen. Unter Einstellungen → Benachrichtigungen siehst du bei „Gemeinde App“, ob du verbunden bist, und kannst dich dort auch ohne Senden verbinden.

Wenn der Termin gerade erst angelegt wurde, braucht die Gemeinde App ein paar Minuten, bis sie ihn kennt. Dann hilft es, die Karte etwas später noch einmal zu senden.`,
  },
  {
    id: 'att-archive',
    title: 'Termine archivieren',
    categoryId: 'attendance',
    keywords: ['archivieren', 'archiv', 'archiviert', 'ausblenden', 'verstecken', 'termin verbergen', 'wiederherstellen', 'für mitglieder unsichtbar', 'archivierte anzeigen'],
    body: `Als Admin oder Verantwortlicher kannst du vergangene Termine archivieren, die für die Mitglieder nicht relevant sind, zum Beispiel eine interne Besprechung.

Öffne dazu einen vergangenen Termin, tippe oben rechts auf das Menü (⋮) und dann auf „Archivieren“. Bei Terminen, die heute stattfinden, noch laufen oder in der Zukunft liegen, gibt es diesen Eintrag nicht.

Was dann passiert:
- Mitglieder, Helfer, Stimmführer, Eltern und [[Beobachter]] sehen den Termin nicht mehr, auch nicht ihre eigene Anwesenheit dazu. Er zählt auch nicht mehr in ihrem eigenen Durchschnitt.
- Der Termin verschwindet aus dem Kalender-Abo, aus den Ablaufplänen der Organisation und aus geteilten Plan-Links.
- Admins und Verantwortliche sehen ihn weiterhin, mit dem Hinweis „Archiviert“. In der Statistik und im Durchschnitt zählt er für sie weiter mit.

In der Terminübersicht sind archivierte Termine ausgeblendet. Über den Filter oben rechts holst du sie mit „Archivierte anzeigen“ zurück; sie erscheinen dann abgeblendet mit Archiv-Symbol. Zum Rückgängigmachen öffnest du den Termin und wählst im Menü „Wiederherstellen“. Es wird nichts gelöscht.`,
  },
  {
    id: 'att-options-menu',
    title: 'Optionen und Ansicht im Termin',
    categoryId: 'attendance',
    keywords: ['menü', 'optionen', 'ansicht', 'filter', 'sortierung', 'bilder', 'anmeldefelder', 'status filter', 'zusatzfelder'],
    body: `Das Menü (⋮) oben rechts im Termin enthält mehrere Unterbereiche:

**Status-Filter** – Blendet nur Personen mit bestimmten Statuswerten ein (z. B. nur Abwesende). Aktive Filter werden durch einen farbigen Zähler am Menü-Button angezeigt.

**Sortierung** – Sortiert die Personenliste nach einem [[Zusatzfeld]] (Personen- oder Anmeldefelder), jeweils auf- oder absteigend (↑ / ↓). Ohne aktive Sortierung gilt die Standard-Gruppen-Reihenfolge. Der sortierte Feldwert und die Gruppe werden als Zusatzinfo unter dem Namen eingeblendet.

**Ansicht** – Steuert, was im Termin sichtbar ist:
- *Bilder anzeigen* – Zeigt Profilbilder neben den Namen an.
- *Anmeldefelder anzeigen* – Blendet die Antworten auf [[Anmeldefelder]] unter den Namen ein oder aus (nur sichtbar, wenn der Termin-Typ Anmeldefelder hat).
- *Explizite Statusauswahl* – Wechselt in einen Modus, bei dem jede Person ein Dropdown zur Statusauswahl zeigt, statt beim Antippen den Status weiterzuschalten.`,
  },
];
