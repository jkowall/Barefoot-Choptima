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

The app has no account, no backend, and no server that receives records. Records stay in one browser on one device, and the app makes no network request beyond loading its own files. [Data and permissions](documentation/permissions.md) lists what is stored and which browser interfaces the app uses.
