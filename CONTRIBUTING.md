# Contributing

Barefoot Choptima is an unofficial checklist for life-support equipment, so changes follow safety rules that most projects do not have. Read [AGENTS.md](AGENTS.md) before you change anything: its rules bind people and AI assistants alike.

## Ways to help

- **Report a bug or request a feature** with the [issue forms](https://github.com/jkowall/Barefoot-Choptima/issues/new/choose). Issues are public, so leave out personal information.
- **Report a difference from the manufacturer's checklist** in an issue that names the list, the unit generation, the step number, and the Dive Rite document with its revision. Describe the difference in your own words; do not paste the manufacturer's text.
- **Report a security problem** privately, as [SECURITY.md](SECURITY.md) explains.
- **Improve the documentation**: every page of the [documentation site](https://jkowall.github.io/Barefoot-Choptima/) is a Markdown file in [documentation/](documentation/), with a link at the bottom to suggest a change.
- **Send a pull request** for code, tests, or documentation.

## Before you start

- Open an issue first for anything larger than a small fix, so the approach is agreed before you build it.
- Checklist wording, step values, alert wording, step notes, and added steps are the owner's decision, and each change needs the owner's proofread before release ([safety and content rules](AGENTS.md#safety-and-content-rules)). A pull request can propose such a change; only the owner can release it.

## Set up

You need Node 24 (the version is in `.node-version`) and npm.

```bash
npm install
npm run dev
```

## Make the change

- Keep it focused, without unrelated rewrites.
- Add tests in proportion to the change: Vitest files sit beside the code, Playwright tests in `tests/ui/`.
- Update the documentation the change affects, in `documentation/`.
- Add a line under `Unreleased` in [CHANGELOG.md](CHANGELOG.md) for anything a diver would notice.
- Write plain text without em dashes or en dashes.

## Check it

Run the gate that fits the change, from the [verification matrix](AGENTS.md#verification-matrix). For code:

```bash
npm run check
npm run test:ui
```

## Commits and pull requests

- Sign every commit (`git commit -S`); GitHub explains [how to set up signing](https://docs.github.com/en/authentication/managing-commit-signature-verification/signing-commits).
- The pull request template asks which checks you ran and walks through the safety rules.
- The owner reviews and merges.

## License

The project is licensed under the [Apache License 2.0](LICENSE). Under section 5 of that license, a contribution you submit is licensed under the same terms, unless you state otherwise.

## Conduct

Everyone in the project follows the [code of conduct](CODE_OF_CONDUCT.md).
