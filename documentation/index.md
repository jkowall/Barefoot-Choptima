---
layout: home
title: Barefoot Choptima
titleTemplate: Documentation

hero:
  name: Barefoot Choptima
  text: A digital checklist for the O2ptima CM
  tagline: Unofficial. Built for the bench and the boat. The first release will be a web app; iOS and Android apps are planned.
  image:
    src: /logo.png
    alt: The Barefoot Choptima badge
  actions:
    - theme: brand
      text: Read the guide
      link: /guide/getting-started
    - theme: alt
      text: Web app, not live until the first release
      link: /releasing#what-deploys-and-when
    - theme: alt
      text: See the features
      link: /features

features:
  - title: Four lists, one dive day
    details: Build (Assembly in Dive Rite's manual), Quick check (Survival), Preflight, and Post Dive for Gen 1 and Gen 2 units, in Dive Rite's order and step numbers. Today shows which list comes next.
  - title: You type what you saw
    details: A step completes only once you type each reading it requires, and the app stores it exactly as typed. Nothing completes in bulk.
  - title: Timed tests on the record
    details: Each timed test shows its minimum. Ending one early takes an override, and the run's log records it.
  - title: Cells by serial number
    details: Each cell keeps its history through moves. A cell expires on its printed date or 12 months after it left its packaging, whichever is earlier. Possible linearity flags show every threshold beside them. A slow-response mark is your own observation at step 15 and has no threshold.
  - title: Status and history
    details: Status charts each cell's readings, the oxygen-to-air ratio, battery voltages, and cylinder pressure over time. History keeps the runs this device holds, with a printable build sheet. Counts, printing, and a cell's history cover only the records this device holds.
  - title: Private, offline, open source
    details: No tracking, and an account only if you want one. Records stay in your browser unless you start syncing, the app works offline once loaded, and the code is on GitHub under Apache 2.0.
---

::: info Unofficial
Barefoot Choptima is not affiliated with or endorsed by Dive Rite; the manufacturer's current checklist is authoritative. The app records what you did and what you read. It never tells you a unit is safe to dive, and it does not replace your training or the manufacturer's manual.
:::

## Where to start

Nothing is released or deployed yet. The pages here describe what the first release will include, and the web app is not live until then.

- [Getting started](guide/getting-started.md): first run, choosing your unit's generation, and keeping your records.
- [Features](features.md): what the first release will include, and what is planned.
- [Safety and limits](guide/safety-and-limits.md): what the app does not do.
- [Changelog](changelog.md) and [roadmap](roadmap.md): what changed, and what comes next.
- [Technical documents](developers.md): how the app is built, for contributors.
