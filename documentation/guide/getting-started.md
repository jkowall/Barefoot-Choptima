# Getting started

Barefoot Choptima is a digital checklist for the Dive Rite O2ptima CM chest-mount rebreather, nicknamed "Choptima". It runs in a web browser. This guide assumes you are a certified O2ptima CM diver who knows the unit. It explains what the app does, where things are, and what it does not do.

::: info Unofficial
Barefoot Choptima is not affiliated with or endorsed by Dive Rite. The manufacturer's current checklist and manual are authoritative. The app does not replace your training or the manufacturer's documentation, and it never says a unit is safe to dive. See [Safety and limits](safety-and-limits.md).
:::

## What the app is

- Four lists: Assembly, Survival, Preflight, and Post Dive, for a first or second generation unit.
- Each list runs one step at a time. The app records what you typed and when.
- Every list links to the manufacturer's official document, which stays the authority. The step wording in the app is this project's own, keyed to the official step numbers. It is not the manufacturer's text.
- Cells, status charts, and a history of runs with a printable build sheet.
- Everything stays in your browser. There is no account, no server that receives your records, and no sync.

The official documents the lists follow are the [O2ptima CM user manual, first generation (Rev D, August 2022)](https://www.diverite.com/wp-content/uploads/2020/03/O2ptima-CMCL-User-Manual-Rev-D-August-2022.pdf), the [standalone Assembly checklist (August 2024)](https://diverite.com/wp-content/uploads/2024/08/O2ptima-CM-Assembly-Checklist.pdf), and the [second generation user manual (Rev E, November 2026)](https://diverite.com/wp-content/uploads/2023/11/O2ptima-CM-2nd-Gen-User-Manual-.pdf).

## First run

The first time you open the app on a device, it shows two screens, and nothing else is reachable until you finish them.

1. **Read this first.** Four points: the app is unofficial; it does not replace your training or the manufacturer's documentation; the manufacturer's current checklist and manual are authoritative; and the app records what you did and what you typed, and never says a unit is safe to dive. You accept with the button "I have read this and accept it". The acceptance is recorded with its time. If the points change in a later version, the app shows them again and keeps your unit settings.
2. **Your unit.** You choose:
   - **Unit generation:** First generation or Second generation. There is no default, because the lists differ between generations and new runs use your choice.
   - **Pressure unit:** bar or psi. There is no default. Pressures are recorded in this unit exactly as you type them. A recorded value is never converted.
   - **Diver name** and **Unit serial**, both optional. They are kept on this device and in your own exports, and sent nowhere. They appear on the printed [build sheet](history.md).

   "Save and continue" opens [Today](today.md).

If you already have a JSON export from this app, for example from another browser or device, the disclosure "Restoring records?" lets you import it here instead of setting up again. See [Settings and your records](settings.md).

You can change the generation, the pressure unit, and the other choices later in Settings. A change applies to runs you start afterwards. Runs already started keep theirs.

## Keeping your records

::: warning Device storage is not a backup
Your runs, cells, and settings live in one browser on one device. A browser can remove what a site saves, for example when the site has not been opened for a while or the device is short of space. An exported file is the only copy outside that browser.
:::

- Today shows a short line, "Your records are kept only in this browser, and the browser can remove them.", while three things hold: the device holds at least one run or cell, the app is not running as an installed app, and the browser has not granted persistent storage. It links to the storage group in Settings.
- **Settings > Storage** shows whether the app is running as an installed app or in a browser tab, and whether the browser granted persistent storage. The button "Ask the browser to keep this data" asks the browser and shows its answer. Browsers decide by their own rules, and some do not say.
- **Settings > Export** saves everything as a JSON file you can import later. Export regularly and keep the file somewhere you control. The app also shows the time of your last export on this device. That time says when the app made the file. It cannot tell whether you saved the file or whether it is still there.

The app's [support page](https://choptima.barefootdive.app/support/) explains browser deletion in more detail, including how Safari treats sites you have not visited.

## Adding the app to the Home Screen

The app is a progressive web app, so a browser can install it to your Home Screen or desktop. The app has no install button of its own. Use your browser's own menu, for example "Add to Home Screen" on iPhone. Installing makes browser deletion less likely, and the app then opens without browser chrome. It is not a promise that records are kept, so export anyway.

## Working offline

After the first load, the app is cached and opens without a network connection. It makes no network request beyond loading its own files, so everything you do in it works offline: runs, cells, Status, History, export, and import. The hosted website may count page views through cookieless Cloudflare Web Analytics, which reads nothing from the app's records.

Timers keep time from the clock and survive a reload. The sound and vibration at a timer's minimum work only while the app is showing. A web page cannot signal from a locked phone, so watch the timer. While a run is active the app asks the browser to keep the screen on, where the browser supports it.

## What next

- Learn the home screen: [Today](today.md).
- Learn the runner: [Running a list](running-a-list.md).
- Register your cells: [Cells](cells.md).
- Read what the app will not do: [Safety and limits](safety-and-limits.md).
- Look up a word: [Glossary](glossary.md).

For how screens are built, see [Screens and flows](../flows.md).
