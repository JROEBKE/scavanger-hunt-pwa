# Schnitzeljagd PWA

**Status: specification and agent handoff only. The application has not yet been implemented.**

A privacy-first, static, open-source QR scavenger hunt PWA for invited participants. User-facing content will be German; technical documentation and source code will be English.

See [requirements](docs/REQUIREMENTS.md), [implementation plan](docs/IMPLEMENTATION_PLAN.md), and [agent instructions](AGENTS.md).

## Start development

Open this folder in VS Code, open GitHub Copilot Chat in Agent mode, and paste the first-task prompt from `FIRST_AGENT_PROMPT.md`. Review the diff and tests before accepting the next phase.

## Planned architecture

Static HTML/CSS/JavaScript, service worker, IndexedDB for local participant progress, browser Web Crypto API, static `race.config.json`, no backend, no analytics, no participant data upload. MIT is the intended project license; verify licenses of any future third-party packages.

## Deployment

GitHub Pages or equivalent HTTPS static hosting. Publication of a new race is manual: download the updated config from admin UI, replace `race.config.json` in the repository, deploy, and distribute matching printed QR codes.

## License

MIT, see `LICENSE`. Update copyright holder before public release.
