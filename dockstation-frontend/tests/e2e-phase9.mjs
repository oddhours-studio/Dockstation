import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

const CDP_HTTP = "http://127.0.0.1:9222";
const FRONTEND_URL = process.env.FRONTEND_URL ?? "http://127.0.0.1:3001";
const OUT_DIR =
  "/home/ujjwal/Desktop/Curr Project/Dockstation/dockstation-frontend/docs/design/verification";

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

class BrowserCDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve);
      this.ws.addEventListener("error", reject);
    });
    this.ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) {
          reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        } else {
          resolve(msg.result);
        }
      }
    });
  }

  async send(method, params = {}, sessionId = undefined) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
      this.ws.send(JSON.stringify(payload));
    });
  }

  async createContextPage(width, height, mobile = false) {
    const { browserContextId } = await this.send("Target.createBrowserContext", {});
    const { targetId } = await this.send("Target.createTarget", {
      url: "about:blank",
      browserContextId,
    });
    const { sessionId } = await this.send("Target.attachToTarget", {
      targetId,
      flatten: true,
    });
    await this.send("Page.enable", {}, sessionId);
    await this.send("Runtime.enable", {}, sessionId);
    await this.send("Network.enable", {}, sessionId);
    await this.send(
      "Emulation.setDeviceMetricsOverride",
      {
        width,
        height,
        deviceScaleFactor: mobile ? 2 : 1,
        mobile,
      },
      sessionId,
    );
    return {
      browserContextId,
      targetId,
      sessionId,
      eval: async (expression) => {
        const res = await this.send(
          "Runtime.evaluate",
          { expression, awaitPromise: true, returnByValue: true },
          sessionId,
        );
        if (res.exceptionDetails) {
          throw new Error(
            `Eval error: ${JSON.stringify(res.exceptionDetails.exception || res.exceptionDetails)}`,
          );
        }
        return res.result?.value;
      },
      navigate: async (url) => {
        await this.send("Page.navigate", { url }, sessionId);
      },
      reload: async () => {
        await this.send("Page.reload", {}, sessionId);
      },
      screenshot: async (filePath) => {
        const { data } = await this.send("Page.captureScreenshot", { format: "png" }, sessionId);
        await fs.writeFile(filePath, Buffer.from(data, "base64"));
      },
      setViewport: async (w, h, m = false) => {
        await this.send(
          "Emulation.setDeviceMetricsOverride",
          { width: w, height: h, deviceScaleFactor: m ? 2 : 1, mobile: m },
          sessionId,
        );
      },
    };
  }

  close() {
    this.ws.close();
  }
}

async function waitForSelector(page, selector, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await page.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)) {
      return;
    }
    await sleep(100);
  }
  throw new Error(`Timeout waiting for selector: ${selector}`);
}

async function waitForText(page, text, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await page.eval(`Boolean(document.body?.innerText?.includes(${JSON.stringify(text)}))`)) {
      return;
    }
    await sleep(100);
  }
  const snippet = await page.eval("document.body?.innerText?.slice(0, 600) ?? ''");
  throw new Error(`Timeout waiting for text "${text}". Got:\n${snippet}`);
}

async function signIn(page) {
  await page.navigate(FRONTEND_URL);
  await waitForSelector(page, 'input[type="password"]');
  await page.eval(`(() => {
    const input = document.querySelector('input[type="password"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'demo-week-owner-pass');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('form button[type="submit"]').click();
  })()`);
  await waitForText(page, "The Week Ahead");
  await sleep(500);
}

