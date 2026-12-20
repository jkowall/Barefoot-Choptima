# Permissions and data boundary

## Today

Barefoot Choptima has no accounts, no server, and no stored data. The placeholder page requests no application-specific network, account, location, health, contacts, camera, microphone, or notification permission. `public/_headers` also disables camera, geolocation, microphone, and several sensor APIs by policy.

| Resource | Operation | Boundary |
| --- | --- | --- |
| Static PWA bundle | Read | Browser |
| Placeholder page | Render | Local React |

The hosted web domain may use Cloudflare Web Analytics injected at the edge. It reports page views and load timings to Cloudflare only and reads no application state.

## Planned

- **Without an account:** records (runs, cells, reminders, settings) stay on the device in IndexedDB. Nothing leaves it. Local storage can be cleared by the user or platform and is not a backup; export is the backup.
- **With an account (phase 3):** the server holds the sign-in identifier, email, and the records you sync, scoped to your user. One user cannot read another's records. You can delete the account and its data in the app.
- **Sessions:** opaque tokens stored hashed on the server, revocable per device.
- **Native permissions (phase 4):** notification permission is requested when you create your first reminder or timer, not at launch. Android may ask for exact-alarm access for timer alerts. No location, camera, or contacts access is planned for v1.
- **Purchases (phase 4):** processed by the app stores and RevenueCat on native builds.
