# list-audio-react-app (Audio Device Repository Client)

*Audio Device Repository Client* is a Next.js / React / TypeScript web client, providing a simple,
responsive UI for the *Device Repository Server*.<br>
Launch it [list-audio-react-app.vercel.app](https://list-audio-react-app.vercel.app).<br>
It is the primary client of the *Device Repository Server*,
see [audio-device-repo-server](https://github.com/collect-sound-devices/audio-device-repo-server/).<br>

![primaryWebClient screenshot](202509011555ReactRepoApp.jpg)

---
## Architecture

```mermaid
flowchart TD

classDef stressedBox fill:#f0f0f0,fill-opacity:0.2,stroke-width:4px;

browser["Browser / User Input"]

subgraph clientApp["list-audio-react-app: Next.js, deployed on Vercel"]
    reactUi["React UI
    (App Router pages & components)"]
    apiRoutes["API Route Handlers
    (Vercel Server Functions
    handling API requests)"]
end
class clientApp stressedBox

repoServer["Device Repository Server
(REST API)"]

mongoDb[("MongoDB")]

browser -->|renders / interacts| reactUi
reactUi -->|fetch| apiRoutes
apiRoutes -->|GET/POST/PUT/DELETE| repoServer
repoServer -->|reads / persists| mongoDb
```

## Functions

- Browsing: shows the current list of collected audio devices and
  expands a row to display device type, PnP ID, input/output volume etc.
- Filtering and sorting: searches by query string and sorts by device name,
  host name, operating system, or last update.
- Maintenance: refreshes a single device from the backend and
  deletes a device after confirmation (disabled unless `ALLOW_DEVICE_DELETE=true`).
- Runtime information: shows frontend version and backend version/runtime on
  the `About` page.
- Backend on demand: when the GitHub Codespaces-hosted backend is not reachable, starts it via codespace-ctrl,
  waits for a running shutdown to finish first, and shows the current step and the elapsed time.
  Errors are shown with a Retry button; the search stays usable while waiting and after errors.

---
## Technologies Used

- React 19 / TypeScript.
- Next.js 16 with Route Handlers, deployed as Vercel Server Functions to handle API requests.
- MUI (Material UI) v9, incl. `@mui/material-nextjs` for the App Router cache provider.
- i18next / react-i18next for localization.
- ESLint (`eslint-config-next`) for linting.
- Vitest for unit tests of route handlers and services.
- Vercel for hosting, with GitHub Actions for CI/CD.
- Qodana for static analysis.

---
## Used design patterns

- Backend-for-Frontend: `app/api/**/route.ts` proxy the browser to the *Device Repository Server*.
- Adapter/Mapper: `types/AudioDevice.ts` `AudioDevice.fromApiData()` maps the REST DTO to the client model.
- Service Layer: `services/AudioDeviceFetchService.ts` loads the devices; `services/CodespaceWaker.ts` polls the
  Codespace state and starts the Codespace on demand.
- Provider: `app/Providers.tsx` and `contexts/ThemeContext.tsx` supply theme, i18n and MUI context to the app.

---
## Web Hosting (Primary Use Case)

### Client
- The *Audio Device Repository Client* is deployed on Vercel at https://list-audio-react-app.vercel.app.
- GitHub Actions uses `.github/workflows/vercel-init.yml` for one-time Vercel project setup and `.github/workflows/deploy.yml` for regular production deployments.

### Server
- The *Device Repository Server* is hosted on GitHub Codespaces.<br>
  It starts automatically (on-demand).

---
## Build and Debug

### Prerequisites

- Node.js (LTS) and npm.
- Backend target configuration (`.env.development` / `.env.production`):
  - By default the client targets the GitHub Codespaces-hosted server via `NEXT_PUBLIC_API_GITHUB_URL`.
    Point it to a locally hosted server instead, e.g. via PowerShell `$env:NEXT_PUBLIC_API_GITHUB_URL = "http://localhost:5027/api"`
    or via cmd.exe `setx NEXT_PUBLIC_API_GITHUB_URL "http://localhost:5027/api"`.
  - To target Azure instead, set `NEXT_PUBLIC_API_HOSTED_ON=AZURE` and `NEXT_PUBLIC_API_AZURE_URL`.
  - To let the app start the GitHub Codespace on demand via [codespace-ctrl](https://github.com/collect-sound-devices/codespace-ctrl),
    set its shared secret as the server-side environment variable `CODESPACE_CTRL_SECRET`.
  - Device deletion is disabled by default. To enable it, set `ALLOW_DEVICE_DELETE=true` as a server-side environment variable,
    e.g. via PowerShell `$env:ALLOW_DEVICE_DELETE = "true"`.

### Run the client (development mode)

```bash
npm install
npm run dev
```

Open a browser at http://localhost:3000.

### Build and run the client (production mode)

```bash
npm install
npm run build
npm start
```

Open a browser at http://localhost:3000.

### Lint and test

```bash
npm run lint
npm test
```

Tests are in `tests/`. They stub `fetch` and do not call the server or codespace-ctrl.
CI (`.github/workflows/ci.yml`) runs `npm ci`, lint, tests and build on pull requests and on pushes to `develop`;
`deploy.yml` runs the same checks before deploying.

### Debug with WebStorm

Run configurations are stored in `.idea/runConfigurations` and appear in WebStorm's run/debug selector:

- `Client Debug JavaScript`: attaches browser debugging to http://localhost:3000. Start the app first.
- `Developer Debug Next.js Server-side`: runs `npm run dev` with server-side debugging.
- `Production Debug Node.js Server-side`: runs `next start` with `NODE_ENV=production`. Run `npm run build` first.

Set `CODESPACE_CTRL_SECRET` in the latter two run configurations when backend auto-start is needed.
Do it locally in WebStorm or your environment; do not commit secret values.

### (Optional) Compile and start the server locally

- Check out the backend repo [audio-device-repo-server](https://github.com/collect-sound-devices/audio-device-repo-server/) and install .NET toolchain.
- Start the ASP.NET Core Web API Server:

```powershell
cd DeviceRepoAspNetCore
dotnet run --launch-profile http
```
---
## Governance (Qodana)
Local Qodana analysis is configured in `qodana.yaml` to use the `jetbrains/qodana-js:2025.3` linter together with
the custom inspection profile at `.qodana/profiles/inspection-profile01.xml`.
It explicitly checks `CyclomaticComplexityJS` and excludes non-source files such as `README.md`.

## Vercel deployment

- Run `.github/workflows/vercel-init.yml` once for a new Vercel project or when rotating secrets.
- Regular automatic deployments to Vercel use `.github/workflows/deploy.yml`.
- The scripts above use the following GitHub Actions secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `CODESPACE_CTRL_SECRET`, `AUDIO_API_GITHUB_URL`, `AUDIO_API_AZURE_URL`.

## Changelog
- 2026.11 Device deletion disabled by default, CI checks and unit tests added
- 2026.07 React / Node.js updated to latest versions, vulnerable dependency overrides fixed
- 2026.06 Latest Node.js, project cleaned up
- 2026.01 Device removal added 
- 2025.12 Fetching code moved to the Next.js Server Components (RCS)
- 2025.12 Migrated from a Vite-based SPA to Next.js App Router.

## License

This project is licensed under the terms of the [MIT License](LICENSE).

## Contact

Eduard Danziger

Email: [edanziger@gmx.de](mailto:edanziger@gmx.de)
