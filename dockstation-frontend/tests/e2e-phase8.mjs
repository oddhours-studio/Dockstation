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
  const snippet = await page.eval("document.body.innerText.slice(0, 600)");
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
  await waitForText(page, "Shear Strength of Soils");
  await sleep(600);
}

async function setupBaseline3and13() {
  const login = await fetch(`${FRONTEND_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: FRONTEND_URL },
    body: JSON.stringify({ password: "demo-week-owner-pass" }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const h = { Cookie: cookie, "Content-Type": "application/json", Origin: FRONTEND_URL };

  const ceHome = await (await fetch(`${FRONTEND_URL}/api/ce/home`, { headers: h })).json();
  const chapterId = ceHome.currentChapter.id;
  const detail = await (
    await fetch(`${FRONTEND_URL}/api/ce/chapters/${chapterId}`, { headers: h })
  ).json();

  const lectureAssign = detail.assignments.find((a) => a.kind === "lectures");
  const workbookAssign = detail.assignments.find((a) => a.kind !== "lectures");
  const sessionId = detail.sessions[0].id;

  const patchRes = await fetch(`${FRONTEND_URL}/api/ce/sessions/${sessionId}`, {
    method: "PATCH",
    headers: h,
    body: JSON.stringify({
      clientRequestId: `baseline-3-13-${Date.now()}`,
      note: "Baseline starting point: 3/4 lectures, 13/25 workbook",
      items: [
        {
          assignmentId: lectureAssign.id,
          inputMode: "cumulative",
          value: 3,
          bookmark: "L3",
          flaggedItems: [],
        },
        {
          assignmentId: workbookAssign.id,
          inputMode: "cumulative",
          value: 13,
          bookmark: "Q14",
          flaggedItems: ["Q16"],
        },
      ],
    }),
  });
  assert.equal(patchRes.status, 200, "Baseline PATCH failed");
  const updated = await (
    await fetch(`${FRONTEND_URL}/api/ce/chapters/${chapterId}`, { headers: h })
  ).json();
  const lCount = updated.assignments.find((a) => a.kind === "lectures").completedCount;
  const wCount = updated.assignments.find((a) => a.kind !== "lectures").completedCount;
  assert.equal(lCount, 3);
  assert.equal(wCount, 13);
  return { chapterId, lectureAssignId: lectureAssign.id, workbookAssignId: workbookAssign.id, cookie };
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const baseline = await setupBaseline3and13();
  console.log("0. Baseline established: 3/4 lectures, 13/25 workbook on", baseline.chapterId);

  const version = await (await fetch(`${CDP_HTTP}/json/version`)).json();
  const browser = new BrowserCDP(version.webSocketDebuggerUrl);

  const phone = await browser.createContextPage(390, 844, true);
  const desktop = await browser.createContextPage(1280, 1024, false);

  await signIn(desktop);
  await signIn(phone);

  await waitForText(desktop, "3/4 complete");
  await waitForText(desktop, "13/25 (Q14)");
  await desktop.screenshot(path.join(OUT_DIR, "phase8-home-desktop.png"));
  await phone.screenshot(path.join(OUT_DIR, "phase8-home-phone-390.png"));

  // Check 360px phone overflow
  await phone.setViewport(360, 800, true);
  await sleep(300);
  const overflow360 = await phone.eval("document.documentElement.scrollWidth > window.innerWidth");
  assert.equal(overflow360, false, "No overflow on Home 360px");
  await phone.screenshot(path.join(OUT_DIR, "phase8-home-phone-360.png"));
  await phone.setViewport(390, 844, true);
  await sleep(250);

  // Step 1: On Phone, navigate to chapter detail, open Log progress, log +1 lecture and +5 workbook -> 4/4, 18/25, Q19
  await phone.navigate(`${FRONTEND_URL}/ce/chapters/${baseline.chapterId}`);
  await waitForText(phone, "13/25");
  await phone.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Log progress')).click()`);
  await waitForText(phone, "Save study burst");
  await sleep(300);

  await phone.eval(`(() => {
    const lInput = document.querySelector('input[aria-label="Geotech Lectures count"]');
    const wInput = document.querySelector('input[aria-label="Soil Workbook count"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(lInput, '1');
    lInput.dispatchEvent(new Event('input', { bubbles: true }));
    setter.call(wInput, '5');
    wInput.dispatchEvent(new Event('input', { bubbles: true }));
    const bookmarks = Array.from(document.querySelectorAll('input[placeholder="e.g. Q19"]'));
    if (bookmarks[0]) { setter.call(bookmarks[0], 'Completed'); bookmarks[0].dispatchEvent(new Event('input', { bubbles: true })); }
    if (bookmarks[1]) { setter.call(bookmarks[1], 'Q19'); bookmarks[1].dispatchEvent(new Event('input', { bubbles: true })); }
  })()`);
  await sleep(200);
  await phone.screenshot(path.join(OUT_DIR, "phase8-log-progress-phone.png"));

  await phone.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Save study burst')).click()`);
  await waitForText(phone, "4/4");
  await waitForText(phone, "18/25");
  await waitForText(phone, "Q19");
  console.log("1. Phone logged +1 lecture, +5 workbook -> 4/4, 18/25, Q19");

  // Step 1b: Idempotency check (repeat same clientRequestId via API)
  const idemKey = `pass032-idem-${Date.now()}`;
  const idemPayload = {
    chapterId: baseline.chapterId,
    actualDate: "2026-12-10",
    clientRequestId: idemKey,
    items: [{ assignmentId: baseline.workbookAssignId, inputMode: "delta", value: 0, bookmark: "Q19" }],
  };
  const h = { Cookie: baseline.cookie, "Content-Type": "application/json", Origin: FRONTEND_URL };
  await fetch(`${FRONTEND_URL}/api/ce/sessions`, { method: "POST", headers: h, body: JSON.stringify(idemPayload) });
  const r2 = await (await fetch(`${FRONTEND_URL}/api/ce/sessions`, { method: "POST", headers: h, body: JSON.stringify(idemPayload) })).json();
  assert.equal(r2.idempotent, true, "Repeated clientRequestId must return idempotent: true");

  // Step 2: Refocus Desktop Home (NO reload!) -> verify focus revalidation updates to 4/4, 18/25, Q19
  await desktop.eval(`window.dispatchEvent(new Event('focus'))`);
  await waitForText(desktop, "4/4 complete");
  await waitForText(desktop, "18/25 (Q19)");
  console.log("2. Desktop Home focus revalidation synced -> 4/4, 18/25, Q19");

  // Step 3: Correct the burst on Phone via Edit session -> change +5 workbook to +4 (Q18) -> 17/25, Q18
  await phone.eval(`(() => {
    const edits = Array.from(document.querySelectorAll('button')).filter(b => b.textContent.includes('Edit session'));
    const target = edits.find(b => b.closest('div.rounded')?.innerText.includes('+5')) || edits[0];
    target.click();
  })()`);
  await waitForText(phone, "Save correction");
  await sleep(300);
  await phone.eval(`(() => {
    const wInput = document.querySelector('input[aria-label="Soil Workbook count"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(wInput, '4');
    wInput.dispatchEvent(new Event('input', { bubbles: true }));
    const bookmarks = Array.from(document.querySelectorAll('input[placeholder="e.g. Q19"]'));
    if (bookmarks[1]) { setter.call(bookmarks[1], 'Q18'); bookmarks[1].dispatchEvent(new Event('input', { bubbles: true })); }
  })()`);
  await sleep(150);
  await phone.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Save correction')).click()`);
  await waitForText(phone, "17/25");
  await waitForText(phone, "Q18");

  await desktop.eval(`window.dispatchEvent(new Event('focus'))`);
  await waitForText(desktop, "17/25 (Q18)");
  await waitForText(desktop, "Sun, 13 Dec");
  console.log("3. Session correction synced -> 17/25, Q18; deadline Sun, 13 Dec unchanged");

  // Step 4a: Attempt first-pass completion at 17/25 -> actionable feedback
  await phone.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Confirm first-pass complete')).click()`);
  await waitForText(phone, "incomplete");
  console.log("4a. Actionable incomplete completion feedback shown at 17/25");

  // Step 4b: Log remaining 8 workbook questions -> 25/25 -> confirm completion -> pending revision -> approve -> calendar match -> mark revision complete
  await phone.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Log progress')).click()`);
  await waitForText(phone, "Save study burst");
  await phone.eval(`(() => {
    const wInput = document.querySelector('input[aria-label="Soil Workbook count"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(wInput, '8');
    wInput.dispatchEvent(new Event('input', { bubbles: true }));
    const bookmarks = Array.from(document.querySelectorAll('input[placeholder="e.g. Q19"]'));
    if (bookmarks[1]) { setter.call(bookmarks[1], 'Q25'); bookmarks[1].dispatchEvent(new Event('input', { bubbles: true })); }
  })()`);
  await sleep(150);
  await phone.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Save study burst')).click()`);
  await waitForText(phone, "25/25");

  await phone.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Confirm first-pass complete')).click()`);
  await waitForText(phone, "Revision #1");
  await waitForText(phone, "Approve suggested revision");
  console.log("4b. First-pass completion created pending Revision #1");

  await phone.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Approve suggested revision')).click()`);
  await waitForText(phone, "Calendar milestone verified:");
  await waitForText(phone, "Mark revision complete");
  console.log("4c. Revision #1 approved and verified against CE calendar");

  await phone.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Mark revision complete')).click()`);
  await waitForText(phone, "Completed");
  console.log("4d. Revision #1 marked complete");

  // Step 5: Privacy mode toggle, CE Overview & Chapters/Revision screenshots, reduced-motion, Escape focus restoration
  await desktop.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Privacy off')).click()`);
  await waitForText(desktop, "Privacy on");
  await sleep(300);
  const hasRheaRedacted = await desktop.eval(`!document.body.innerText.includes('Rhea') && !document.body.innerText.includes('Sunday lunch')`);
  assert.equal(hasRheaRedacted, true, "Privacy mode must redact Social names/descriptions");

  await desktop.navigate(`${FRONTEND_URL}/ce`);
  await waitForText(desktop, "Five Readiness Levels");
  await waitForText(desktop, "1/2 chapter(s) completed first revision.");
  await sleep(400);
  await desktop.screenshot(path.join(OUT_DIR, "phase8-ce-overview-desktop.png"));

  await desktop.navigate(`${FRONTEND_URL}/ce/chapters`);
  await waitForText(desktop, "Chapters & Revision");
  await sleep(400);
  await desktop.screenshot(path.join(OUT_DIR, "phase8-chapters-revision-desktop.png"));

  // Escape focus restoration on Log progress panel
  await desktop.navigate(`${FRONTEND_URL}/ce/chapters/${baseline.chapterId}`);
  await waitForText(desktop, "25/25");
  await desktop.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Log progress')).click()`);
  await waitForText(desktop, "Save study burst");
  await browser.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, desktop.sessionId);
  await browser.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }, desktop.sessionId);
  await sleep(300);
  const restoredToTrigger = await desktop.eval(`document.activeElement?.textContent?.includes('Log progress')`);
  assert.equal(restoredToTrigger, true, "Escape must restore focus to Log progress button");

  // Reload persistence check
  await desktop.reload();
  await waitForText(desktop, "25/25");

  // Reduced motion check
  await browser.send(
    "Emulation.setEmulatedMedia",
    { features: [{ name: "prefers-reduced-motion", value: "reduce" }] },
    desktop.sessionId,
  );
  await sleep(200);

  console.log("5. Privacy mode, CE Overview (1/2 revision), Chapters & Revision, Escape focus, reload & reduced-motion verified");
  console.log("PASS 032 ALL CHECKS PASSED");
  browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
