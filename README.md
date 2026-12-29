# Dockstation

Personal study-plan, DSA placement, and schedule workspace with AI planning support (**Ask Hagen**).

## Quick Start (macOS, Linux, Windows)

Dockstation ships with a single cross-platform launcher that supports **Docker** and **Local (no Docker)** setups and prints exact diagnostic errors (also saved to `dockstation-install.log`) if anything fails.

### Prerequisites

- [Node.js](https://nodejs.org/) 22 LTS recommended.
- [Docker](https://docs.docker.com/get-docker/) with Docker Compose v2, running before you start (recommended). For a local installation without Docker, you will need PostgreSQL instead.
- [Git](https://git-scm.com/) if you prefer cloning instead of downloading the ZIP.

### macOS / Linux — three commands

```bash
git clone https://github.com/oddhours-studio/Dockstation.git
cd Dockstation
bash start.sh
```

### Windows — no terminal required

1. Download the repository using **Code → Download ZIP** on [GitHub](https://github.com/oddhours-studio/Dockstation) and extract it.
2. Start Docker Desktop and double-click `start.bat` in the extracted folder.
3. Follow the interactive installer and open [http://localhost:47832](http://localhost:47832).

### During installation

Choose Docker (recommended) or Local, then enter your own Gemini API key when prompted on a new installation. The Docker installer creates the environment files, builds the application and starts the database and services automatically.

**Ask Hagen (optional):** Get your own Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey). You can skip this step and still use Dockstation without AI. Each installation uses its owner's own key and Google project; no shared API key is supplied.

The key is stored in local environment files and is not included in the repository. Never commit or share your `.env` files. If you skipped the key, open the root `.env` file and set:

```env
GEMINI_API_KEY=your_own_api_key
```

For Docker, apply the change from the repository directory:

```bash
docker compose up -d backend
```

For a local installation, set the key in `utils/.env` and restart the backend.

### Direct CLI Flags
- These flags bypass the interactive installation-mode selection and Gemini key prompt; configure your own key in the environment files as described above.
- `node setup.mjs --docker` — Build and start everything via Docker Compose (`http://localhost:47832`)
- `node setup.mjs --local` — Install, migrate, build, and run locally using Node.js 20+ and PostgreSQL (no Docker required)
- `node setup.mjs --doctor` — Check OS, Node, Docker, PostgreSQL, and port availability
- `node setup.mjs --stop` — Stop the Docker Compose stack

### First Run
1. Open `http://localhost:47832` in your browser.
2. Create your owner password directly on the sign-in page (12+ characters).
3. Go to **Goals** (`/goals`) to pick a template, generate an AI plan prompt, or upload your own Study Plan / Placement Sheet `.json`.

### Export a Hagen chat for debugging

Open **Ask Hagen**, select a conversation (or reopen one from **History**), and click **Export** beside History. This downloads a JSON snapshot of that conversation, including messages, recorded tool arguments/results, failures, forecasts, proposals, and receipts. Exports are local and do not change your plan.

Known credential patterns are redacted, but conversations and tool results may contain personal information. Review the file before sharing.