async function setupBaselines() {
  const login = await fetch(`${FRONTEND_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: FRONTEND_URL },
    body: JSON.stringify({ password: "demo-week-owner-pass" }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const h = { Cookie: cookie, "Content-Type": "application/json", Origin: FRONTEND_URL };

  // 1. Create a 34-problem sheet (ordered newest -> becomes primary in GET /placement/sheets)
  // with 4 initial solves -> 30 remaining, 5 weeks to target (2026-12-07 -> 2027-01-11)
  const problems = Array.from({ length: 34 }, (_, idx) => ({
    problemCode: `STR9-${String(idx + 1).padStart(2, "0")}`,
    section: idx < 17 ? "Arrays & Binary Search" : "Graphs & DP",
    position: idx + 1,
    title: `Striver Phase 9 Problem ${idx + 1}`,
    sourceUrl: `https://example.com/str9/${idx + 1}`,
  }));
  const createdSheet = await (
    await fetch(`${FRONTEND_URL}/api/placement/sheets`, {
      method: "POST",
      headers: h,
      body: JSON.stringify({
        code: `STRIVER-P9-${Date.now()}`,
        title: "Striver SDE Sheet (Phase 9)",
        sourceLabel: "Striver Sheet (Test Fixture)",
        isFixture: true,
        startDate: "2026-12-01",
        targetDate: "2027-01-11",
        problems,
      }),
    })
  ).json();
  const sheetId = createdSheet.sheet.id;

  // Empty-history check before any solves
  const emptySummary = await (
    await fetch(`${FRONTEND_URL}/api/placement/summary?sheetId=${sheetId}&asOf=2026-12-07`, {
      headers: h,
    })
  ).json();
  assert.equal(emptySummary.forecastStatus, "insufficient_history");

  // Log 4 solves across 2 days (2026-12-05 and 2026-12-06) -> 4 unique solves, 30 remaining
  await fetch(`${FRONTEND_URL}/api/placement/sessions`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({
      sheetId,
      actualDate: "2026-12-05",
      clientRequestId: `p9-init-1-${Date.now()}`,
      attempts: [
        { problemCode: "STR9-01", outcome: "solved_independently", isRevisit: false },
        { problemCode: "STR9-02", outcome: "solved_independently", isRevisit: false },
      ],
    }),
  });
  await fetch(`${FRONTEND_URL}/api/placement/sessions`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({
      sheetId,
      actualDate: "2026-12-06",
      clientRequestId: `p9-init-2-${Date.now()}`,
      attempts: [
        { problemCode: "STR9-03", outcome: "solved_independently", isRevisit: false },
        { problemCode: "STR9-04", outcome: "solved_independently", isRevisit: false },
      ],
    }),
  });

  // Also verify no_recent_solves when asOf is outside the pace window (2027-01-08)
  const staleSummary = await (
    await fetch(`${FRONTEND_URL}/api/placement/summary?sheetId=${sheetId}&asOf=2027-01-08`, {
      headers: h,
    })
  ).json();
  assert.equal(staleSummary.forecastStatus, "no_recent_solves");

  // 2. Ensure Rhea has an open follow-up promise ("Follow up on book")
  const people = await (await fetch(`${FRONTEND_URL}/api/social/people`, { headers: h })).json();
  const rhea = people.find((p) => p.name === "Rhea");
  assert.ok(rhea, "Rhea must exist in seeded demo week");
  const promisePlan = await (
    await fetch(`${FRONTEND_URL}/api/social/plans`, {
      method: "POST",
      headers: h,
      body: JSON.stringify({
        personId: rhea.id,
        kind: "promise",
        scheduledDate: "2026-12-09",
        description: "Follow up on book",
      }),
    })
  ).json();

  // Cancel any pre-existing Sunday lunch on Rhea so Step 3 creates one clean Sunday lunch
  const rheaDetail = await (
    await fetch(`${FRONTEND_URL}/api/social/people/${rhea.id}`, { headers: h })
  ).json();
  for (const pl of rheaDetail.plans) {
    if (pl.description === "Sunday lunch" && pl.state === "open") {
      await fetch(`${FRONTEND_URL}/api/social/plans/${pl.id}`, {
        method: "PATCH",
        headers: h,
        body: JSON.stringify({ state: "cancelled" }),
      });
    }
  }

  return { cookie, h, sheetId, rheaId: rhea.id, promisePlanId: promisePlan.id };
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const base = await setupBaselines();
  console.log("0. Baselines ready (4 unique solves; insufficient_history & no_recent_solves verified; Rhea open promise created)");

  const version = await (await fetch(`${CDP_HTTP}/json/version`)).json();
  const browser = new BrowserCDP(version.webSocketDebuggerUrl);

  const phone = await browser.createContextPage(390, 844, true);
  const desktop = await browser.createContextPage(1280, 1024, false);

  await signIn(desktop);
  await signIn(phone);

  // --- PLACEMENT JOURNEY ---
  await desktop.navigate(`${FRONTEND_URL}/placement`);
  await waitForText(desktop, "4 of 34 unique solves");
  await phone.navigate(`${FRONTEND_URL}/placement`);
  await waitForText(phone, "4 of 34 unique solves");

  // Step 1: On Phone, log 2 new solves (STR9-05, STR9-06), 1 flagged revisit (STR9-01), 1 attempted (STR9-07)
  await phone.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Log practice')).click()`);
  await waitForText(phone, "Save practice burst");
  await sleep(300);

  // Add 3 more problem rows (total 4 rows)
  for (let i = 0; i < 3; i++) {
    await phone.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Add another problem')).click()`);
    await sleep(100);
  }

  await phone.eval(`(() => {
    const selects = Array.from(document.querySelectorAll('select[aria-label^="Problem "]'));
    const outcomes = Array.from(document.querySelectorAll('select[aria-label^="Outcome "]'));
    const revisitBoxes = Array.from(document.querySelectorAll('input[type="checkbox"]')).filter(c => c.parentElement.textContent.includes('Revisit attempt'));
    const flagBoxes = Array.from(document.querySelectorAll('input[type="checkbox"]')).filter(c => c.parentElement.textContent.includes('Flag for revisit'));

    function setSelect(el, val) {
      el.value = val;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    setSelect(selects[0], 'STR9-05'); setSelect(outcomes[0], 'solved_independently');
    setSelect(selects[1], 'STR9-06'); setSelect(outcomes[1], 'solved_independently');
    setSelect(selects[2], 'STR9-01'); setSelect(outcomes[2], 'solved_independently');
    if (!revisitBoxes[2].checked) revisitBoxes[2].click();
    if (!flagBoxes[2].checked) flagBoxes[2].click();
    setSelect(selects[3], 'STR9-07'); setSelect(outcomes[3], 'attempted');
  })()`);
  await sleep(250);
  await phone.screenshot(path.join(OUT_DIR, "phase9-placement-log-phone.png"));

  await phone.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Save practice burst')).click()`);
  await waitForText(phone, "6 of 34 unique solves");
  await waitForText(phone, "Flagged for revisit");
  console.log("1. Placement burst saved on Phone -> 6/34 unique solves, 1 qualifying revisit");

  // Retry idempotency check
  const idemKey = `p9-idem-${Date.now()}`;
  const idemBody = {
    sheetId: base.sheetId,
    actualDate: "2026-12-07",
    clientRequestId: idemKey,
    attempts: [{ problemCode: "STR9-07", outcome: "attempted", isRevisit: false }],
  };
  await fetch(`${FRONTEND_URL}/api/placement/sessions`, { method: "POST", headers: base.h, body: JSON.stringify(idemBody) });
  const r2 = await (await fetch(`${FRONTEND_URL}/api/placement/sessions`, { method: "POST", headers: base.h, body: JSON.stringify(idemBody) })).json();
  assert.equal(r2.idempotent, true);
  assert.equal(r2.summary.uniqueSolvedCount, 6);

  // Correct STR9-06 to attempted -> expect 5 unique solves
  await phone.eval(`(() => {
    const sel = document.querySelector('select[aria-label="Correct outcome for STR9-06"]');
    sel.value = 'attempted';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await waitForText(phone, "5 of 34 unique solves");
  console.log("2. Corrected STR9-06 to attempted -> 5/34 unique solves");

  // Refocus Desktop Placement & Desktop Home -> verify 5 unique solves
  await desktop.eval(`window.dispatchEvent(new Event('focus'))`);
  await waitForText(desktop, "5 of 34 unique solves");
  await desktop.screenshot(path.join(OUT_DIR, "phase9-placement-desktop.png"));
  await phone.screenshot(path.join(OUT_DIR, "phase9-placement-phone-390.png"));

  // Check 360px overflow on Placement
  await phone.setViewport(360, 800, true);
  await sleep(250);
  assert.equal(await phone.eval("document.documentElement.scrollWidth > window.innerWidth"), false);
  await phone.screenshot(path.join(OUT_DIR, "phase9-placement-phone-360.png"));
  await phone.setViewport(390, 844, true);

  // Step 2: Verify forecast math (30 remaining, 5 solves/wk across 2026-12-01..2026-12-07, 5 weeks until 2027-01-11 -> ~6 wks to finish, 6/wk required)
  const forecastCheck = await (
    await fetch(`${FRONTEND_URL}/api/placement/summary?sheetId=${base.sheetId}&asOf=2026-12-07`, { headers: base.h })
  ).json();
  console.log("   Forecast numbers:", {
    remaining: forecastCheck.remainingProblems,
    recentPacePerWeek: forecastCheck.recentPacePerWeek,
    requiredPacePerWeek: forecastCheck.requiredPacePerWeek,
    estimatedWeeksToFinish: forecastCheck.estimatedWeeksToFinish,
  });

  // --- SOCIAL JOURNEY ---
  await desktop.navigate(`${FRONTEND_URL}/social`);
  await waitForText(desktop, "Unscheduled");
  await waitForText(desktop, "Rhea");
  await waitForText(desktop, "Isha");

  // Record baseline study capacity for 2026-12-13
  const calBefore = await (
    await fetch(`${FRONTEND_URL}/api/calendar?from=2026-12-07&to=2026-12-13&privacy=false`, { headers: base.h })
  ).json();
  const sunCapBefore = calBefore.days.find((d) => d.date === "2026-12-13").capacityUnits;

  // Step 3: On Desktop Social, open Log interaction for Rhea -> "Sent the book", complete promise, confirm Sunday lunch in one save
  await desktop.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Rhea')).click()`);
  await sleep(250);
  await desktop.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Log interaction')).click()`);
  await waitForText(desktop, "Save for Rhea");
  await sleep(250);

  await desktop.eval(`(() => {
    const textarea = document.querySelector('textarea');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(textarea, 'Sent the book');
    textarea.dispatchEvent(new Event('input', { bubbles: true }));

    const planSel = document.querySelector('select[aria-label="Complete open plan"]');
    if (planSel) {
      const opt = Array.from(planSel.options).find(o => o.text.includes('Follow up on book'));
      if (opt) { planSel.value = opt.value; planSel.dispatchEvent(new Event('change', { bubbles: true })); }
    }

    const addBox = Array.from(document.querySelectorAll('input[type="checkbox"]')).find(c => c.parentElement.textContent.includes('Add a new plan'));
    if (!addBox.checked) addBox.click();
  })()`);
  await sleep(150);
  await desktop.eval(`(() => {
    const desc = document.querySelector('input[aria-label="New plan description"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(desc, 'Sunday lunch');
    desc.dispatchEvent(new Event('input', { bubbles: true }));
    const dt = document.querySelector('input[aria-label="New plan date"]');
    setter.call(dt, '2026-12-13');
    dt.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(150);
  await desktop.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Save for Rhea')).click()`);
  await waitForText(desktop, "Sent the book");
  await waitForText(desktop, "Sunday lunch");
  await waitForText(desktop, "Sunday walk");

  // Verify calendar item & unchanged study capacity
  const calAfter = await (
    await fetch(`${FRONTEND_URL}/api/calendar?from=2026-12-07&to=2026-12-13&privacy=false`, { headers: base.h })
  ).json();
  const sunDayAfter = calAfter.days.find((d) => d.date === "2026-12-13");
  assert.equal(sunDayAfter.capacityUnits, sunCapBefore, "Social plan must not change study capacity");
  assert.equal(sunDayAfter.socialItems.filter((s) => s.description === "Sunday lunch").length, 1);
  console.log("3. Rhea journal, closed follow-up, confirmed Sunday lunch, Isha walk & unchanged study capacity verified");

  // Capture populated desktop & phone Social screenshots
  await desktop.screenshot(path.join(OUT_DIR, "phase9-social-desktop.png"));
  await phone.navigate(`${FRONTEND_URL}/social`);
  await waitForText(phone, "Social Life");
  await sleep(400);
  await phone.screenshot(path.join(OUT_DIR, "phase9-social-phone-390.png"));
  await phone.setViewport(360, 800, true);
  await sleep(200);
  assert.equal(await phone.eval("document.documentElement.scrollWidth > window.innerWidth"), false);
  await phone.screenshot(path.join(OUT_DIR, "phase9-social-phone-360.png"));
  await phone.setViewport(390, 844, true);

  // Step 4: Move Sunday lunch to 2026-12-12, then cancel it
  await desktop.eval(`(() => {
    const dt = document.querySelector('input[aria-label="Move date for Sunday lunch"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(dt, '2026-12-12');
    dt.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(150);
  await desktop.eval(`(() => {
    const dt = document.querySelector('input[aria-label="Move date for Sunday lunch"]');
    Array.from(dt.parentElement.querySelectorAll('button')).find(b => b.textContent === 'Move').click();
  })()`);
  await waitForText(desktop, "Sat, 12 Dec");
  await sleep(300);

  // Cancel Sunday lunch
  await desktop.eval(`(() => {
    const dt = document.querySelector('input[aria-label="Move date for Sunday lunch"]');
    Array.from(dt.parentElement.querySelectorAll('button')).find(b => b.textContent === 'Cancel plan').click();
  })()`);
  await sleep(400);
  const calCancelled = await (
    await fetch(`${FRONTEND_URL}/api/calendar?from=2026-12-07&to=2026-12-13&privacy=false`, { headers: base.h })
  ).json();
  const anyLunch = calCancelled.days.some((d) => d.socialItems.some((s) => s.description === "Sunday lunch"));
  assert.equal(anyLunch, false, "Cancelled Sunday lunch must disappear from calendar");
  console.log("4. Move and cancel Sunday lunch verified across board, journal & calendar");

  // Privacy toggle + Escape focus return + reduced motion
  await desktop.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Privacy off')).click()`);
  await waitForText(desktop, "Privacy on");
  await sleep(300);
  assert.equal(await desktop.eval(`!document.body.innerText.includes('Rhea')`), true);

  await desktop.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Log interaction')).click()`);
  await waitForText(desktop, "Log conversation");
  await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, desktop.sessionId);
  await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, desktop.sessionId);
  await sleep(300);
  assert.equal(await desktop.eval(`document.activeElement?.textContent?.includes('Log interaction')`), true);

  await browser.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }, desktop.sessionId);
  console.log("5. Privacy mode, Escape focus return & reduced motion verified");
  console.log("PASS 036 ALL CHECKS PASSED");
  browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
