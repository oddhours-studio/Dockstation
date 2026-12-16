# Dockstation frontend

The Next.js browser app for Dockstation. Use it to review your week, log CE and DSA progress, manage social plans, and review Hagen’s proposed calendar changes.

Start with the [Dockstation setup guide](https://github.com/ujjwalPrakash-spike/utils-backend#quick-start) to run the backend, provision an owner, and load the sample plan. This frontend uses that backend for sign-in and planner data.

## Run locally

Use Node.js 24 and npm.

```bash
npm ci
cp .env.example .env.local
npm run dev -- --hostname 127.0.0.1 --port 3001
```

Open [http://127.0.0.1:3001](http://127.0.0.1:3001) and sign in with the password created by the backend’s `npm run owner:provision` command. The frontend proxies `/api/*` to `DOCKSTATION_API_URL`, which defaults to `http://127.0.0.1:3000`. Update `.env.local` if your backend is on another port.

## Checks

```bash
npm run build
```

With both services running on the ports above, run the proxy smoke tests.

```bash
node --test tests/proxy.test.mjs
```
