import { HelpArticleTranslation } from '../types';

// Getting started, attendance and people.
export const BASICS_EN: Record<string, HelpArticleTranslation> = {
  'gs-overview': {
    title: 'What is Attendix?',
    keywords: ['start', 'introduction', 'overview', 'app'],
    body: `Attendix helps orchestras, choirs and similar groups record attendance, manage [[Piece|pieces]], plan rehearsals and performances and keep track of their members.

It works in the browser on a laptop just as well as an app on your smartphone. What you can see and do depends on your [[Role|role]] in the current [[Instance|instance]].

For the board or leadership team there is [[Team organisation]]: agenda in the run sheet, minutes and tasks, all directly on the event (see "What is team organisation?").`,
  },
  'gs-navigation': {
    title: 'How is the app structured?',
    keywords: ['tabs', 'navigation', 'menu', 'overview'],
    body: `On a phone you find different tabs at the bottom of the app depending on your [[Role|role]], e.g. Dashboard, Attendance, Members, Pieces and "More". On a tablet in landscape and on a computer the navigation sits in a sidebar on the left instead (see "Sidebar on tablet and computer").

- **Dashboard**: overview of upcoming events, birthdays and important notes (only for [[Administrator]] and [[Person in charge]]).
- **Attendance**: create events and keep the [[Attendance status|attendance status]] of members.
- **Members**: list of people with their [[Personal details|personal details]].
- **Pieces**: the club's sheet music library.
- **More** or **Settings**: club details, notifications, roles and help.

Members without management rights usually only see "My attendance" and "Pieces" instead.`,
  },
  'gs-side-panel': {
    title: 'Sidebar on tablet and computer',
    keywords: ['sidebar', 'side panel', 'menu', 'navigation', 'collapse', 'expand', 'tablet', 'ipad', 'computer', 'log out', 'sign out', 'tab bar', 'portrait', 'landscape', 'upright', 'rotate'],
    body: `On larger screens in landscape a sidebar on the left replaces the tabs at the bottom. It shows more areas directly that are under "More" on a phone, e.g. team organisation, run sheets, file storage or statistics. Which entries you see depends on your [[Role|role]].

- **Top**: the icon at the top left collapses and expands the sidebar. Collapsed, only the icons remain, giving you more room for content. On a computer you can also press Ctrl + B (Mac: ⌘ + B). Your device remembers your choice. Next to it is the bell with your notifications.
- **Instance**: below that is the current [[Instance|instance]]. If you have several, tap it to switch.
- **Numbers on entries** show what is waiting for you: open tasks in [[Team organisation|team organisation]] and, for [[Administrator|administrators]] and [[Person in charge|persons in charge]], new registrations under "People".
- **Bottom**: your name (opens the settings with your details) and "Log out".

If you hold a tablet upright, you see the tabs at the bottom just like on a phone. Turn it to landscape and the sidebar appears automatically; turn it back and the tabs return. On smaller tablets in landscape the sidebar is hidden at first: open it with the menu icon at the top left of the page or swipe in from the left edge.`,
  },
  'gs-switch-instance': {
    title: 'Switching between several instances',
    keywords: ['switch instance', 'switch club', 'several clubs'],
    body: `If your account is linked to several [[Instance|instances]] (e.g. because you are active in several clubs), you can switch at any time via "Switch instance" in the settings. On a tablet or computer you can also do this at the top of the sidebar: tap the name of the instance and pick another one. All data shown (people, events, pieces) always refers only to the instance currently selected.`,
  },
  'att-list-layout': {
    title: 'Reading the event overview',
    keywords: ['event list', 'events overview', 'open run sheet', 'upcoming events', 'past events', 'next event', 'percent', 'average', 'month'],
    body: `Under "Events", conductors and helpers see today's event (or the next one) at the top as a large card, with the expected attendance and how many people are present, excused or absent. Tap the card to record attendance. If the event has a run sheet, open it via "Run sheet" right in the card; if the event is currently running, the plan starts in live mode. Before the first item nothing is highlighted yet; instead, the time until the start counts down next to "Start". The pencil at the top right takes you straight to the editor to change the plan. In the list of upcoming events, the plan icon also leads directly to the run sheet.

Below that, the upcoming events follow, grouped by month. The date is on the left; highlighted event types have a coloured date tile. On the right you see the attendance in percent: green from 75 %, yellow from 50 %, otherwise red.

Under "Past" you find the average and the last three events; "Show all" expands the whole list. Conductors can still delete an event by swiping left.`,
  },
  'att-mark-status': {
    title: 'Marking attendance',
    keywords: ['change status', 'present', 'absent', 'excused', 'late'],
    body: `Open an event in the "Attendance" area and tap the status next to a person to move it on. The [[Attendance status|attendance status]] changes in a fixed order, e.g. Neutral → Present → Excused → Late → Absent.

Which steps are part of the cycle can be configured per event type in the settings under "General" (e.g. without "Late" if that is not relevant for an instance).`,
  },
  'att-excuse-reason': {
    title: 'Excusing an absence with a reason',
    keywords: ['absence reason', 'ill', 'sick', 'excuse', 'choose reason'],
    body: `When setting the status "Excused" or "Late", you can pick an [[Absence reason|absence reason]] or [[Lateness reason|lateness reason]] from a predefined list (e.g. "Illness", "Holiday"). This list can be adjusted per instance in the settings.`,
  },
  'att-change-date': {
    title: 'Moving an event to another day',
    keywords: ['change date', 'move', 'reschedule', 'other day', 'move event', 'date', 'reset status'],
    body: `Open the event, expand **General** and tap **Date**. Pick the new day and confirm. For an event with an agenda you can also do this in team organisation on the **Topics** tab via **Change → Change date of this event**.

If people already have a status other than the default status of the type, Attendix asks: **Reset** sets everyone back to the default status, **Keep** leaves the existing responses in place.

Moving an event also does the following:
- The sign-up deadline and the deadlines of the [[Checklist|checklist]] move by the same number of days.
- The pieces of the event get the new date in the [[History|history]].
- Shifts are checked again for the new day, and absences entered for the new day excuse the people concerned.`,
  },
  'att-checklist': {
    title: 'Checklist for an event',
    keywords: ['tasks', 'todo', 'deadline', 'due'],
    body: `For every event you can add a [[Checklist|checklist]] with tasks, e.g. "Bring sheet music" or "Book the room". Each item can optionally get a deadline relative to the event (1 hour, 1 day, 2 days or 1 week before), so you get reminded in time.`,
  },
  'att-checklist-deadlines': {
    title: 'Spotting checklist deadlines',
    keywords: ['overdue', 'deadline passed', 'checklist red', 'warning'],
    body: `If a [[Checklist|checklist]] item has a deadline, Attendix shows both the exact time and a relative note (e.g. "in 3 hours") in the event. If the deadline has passed and the item is not done yet, it is highlighted in colour (yellow = due soon, red = overdue) so nothing gets forgotten.`,
  },
  'att-songs-plan': {
    title: 'Adding pieces to an event',
    keywords: ['choose pieces', 'programme', 'conductor', 'songs'],
    body: `In the event details you can add [[Piece|pieces]] that were played or are planned in the "Pieces" area and assign who leads them (conductor/choir leader). These entries automatically end up in the [[History|history]] and can be selected in the [[Run sheet|run sheet]].`,
  },
  'att-telegram-card': {
    title: 'Send an event as a card to a Telegram group',
    keywords: ['telegram', 'telegram group', 'group chat', 'card', 'telegram card', 'bot', 'attendix_bot', 'attend', 'decline', 'later', 'sign in', 'sign out', 'mini app'],
    body: `You can send an event as a card to a Telegram group. Everyone in the group sees the date, time and place and can sign in or out right in Telegram. The card does not show how many have accepted or declined.

**Send the card**
Open the event, tap the menu (⋮) and then "Send as Telegram card". Tap "Open Telegram" and pick the group. @attendix_bot is added to the group if it isn't there yet and posts the card. Admins, people in charge and section leader helpers can do this, helpers cannot.

**What members can do on the card**
- **✅ Attend**: signs you in right away.
- **⏰ Later** and **❌ Decline**: opens a small window in Telegram where you pick or type a reason.
- **👤 My status**: shows only you your current status. Leaders and people in charge also see how many are attending, coming later, declined or have not answered yet, as well as in the window for Later and Decline.

The same rules as in the app apply: after the sign-up deadline you can no longer accept, but you can still decline or come later. The leaders get the usual notification.

**Link Telegram**
So Attendix knows who tapped, each person links their Telegram once: in the app under Settings → Notifications → Telegram. Anyone not linked yet gets a short note when tapping that only they can see. People without an app account cannot use the card.`,
  },
  'att-gemeinde-app-chat': {
    title: 'Send attendance, run sheets and files to the Gemeinde App',
    keywords: ['gemeinde app', 'fecg', 'chat', 'group chat', 'group', 'card', 'send attendance', 'send run sheet', 'send pdf', 'send file', 'send piece', 'send sheet music', 'send link', 'all', 'leaders', 'speyer', 'schwegenheim', 'telegram', 'connect', 'link account', 'other email', 'code'],
    body: `For FECG Speyer and FECG Schwegenheim you can send an event's attendance, run sheets, files and pieces directly into a chat of the linked group in the Gemeinde App, just as you could to Telegram.

**Who can do this**
Admins, people in charge, voice leaders and helpers. You need an account in the Gemeinde App and permission to write in the chat. The group must be linked to the Attendix group there; the group's leaders set that up in the Gemeinde App.

**Where to find "Send to the Gemeinde App"**
- **Event**: menu (⋮) → "Send to the Gemeinde App". There you choose the attendance card, or the run sheet as PDF, PDF A5 or image.
- **Run sheet**: at the run sheet's share button, both when viewing and when editing. With several plans in one event you choose this one or all of them. When viewing there is also “Card”: the chat then shows the plan itself with its current state instead of a file, and everyone in the chat can read it.
- **Organisation run sheets**: next to each plan in the list (speech bubble icon). If there is a public link, you can send that too.
- **File storage** (Settings → Files): a file's menu.
- **Piece**: the speech bubble icon at the top sends the link to the piece; a file's menu (sheet music, audio, SongBeamer) sends the file itself.

**How sending works**
A window opens: at the top what is sent, below the group's chats (usually "All" and "Leaders", Alle and Verantwortliche). The chat you used last is already selected. Add a message if you like, then tap "Send". The chat's members get a notification.

**Connect with the Gemeinde App**
The Gemeinde App usually recognises you by itself: via your Microsoft account, via your person's assignment in the group or via your email address, even if it differs between the two apps. If that does not work, the window shows "Connect with the Gemeinde App":
- On your phone tap "Confirm in the Gemeinde App". The Gemeinde App opens; tap "Link" there.
- On a computer scan the code with your phone or enter the 6 digits in the Gemeinde App under "My profile › Linked accounts". The code is valid for 10 minutes.
Attendix then continues by itself. You only do this once. Under Settings → Notifications, "Gemeinde App" shows whether you are connected, and you can connect there without sending anything.

If the event was only just created, the Gemeinde App needs a few minutes to know it. Then send the card again a little later.`,
  },
  'att-reminder': {
    title: 'Sending a reminder to members (ad-hoc reminder)',
    keywords: ['reminder', 'ad-hoc', 'adhoc', 'send notification', 'email', 'push', 'neutral', 'without status', 'no response', 'remind one person'],
    body: `In addition to the automatic event reminders, you can remind people of an event manually at any time. Admins, responsibles and voice leader helpers can do this, only for events of their own instance. [[Helper|Helpers]] can only remind a single person (see below). Other roles, such as [[Observer|Observers]], don't see the reminder in the menu at all.

**Remind everyone**
Open the event, tap the menu (⋮) and then "Send reminder". Subject and message are pre-filled with event type, date and time and can be changed freely. If there are still people without a status ("Neutral") in the event, **"Only people without status"** lets you remind just those who have not responded yet.

**Remind a single person**
In the event, swipe a person to the left, tap the three dots and choose "Send reminder". The reminder then only goes to this person. [[Helper|Helpers]] can do this too.

**How the reminder is delivered**
- By push (or Telegram) to everyone with an app account who has enabled notifications and "Event reminders". [[Observer|Observers]] do not get it.
- By email to people of the event with a stored email address, except the [[Main group|main group]] and people who have left. Without "Only people without status", this only applies to people who already have a status. The email contains a link directly to the event.
- Anyone reminded by email who has an app account also sees the reminder in the bell.

For general messages not related to an event, use announcements instead (Settings → Communication → Announcements).`,
  },
  'att-archive': {
    title: 'Archiving events',
    keywords: ['archive', 'archived', 'hide', 'hide event', 'restore', 'invisible to members', 'show archived'],
    body: `As an admin or responsible you can archive past events that are not relevant for members, for example an internal meeting.

Open a past event, tap the menu (⋮) at the top right and then "Archive". Events that take place today, are still running or lie in the future don't have this option.

What happens then:
- Members, helpers, voice leaders, parents and [[Observer|observers]] no longer see the event, not even their own attendance for it. It no longer counts towards their own average.
- The event disappears from the calendar subscription, from the organisation's run sheets and from shared plan links.
- Admins and responsibles still see it, marked "Archived". It still counts in their statistics and average.

In the event overview, archived events are hidden. Use the filter at the top right and choose "Show archived" to bring them back; they then appear dimmed with an archive icon. To undo, open the event and choose "Restore" in the menu. Nothing is deleted.`,
  },
  'att-options-menu': {
    title: 'Options and view in the event',
    keywords: ['menu', 'options', 'view', 'filter', 'sorting', 'pictures', 'sign-up fields', 'status filter', 'additional fields'],
    body: `The menu (⋮) at the top right of the event contains several sections:

**Status filter** – Shows only people with certain statuses (e.g. only absent people). Active filters are indicated by a coloured counter on the menu button.

**Sorting** – Sorts the list of people by an [[Additional field|additional field]] (person or sign-up fields), ascending or descending (↑ / ↓). Without active sorting, the default group order applies. The sorted field value and the group are shown as extra info under the name.

**View** – Controls what is visible in the event:
- *Show pictures* – Shows profile pictures next to the names.
- *Show sign-up fields* – Shows or hides the answers to sign-up fields under the names (only visible if the event type has sign-up fields).
- *Explicit status selection* – Switches to a mode in which each person shows a dropdown to choose the status, instead of moving the status on when tapped.`,
  },
  'people-add': {
    title: 'Adding a new person',
    keywords: ['add member', 'new person', 'create'],
    body: `Under "Members" you can add a new person with the plus icon: name, date of birth, contact details, [[Group|group]]/instrument and joining date. You can also fill in instance-specific [[Additional field|additional fields]].

Assign a [[Role|role]] right away (e.g. [[Member]] or [[Helper]]) so the person can log in and use the app accordingly.`,
  },
  'people-info-mail': {
    title: 'Which email does a newly added person get?',
    keywords: ['info mail', 'welcome mail', 'invitation', 'access', 'set password', 'create account', 'added notification'],
    body: `If you add a person with an email address and give them access to the app, they automatically get an email:

- **No Attendix account yet:** An account is created. The welcome email names the [[Instance|instance]] and the assigned [[Role|role]] and contains a button with which the person sets their password and logs in.
- **Already has an Attendix account:** The person gets an info email that they were added to your instance and logs in with their existing credentials. The new instance then appears in their instance selection.

If no email arrives, check the spam folder and the stored email address.`,
  },
  'people-roles': {
    title: 'Assigning and changing roles',
    keywords: ['assign role', 'rights', 'permissions', 'make admin'],
    body: `In a person's [[Personal details|personal details]], an [[Administrator]] or [[Person in charge]] sets the [[Role|role]]. The role controls what the person can see and edit, from [[Observer]] (read only) to [[Administrator]] (full access).

A person can have different roles in different [[Instance|instances]].`,
  },
  'people-pending': {
    title: 'Approving registrations',
    keywords: ['applicant', 'self-registration', 'unlock', 'approve'],
    body: `When someone registers themselves via a registration link, the person first appears as an [[Applicant|applicant]] on a waiting list. An [[Administrator]] or [[Person in charge]] checks the request and approves it with a suitable [[Role|role]] or declines it.`,
  },
  'people-pause-leave': {
    title: 'Pausing and leaving',
    keywords: ['pause', 'leave', 'archive', 'former members'],
    body: `If a person is temporarily not active (e.g. parental leave, injury), they can be paused without deleting their [[Personal details|personal details]]. If someone leaves the club for good, the person is marked as "left" and appears in the list of former members, but is kept for the history.`,
  },
  'people-church-overview': {
    title: 'Church overview',
    keywords: ['churches', 'count churches', 'origin', 'church statistics', 'bfecg'],
    body: `If your instance has an [[Additional field|additional field]] of the type "BFECG church", you find the church overview in the list of people (filter menu) and in an event (options menu). It shows how many people come from which church and how many are not assigned to any church.

In the list of people, the overview counts the people currently filtered; in an event, only those present (including late).`,
  },
};
