# Permissions and data boundary

## Today

Barefoot Choptima is a web app that keeps its records in the browser. An account is optional. Without one, it makes no network request beyond loading its own files, and one same-origin request from first run and from Settings, `GET /api/health`, which carries no record and asks only whether accounts and sync are switched on. With one, and only on a device that syncs, which signing in starts, it sends records to the project's server (see [With an account](#with-an-account)). It asks for no location, camera, microphone, contacts, or notification permission, and `public/_headers` disables camera, geolocation, microphone, and several sensor APIs by policy.

### What is stored, in IndexedDB

Database `barefoot-choptima` (see [storage.md](storage.md)):

| Store | Holds |
| --- | --- |
| `runRecords`, `runEvents` | Checklist runs: header (diver, buddy, and location text), and the append-only log of every value as typed, times, and notes |
| `cellRecords`, `cellEvents` | Cells: serials, dates, status, notes, and the history of installs, marks, and retirement |
| `settings` | Unit generation, pressure unit, theme, time limits, thresholds, timer signals, optional diver name and unit serial, the acknowledgement |
| `drafts` | What was typed in a step but not completed |
| `runMarks` | For a run that is here in part, as sync or an imported file left it: why |
| `sync`, `outbox`, `unsent`, `held`, `secondVersions`, `exchanged` | Sync's own state. Empty on a device that never started syncing unless it imported a file from one that did |
| `device` | A random device id, the last clock stamp this installation issued, and which runs in progress are owed a return after a gap, by run id and clock stamp |

Two more items sit in the browser's `localStorage`: the time of the last export on this device (`src/platform/lastExport.ts`) and a copy of the theme choice so the first paint uses it (`src/platform/theme.ts`, read before the stylesheet paints by `public/theme-boot.js`, a same-origin script in the page head). Neither is exported or synced, and nor is the `device` store. The calendar file is made on the device and handed to the browser's download; nothing is sent.

Names typed into a run, a buddy's included, are personal data. They stay on the device, are never synced, and are in exports like the rest. A name typed into a note is part of the note, and syncs with it.

### Browser interfaces the app uses

| Interface | Why | Where |
| --- | --- | --- |
| IndexedDB | Keeps the records above | `src/storage/` |
| Service worker and its cache | Opens the app offline; skipped on native platforms | `src/platform/pwa.ts` |
| Screen Wake Lock | Keeps the screen on while a run is active, where supported | `src/platform/wakeLock.ts` |
| Vibration | A pulse when a timer reaches its minimum, if the diver's setting allows | `src/platform/signal.ts` |
| Web Audio | A generated tone at a timer's minimum, with no audio file, if the setting allows | `src/platform/signal.ts` |
| Storage manager (persistent storage) | Reports whether storage is persistent, and asks the browser to keep it only when the diver presses the button in Settings or the device starts syncing | `src/platform/storageFacts.ts` |
| BroadcastChannel | Tells other open tabs of the app that something changed; carries no record contents | `src/platform/changes.ts` |
| File download | Saves an export (JSON or CSV) built in memory | `src/app/settings/download.ts` |
| File picker | Chooses a JSON export to import | `src/app/settings/ImportPanel.tsx` |
| File picker | Chooses a dive log CSV to chart and compare; read in memory and not saved | `src/app/status/DiveLogPanel.tsx` |
| Print | Prints a run's build sheet, the unit report, or the Preflight tag | `src/app/history/History.tsx`, `src/app/report/UnitReport.tsx`, `src/app/tag/TagPanel.tsx` |

The tone and the vibration work only while the app is showing; a web page cannot signal from a locked phone.

### Website analytics

The hosted web domain may use Cloudflare Web Analytics injected at the edge. It reports page views and load timings to Cloudflare only and reads no application state.

### With an account

The server holds the identifier that Google or Apple gives this app, the email address they give when you sign in, whether you want emails about the Barefoot apps, your sessions, and the records you sync, scoped to your account. Your unit's serial is among those records, so that each build counts for its own unit on every device. Once a device syncs, your name, theme, and units are shared with the other Barefoot apps you sync. A run's diver, location, and buddy stay on the device. Nothing syncs until you sign in on a device, and a deletion also removes the server's copies. One account cannot read another's records. Session tokens are stored hashed, and you can end each session in Settings. You can delete the account and its data there too. The Worker code is in `worker/`; see [backend.md](backend.md).

### Not a backup

Browser storage can be cleared by the diver or by the browser and is not a backup. An exported file is the only copy outside the browser that you control. Sync is no backup either: a deletion reaches every synced copy.

## Native apps, not released yet

- **Today:** the iOS and Android shells ask for no permissions. Android declares `INTERNET` (from the Capacitor template) and the Play Billing and network state permissions that RevenueCat's library adds (neither prompts), and turns system backup off, so records are not copied to a Google account. See [Native shells](native.md).
- **Planned permissions (phase 4):** notification permission is requested when you create your first reminder or timer, not at launch. Android may ask for exact-alarm access for timer alerts. No location, camera, or contacts access is planned for v1.
- **Purchases:** processed by the App Store or Google Play, and checked through RevenueCat, which receives the purchase record, its own anonymous app user identifier, and basic device and app details. Device advertising identifier collection is turned off. No record is sent. The website has no subscription. See [Native shells](native.md#subscription).
