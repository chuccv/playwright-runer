# Playwright Runner

Web control panel for running Playwright tests — no CLI needed.

## Features

- Run tests by **page group** (UI + UX + responsive + ui-ux grouped together)
- Each page runs on **3 devices** (desktop + tablet + mobile) simultaneously
- **Lighthouse** audit tests isolated in their own group (workers=1)
- **Visual** and **a11y** cross-page tests in a separate section
- **Rolling log** (500 lines max) — browser never lags on long runs
- **Cumulative report** — running page A does not wipe page B results (blob + merge)
- **Stop** button to cancel mid-run
- Shows which **site is being tested** (reads BASE_URL from .env)
- Auto-detects new spec files on page refresh — no restart needed

## Setup

### Requirements

- Node.js 18+
- Playwright installed in the project (`npx playwright --version`)
- Xvfb (for headless servers): `sudo apt install xvfb`

### Files

| File | Purpose |
|---|---|
| `runner.js` | Web control panel (pure Node, no deps) |
| `serve-runner.sh` | Start/restart runner (keeps it alive after SSH disconnect) |
| `serve-report.sh` | Refresh HTML report at `:9324` |

### Installation

Copy files to your Playwright project root, then:

```bash
# First time: start report server
bash serve-report.sh

# Start runner
bash serve-runner.sh
```

### Configuration

Edit `serve-runner.sh` and `serve-report.sh` to set:
- `DIR` — path to your Playwright project
- `PORT` — port for the runner (default `8090`)
- `REPORT_URL` — URL of the HTML report server (default `:9324`)

Runner reads `BASE_URL` from `.env` in the project root to display the site under test.

## Usage

Open `http://<server-ip>:8090/` in your browser:

1. Select **Workers** count for functional tests
2. Click **▶ Run** on any page group
3. Watch live log stream on the right
4. Click **Mo Report ↗** to see full HTML report after run

## Report persistence

Each page run saves a blob to `page-blobs/`. After each run, all blobs are merged into one HTML report. Running page A then page B keeps both results — no data loss.

To reset accumulated results:
```bash
rm -rf page-blobs/
```

## Ports

| Port | Service |
|---|---|
| `8090` | Playwright Runner (web UI) |
| `9324` | Playwright HTML Report |
