# Changelog

All notable changes to Barefoot Choptima are recorded here. The format follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and the app's version follows [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html). Each release is a signed `vX.Y.Z` tag on `main`, and its GitHub release notes come from its section here. See [How releases work](documentation/releasing.md).

## [Unreleased]

### Added

- Your name, theme, and units match in Choptima and the other Barefoot apps you sync, on every device. The newest change wins. "Only on this device" keeps a device's theme to itself.
- The account keeps the email address Google or Apple gives when you sign in, and Settings > Account shows it. "Email me about Barefoot apps" is on when you sign in unless you turn it off, and off for accounts from before this version.

### Changed

- Running a list on a phone or tablet is quicker. The main button stays in view at every step, and the last step of a section leads straight to the next section, with no screen between.
- Build steps say each thing once: a range or minimum stands by its box, and steps 3, 4, 5, 8, 15, and 26 have fewer words. No value, step, or number changed. A Build already under way keeps its earlier words.
- Build step 18 shows the mouthpiece and hoses apart in 3D, and the pressure checks show the loop larger.
- Cells due on Today is a short list: one row per cell with its state, its date, and what to do, the most urgent first. Press a row to open the cell, where the rest is.
- Today, first-time setup, Status, History, and a run's summary show your unit in live 3D, as each step of a run does. The still picture shows while the model loads. A browser that cannot draw 3D, or says it would be very slow, keeps the still picture on these screens and in a run, with no Retry button there.
- Settings has one page, Global settings, for your name, theme, and pressure unit. It replaces Appearance and Diver, and the pressure unit is no longer under Unit and rig.
- An app update that arrives just as you come back from signing in no longer closes the Account screen.
- A run keeps the unit of its first pressure. A change of pressure unit applies to runs that hold none yet.
- Sync is faster: what you record goes out about a second later, and a device with the app open picks up changes from your others within about a minute, or at once when you come back to it or get a connection again. Nothing needs to be pressed.
- Signing in starts syncing the device, with no second button. The screen says what is copied before you sign in. A device that last synced with another account still asks first, and one that was signed in already keeps its "Start syncing this device" button.
- Account and the privacy page now say that one account serves Barefoot Choptima, Barefoot Blender, and Barefoot Planner, and that deleting it deletes it for all three, with everything any of them synced to it.
- Storage is no longer a page of its own in Settings. Export and import now says whether the browser has agreed to keep your records and has the button that asks it to. A device that syncs shows neither, there or on Today, because the app asks the browser when you start syncing.
- The list of sessions in Settings can name the Barefoot app a session is in, once that app records its name. Blender and Planner share your account.

### Security

- Sign-in is stricter: it refuses a provider's answer that is also meant for another sign-in client, gives up on a provider that does not answer, limits how many account requests one connection can make, and works only on the app's own address. A session records the Barefoot app it belongs to, and is refused in another once it does.
- Linking a sign-in method and deleting the account now need a sign-in from the last 10 minutes, and ask you to sign in again when yours is older.
- An account has room for 50 MB of Choptima records, about 800 full diving days. When it is full, the app says so, keeps new records on the device, and still takes deletions that make room and your other devices' records.

## [0.2.0] - 2026-12-22

Accounts and sync, maintenance reminders, cell trends, and the live 3D model at every step of a run.

### Added

