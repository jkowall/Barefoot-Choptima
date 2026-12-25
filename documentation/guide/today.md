# Today

Today is the home screen. It shows where your diving day stands and what the app suggests next. The suggestion is only that: every list can always be started from the list at the bottom.

## What Today shows

From top to bottom:

1. **Your unit.** A picture of the unit, in the bag color you chose, with the time since your last Build or Quick check, or how far along your open run is, and the first cell that needs attention. The picture is an illustration and says nothing about the state of your unit.
2. **Your diving day.** The day's lists in order, with where each stands: the time it was finished, "In progress", "Next", or "Not yet".
3. **In progress.** Each run that is still open: its list, the next step that applies and is pending ("Next"), how long it has been idle, and when it started. The button "Continue" opens it. A run left open always comes first.
4. **Suggested next.** A list the app suggests from the runs this device has recorded, with a one-line reason. Starting it is a gold button only when no run is in progress. Other lists the same records point to appear beside it. "Choose another list" moves to the list of every list.
5. **Last Build or Quick check.** The latest completed Build or Quick check of the unit in [Settings](settings.md), how long ago and when. One of the other generation, or one recorded with another unit serial, does not count. For a Build it also shows the time since its "Prebreathe step". With neither recorded it reads "No Build or Quick check is recorded on this device."
6. **Cells due.** Registered cells that need attention. See below.
7. **Maintenance due.** Your own reminders. See below.
8. **Explore in 3D.** Opens the [3D rig explorer](../rig.md). It is an illustration and records nothing.
9. **All lists.** Every list for your unit generation, each with its purpose, a link to the official document that opens in a new tab, and its start button.
10. **The storage line.** See [Getting started](getting-started.md#keeping-your-records).

## How the suggestion works

The suggestion uses completed runs only. An abandoned or open run counts as nothing finished. The latest completed run decides where you are in the day.

| Latest completed run | Suggested | Also offered |
| --- | --- | --- |
| None, or no Build or Quick check yet | Build | Quick check |
| A Build or Quick check, not stale | Preflight | |
| A Build or Quick check, stale | Build | Quick check |
| Preflight | The after-dive items of Post Dive | Build, Quick check |
| The after-dive items only, the last Build or Quick check not stale | Quick check | Build, the end-of-day items |
| The after-dive items only, the last Build or Quick check stale | Build | Quick check, the end-of-day items |
| Post Dive including the end-of-day items | Build | Quick check |

Right after the after-dive items, Today does not offer Preflight beside a Quick check or a Build. Any list can still be started from the list of all lists at the bottom, Preflight included.

Post Dive has two sections that run as separate runs: "Right after the dive" and "End of the day". Each is started on its own. The reason line under the suggestion says why it was chosen, for example that a new diving day starts with a Build or Quick check.

The table is the app's own navigation choice, a convenience and not a rule the app enforces. The order of lists is the manufacturer's: its manuals put Survival or Assembly, a Quick check or a Build here, before the next Preflight, and Preflight before every entry. Follow the manuals, not this table, if they differ.

## A stale Build or Quick check

A Build or Quick check is stale when it is older than your age limit. The default is 24 hours. You can change it in [Settings](settings.md) from 1 hour to 168 hours (7 days).

When the last one is stale, Today shows a caution, "The last Build or Quick check is older than the age limit in your settings", and says the setting is your own choice: the manufacturer's documents state no validity window. The app does not claim that any age makes one valid or invalid. It also suggests a new Build, and starting a Preflight with no recent Build or Quick check opens a confirmation, "Start Preflight with no recent Build or Quick check?". The button "Record the acknowledgement and start" records the acknowledgement in the run with the time. It does not stop you from starting.

## Cells due

The "Cells due" group lists registered cells that are:

- expired,
- within 60 days of expiry,
- marked suspect, or
- in service with no dates entered.

A retired cell is never listed. If no cells are registered, the group says the lists record readings by position without them. If none is due, it says so in plain words and does not call anything good.

Each cell is one row: its position, its serial, its state, the date it expires, and what to do. Suspect and expired cells come first, then the ones with a date coming, then the ones with no dates. Within each group a cell in service comes before a spare. Press a row to open the cell's page, which shows what the date rests on, any date not entered, and why the cell is marked suspect. See [Cells](cells.md) for how expiry is worked out.

Starting a Build or Quick check with an expired cell in service opens a confirmation, "Start with an expired cell?". Confirming records the acknowledgement in the run with the time and the cell. It is recorded and shown on the build sheet, and it does not block the run.

## Maintenance due

The "Maintenance due" group lists the maintenance reminders you set that are due, coming up within the days of notice you chose, or missing a last-done date, and, when you set an order lead time, the cells that expire within it. They show in the caution color: they are your own schedule, not a failure. The Maintenance button opens the Maintenance screen. See [Maintenance](maintenance.md).

## Opened from your Preflight tag

When you scan the [Preflight tag](settings.md#preflight-tag), Today opens with a note that nothing has started, and a button to start Preflight, or to continue it if one is in progress. "Not now" closes the note.

## Today and the other screens

The navigation reads Today, Run, Cells, Status, and History, at the bottom of a phone and across the top of a wide window. "Run" opens the run in focus: the one you chose on Today, otherwise the most recently active run. With no run open it says "No run is open" and offers "Go to Today". While you run a list the navigation is hidden: "Today" at the top leaves the run open and goes back to Today.

## The menu under your initials

The round button at the top right opens your menu, on every screen except while you run a list or explore the rig. It shows your initials once you enter a name, which stays on this device, on the color of your own bag. A red bag leaves it dark, because red in this app means something failed or is out of range.

- **Sign in and sync**, or **Account and sync** once this device syncs, with when it last synced. If syncing needs you, the button has a violet mark and this line says why. See [Account and sync](account-and-sync.md).
- **Unit and rig**, **Export and import**, and **Settings**. See [Settings and your records](settings.md).
- **User guide**, in a new tab.
- **Dark**, **Sunlight**, or **Match device**, for a quick change on deck.

The other Barefoot apps, Blender and Planner, are behind the button with nine dots beside it, or at the end of the menu on a smaller screen. Each opens in a new tab, and no record goes from one app to another.

For the full detail, see [Screens and flows](../flows.md).
