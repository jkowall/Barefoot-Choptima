# Security policy

## Report a problem privately

Use GitHub's private reporting: open the repository's **Security** tab and choose **Report a vulnerability**, or go straight to [the report form](https://github.com/jkowall/Barefoot-Choptima/security/advisories/new). Do not open a public issue for a security problem.

Include what you found, how to reproduce it, the app version (Settings, under About), and your browser and device. The maintainer replies in the private advisory.

## What to report this way

- A way to read, change, or delete a diver's records without their action, or to run script in the app's pages.
- A gap in the Content-Security-Policy or the other security headers (`index.html` and `public/_headers`).
- A vulnerable dependency that the app's code can reach.
- A defect that lets a step complete without its typed reading, changes a stored value, or hides a flag. These bear on diving safety, so a fix and its content version ship together before details are public.

A difference between this app's step wording and the manufacturer's current checklist is not secret: open an ordinary issue, as [CONTRIBUTING.md](CONTRIBUTING.md) describes.

## Supported versions

Fixes go into the latest release of the web app at https://choptima.barefootdive.app. The app updates its own files when it opens online, so an installed copy picks up a fix on its next online start.

## What the app holds today

Without an account, records stay in one browser on one device. The website's only request beyond loading its own files asks this site's own server whether accounts are available, and carries no record.

An account is optional. It signs in with Google or Apple, and the server keeps the identifier they give this app, no name or email address, and the account's sessions. Once a diver starts syncing a device, the server also keeps that device's runs, cells, reminders, and settings, scoped to the account. [Backend](documentation/backend.md) describes sign-in, sessions, and the sync transport. A way to read or change another account's records, or to take over a session, is the most important thing to report.

[Data and permissions](documentation/permissions.md) lists what is stored and which browser interfaces the app uses.
