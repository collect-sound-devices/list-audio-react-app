# AGENTS Guidelines for the current repository

## General
Before starting any task, read `../.github/.agents/AGENTS.md` if it exists and follow its instructions.
If and only if `../.github/.agents/AGENTS.md` does not exist, read `../.agents/AGENTS.md` if it exists and follow its instructions.

## Project
- Next.js 16 (App Router, Turbopack) / React 19 / TypeScript web client for the AudioDeviceRepoServer REST API; UI with MUI and Emotion, texts via i18next (`src/locales/en.json`). Node.js 24 (`.nvmrc`). Deployed on Vercel by `.github/workflows/deploy.yml`.
- Next.js has breaking changes compared to older versions: before changing Next.js-specific code, read the matching guide in `node_modules/next/dist/docs/`. `agentRules: false` in `next.config.js` stays; maintain agent rules in this file.
- BFF rule: the browser calls only this app's own route handlers under `src/app/api/`; only route handlers call the AudioDeviceRepoServer or codespace-ctrl. Do not add direct backend calls to components or services that run in the browser.
- Keep requests compatible with the AudioDeviceRepoServer REST API; do not change its contract from here. Before changing a request, check its route and DTOs in `../audio-device-repo-server` (read only).
- Secrets (e.g. `CODESPACE_CTRL_SECRET`) are server-side environment variables only. Never put secrets in `NEXT_PUBLIC_*` variables, committed `.env.*` files or logs.
- Device deletion stays disabled unless the server-side variable `ALLOW_DEVICE_DELETE=true` is set; keep this default.
- When adding or renaming environment variables, update README.md (Build and Debug, Prerequisites).
- When behavior changes, add or update Vitest tests in `tests/` and update README.md. Tests must not call the real server or codespace-ctrl; stub `fetch`.
- README.md claims only what the app delivers.
- Explain a non-obvious value in a comment next to it.

## Git
- Never commit, push, merge, rebase, tag or amend; do not stage unless asked. Finish with `git status` and `git diff`. A push to `develop` runs CI.

## Verification
- Install: npm ci
- Lint: npm run lint
- Unit tests: npm test
- Build: npm run build
- Manual check of route handlers: npm run dev, then call the route on http://localhost:3000; use non-existent device keys for DELETE.
- Report each check run with its relevant output. A claim without output is not a result.
- Do not silence lint, type or test failures (`eslint-disable`, `@ts-ignore`, `any`, skipped tests); report them.
