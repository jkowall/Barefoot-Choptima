# Native shells

The iOS and Android apps are Capacitor 9 shells around the same web build that the website serves. Their native plugins are Filesystem and Share, used to save exports, and RevenueCat Purchases, for the subscription. They add no other native features yet: no notifications, sign-in, or Bluetooth. Nothing native has been signed, uploaded, or submitted to a store; the repository holds the signing configuration, and the signing material stays on the owner's machine.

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
- The status bar uses dark text in both themes, because the pale stage tops every screen. Android's navigation bar sits under the panel, so it follows the theme. `src/platform/systemBars.ts` sets both when the theme is applied. On a wide iPad in the dark theme the right end of the status bar sits over the dark panel; this is not yet checked on a device.
- The app asks for no permissions; the share sheet and the app's own cache need none. Android declares `INTERNET`, which the Capacitor template includes, and the Play Billing (`com.android.vending.BILLING`) and `ACCESS_NETWORK_STATE` permissions that RevenueCat's library adds; neither prompts the diver. The only network requests are the subscription's, made by RevenueCat's native SDK to the store and to RevenueCat, so the Content-Security-Policy needs no allowance for them.
- Starting a new build needs the subscription (below). Nothing else differs.

## Subscription

The apps sell one annual auto-renewing subscription, Barefoot Choptima Pro, through RevenueCat (project "Barefoot Choptima", entitlement `pro`). The code is `src/platform/subscription.ts` (the store calls), `src/app/subscription/state.ts` (the app's last answer), and `src/app/subscription/Paywall.tsx` (the paywall and the Settings group).

- **What it gates:** only starting a new Assembly or Survival build. The paywall opens from Today when one is about to start without an active entitlement, and starts the build once the store reports it active. Preflight, the after-dive and end-of-day lists, a run already in progress, History, Cells, Maintenance, Status, and export stay open. The website never gates and never loads RevenueCat: the plugin's module is imported only once the app knows it runs on iOS or Android, and the store is asked again before each build, so an entitlement that lapsed while the app stayed open is seen.
- **Price:** read from the store (`priceString` of the current offering's annual package), never written in the app. Subscribe stays off until the store returns it.
- **Offline:** RevenueCat answers from its cached customer information, so an active subscription keeps working without a connection once it has been checked. Subscribing and restoring need a connection.
- **Settings:** a Subscription group, in the apps only, shows whether Pro is active and when it renews, with Subscribe, Restore purchases, and Manage subscription (the store's own page, where cancelling and refunds happen).
- **Privacy:** `automaticDeviceIdentifierCollectionEnabled` is off, and RevenueCat keeps only its own anonymous app user ID. No record is sent.

Expected store setup (owner's console work, not in the repository):

| Store | Product | Notes |
| --- | --- | --- |
| App Store | Auto-renewable subscription `barefoot_choptima_pro_annual`, annual | In a subscription group for the app |
| Google Play | Subscription `barefoot_choptima_pro`, base plan `annual` | Auto-renewing, yearly |
| RevenueCat | Both products attached to entitlement `pro`, in the current offering's Annual package | Needs the App Store In-App Purchase key and a Play service account |

The app finds the package marked Annual in the current offering, then falls back to these product identifiers.

The RevenueCat public SDK keys go in `.env.local` (git-ignored; copy `.env.example`) before `npm run native:sync`:

```bash
VITE_REVENUECAT_IOS_API_KEY=appl_...
VITE_REVENUECAT_ANDROID_API_KEY=goog_...
```

Without a key, the apps say the subscription cannot be reached and no build can start. For a local debug build that should not contact the store, set `VITE_DEBUG_SUBSCRIPTION_BYPASS=true`; nothing is gated and the Settings group is hidden. Such a web build carries a `debug-subscription-bypass.txt` marker, and the Android release build and the Xcode Release configuration (which an archive uses) stop with an error while it is in the copied assets. Run `npm run native:sync` again without the variable before any release build.

## Signed builds

Signing material never enters the repository. Release builds are made on the owner's machine.

- **iOS:** the Xcode project uses automatic signing with team `MG3P8Y5CMV` (the Barefoot Apple Developer team, shared with Barefoot Blender). Archive in Xcode (Product > Archive) with a real device or "Any iOS Device" as the destination, then upload from the Organizer. Xcode creates the provisioning profile for `com.trimixblender.barefootchoptima`.
- **Android:** `android/app/build.gradle` signs the release build when `android/keystore.properties` exists. It names the upload keystore and its passwords:

  ```properties
  storeFile=upload-keystore.jks
  storePassword=...
  keyAlias=upload
  keyPassword=...
  ```

  `storeFile` is relative to `android/`. Both files are git-ignored. Without them, `./gradlew bundleRelease` builds an unsigned bundle and says so. Back up the keystore and its passwords: losing the upload key blocks updates until Google resets it.

  ```bash
  cd android && ./gradlew bundleRelease   # app/build/outputs/bundle/release/app-release.aab
  ```

Store builds start in phase 5: TestFlight and Play internal testing first, after version and build numbers move with the app version.

## Icons and launch screens

`node scripts/derive-icons.mjs` writes the native icons and launch images from `assets/logo.png`, with the web icons:

- iOS: the 1024 px app icon, written with no alpha channel, and the launch image (the badge, small, on the app background).
- Android: the adaptive icon foreground at every density, with legacy square and round icons. The adaptive background and the launch screen take the app background as a color (`values/ic_launcher_background.xml`, `values/styles.xml`).

Never edit a derived file by hand. See [design.md](../design.md).

## Not built yet

Native notifications for reminders and timers, native sign-in, store listings and screenshots, and dive computer download over Bluetooth are later work. See the [roadmap](../ROADMAP.md).
