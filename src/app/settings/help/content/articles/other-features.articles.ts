import { HelpArticle } from '../types';

// Short stub articles for less central features. Expand these into full
// articles as the corresponding feature gets more attention/questions.
export const OTHER_FEATURES_ARTICLES: HelpArticle[] = [
  {
    id: 'other-dashboard',
    title: 'Dashboard',
    categoryId: 'other',
    keywords: ['übersicht', 'kacheln', 'startseite', 'geburtstag', 'geburtstage', 'archiviert'],
    body: `Das Dashboard zeigt [[Administrator|Administratoren]] und [[Verantwortlicher|Verantwortlichen]] eine Übersicht mit Geburtstagen, dem nächsten Termin, Mitgliederänderungen, Abwesenheiten, [[Kritische Person|kritischen Personen]] und aktuellen Werken.

Die Karte **Geburtstage** listet die Geburtstage der letzten und kommenden 14 Tage. Archivierte Personen tauchen dort nicht auf.`,
  },
  {
    id: 'other-messages',
    title: 'Mitteilungen schreiben und versenden',
    categoryId: 'other',
    keywords: ['mitteilung', 'nachricht', 'rundmail', 'rundschreiben', 'info an alle', 'gelesen', 'lesebestätigung', 'newsletter', 'broadcast', 'formatierung', 'fett', 'link einfügen'],
    body: `Mit Mitteilungen schicken [[Administrator|Administratoren]] und [[Verantwortlicher|Verantwortliche]] eine formatierte Nachricht an die Mitglieder ihrer Instanz, z. B. "Probe am Samstag fällt aus". Du findest sie unter Einstellungen → Kommunikation → Mitteilungen.

**Neue Mitteilung schreiben**
1. Tippe auf das Plus-Symbol.
2. Gib einen Titel ein und schreibe den Text. Über die Leiste über dem Textfeld formatierst du fett, kursiv, unterstrichen und durchgestrichen, fügst Überschriften, Aufzählungen, nummerierte Listen und Links ein.
3. Wähle die Empfänger: alle aktiven [[Mitglied|Mitglieder]] (inkl. [[Hauptgruppe]]) oder "Nur bestimmte Gruppen". Darunter siehst du, wie viele Personen die Mitteilung erhalten und über welche Wege.
4. Tippe auf Senden und bestätige. Eine versendete Mitteilung lässt sich nicht mehr bearbeiten.

**So kommt sie an**
- Per Push (oder Telegram), wenn die Person Benachrichtigungen und den Schalter "Mitteilungen" aktiviert hat.
- Per E-Mail an alle Personen mit hinterlegter E-Mail-Adresse.
- Zusätzlich im Benachrichtigungscenter (Glocke) der App.

**Wer hat gelesen?**
Tippe in der Liste auf eine Mitteilung. Die Übersicht zeigt, wie viele Personen sie in der App gelesen haben und bei wie vielen Push und E-Mail zugestellt wurden. Darunter steht pro Person, ob sie gelesen hat, ob Push oder E-Mail angekommen sind und ob die E-Mail geöffnet wurde. "E-Mail geöffnet" ist ein Schätzwert, weil manche Mail-Apps Bilder vorab laden oder blockieren.

**Löschen**
Eine gelöschte Mitteilung verschwindet bei allen Empfängern aus der App. Bereits versendete E-Mails bleiben bestehen.

Für eine Erinnerung zu einem bestimmten Termin nutze stattdessen "Erinnerung versenden" im Termin.`,
  },
  {
    id: 'other-messages-receive',
    title: 'Mitteilungen empfangen und lesen',
    categoryId: 'other',
    keywords: ['mitteilung', 'nachricht erhalten', 'glocke', 'benachrichtigungscenter', 'ungelesen', 'push mitteilung abschalten'],
    body: `Schicken [[Administrator|Administratoren]] oder [[Verantwortlicher|Verantwortliche]] eine Mitteilung, bekommst du eine Push- oder Telegram-Nachricht und, falls deine E-Mail-Adresse hinterlegt ist, eine E-Mail.

Tippst du auf die Push-Nachricht oder auf den Eintrag in der Glocke (Benachrichtigungscenter), öffnet sich die Mitteilung in der App und wird als gelesen markiert. Dort findest du auch frühere Mitteilungen.

Push-Nachrichten für Mitteilungen schaltest du in den Benachrichtigungen über den Schalter "Mitteilungen" ein oder aus. Die E-Mail und der Eintrag in der Glocke kommen trotzdem.`,
  },
  {
    id: 'other-auto-messages',
    title: 'Automatische Nachrichten nach einem Termin',
    categoryId: 'other',
    keywords: ['automatisch', 'automatische nachricht', 'nachfassen', 'unentschuldigt', 'nicht abgemeldet', 'gefehlt', 'vermisst', 'zu spät', 'keine rückmeldung', 'regel', 'erinnerung nach termin', 'in folge', 'aussetzen', 'rückmeldung prüfen', 'grund nachtragen'],
    body: `Mit automatischen Nachrichten bekommen [[Mitglied|Mitglieder]] nach einem Termin von selbst eine Nachricht, z. B. wenn sie unentschuldigt gefehlt haben, ohne sich abzumelden. [[Administrator|Administratoren]] und [[Verantwortlicher|Verantwortliche]] richten das unter Einstellungen → Mitteilungen → Automatische Nachrichten ein. Es passiert nichts, solange keine Regel eingeschaltet ist.

**Regel anlegen**
1. Tippe auf "Neue Regel" oder starte mit einer Vorlage.
2. Wähle, wann geschickt wird: unentschuldigt gefehlt, zu spät ohne Abmeldung oder keine Rückmeldung.
3. Wähle, wie oft: jedes Mal, erst ab einer bestimmten Zahl in Folge oder ab einer Zahl in einem Zeitraum.
4. Grenze optional auf Termintypen und Gruppen ein und stelle die Wartezeit nach Terminende ein (Standard: 2 Stunden).
5. Nimm eine Vorlage oder schreibe einen eigenen Text. Platzhalter wie {vorname}, {termin} und {datum} werden für jede Person ausgefüllt. Die Vorlage bekommt jedes Mitglied in seiner App-Sprache, einen eigenen Text so, wie du ihn schreibst.
6. Wähle die Kanäle (Push/Telegram, E-Mail) und ob Mitglieder antworten dürfen.
7. Tippe auf "Vorschau mit den letzten Terminen". Du siehst, wer bei den letzten Terminen angeschrieben worden wäre. Erst dann einschalten.

**Wann geht etwas raus?**
Nur wenn bei dem Termin wirklich Anwesenheit erfasst wurde und die Wartezeit vorbei ist. Abgemeldete, Pausierte und Ausgetretene bekommen nie eine Nachricht. Jede Person bekommt pro Regel und Termin höchstens eine Nachricht. Termine vor dem Einschalten werden nicht nachgeschickt.

**Am Termin**
Im Termin siehst du oben, wann die Nachricht rausgeht. Mit "Diesmal aussetzen" bekommt für diesen Termin niemand die Nachricht. Nach dem Versand siehst du, an wie viele Personen sie ging und wer sie gelesen hat. Über das Menü (⋮) im Termin und "Unentschuldigte anschreiben" schickst du auch ohne Regel eine vorausgefüllte Mitteilung an alle Unentschuldigten dieses Termins.

**Rückmeldungen prüfen**
Antwortet ein Mitglied mit einem Grund oder "Ich war doch da", erscheint das im Termin unter "Rückmeldungen". Mit "Entschuldigen" bzw. "Auf anwesend" änderst du den Status, mit "Ablehnen" bleibt er. Die Person bekommt in beiden Fällen Bescheid. In der Regel kannst du einstellen, dass ein Grund sofort entschuldigt. "Ich war doch da" wird immer geprüft.

**Kopie und Verlauf**
Optional bekommen Admins und Verantwortliche oder Stimmführer (nur für ihre Gruppe) eine Sammelinfo pro Termin. Unter "Verlauf" einer Regel siehst du, wie viele Personen angeschrieben wurden, wie viele gelesen und geantwortet haben und warum ein Termin übersprungen wurde.`,
  },
  {
    id: 'other-auto-messages-reply',
    title: 'Auf eine automatische Nachricht antworten',
    categoryId: 'other',
    keywords: ['grund nachtragen', 'nachträglich entschuldigen', 'ich war doch da', 'falsch eingetragen', 'unentschuldigt', 'krank', 'rückmeldung', 'automatische nachricht'],
    body: `Hast du bei einem Termin gefehlt, ohne dich abzumelden, kann dir deine Instanz automatisch eine Nachricht schicken. Du findest sie auch im Benachrichtigungscenter (Glocke).

In der Nachricht siehst du den Termin und deinen Status. Darunter gibt es zwei Knöpfe:
- **Grund nachtragen:** Wähle einen Grund (z. B. krank) und schreibe optional etwas dazu. Der Grund steht dann als Notiz am Termin. Je nach Einstellung bist du sofort entschuldigt, oder die Verantwortlichen bestätigen es.
- **Ich war doch da:** Die Verantwortlichen bekommen einen Hinweis und können dich auf anwesend setzen.

Solange deine Rückmeldung noch geprüft wird, kannst du sie ändern. Du bekommst Bescheid, sobald sie übernommen oder abgelehnt wurde. Antworten kannst du bis 7 Tage nach dem Termin.`,
  },
  {
    id: 'other-history',
    title: 'Historie',
    categoryId: 'other',
    keywords: ['gespielte werke', 'aufführungshistorie'],
    body: `Die [[Historie]] listet chronologisch, welches [[Werk]] bei welchem Termin unter welcher Leitung gespielt wurde. Nützlich, um zu sehen, wann ein Stück zuletzt geprobt wurde.`,
  },
  {
    id: 'other-export',
    title: 'Export',
    categoryId: 'other',
    keywords: ['csv', 'excel', 'pdf export', 'daten exportieren'],
    body: `Über "Export" lassen sich Personen- oder Anwesenheitslisten als PDF, Excel oder CSV mit frei wählbaren Spalten exportieren.`,
  },
  {
    id: 'other-stats',
    title: 'Statistiken',
    categoryId: 'other',
    keywords: ['auswertung', 'diagramme', 'anwesenheitsquote'],
    body: `Die Statistik-Seite zeigt Anwesenheitstrends, die Verteilung der [[Anwesenheitsstatus|Anwesenheitsstatus]], Altersverteilung und weitere Auswertungen über einen frei wählbaren Zeitraum. Für [[Zusatzfeld|Zusatzfelder]] mit festen Optionen siehst du dort außerdem, wie sich die Antworten verteilen.`,
  },
  {
    id: 'other-stats-fields',
    title: 'Statistiken zu Zusatzfeldern',
    categoryId: 'other',
    keywords: ['zusatzfelder auswerten', 'verteilung', 'prozent', 'kreisdiagramm', 'auswahlfeld', 'ja nein', 'gemeinde verteilung', 'optionen'],
    body: `In den Statistiken findest du den Bereich "Zusatzfelder". Dort siehst du für jedes [[Zusatzfeld]] vom Typ Auswahl, Ja/Nein oder Gemeinde, wie viele Personen welche Option haben, als Diagramm und als Liste mit Anzahl und Prozent.

So nutzt du ihn:
- Wähle oben das Feld aus, das du auswerten möchtest.
- Über "Gruppe" schränkst du die Auswertung auf eine [[Gruppe]] ein.
- Mit "Pausierende einbeziehen" zählst du pausierende Personen mit. Ausgetretene Personen zählen nie mit.
- Bei "Alle Gruppen" zeigt ein zweites Diagramm die Verteilung pro Gruppe in Prozent.

Hat eine Person für das Feld noch keinen Wert, zählt der Standardwert des Feldes, so wie er auch in der Personenliste angezeigt wird. Auch organisationsweite Zusatzfelder werden ausgewertet.`,
  },
  {
    id: 'other-instruments',
    title: 'Instrumente/Gruppen',
    categoryId: 'other',
    keywords: ['stimmen verwalten', 'sektionen', 'kategorien', 'gruppe löschen', 'instrument löschen', 'personen verschieben'],
    body: `Hier verwaltest du die [[Gruppe|Gruppen]]/Stimmen des Vereins, ihre Kategorien und die Reihenfolge, in der sie angezeigt werden.

**Gruppe löschen:** Eine Gruppe lässt sich nur löschen, wenn niemand mehr zu ihr gehört. Dabei zählen auch archivierte Personen und offene Anmeldungen mit, die in der Liste nicht mitgezählt werden. Dort kann also "0 Personen" stehen, obwohl das Löschen nicht geht. Tippst du auf "Entfernen", nennt dir die App alle Personen, die das Löschen noch verhindern. Mit "Alle verschieben" wählst du eine andere Gruppe und verschiebst sie dorthin, danach kannst du die Gruppe löschen.`,
  },
  {
    id: 'other-main-group',
    title: 'Wofür ist die Hauptgruppe?',
    categoryId: 'other',
    keywords: ['hauptgruppe', 'leitungsgruppe', 'vorstand', 'dirigenten gruppe'],
    body: `Jede Instanz hat eine [[Hauptgruppe]] — eine besondere [[Gruppe]] für Personen mit Leitungsfunktion (z. B. Dirigenten, Chorleiter, Vorstand), die bereits bei der Ersteinrichtung angelegt wird.

Besonderheiten:
- Sie kann nicht gelöscht werden.
- Mitglieder dieser Gruppe erhalten automatisch die [[Rolle]] [[Verantwortlicher]] mit erweiterten Rechten.
- Sie taucht nicht in den Instrumentenlisten für [[Werk|Werke]] oder Notenteile auf, da sie keine eigene Stimme repräsentiert.

Weitere Gruppen (z. B. Sopran, Geigen) legst du zusätzlich unter "Instrumente/Gruppen" an.`,
  },
  {
    id: 'other-teachers',
    title: 'Lehrer',
    categoryId: 'other',
    keywords: ['instrumentallehrer', 'unterricht'],
    body: `Unter "Lehrer" können Instrumentallehrer angelegt und mit den von ihnen unterrichteten [[Mitglied|Mitgliedern]] verknüpft werden.`,
  },
  {
    id: 'other-org-plans',
    title: 'Organisationspläne',
    categoryId: 'other',
    keywords: ['org plans', 'gemeinsame planung'],
    body: `Ist deine Instanz Teil einer [[Organisation]], zeigt "Organisationspläne" eine gemeinsame Übersicht aller [[Ablaufplan|Ablaufpläne]] über mehrere Instanzen hinweg.`,
  },
  {
    id: 'other-org-settings',
    title: 'Organisationseinstellungen',
    categoryId: 'other',
    keywords: ['organisation verknüpfen', 'werke teilen', 'personen zusatzfelder', 'gemeinsame personendaten'],
    body: `Hier verknüpfst du deine Instanz mit einer [[Organisation]] und legst z. B. fest, aus welcher Instanz die gemeinsame Werke-Bibliothek stammt.

Unter "Personen-Zusatzfelder" können [[Administrator|Administratoren]] Felder anlegen, die in allen Instanzen der Organisation zur Verfügung stehen. Die Werte werden organisationsweit pro Person gespeichert. Attendix erkennt dieselbe Person entweder über ihr gemeinsames Attendix-Konto oder über die Funktion "Personen verknüpfen". Wird ein Wert in einer Instanz geändert, erscheint er daher auch in allen anderen Instanzen, denen dieselbe Person zugeordnet ist.

Instanzspezifische [[Zusatzfeld|Zusatzfelder]] bleiben daneben bestehen und gelten weiterhin nur in der jeweiligen Instanz. Personen ohne Konto und ohne organisationsweite Verknüpfung können keinen gemeinsamen Wert zwischen Instanzen erhalten.`,
  },
  {
    id: 'other-shared-plan',
    title: 'Geteilte und öffentliche Pläne',
    categoryId: 'other',
    keywords: ['plan link', 'öffentlicher link', 'public planung'],
    body: `Über einen geteilten Link können auch Personen ohne Attendix-Konto einen [[Ablaufplan]] ansehen oder live mitverfolgen. Unter "attendix.de/planung" lässt sich sogar ganz ohne Login ein Ad-hoc-Ablaufplan erstellen und teilen.`,
  },
  {
    id: 'other-registration',
    title: 'Anmeldung und Registrierung',
    categoryId: 'other',
    keywords: ['login', 'account erstellen', 'einladungslink'],
    body: `Neue Personen können sich über einen von der Instanz bereitgestellten Registrierungslink selbst anmelden und erscheinen danach als [[Bewerber]], bis ein Administrator die Anmeldung bestätigt.`,
  },
  {
    id: 'other-shifts',
    title: 'Schichtpläne',
    categoryId: 'other',
    keywords: ['schicht', 'arbeitsplan', 'rotierender dienst', 'automatisch entschuldigen'],
    body: `Für Mitglieder, die im Schichtdienst arbeiten (z. B. im Rettungsdienst oder in der Pflege), lassen sich unter "Einstellungen → Allgemein → Schichten" [[Schichtplan|Schichtpläne]] anlegen: wiederkehrende Arbeits-/Frei-Zeitblöcke mit Start, Dauer und Wiederholungsanzahl. Wird einer Person ein Schichtplan zugewiesen, entschuldigt Attendix sie automatisch für alle anstehenden Termine, die in ihre Arbeitszeit fallen — ohne dass sie sich manuell abmelden muss.`,
  },
  {
    id: 'other-handover',
    title: 'Personen übergeben',
    categoryId: 'other',
    keywords: ['übergabe', 'mitglied transferieren', 'zwischen instanzen verschieben', 'überführen', 'profilbild', 'prüfung'],
    body: `Die [[Übergabe]] verschiebt einzelne Personen von deiner Instanz in eine andere Instanz derselben [[Organisation]] — z. B. wenn jemand von einem Vor- in den Hauptchor wechselt. Du wählst die Personen und die Ziel-Instanz aus, ordnest ihre bisherige [[Gruppe]] einer passenden Gruppe in der Ziel-Instanz zu und entscheidest, ob die Person auch in der Ursprungsinstanz bestehen bleiben soll. Stammdaten wie Name, Geburtstag und Notizen sowie das Profilbild werden dabei mit übernommen.`,
  },
  {
    id: 'other-teams',
    title: 'Microsoft Teams Integration',
    categoryId: 'other',
    keywords: ['teams tab', 'microsoft teams', 'kanal'],
    body: `Attendix kann als Tab in einem Microsoft-Teams-Kanal eingebunden werden. Beim Hinzufügen des Tabs wählt die einrichtende Person die gewünschte Instanz aus; danach zeigt der Tab die Daten dieser Instanz direkt im Teams-Kanal an.`,
  },
  {
    id: 'other-files',
    title: 'Dateiablage',
    categoryId: 'other',
    keywords: ['dateien', 'ordner', 'upload', 'hochladen', 'aufnahmen', 'dokumente', 'direktlink', 'link teilen', 'files', 'freigeben', 'alle mitglieder', 'speicher', 'speicherplatz', 'limit', 'voll', 'gb', 'mehr speicher', 'anfragen', 'verschieben', 'mehrere', 'auswählen', 'markieren', 'mehrfachauswahl', 'ordnerstruktur', 'zielordner', 'zurück', 'übergeordneter ordner', 'ebene höher'],
    body: `In der Dateiablage legt deine Instanz gemeinsame Dateien in Ordnern ab, z. B. Aufnahmen, Dokumente oder Bilder. Du findest sie unter Einstellungen → Dateiablage.

**Wer sieht sie?** Die Dateiablage gibt es in jeder Instanz. [[Administrator|Administratoren]], [[Verantwortlicher|Verantwortliche]] und Helfer sehen sie immer. Ein [[Administrator]] kann sie unter Einstellungen → Rollen & Berechtigungen mit „Dateiablage für alle Mitglieder“ zusätzlich für alle Mitglieder freigeben. [[Bewerber]] haben nie Zugriff.

**Speicherplatz:** Jede Instanz hat ein Speicherlimit, standardmäßig 5 GB. Administratoren und Verantwortliche sehen oben in der Dateiablage, wie viel davon belegt ist. Ab 80 % Belegung erscheint dort "Mehr Speicher anfragen". Damit schickst du dem Attendix-Admin eine Anfrage, optional mit einer Nachricht, wie viel ihr braucht. Reicht der freie Platz für einen Upload nicht, wird er nicht gestartet, und du kannst direkt aus dem Hinweis mehr Speicher anfragen oder nicht mehr benötigte Dateien löschen.

- **Zurück:** Der Pfeil oben links (und auf Android die Zurück-Taste bzw. -Geste) bringt dich in einem Unterordner eine Ebene nach oben. Erst im obersten Ordner geht es zurück zu „Mehr“. Über die Pfadleiste springst du direkt in einen übergeordneten Ordner.
- **Hochladen und Ordner anlegen** dürfen [[Administrator|Administratoren]] und [[Verantwortlicher|Verantwortliche]]. Beides findest du im Menü (drei Punkte oben rechts).
- **Sortieren** nach Name, Änderungsdatum oder Dateigröße, auf- oder absteigend, ebenfalls über das Menü.
- **Mehrere auswählen:** Tippe oben auf das Häkchen-Symbol oder im Menü auf „Mehrere auswählen“. Dann markierst du Dateien und Ordner per Tippen, mit „Alle“ den ganzen Ordner. Unten verschiebst oder löschst du alle markierten Einträge auf einmal. Mit dem X oben links beendest du die Auswahl. Das dürfen [[Administrator|Administratoren]] und [[Verantwortlicher|Verantwortliche]].
- **Verschieben:** Über „Verschieben“ (bei einem Eintrag oder für die Auswahl) siehst du die Ordnerstruktur als Baum. Mit dem Pfeil klappst du Unterordner auf, ein Tipp auf einen Ordner wählt ihn als Ziel. Über das Ordner-Symbol oben legst du direkt einen neuen Zielordner an. Gibt es im Ziel schon einen Eintrag mit gleichem Namen, wird dieser übersprungen und nichts überschrieben. Einen Ordner kannst du nicht in sich selbst verschieben.
- **Link teilen:** Über "Link zu diesem Ordner teilen" bzw. das Teilen einer Datei erhältst du einen Direktlink. Wer ihn öffnet, landet nach der Anmeldung direkt in der App bei diesem Ordner bzw. dieser Datei.
- **Ordner am Termin:** Bei einem Termin kann unter "Ordner in der Dateiablage" ein Ordner hinterlegt werden (z. B. die Aufnahmen dieses Termins). Mitglieder springen dann von ihrer Anmeldeseite und der Übersicht direkt in diesen Ordner.

Audiodateien spielst du direkt im integrierten Audio-Player ab (siehe "Audio-Player"), Bilder öffnen sich in der Vollbildansicht (siehe "Bilder ansehen und zoomen").`,
  },
  {
    id: 'other-image-viewer',
    title: 'Bilder ansehen und zoomen',
    categoryId: 'other',
    keywords: ['bild', 'foto', 'passbild', 'profilbild', 'bild entfernen', 'bild löschen', 'profilbild entfernen', 'zoom', 'zoomen', 'vergrößern', 'heranzoomen', 'vollbild', 'bildvorschau', 'pinch', 'doppeltippen'],
    body: `Bilder aus der Dateiablage und Passbilder (in deinem Profil unter Einstellungen oder auf der Seite einer Person) öffnen sich in einer Vollbildansicht.

- **Zoomen:** Zieh das Bild mit zwei Fingern auseinander. Gezoomt wird genau an der Stelle zwischen deinen Fingern. Am Computer zoomst du mit dem Mausrad oder per Trackpad.
- **Doppeltippen** (am Computer Doppelklick) vergrößert genau die angetippte Stelle. Nochmal doppeltippen bringt das ganze Bild zurück.
- **Verschieben:** Ist das Bild vergrößert, ziehst du es mit einem Finger hin und her.
- **Zoom-Leiste:** Unten findest du − und +. Tippst du auf die Prozentzahl, siehst du wieder das ganze Bild.
- **Schließen:** Wisch das Bild nach unten oder oben weg (geht, solange es nicht vergrößert ist), oder tippe oben rechts auf das X. Am Computer geht auch die Esc-Taste.
- **Einmal tippen** blendet Titel und Leisten aus, damit du das Bild ohne Ablenkung siehst. Nochmal tippen holt sie zurück.

Darfst du die Person bearbeiten, findest du beim Passbild unten außerdem "Ersetzen" und "Entfernen".

Dein eigenes Passbild änderst du unter Einstellungen bei deinen Profildaten: Tipp auf "Passbild" und wähle "Passbild ansehen", "Passbild ersetzen" oder "Passbild entfernen". Nach dem Entfernen siehst du wieder das Standardbild.`,
  },
  {
    id: 'other-audio-player',
    title: 'Audio-Player',
    categoryId: 'other',
    keywords: ['audio', 'abspielen', 'aufnahme anhören', 'mp3', 'sperrbildschirm', 'hintergrund', 'weiterspielen', 'playlist', 'musik hören', 'cover', 'logo', 'branding', 'nächster titel', 'vorspulen'],
    body: `Tippst du in der Dateiablage auf eine Audiodatei, öffnet sich der Audio-Player am unteren Bildschirmrand.

- Mit **Vor/Zurück** wechselst du zur nächsten bzw. vorherigen Audiodatei im selben Ordner. Ist ein Titel zu Ende, startet automatisch der nächste.
- In der App läuft die Wiedergabe **im Hintergrund** weiter, auch wenn du die App verlässt oder den Bildschirm sperrst.
- Auf dem **Sperrbildschirm**, im Kontrollzentrum (iOS) bzw. in der Benachrichtigung (Android) siehst du den aktuellen Titel (mit dem Logo aus dem Branding deiner Gruppe bzw. Organisation als Cover, ohne Branding mit dem Attendix-Logo) und kannst Wiedergabe/Pause und Spulen steuern. Liegen weitere Audiodateien im Ordner, springst du dort mit **Vor/Zurück** zum nächsten bzw. vorherigen Titel; bei einer einzelnen Datei zeigt das iPhone stattdessen 10 Sekunden vor/zurück.

Die Hintergrundwiedergabe und Sperrbildschirm-Steuerung benötigen eine aktuelle Version der App. Im Browser hängt sie davon ab, was Browser und Gerät unterstützen.`,
  },
  {
    id: 'other-print',
    title: 'Noten und Dateien drucken',
    categoryId: 'other',
    keywords: ['drucken', 'ausdrucken', 'drucker', 'airprint', 'noten drucken', 'pdf drucken', 'notenmappe', 'gemeinde app', 'drucker der gemeinde', 'bethaus', 'lieblingsdrucker', 'favorit', 'ablaufplan drucken', 'liste drucken', 'mitgliederliste drucken', 'protokoll drucken', 'urkunden drucken', 'speyer', 'schwegenheim'],
    body: `An mehreren Stellen gibt es ein Drucker-Symbol, z. B. bei einem [[Werk]] (Menü der Dateien), bei den aktuellen Werken, im Gruppenverzeichnis und in "Meine Anwesenheit" bei den aktuellen Werken. Alle Druckknöpfe funktionieren gleich:

- **In der App (iOS/Android):** Es öffnet sich der Druckdialog des Geräts, in dem du Drucker und Seiten auswählst.
- **Im Browser am Computer:** Es öffnet sich direkt der Druckdialog des Browsers, ohne neues Fenster oder Popup.
- **Im Browser auf dem Handy:** Es öffnet sich das Teilen-Menü. Dort findest du "Drucken" (iOS) oder kannst die PDF speichern bzw. in einer anderen App öffnen.

Werden mehrere Dateien gedruckt, fasst Attendix sie zu einer PDF zusammen.

**Auf den Druckern der Gemeinde drucken (FECG Speyer und FECG Schwegenheim)**
Ist in der Gemeinde App ein Drucker für dich freigegeben, öffnet sich zuerst das Druckfenster von Attendix. Deine Rolle in Attendix spielt dafür keine Rolle. Du wählst Drucker, Anzahl, Seiten und, wenn der Drucker es kann, doppelseitig, Farbe und Papierfach. Mit „Anderer Drucker (AirPrint …)“ kommst du zum gewohnten Druckdialog.

- **Ablaufpläne:** beim Teilen-Knopf „Auf Drucker der Gemeinde drucken“, beim Ansehen und beim Bearbeiten, in der Liste der ORG-Ablaufpläne über das Drucker-Symbol. Du wählst A4 oder 2 × A5.
- **Listen und andere Exporte:** „Auf Drucker der Gemeinde drucken“ gibt es auch im Export (Format PDF), beim Registerprobenplan, im Protokoll und bei den Vorkurs-Urkunden, in den Werken im Menü als „Werkverzeichnis drucken“.
- **Lieblingsdrucker:** Tippe auf den Stern neben einem Drucker. Er ist dann beim nächsten Mal schon gewählt, auch in der Gemeinde App.
- **„Nur vor Ort“:** Diese Drucker drucken nur im WLAN des Bethauses.
- Den Stand deiner Aufträge siehst du in der Gemeinde App unter „Drucken“.

Erscheint das Druckfenster nicht, obwohl du einen Drucker hast, verbinde dein Konto unter Einstellungen → Benachrichtigungen bei „Gemeinde App“.`,
  },
];
