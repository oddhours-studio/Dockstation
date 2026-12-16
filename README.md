# Dockstation

Personal study-plan, DSA placement, and schedule workspace with AI planning support (**Ask Hagen**).

## Quick Start (macOS, Linux, Windows)

Dockstation ships with a single cross-platform launcher that supports **Docker** and **Local (no Docker)** setups and prints exact diagnostic errors (also saved to `dockstation-install.log`) if anything fails.

### macOS / Linux
```bash
./start.sh
```

### Windows
Double-click `start.bat` (or run in PowerShell / CMD):
```bat
start.bat
```

### Direct CLI Flags
- `node setup.mjs --docker` — Build and start everything via Docker Compose (`http://localhost:47832`)
- `node setup.mjs --local` — Install, migrate, build, and run locally using Node.js 20+ and PostgreSQL (no Docker required)
- `node setup.mjs --doctor` — Check OS, Node, Docker, PostgreSQL, and port availability
- `node setup.mjs --stop` — Stop the Docker Compose stack

### First Run
1. Open `http://localhost:47832` in your browser.
2. Create your owner password directly on the sign-in page (12+ characters).
3. Go to **Goals** (`/goals`) to pick a template, generate an AI plan prompt, or upload your own Study Plan / Placement Sheet `.json`.
