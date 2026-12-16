import assert from "node:assert/strict";
import test from "node:test";

const FRONTEND_URL = process.env.FRONTEND_URL ?? "http://127.0.0.1:3001";

test("same-origin proxy rejects cross-origin POST with 403 and no-store", async () => {
  const res = await fetch(`${FRONTEND_URL}/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://evil.example",
    },
    body: JSON.stringify({ password: "pass028-test-password" }),
  });

  assert.equal(res.status, 403);
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("unauthenticated GET /api/auth/me returns 401 with no-store", async () => {
  const res = await fetch(`${FRONTEND_URL}/api/auth/me`, {
    headers: { Accept: "application/json" },
  });

  assert.equal(res.status, 401);
  assert.equal(res.headers.get("cache-control"), "no-store");
});
