#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${ROOT_DIR}"

echo "==> 1/5 Backend build & tests"
(cd utils && npm run build && npm test)

echo "==> 2/5 Frontend lint & build"
(cd dockstation-frontend && npm run lint && npm run build)

echo "==> 3/5 Rebuild & start Docker stack"
docker compose -f docker-compose.yml up -d --build

echo "==> 4/5 Verify live services & Hagen"
for i in $(seq 1 30); do
  if curl -fsS --max-time 2 http://127.0.0.1:47832/ >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

STATUS_CODE="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:47832/)"
echo "Frontend HTTP status: ${STATUS_CODE}"
test "${STATUS_CODE}" = "200"

docker exec dockstation-backend sh -c 'test -n "$GEMINI_API_KEY" && echo "Hagen ready: GEMINI_API_KEY=set NODE_ENV=$NODE_ENV"'

echo "==> 5/5 Commit & push to GitHub"
if [[ -n "$(git status --porcelain)" ]]; then
  MSG="${1:-chore: deploy Dockstation updates}"
  git add -A
  git commit -m "${MSG}"
fi
git push origin main

echo "Done! Dockstation is live at http://127.0.0.1:47832"