- Build step 3 groups gas readings by cylinder and shows calibration, low-oxygen and oxygen-enrichment cautions. The summary and build sheet also show them for earlier runs. Impossible percentages and helium without an oxygen reading prevent recording the step.
- A menu under your initials, at the top of every screen except during a run: sign in and sync, Unit and rig, export, Settings, the user guide, and a quick switch between Dark and Sunlight. The initials come from the name in Settings, which stays on your device, on the color of your own bag. It replaces the Settings link.
- A switcher for the Barefoot apps beside it, or in the menu on a phone. Nothing is passed between the apps.
- Save up to ten rig setups under your own names and switch between them in Settings > Unit and rig. Each keeps its own unit parts, tanks, BCD, and stage cylinders. Switching changes the pictures and the 3D model, and never your lists, your unit's generation, or its serial.
- Settings > Unit and rig shows the 3D model all the time, beside the choices on a wide screen and above them on a phone, so each change shows as you make it.
- On a wide screen, Settings shows your rig in 3D beside the list, with your unit, its serial, the tanks, BCD, stage cylinders, and unit parts.
- In the rig explorer, choose Diver and select Prone or Upright on any screen. Auto keeps the existing layout based on the shape of the view.
- A printable QR tag that opens the app with a prompt to start or continue Preflight. Scanning starts nothing on its own.
- A unit history report in History: the unit, every cell with its dates, latest reading, and history, and the last ten completed builds, printable or saved as a PDF.
- Compare cells from a dive log on Status: a CSV file from the controller's software, read on the device and not saved, with each cell charted against the others and a stretch where one sits more than 20% from the middle reading for ten minutes or longer, or two sit that far from each other, flagged as possible. You can change both limits.
- The rig explorer shows diver-facing back cylinder outlets, a second stage on a necklace and another clipped off with a coiled seven-foot hose. Up to three stage cylinders clip to the shoulder and hip D-rings below the left arm, each with hose bands, a regulator and the diver's own label. Only the onboard oxygen cylinder shows a pressure gauge.
- More detailed regulator fittings, vented purge covers, suit seams and mask lenses, with distinct textures for fabric, rubber and brushed metal.
- Links to Barefoot Blender and Barefoot Planner in Settings and on Status. Nothing is passed between the apps.
- Your own maintenance reminders on a new Maintenance screen: name the job, set its interval in days or months, and record when it was last done. Due and upcoming reminders show on Today. The app supplies no maintenance schedule.
- A cell order lead time that lists a cell on Today before it expires, and a calendar file with each reminder's next due date and each cell's expiry and order-by dates.
- A trend on each cell's page: how its oxygen reading has moved across builds, normalized to 1013 mbar when each build recorded the optional surface pressure now in a run's details. It is an estimate, never a verdict or a forecast.
- An Account group in Settings for signing in with Google or Apple, linking the other, seeing and ending sessions, signing out, and deleting the account. Signing in syncs nothing.
- Sync between your own devices. A signed-in device syncs only after you start it there. The unit serial syncs, so that each build counts for its own unit on every device. Diver name, location, and buddy stay on the device. A run that has arrived only in part counts as no finished list and says why.
- A theme setting: Dark, Sunlight (high-contrast light), or Match device. Every main screen is checked against WCAG 2.2 AA in both themes.
- Barefoot Choptima Pro in the iOS and Android apps, an annual subscription through the App Store or Google Play that is needed to start a new Build or Quick check. Everything else, a build in progress included, stays open, and the website stays free. Subscribe, restore, and manage from the prompt or from Settings. The apps are not yet in either store.

### Changed

