import { HelpArticleTranslation } from '../types';

// Run sheets, pieces and self-service.
export const PLANNING_EN: Record<string, HelpArticleTranslation> = {
  'plan-create': {
    title: 'Creating a run sheet',
    keywords: ['create plan', 'create programme', 'schedule', 'add field', 'programme item', 'info text', 'note', 'description', 'current pieces', 'add pieces', 'add again', 'duplicate'],
    body: `Under "Planning" you choose an event and create a [[Run sheet|run sheet]]: a sequence of programme items (pieces, speeches, breaks), each with its duration and start time. The end time is calculated automatically from the duration of all items.

**Adding an item:** In the schedule, tap **+** and then **Add field**. Next to name, performer and duration you can also enter an optional **info text**, for example a song title or a note. The info text appears in small print under the programme item. To change it later, tap the item.

**Current pieces:** With **+** and **Add current pieces** all pieces of the upcoming events are added to the schedule. Pieces that are already in the open run sheet are skipped. If all of them are already there, the app asks whether you want to add them again. Other run sheets of the same event don't matter here.

With "Reset" you can return to the default programme items of the event type at any time; changes you have made are lost.`,
  },
  'plan-copy-from-event': {
    title: 'Copy the run sheet from an earlier event',
    keywords: ['copy', 'take over', 'last rehearsal', 'last time', 'like last week', 'previous event', 'copy run sheet', 'copy plan', 'duplicate', 'reuse', 'warm-up'],
    body: `If a rehearsal usually runs the same way, you don't have to build the [[Run sheet|run sheet]] from scratch each time. Just copy the schedule of an earlier event and then change only what is different, for example who leads the warm-up.

**How it works:** Under "Planning", open the event you are planning. Tap **+** in the schedule and then **Copy run sheet from another event**. You see the earlier events of the same type that already have a run sheet, with the newest one preselected. Tap **Copy**.

**What is copied:** all programme items with duration, leader, info text, pieces and programme blocks, plus the start time. Agenda topics belong to their event and are not copied.

**Existing run sheet:** If the event already has items, the app asks first whether to replace them. The earlier event stays unchanged.

Afterwards the run sheet can be edited as usual: tap an item to change its leader, for example.`,
  },
  'plan-multiple': {
    title: 'Several run sheets for one event',
    keywords: ['several plans', 'another plan', 'multi-day', 'retreat', 'weekend', 'day', 'day plan', 'per day', 'second run sheet'],
    body: `An event can have more than one [[Run sheet|run sheet]], for example one for each day of a retreat, or a rehearsal and a concert on the same day.

**Creating a plan:** Open the run sheet in the editor, tap **+** in the schedule and, at the very bottom, **Create another run sheet**. You then decide whether the new plan takes over the current schedule as a **copy** or starts **empty**. Agenda topics always stay in the first plan.

**Names:** For multi-day events the plans are named after their day automatically (e.g. "Sat 18.10."), otherwise "Plan 1", "Plan 2" and so on.

**Switching and managing:** As soon as there is more than one plan, a bar with small chips appears above the schedule. With **⋯** next to it you can rename the selected plan, assign it to another day, move it or delete it. If only one plan is left, the bar disappears again.

**What members see:** On the event page, in the view for members and parents and via the share link, the same chips appear. Today's plan is selected automatically, otherwise the first one. The dashboard card "Current plan" also shows the plan for today.

**Sharing and PDF:** When sharing, you choose at the top whether only the plan currently shown or all plans are exported. "All" produces one PDF with one page per plan.`,
  },
  'plan-blocks': {
    title: 'Programme blocks with sub-items',
    keywords: ['programme block', 'block', 'sub-item', 'sub-items', 'group', 'programme', 'nested', 'indent', 'youth choir', 'children programme', 'block template', 'ad-hoc', 'planning tool', 'public'],
    body: `Some programme items consist of several parts, for example "Youth choir programme" with songs and a poem. That is what **programme blocks** are for.

**Creating a block:** In the run sheet editor, tap **+** in the schedule and then **Add programme block**. Enter a name and optionally a performer. Then you create the first sub-item right away. Add more sub-items with **Add sub-item** at the end of the block.

**Times:** The duration of the block results automatically from its sub-items. The first sub-item starts with the block, after that the schedule continues as normal.

**Sorting:** If you drag the block by its handle, all sub-items move with it. Drag a normal programme item between two sub-items to make it part of the block. If you drag a sub-item out of the block, it becomes a normal item again. Alternatively, swipe an item to the left and tap **Indent** or **Outdent**. The arrow on the left collapses or expands a block.

**Editing a block:** Tap the block name. There you can edit the block, **dissolve** it (the sub-items stay as normal items) or delete it completely.

**Block templates:** Admins can save a block with **Save as template**. Saved blocks appear in the **+** menu under "Programme blocks" and are added to the end of the schedule with one tap. Admins delete a template again with the bin icon next to it.

**Ad-hoc run sheets and the public planning tool:** The ad-hoc run sheet (Settings › Ad-hoc run sheet) and the public planning tool at attendix.de/planung also offer **Add programme block** in the **+** menu. Creating, sorting, indenting and outdenting work just like in the run sheet editor. When you are signed in, you can also insert your group's block templates there. With an edit link, blocks are moved together with their sub-items as well.

**What members see:** On the event page, in the plan view, on the dashboard card and in the PDF, sub-items appear indented under their block. In live mode the running sub-item is marked, and the block stays highlighted as long as one of its sub-items is running.`,
  },
  'plan-live-activity': {
    title: 'Running run sheet on the lock screen',
    keywords: ['live activity', 'dynamic island', 'lock screen', 'lockscreen', 'live update', 'countdown', 'time left', 'colour', 'color', 'event type', 'current item', 'notification', 'iphone', 'android'],
    body: `While a [[Run sheet|run sheet]] is running, the Attendix app shows the current programme item in large print with the time left on your lock screen, below it a bar for the whole schedule and the next item with its time. Long titles may take two lines. On the iPhone it also appears in the Dynamic Island, on Android as an ongoing notification with a countdown.

**When:** The display starts automatically 15 minutes before the first item. Until the start it shows a countdown and the first programme items with their times. After that it moves on to the next item by itself and disappears 15 minutes after the end. If the plan is changed during the event, the display is up to date within a minute at the latest. The plan runs by the clock: when an item's time is up, the time left stays at 0:00 briefly until the next item appears. On the iPhone the display moves on to the next item by itself within a minute, even without a connection.

**Who:** Everyone who may see the run sheet: admins and people in charge always, everyone else if the plan is shared with members. Observers never see the run sheet, so they get no display either. Anyone who has signed out of the event does not get one. ORG plans of your organisation (events marked as ORG plan and ORG plans without an event) run on the lock screen the same way, for the admins and people in charge of all choirs in the organisation.

**Several plans:** For events with several plans (e.g. one per day of a retreat), the plan that is currently running is shown.

**Colour:** Each display has the colour of its event type (set under **More → Settings → Attendance types**), so you can tell several plans running at the same time apart. ORG plans without an event stay teal. On the iPhone this needs the current app version from the App Store.

**Tapping** opens the run sheet in the app in live mode.

**Switching off:** Under Settings → Notifications → **Running run sheet**. On the iPhone the automatic start needs iOS 17.2 or later; on older versions the display appears as soon as you open the app during the event. The feature is only available in the app from the App Store or Play Store, not in the browser.`,
  },
  'plan-beamer': {
    title: 'Projector files in the run sheet (Gemeinde App)',
    keywords: ['projector', 'projector file', 'beamer', 'songbeamer', 'sng', 'slides', 'gemeinde app', 'fecg', 'org plan', 'edit item', 'edit field', 'song', 'poem', 'calendar', 'rehearsal', 'performance', 'link event', 'unpublished', 'publish', 'edit in gemeinde app', 'edit plan'],
    body: `This feature is only available to the organisations FECG Speyer and FECG Schwegenheim, whose org plans appear in the Gemeinde App. There you see the org plans of the next 8 weeks plus the 20 most recent past ones.

**Switching on:** Admins switch on **Projector files in the run sheet** under Settings › Organisation › Gemeinde App. There you also create the **connection key** for the Gemeinde App. It is only visible right after you create it. If you renew it, the old key stops working.

**In the run sheet:** The projector details only appear when **Organization plan** is switched on for the plan. If a programme item needs a projector file, a line below it shows the file name or "Projector file missing".

**Needed or not:** Tap a programme item. In the **Edit field** window you find the switch **Projector file needed** under "Projector". It is on automatically for [[Piece|pieces]] and when the title contains "Lied" (song) or "Gedicht" (poem). If you switch it by hand, it stays that way. Notes and programme blocks need no file.

**Linking the file:** You link the file itself (.sng from the media library) in the Gemeinde App under More › Run sheets. Attendix then shows it on the programme item. If you remember the file for a [[Piece|piece]] there, it appears on the piece page under **SongBeamer file** and applies to every plan containing the piece, as long as the item has no file of its own.

**When saving:** Linked files stay on the programme item even if you edit, rename or move it in Attendix at the same time. If you delete the item or copy the plan, the new item has no file.

**Events in the Gemeinde App calendar:** With the same connection key the Gemeinde App also receives all events of this organisation's groups (rehearsals, practices, performances and every other type). It links them to the matching calendar entries there. App admins and the group's leaders then see **Open in Attendix** on the event and land right on that event in Attendix. When you create an event or change its date, time, place, title or type, the Gemeinde App gets it right away, and the same goes for archiving or deleting it. Archived events are not passed on.

**Editing plans in the Gemeinde App:** People who are allowed to in the Gemeinde App can also edit, create, copy and delete org plans there, as well as the organisation's plan templates and fields. Every change reaches Attendix right away. If you have the same plan open in Attendix, it reloads by itself and you see the note "The plan was just changed elsewhere and has been updated.".

**Unpublished plans:** In the Gemeinde App a plan can be marked as unpublished. Such plans are discreet: Attendix shows them nowhere, neither to members nor to admins and responsible people, nor on the public page, in the calendar subscription or in the Live Activity. In the editor the plan is locked and cannot be changed there. In the Gemeinde App only its creator and the people and groups it is shared with there can see it.

**Live Activity and the Gemeinde App:** If you turned on the live display in the Gemeinde App, you get the Live Activity of running org plans there and not additionally from Attendix. Plans of your own group are still shown by Attendix as usual.`,
  },
  'plan-conductor': {
    title: 'Assigning a lead/conductor',
    keywords: ['choose conductor', 'choir leader', 'lead'],
    body: `Each programme item in the [[Run sheet|run sheet]] can be assigned a lead (conductor/choir leader). Attendix suggests people from the [[History|history]] of the respective [[Piece|piece]].`,
  },
  'plan-templates': {
    title: 'Plan templates & default fields',
    keywords: ['template', 'default field', 'organisation', 'reusable'],
    body: `Under **Settings → Organisation → Plan templates & fields** (or **Settings → Planning → Plan templates & fields**) two kinds of planning aids can be defined at organisation level:

**Default fields** are reusable single fields (e.g. "Welcome 5 min") with name, performer and duration. They appear in the planning menu and in ad-hoc run sheets under the "Fields" section and can be added to the current schedule with one tap.

**Templates** are complete run sheets with a name, an optional start time and any number of fields (including piece placeholders). In the planning menu they appear under "Templates"; one tap replaces the current schedule completely. In ad-hoc run sheets they appear in the template selection as "(Org)" entries.

Both templates and default fields are available to all instances of the organisation.`,
  },
  'plan-share': {
    title: 'Exporting and sharing a run sheet',
    keywords: ['pdf export', 'share', 'link', 'telegram', 'ad-hoc', 'image'],
    body: `A finished [[Run sheet|run sheet]] can be exported as PDF, sent via Telegram or shared via a public link. When sharing via link you can decide whether viewers can only look at the plan or also follow it live while it is updated during the event.

If an event has several run sheets, you can choose when sharing whether only the plan shown or all plans end up in one PDF (see "Several run sheets for one event").

The ad-hoc run sheet (Settings › Ad-hoc run sheet) can also send the plan via Telegram, as PDF, PDF 2x A5 or image. The options appear when exporting and sharing once you are signed in and have connected Telegram in your notifications.`,
  },
  'songs-add': {
    title: 'Adding a piece',
    keywords: ['add piece', 'sheet music library', 'new piece', 'song', 'open file', 'view pdf', 'web app', 'without number', 'project songs', 'prefix', 'sorting', 'empty number'],
    body: `Under "Pieces" you create a new [[Piece|piece]] with number, name, difficulty and categories. Optionally you can store matching sheet music files (PDF) for each [[Group|group]]/voice.

The number is optional. Pieces without a number, such as project songs that don't go into the folder, are listed at the end when sorting by number and can still be picked for events and rehearsal plans. With a prefix (e.g. "P") they get their own numbering: P1, P2 … are grouped after the pieces without prefix and don't clash with 1, 2 ….

Tap a file and then "Open file" to open it in a new tab. If you use Attendix as an installed web app (e.g. on a Mac via "Add to Dock"), Attendix shows PDFs and images right inside the app. At the top you find "Download file" and "Close". In the Attendix app from the App Store on a Mac with Apple silicon, the file opens in the browser, and "Download file" saves it to your Downloads folder via the browser.`,
  },
  'songs-choir-files': {
    title: 'Files for the whole choir (Choir (all))',
    keywords: ['choir (all)', 'choir all', 'for everyone', 'all singers', 'all voices', 'choir sheet music', 'sheet music for all', 'other', 'free text', 'change category'],
    body: `In choirs, all singers usually share the same sheet music file. For this, when you upload a file to a [[Piece|piece]], the category **"Choir (all)"** is at the top of the selection. In choirs, Attendix picks it automatically for PDFs that cannot be matched to a voice.

Every member sees a file with "Choir (all)", whatever voice they sing: on the sign-out page for a piece of an upcoming event, when printing all current sheet music and in the group directory under "Choir (all)". If a voice has its own file, it gets that one as well.

You can switch an uploaded file via "Change category" on the piece page. The category only exists in choir instances.`,
  },
  'songs-filter': {
    title: 'Searching and filtering pieces',
    keywords: ['search', 'filter', 'difficulty', 'last played', 'last sung', 'planned', 'not sung yet', 'prefix', 'song book', 'load more', 'scroll'],
    body: `The list of pieces can be filtered with the search field (title, number or prefix with number, e.g. "LB12") as well as by instrument, difficulty or date of the last performance. That way you quickly find, for example, all pieces that have not been played for a long time. Under each piece you see when it was last sung or played. If it is already planned for a future event, it also says "Planned on …", and for new pieces "Not sung yet · Planned on …". Only events that have already taken place count for "Last sung" and for sorting. For large lists Attendix shows the first 100 pieces first and loads more automatically as you scroll down.`,
  },
  'songs-import': {
    title: 'Importing pieces',
    keywords: ['bulk import', 'import list', 'csv'],
    body: `Larger lists of pieces can be imported. Attendix tries to assign instruments/voices to the matching [[Group|groups]] automatically based on the file names.`,
  },
  'songs-export-pdf': {
    title: 'Exporting the list of pieces as PDF',
    keywords: ['pdf export', 'print list of pieces', 'export list', 'pdf'],
    body: `Via the menu (three dots at the top right) you can export the current list of pieces as PDF. The list is exported as currently filtered and sorted, including all visible columns such as difficulty, last sung and custom fields.`,
  },
  'songs-group-directory': {
    title: 'Printing the group directory and music folder',
    keywords: ['group directory', 'music folder', 'voice', 'sheet music of a group', 'score', 'conductors', 'print'],
    body: `Via "Group directory" in the list of pieces you choose a [[Group|group]] and see all sheet music files stored for this group. With the printer icon at the top right you print the group's complete music folder at once.

If scores are stored, there is also the group "Conductors", which contains all scores. Choirs also get the group "Choir (all)" with all files for the whole choir; when printing the sheet music of a voice, this file is added if the voice has none of its own. The group directory is also available if your instance does not use piece categories.`,
  },
  'songs-sync': {
    title: 'Sharing pieces with another instance (piece sync)',
    keywords: ['piece sync', 'synchronise', 'source instance', 'share pieces', 'shared pieces', 'merge pieces', 'delete piece'],
    body: `Linked [[Instance|instances]] can use a shared piece library. As super admin you choose a source instance under "Organisation → Piece sync". Your instance then shows the pieces, categories and sheet music files of the source instance, and all changes are saved there. Events and history stay separate per instance.

Important when deleting: a piece exists only once for all instances involved. If you delete it, it is gone everywhere, including the history of all instances. Attendix points this out when deleting and names the instances affected.`,
  },
  'songs-org-search': {
    title: 'Searching and copying pieces across the organisation',
    keywords: ['organisation', 'other instance', 'copy piece', 'take over piece', 'organisation-wide', 'search', 'copy sheet music', 'duplicate'],
    body: `As [[Administrator]] or [[Person in charge]] you can search the pieces of all other [[Instance|instances]] of your [[Organisation]]. You find the search under "Organisation → Search pieces in the organisation" or in the piece list via the menu (three dots) → "Search in organisation".

Search by name or number and narrow it down to single instances or pieces with files if needed. "Already yours" shows that your instance already has a piece with this name.

Tap a piece to choose the target instance. The target can be any instance where you are admin or person in charge. If it already has a piece with the same name, Attendix warns you and suggests copying into the existing piece. The selected files are then added and empty fields are filled. Fields that already have a value are only overwritten if you tick them on purpose. If you create a new piece and the number is already taken, you can change it or use the next free number.

You can untick single fields and files and set the [[Group]] in the target for each file. Attendix assigns them beforehand by name and synonyms. The files are copied and then belong to the target instance; later changes to the original do not arrive automatically. Missing categories are created, [[Additional field|extra fields]] are copied if the target has a field with the same name. The copied piece shows which instance it came from.`,
  },
  'self-signout': {
    title: 'Signing myself in or out',
    keywords: ['sign out', 'sign in', 'my events', 'signout', 'sign-up fields', 'note', 'change answers', 'edit registration', 'accept', 'late', 'decline', 'today', 'next event', 'more options', 'past events', 'attendance rate', 'not invited', 'all events visible', 'other events'],
    body: `Under "My attendance" you see your greeting at the top with your attendance rate and how often you were late. Below are the tiles "Current pieces" and "Report absence", if they are enabled for you.

Today's event (or the next one) has its own card. There you sign in or out directly with "Accept", "Late" or "Decline". You can tap the small markers such as "Pieces", "Run sheet", "Info", "Attachment", "Files" or "Route" directly to open the plan, the description, the attachment, the file storage or the navigation. Everything else, e.g. signing in with a note or sign-up fields, is under the link "More options". It only lists what is not already visible as a button or marker on the card. Tapping the card itself does not open a menu.

The upcoming events are grouped by month. Each event shows the date on the left, time and place below it and your [[Attendance status|attendance status]] on the right. Notes such as sign-up deadline, note, run sheet or info appear as small markers. Tap an event to change your status. If you sign out, you can optionally choose an [[Absence reason|absence reason]].

If your instance has turned on "All events visible to members", you also see events you are not invited to. They have a grey background, the date has a dashed outline and instead of your status it says "Not invited" on the right. This applies to the card of the current event and to the upcoming events. "Past" only lists events you took part in.

Under "Past" you see your rate, coloured dots for your recent events and the last three events. "Show all" expands the whole list.

If an event has sign-up fields (e.g. "Joining for dinner?"), the app asks for them when you sign in, even if you choose "Sign in with note": first you enter your note, then you fill in the sign-up fields. "Cancel" (or swiping down) closes the form without signing you in, and you can tap "Accept" again at any time.

If you are already signed in, tap the event and choose "Edit sign-up fields" to change your answers afterwards. This works as long as the event's sign-up deadline has not passed.`,
  },
  'self-event-songs': {
    title: 'Viewing the pieces of an event',
    keywords: ['pieces', 'songs', 'sheet music', 'event pieces', 'current pieces', 'run sheet', 'what are we singing', 'what are we playing', 'print sheet music', 'download sheet music', 'past events'],
    body: `If [[Piece|pieces]] are selected for an event, the event shows the marker "♪ 3 pieces" under "My attendance". This applies to the next event, the upcoming events and also past events, so you can also see what was sung last Sunday, for example.

Tap the marker to see the pieces selected for the event under "Pieces". A piece with a red background has no sheet music for your voice or instrument.

Tap a piece to show, download or print its sheet music, listen to the recording or open the lyrics, just like in "Current pieces". The printer icon at the top right prints all sheet music of the event at once. If the run sheet is shared, open it at the bottom with "Open run sheet". In the run sheet itself you can also tap a piece to open its sheet music.

The "Current pieces" tile still collects all pieces of the upcoming events. As a [[Parent|parent]] you see the pieces of your children's events and can open the link stored for a piece.`,
  },
  'self-pause': {
    title: 'Entering a planned absence',
    keywords: ['pause', 'enter holiday', 'plan absence', 'period', 'vacation'],
    body: `If you already know in advance that you cannot come for a period (e.g. holiday), you can enter it with a from/to date and a reason. Attendix automatically marks you as absent for all events affected.`,
  },
  'self-children': {
    title: 'Keeping attendance for my child',
    keywords: ['parents', 'sign in child', 'parent', 'all children', 'sign out children'],
    body: `As a [[Parent|parent]] you also see your children's events under "My attendance" and can keep their [[Attendance status|attendance status]] just like your own.

Each event is a card listing your children with their status. Tap a child to change only their status, or "All" to sign all children in or out at once. Today's event (or the next one) is at the top in its own card. For past events you see each child's status directly in the row.`,
  },
  'self-overview': {
    title: 'All my events across several instances',
    keywords: ['overview', 'all events', 'instances', 'chronological', 'by instance', 'several groups', 'total overview'],
    body: `If you are a member of several instances, you find all your events from all instances in one place under "Overview". At the top is your attendance rate across all instances.

In the "Chronological" view the next event has its own card. There you sign in or out directly with "Accept", "Late" or "Decline"; more actions are under "More options". Below follow the upcoming events grouped by month and the past events (the last three, the rest via "Show all"). A coloured dot with a name shows which instance an event belongs to.

In the "By instance" view you see the events per instance. Tap an upcoming event to change your [[Attendance status|attendance status]]. Markers such as "Info", "Attachment", "Files" or "Route" open the description, the attachment, the file storage or the navigation directly.`,
  },
};
