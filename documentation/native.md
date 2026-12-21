# Native shells

The iOS and Android apps are Capacitor 9 shells around the same web build that the website serves. Their only native plugins are Filesystem and Share, used to save exports. They add no other native features yet: no notifications, sign-in, subscription, or Bluetooth. Nothing native has been signed, uploaded, or submitted to a store.

## What is in the repository

| Path | What it is |
| --- | --- |
| `capacitor.config.ts` | App ID `com.trimixblender.barefootchoptima` (fixed, never change it), name, web directory `dist`, the app background, and the system bar style |
| `ios/` | The Xcode project. Capacitor is linked through Swift Package Manager (`ios/App/CapApp-SPM/`), so there is no CocoaPods step |
| `android/` | The Gradle project, package `com.trimixblender.barefootchoptima` |

The copied web build (`ios/App/App/public/`, `android/app/src/main/assets/public/`) and the generated `capacitor.config.json` files are git-ignored. `npm run native:sync` writes them.

The name under the home screen icon is "BF Choptima" (`CFBundleDisplayName` in `ios/App/App/Info.plist`, `app_name` and `title_activity_main`, which the launcher shows, in `android/app/src/main/res/values/strings.xml`), because "Barefoot Choptima" is cut off there. The app's name everywhere else, the store listing included, stays "Barefoot Choptima" (owner's decision, 21 December 2026).

Versions: iOS `MARKETING_VERSION` and Android `versionName` are `0.1.0`, matching `package.json`; the build numbers are 1. They move with the app version when store builds begin (phase 5).

Minimum platforms: iOS 16 and Android 8.0 (API 26). Android compiles and targets API 37.

## Building locally

Native builds run on the owner's machine, not in GitHub Actions. Signing identities, provisioning profiles, and keystores stay there and are never committed.

```bash
npm install
npm run native:sync    # Production web build, then copy it and the config into both shells
npx cap open ios       # Xcode (macOS): pick a simulator or a device, then Run
npx cap open android   # Android Studio: pick an emulator or a device, then Run
```

An unsigned Android debug build from the command line needs the Android SDK (`ANDROID_HOME` or `android/local.properties`, which is git-ignored):

```bash
cd android && ./gradlew assembleDebug
```

An iOS simulator build from the command line needs Xcode on macOS:

```bash
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
```

Run `npm run native:sync` again after every change to the web app or to `capacitor.config.ts`.

## Behavior that differs from the website

- The service worker is not registered (`src/platform/pwa.ts`). The app's files ship inside the native package, so it works offline without one.
- The web view loads from `capacitor://localhost` on iOS and `https://localhost` on Android. The Content-Security-Policy in `index.html` applies unchanged. The Cloudflare Web Analytics beacon is injected only by the website's edge, so the native apps never load it.
- Records live in the web view's IndexedDB on the device, separate from any browser's copy. Moving between the website and an app takes an export and an import until sync exists (phase 3).
- Android backup is off (`android:allowBackup="false"`), so records are not copied to the diver's Google account. Uninstalling the app removes them. An exported file is the only copy kept elsewhere. See [Data and permissions](permissions.md).
- Exports (JSON and CSV) cannot use a browser download, which the web views do not support. The file is written to the app's cache and offered in the system share sheet, where the diver chooses where it goes (Files, Drive, mail). The last export time is recorded only when the sheet hands the file on; closing the sheet records nothing (`src/app/settings/download.ts`).
- The build sheet's Print button is not shown, because the web views ignore printing (`src/platform/print.ts`). Printing works on the website.
- The status and navigation bars use light text and icons, for the dark default theme (`SystemBars` in `capacitor.config.ts`, and `UIStatusBarStyle` in `ios/App/App/Info.plist`). The light theme planned for phase 2 must switch them at run time.
- The app asks for no permissions; the share sheet and the app's own cache need none. Android declares only `INTERNET`, which the Capacitor template includes; the app makes no network requests of its own.

## Icons and launch screens

`node scripts/derive-icons.mjs` writes the native icons and launch images from `assets/logo.png`, with the web icons:

- iOS: the 1024 px app icon, written with no alpha channel, and the launch image (the badge, small, on the app background).
- Android: the adaptive icon foreground at every density, with legacy square and round icons. The adaptive background and the launch screen take the app background as a color (`values/ic_launcher_background.xml`, `values/styles.xml`).

Never edit a derived file by hand. See [design.md](../design.md).

## Not built yet

Native notifications for reminders and timers, native sign-in, the subscription, store listings and screenshots, and dive computer download over Bluetooth are later work. See the [roadmap](../ROADMAP.md).
