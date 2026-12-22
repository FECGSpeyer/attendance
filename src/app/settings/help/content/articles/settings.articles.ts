import { HelpArticle } from '../types';

export const SETTINGS_ARTICLES: HelpArticle[] = [
  {
    id: 'settings-general',
    title: 'Vereinsdaten und Termin-Typen',
    categoryId: 'settings',
    keywords: ['allgemein', 'name ändern', 'saison', 'termintyp'],
    body: `Unter "Einstellungen → Allgemein" pflegst du Vereinsname, Saisonstart, Standard-Probezeiten sowie die Termin-Typen (z. B. Probe, Aufführung, Arbeitseinsatz) inklusive deren Standard-[[Ablaufplan]] und [[Anwesenheitsstatus]]-Zyklus.`,
  },
  {
    id: 'settings-roles',
    title: 'Rollenrechte konfigurieren',
    categoryId: 'settings',
    keywords: ['rollenrechte', 'berechtigungen einstellen', 'sichtbarkeit', 'dateiablage freigeben'],
    body: `Unter "Einstellungen → Rollenrechte" legst du für jede [[Rolle]] fest, was sie sehen und bearbeiten darf, z. B. ob [[Helfer]] Notizen zu Personen sehen dürfen oder ob eine [[Checkliste]] für [[Mitglied|Mitglieder]] sichtbar ist. Als [[Administrator]] gibst du dort außerdem mit "Dateiablage für alle Mitglieder" die Dateiablage für alle Mitglieder frei.`,
  },
  {
    id: 'settings-notifications',
    title: 'Benachrichtigungen einrichten',
    categoryId: 'settings',
    keywords: ['push', 'telegram', 'email benachrichtigung', 'telegram verbinden', 'telegram verknüpfen', 'attendix_bot', 'link'],
    body: `Unter "Benachrichtigungen" aktivierst du Push-, Telegram- oder E-Mail-Benachrichtigungen für dich persönlich, z. B. für Geburtstage, neue An-/Abmeldungen oder [[Kritische Person|kritische Personen]]. Die Telegram-Anbindung erfolgt über den @attendix_bot.

**Telegram verbinden:** Tippe unter "Benachrichtigungen" bei Telegram auf "Verbinden". Attendix erstellt einen persönlichen Link für dein Konto. Tippe auf "Telegram öffnen" und in Telegram auf "Starten". Der Link gilt 15 Minuten und nur einmal. Klappt es nicht, erstelle einfach einen neuen Link. Nach mehreren Links kurz hintereinander musst du ein paar Minuten warten.

Mit den einzelnen Schaltern legst du fest, wofür du Push-Nachrichten bekommst, z. B. "Mitteilungen" (Nachrichten von Admins und Verantwortlichen), "Terminerinnerungen" (automatische und manuell versendete Erinnerungen an Termine), "Dienste" (Einteilungen und Einspring-Anfragen beim [[Dienst-Modus]], nur sichtbar wenn es Dienste gibt) oder "Aufgaben-Erinnerungen".`,
  },
  {
    id: 'settings-language',
    title: 'Sprache der App ändern',
    categoryId: 'settings',
    keywords: ['sprache', 'englisch', 'english', 'deutsch', 'übersetzung', 'language', 'russisch', 'spanisch', 'push', 'e-mail', 'telegram', 'kalender'],
    body: `Unter "Einstellungen → System → Sprache" wählst du, in welcher Sprache du Attendix siehst. Das kann jede Person für sich einstellen. Nach dem Wechsel lädt die App kurz neu.

Solange du nichts auswählst, richtet sich Attendix nach der Sprache deines Geräts. Ist die nicht verfügbar, bleibt die App auf Deutsch.

Die Sprache wird an deinem Konto gespeichert. Push-Nachrichten, Telegram-Nachrichten und E-Mails von Attendix bekommst du ebenfalls in dieser Sprache, auch auf deinen anderen Geräten. Neue Kalender-Abos (Einstellungen → Kalender abonnieren) zeigen Status und Hinweise auch in deiner Sprache.

Übersetzt werden nur die Texte der App. Inhalte, die ihr selbst anlegt, wie Gruppennamen, Termintitel, Werke oder Mitteilungen, bleiben so, wie ihr sie geschrieben habt. Die Versionshinweise unter "Was ist neu" gibt es nur auf Deutsch.`,
  },
  {
    id: 'settings-switch-instance',
    title: 'Instanz wechseln, favorisieren oder löschen',
    categoryId: 'settings',
    keywords: ['instanz wechseln', 'instanz löschen', 'verein löschen', 'favorit', 'swipe', 'wischen'],
    body: `Über "Einstellungen → Instanz wechseln" siehst du alle [[Instanz|Instanzen]], mit denen dein Konto verknüpft ist.

Wische auf einem Instanz-Eintrag nach links, um zwei Aktionen einzublenden:
- **Stern**: Instanz als Favorit markieren (wird beim Öffnen der App bevorzugt ausgewählt).
- **Papierkorb**: Instanz endgültig löschen.

Das Löschen ist nur als [[Administrator]] möglich und muss durch Eingabe des vollständigen Instanznamens bestätigt werden, da es nicht rückgängig gemacht werden kann.`,
  },
  {
    id: 'settings-feedback',
    title: 'Feedback senden',
    categoryId: 'settings',
    keywords: ['feedback', 'kontakt', 'fehler melden', 'bug melden'],
    body: `Findest du hier keine Antwort auf deine Frage oder möchtest du einen Fehler melden bzw. eine Idee einreichen? Nutze dazu "Einstellungen → Feedback geben".`,
  },
  {
    id: 'settings-critical-rules',
    title: 'Regeln für kritische Personen',
    categoryId: 'settings',
    keywords: ['problemfall', 'kritische regel', 'schwellenwert', 'unentschuldigt', 'seit dem letzten vortrag', 'seit letztem termin', 'zeitraum zurücksetzen'],
    body: `Unter "Einstellungen → Allgemein" legst du fest, wann jemand als [[Kritische Person]] gilt. Eine Regel besteht aus:

- **Schwellenwert-Art**: eine feste Anzahl (z. B. "3 Fehltage") oder ein Prozentsatz (z. B. "20 % Abwesenheit").
- **Zeitraum**: die letzten X Tage, seit Saisonbeginn, seit dem letzten Termin einer Art (z. B. seit dem letzten Vortrag) oder über alle Zeit. Bei "Seit dem letzten Termin einer Art" beginnt die Zählung nach jedem dieser Termine automatisch neu, du musst also nichts nachstellen.
- **Berücksichtigte Status**: welche [[Anwesenheitsstatus]]-Werte zählen (z. B. nur "Abwesend", oder auch "Verspätet").
- **Termin-Typen**: auf welche Termin-Typen die Regel angewendet wird.

Du kannst mehrere Regeln anlegen und festlegen, ob bereits eine erfüllte Regel reicht ("Oder") oder alle gleichzeitig erfüllt sein müssen ("Und"). Neue oder gelöschte Regeln gelten erst, wenn du unten rechts auf Speichern tippst. Danach wird die Liste der Problemfälle sofort neu berechnet.`,
  },
  {
    id: 'settings-extra-fields',
    title: 'Zusatzfelder anlegen',
    categoryId: 'settings',
    keywords: ['zusatzfeld erstellen', 'eigenes feld', 'custom field', 'organisationsweit', 'gemeinsame personendaten', 'reihenfolge', 'sortieren', 'verschieben', 'chips anordnen'],
    body: `Unter "Einstellungen → Allgemein → Zusatzfelder" erstellst du eigene [[Zusatzfeld|Zusatzfelder]] für Personen oder für [[Werk|Werke]] — getrennt konfigurierbar.

Verfügbare Feldtypen: Text, mehrzeiliger Text, Zahl, Datum, Ja/Nein sowie Auswahl (mit selbst definierten Optionen). Zu jedem Feld kannst du einen Standardwert setzen und festlegen, ob [[Mitglied|Mitglieder]] es sehen bzw. selbst bearbeiten dürfen.

Die Reihenfolge der Felder bestimmst du selbst: Zieh ein Feld am Griff rechts nach oben oder unten und tippe danach auf "Speichern". In genau dieser Reihenfolge erscheinen die Felder überall in der App, also als Chips und als Text unter dem Namen in der Personen- und Werkliste, in den Detailansichten und beim Bearbeiten. Organisationsweite Felder stehen dabei immer vor den Feldern der Instanz und werden unter "Personen-Zusatzfelder" der Organisation genauso sortiert.

Diese Felder gelten nur für die aktuelle [[Instanz]]. Gehört die Instanz zu einer [[Organisation]], können [[Administrator|Administratoren]] unter "Einstellungen → Organisation → Personen-Zusatzfelder" zusätzlich organisationsweite Personenfelder anlegen. Deren Werte sind in allen Instanzen der Organisation gleich, sobald die Person über ihr Attendix-Konto oder über "Personen verknüpfen" eindeutig zugeordnet ist. Änderungen in einer Instanz sind dadurch auch in den anderen Instanzen sichtbar.`,
  },
  {
    id: 'settings-registration-link',
    title: 'Registrierungslink freigeben',
    categoryId: 'settings',
    keywords: ['einladungslink', 'anmeldelink', 'selbstregistrierung aktivieren', 'link kopieren', 'link lädt nicht', 'registrierungslink fehlt'],
    body: `Unter "Einstellungen → Allgemein" aktivierst du "Registrierung erlauben", damit neue Personen sich über einen Link selbst anmelden können. Attendix erzeugt dabei einen individuellen Link (attendix.de/register/…), den du kopieren und z. B. per WhatsApp oder E-Mail teilen kannst. Den Link sehen nur [[Administrator|Administratoren]] und [[Verantwortlicher|Verantwortliche]] der Instanz. Wer sich über den Link anmeldet, wird nur mit dem gültigen Link aufgenommen. Konnte der Link gerade nicht geladen werden, ist der Schalter gesperrt und ein Hinweis erscheint: Tippe darauf, um es erneut zu versuchen. Beim Speichern bleibt die Registrierung dann unverändert. Kann die Anmeldeseite den Link gerade nicht prüfen (z. B. ohne Internet), erscheint dort der Hinweis, es erneut zu versuchen; der Link ist dadurch nicht ungültig.

Zusätzlich legst du fest, welche Angaben bei der Anmeldung abgefragt werden (Name, Geburtsdatum, Foto, [[Gruppe]], [[Zusatzfeld|Zusatzfelder]] …) und ob neue Anmeldungen automatisch freigeschaltet werden oder als [[Bewerber]] auf eine Bestätigung warten.`,
  },
  {
    id: 'settings-group-synonyms',
    title: 'Synonyme für Gruppen generieren',
    categoryId: 'settings',
    keywords: ['synonyme', 'synonym', 'ki', 'automatisch zuordnen', 'dateinamen', 'noten zuordnen', 'gruppe bearbeiten', 'limit'],
    body: `Öffne unter "Einstellungen → Gruppen" eine [[Gruppe]] und tippe neben "Synonyme" auf den Knopf zum Generieren. Attendix schlägt dann weitere Bezeichnungen vor (z. B. "Vl 1" für "Violine 1"), damit hochgeladene Noten anhand des Dateinamens der richtigen Gruppe zugeordnet werden. Was schon eingetragen ist, bleibt erhalten.

Das dürfen Admins und Verantwortliche der [[Instanz]]. Damit es fair bleibt, gibt es ein Limit: pro Konto höchstens 30 Vorschläge in der Stunde und 200 am Tag, pro Instanz 100 in der Stunde. Ist das Limit erreicht, versuche es etwas später noch einmal.`,
  },
  {
    id: 'settings-delete-account',
    title: 'Konto vollständig löschen',
    categoryId: 'settings',
    keywords: ['account löschen', 'konto löschen', 'daten löschen'],
    body: `"Einstellungen → Konto löschen" entfernt dein Attendix-Konto **vollständig und über alle [[Instanz|Instanzen]] hinweg** — nicht nur aus der aktuell geöffneten Instanz. Dabei werden dein Profil, alle Mitgliedschaften und alle mit dir verknüpften Anwesenheitsdaten gelöscht.

Zur Sicherheit musst du einen angezeigten Bestätigungscode eintippen. Der Vorgang kann danach nicht rückgängig gemacht werden.`,
  },
];