- Every step of a run shows the parts it is about on the live 3D model, which takes the place of the still picture and the Show 3D button. Each step points to the right parts: one that reads the cylinder pressure highlights the gauge with the cylinder, the scrubber steps show the canister off the unit with its parts laid out, and the bag and hoses swell and draw in for the positive and negative checks. On a phone, Enlarge 3D gives the model the whole screen and all its controls. The still picture stays while the model loads, and on a device that cannot draw it. The model is an illustration and never shows the state of your unit.
- Two lists have new names: Assembly is now Build, and Survival is now Quick check. Dive Rite's names stay in small print under them. Messages that said "a build" for either list now name both, and "stale-build setting" is now the age limit in Settings. The steps, their numbers, and your records are unchanged, and earlier runs show the new names too.
- The oxygen step of Build and Quick check no longer has the four "slow to respond" boxes. A list started before this change keeps them, with anything you marked. For both generations, this is version 7 of the Build list and version 5 of the Quick check.
- Your unit and your rig are one row in Settings, Unit and rig: the generation, serial, and pressure unit, then the bag color, oxygen cylinder, controller, displays, and scrubber, then the tanks, BCD, regulators, and stage cylinders. The unit serial moved there from Diver and unit, which is now Diver. The rig explorer no longer has an Equipment tab and links there instead.
- A new design. A picture of your unit leads the screens, and in a run the picture shows the part the step is about. The default theme is dark throughout, with a soft light behind the unit. Text is larger, there are fewer boxes and small labels, and Sunlight is a true white. The pictures are illustrations and never show the state of your unit.
- Build steps 9 and 10 show the canister off the unit, the EAC marked and going in or the canister filled with sorb, and the bore plug nut's orientation for each. The cartridge, bore plug nut, top plate and spring are modeled in more detail.
- Build steps 11 and 12 have separate 3D replays for the head and lid. Each shows a bottle marked “Tribolube 71” and a fingertip applying lubricant to the flat seal. The caption reads “as needed”. Step 11 highlights the premix tube O-ring and step 12 highlights the water trap.
- Build steps 17 and 20 show a fingertip applying lubricant to the exhale and inhale seals on the bag. The view then pulls back to show the canister or loop hoses moving into place.
- The rig explorer is a screen of its own that fills the window, with a Back button to where you opened it and nothing from Status in it.
- In the rig explorer the model stays where it is when you select a part. The part is highlighted in place and whatever covers it turns see-through. Focus part and Isolate zoom to it. With the diver shown, the whole diver stays in the middle.
- On a wide window every screen starts at the same left edge, so opening a run no longer shifts everything to the right. The picture stands on the right on Today, in a run, and in setup, and the other screens use the full width.
- Today fits its first screen: the time since your last build, the day's lists in order with where each stands, and one button for what comes next.
- While you run a list the navigation is out of the way, readings sit side by side with their shared hint said once, and All steps is a screen of its own.
- Back, beside the main button of each step, opens the step before it, and Next step comes forward again. Looking back records nothing and keeps what you typed. Back in setup keeps your choices too.
- Cells shows the four positions with their latest readings and expiry dates side by side. Status shows one chart at a time, with the latest values of the others in a list. History is grouped by day. Settings is a list of rows, each opening its own screen.
- Every entry of a run now notes which entries its device had. When an import joins two devices' work on one run, and either went on without the other's entries, the run reads "Records clash" in History, on its summary, and on its build sheet, with a caution that lists each entry and what it recorded. A run that lacks an entry another one names, as when a file held only part of it, reads "Records incomplete", and a run from 0.1.0 whose list version this build no longer holds reads "Records not checked". Such a run counts as no finished list anywhere in the app, though a dive or a build in it still keeps Today from suggesting Preflight on the build before it, and Status says when a dive time is missing from its total, shows no counts and no cell check result, and cannot be finished, and every entry is kept: abandon it and start the list again. A device that takes over a run handed over whole records a return first and rechecks the listed steps, because two clocks cannot tell how long the run sat. A note no longer shortens an idle gap, and a return once asked for stays due if the device's clock is changed. A list does not start when the build, the cells, or the settings it was judged by changed since Today was drawn, or while its confirmation was open, and the last build is now only ever one of the unit in Settings, so a build of the other generation or of another unit serial no longer counts for a Preflight. Details typed for a run are not added once it ended, even if typed before and saved late. Readings typed for a later step are cleared when step 13 or 14 is reopened, even if another tab saved them at the same moment. An action pressed on a screen that an import or another tab has overtaken is refused instead of being applied to the newer run. A timed step completed against a timer started on another device needs a restart or a logged override.
- When an import brings another version of a cell, a reminder, a run's details, or the settings, each field keeps its latest change, so changes to different fields on two devices both stay. Before, the version saved last replaced the other whole, and one saved by an earlier version of the app still does, so an old export brings back nothing you cleared since. A unit serial stays with the generation it was entered for. The cell form now says when the cell changed elsewhere after the form opened, and saves nothing over it.
- Exports use format version 3, and the CSV has a new last column, `run_records`, that says whether a run's records count. This version still imports files from 0.1.0. Version 0.1.0 refuses the new files, because it could show a run whose records clash as finished. A copy of the app from before this version that is still open in another tab stops saving once this one has opened, and says so: close it or reload it.
- The app is now built on the design shared with Barefoot Blender and Barefoot Planner. Nothing looks different. A screen reader calls the close button of a confirmation Close, so it no longer sounds the same as Cancel.

### Fixed

- Signing in during the first setup now brings you back to setup, with what you had chosen, instead of to the safety notice you had already accepted.
- On a phone, a message that fills the screen stays below the clock, and one longer than the screen opens at its start.
- On an iPhone, a message with a text box, such as the reason for skipping a step, stays above the keyboard and below the clock while you type.
- In both rig illustrations, the oxygen hoses now run through the rear webbing above the scrubber. The solenoid hose curves down the side to an elbow on the head.
- In both generations, the illustrated mouthpiece now faces the wearer alongside the HUD or NERD 2, even with the diver hidden. Focus part shows the bite from behind the unit. The NERD 2 has a ribbed barrel, a recessed lens, side buttons and a hinged mount.
- In both generations, the illustrated premix tube now runs through the scrubber and projects slightly past the threaded center tube.
- A recorded oxygen cylinder analysis of zero, above 100% or otherwise invalid no longer counts as pure oxygen in cell checks. Earlier readings stay in the record. The app shows when it can only compare cells with one another.
- A run started in a version of the app before 0.1.0 no longer leaves you stuck: its screen says why it cannot go on and lets you abandon it, with its records kept. The Run screen no longer opens such a run by itself.
- Messages about runs the app has to leave out say so in plain words, and the one on Status opens each run it means.
- A build dated later than this device's clock no longer counts as a recent build. The app says it cannot tell how old the build is, and asks before a Preflight. Today's next list goes by the order you finished lists in, so setting a wrong clock right, or adding a note to an older run, no longer changes it.
- With the app open in two tabs, an action on a cell, or a step that reads the cells, is not recorded when the other tab changed the cells first. The app says so and shows the cells as they are. The same goes for deleting a cell, and a reading typed for a cell that was then replaced is typed again for the new one.
- Status, the unit report, and a cell's latest readings go by the order things were recorded in, so readings taken while the clock was wrong no longer pass for the latest. Each gas is judged by itself: when two runs were open at once, the last air and the last oxygen reading are shown whichever run each is from, and the report says so.
- When the clocks of two devices do not agree on whether a dive came after the last build, the dive counts: Today asks for a build check before the next Preflight, the scrubber total includes the dive time, and both say why.
- The unit report lists only builds of the generation in Settings.
- A cell reading typed in version 0.1.0 and not completed yet is asked for again after the update, because that version did not note which cell it was for.
- Deleting a run or a cell reaches the app's other open tabs even when this tab is closed right after.
- The builds table of the unit report prints without its columns running into each other.
- The rig explorer's DSV has a steel lever that swings from below the barrel to the front, replacing the hook. The mouthpiece is wider and open. The smaller tubular HUD shows nine fixed red, yellow, and green lenses in a 3-by-3 array, with no simulated readings.
- The diver's hands now have correctly oriented thumbs, curled fingers that join the palms smoothly and nails that follow the fingertips.
- Navigation labels stay readable when switching between Dark and Sunlight in Settings or through Match device. Text, borders and backgrounds now change color together.

## [0.1.0] - 2026-12-21

The first public web release.

### Added

- The Assembly, Survival, Preflight, and Post Dive lists for Gen 1 and Gen 2 units, in this project's own wording keyed to the official step numbers, with typed readings, timers, range flags, and notes on why steps matter.
- A hold on a run that sat idle, with a recheck of the steps that need it. A pressure test still due before step 26 turns the oxygen on, and Survival's flush and calibration, are done again, never confirmed. Assembly keeps its oxygen flush, calibration, and cell readings in oxygen in order, and reopening the flush or the calibration also returns every finished later step to pending, since calibrating again takes the assembled unit apart. It stops a timer running on a later step and clears readings typed but not yet recorded for those steps, and the later steps take no values until steps 13 to 15 are done again, nor step 15 its readings until 13 and 14 are. An action checked in one tab is not recorded if another tab changed the run first, and readings a tab types before it hears of such a change are not saved, with a message saying so.
- Cells by serial number, with expiry and "possible" flags, each shown with its threshold, possible causes, and the replace-before-diving reminder, on the run's summary and on the cell's own page, where an older run's coarse readings also carry its rounding caution; Status charts and tables of what was recorded; a History of runs with a printable build sheet; and export and import of records as a file. Records stay in the browser and nothing is sent anywhere. An export creates a file, which is a copy once you save it somewhere else.
- An illustrative 3D rig explorer for both generations on Status, with a shortcut on Today and an optional "Show 3D" view of the step in focus in the runner. It has 20 component groups, a diver, a choice of tanks, BCDs, and unit options, and short motion illustrations for ten Assembly steps. Only the latest equipment setup is saved. The model cannot verify fit or installation, and exploring it records nothing.
- Works offline after the first load and can be added to the Home Screen. The unofficial notice appears on first run and in Settings.
- Privacy, terms, and support pages, and a documentation site with a user guide, a feature list, and the technical documents, linked from Settings and the support page.

[Unreleased]: https://github.com/jkowall/Barefoot-Choptima/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/jkowall/Barefoot-Choptima/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/jkowall/Barefoot-Choptima/releases/tag/v0.1.0
