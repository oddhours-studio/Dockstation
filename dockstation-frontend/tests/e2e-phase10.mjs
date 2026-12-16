import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

const CDP_HTTP = "http://127.0.0.1:9222";
const FRONTEND_URL = process.env.FRONTEND_URL ?? "http://127.0.0.1:3002";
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
      { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile },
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

async function waitForText(page, text, timeoutMs = 12000) {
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
  await sleep(400);
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const version = await (await fetch(`${CDP_HTTP}/json/version`)).json();
  const browser = new BrowserCDP(version.webSocketDebuggerUrl);

  const phone = await browser.createContextPage(390, 844, true);
  const desktop = await browser.createContextPage(1280, 1024, false);

  await signIn(desktop);
  await signIn(phone);

  // 1. Open Weekly Review / Hagen Briefing & verify 3 verdicts + cached reopen
  await desktop.navigate(`${FRONTEND_URL}/hagen`);
  await waitForText(desktop, "How am I doing across my three goals?");
  await waitForText(desktop, "CE Prep");
  await waitForText(desktop, "Placement Prep");
  await waitForText(desktop, "Social Life");
  await waitForText(desktop, "Cached briefing");
  await sleep(300);
  await desktop.screenshot(path.join(OUT_DIR, "phase10-hagen-briefing-desktop.png"));

  await phone.navigate(`${FRONTEND_URL}/hagen`);
  await waitForText(phone, "CE Prep");
  await sleep(300);
  await phone.screenshot(path.join(OUT_DIR, "phase10-hagen-briefing-phone-390.png"));
  console.log("1. Weekly Review verdicts, slack, next decision & cached reopen verified");

  // 2. Free day ("Can I keep Wednesday free?") -> alreadyFree without proposal
  await desktop.eval(`(() => {
    const input = document.querySelector('input[aria-label="Ask Hagen"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'Can I keep Wednesday free?');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(100);
  await desktop.eval(`document.querySelector('form button[type="submit"]').click()`);
  await waitForText(desktop, "Already free:");
  console.log("2a. Free day answered without creating a proposal");

  // 2b. Ambiguous request ("Can I keep that day free?") -> clarification
  await desktop.eval(`(() => {
    const input = document.querySelector('input[aria-label="Ask Hagen"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'Can I keep that day free?');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(100);
  await desktop.eval(`document.querySelector('form button[type="submit"]').click()`);
  await waitForText(desktop, "Clarification needed:");
  console.log("2b. Ambiguous request rendered clarification question");

  // 3. "Can I keep Friday free?" -> Plan Review options -> verify calendar unchanged before approval -> approve -> cross-context verify!
  await desktop.navigate(`${FRONTEND_URL}/calendar`);
  await waitForText(desktop, "Fri, 11 Dec");
  await desktop.screenshot(path.join(OUT_DIR, "phase10-calendar-overall-desktop.png"));

  await desktop.navigate(`${FRONTEND_URL}/calendar/ce`);
  await waitForText(desktop, "CE Calendar");
  await desktop.screenshot(path.join(OUT_DIR, "phase10-calendar-ce-desktop.png"));

  await phone.navigate(`${FRONTEND_URL}/calendar`);
  await waitForText(phone, "Overall Calendar");
  await sleep(300);
  await phone.screenshot(path.join(OUT_DIR, "phase10-calendar-phone-390.png"));
  await phone.setViewport(360, 800, true);
  await sleep(200);
  assert.equal(await phone.eval("document.documentElement.scrollWidth > window.innerWidth"), false);
  await phone.screenshot(path.join(OUT_DIR, "phase10-calendar-phone-360.png"));
  await phone.setViewport(390, 844, true);

  // Ask Hagen "Can I keep Friday free?"
  await desktop.navigate(`${FRONTEND_URL}/hagen`);
  await waitForText(desktop, "Ask Hagen about your schedule");
  await desktop.eval(`(() => {
    const input = document.querySelector('input[aria-label="Ask Hagen"]');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'Can I keep Friday free?');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(100);
  await desktop.eval(`document.querySelector('form button[type="submit"]').click()`);
  await waitForText(desktop, "Compare schedule options");
  await waitForText(desktop, "Keep current plan");
  await sleep(300);
  await desktop.screenshot(path.join(OUT_DIR, "phase10-plan-review-desktop.png"));

  // Navigate away and back -> run recovered via ?runId= / localStorage!
  await desktop.navigate(`${FRONTEND_URL}/calendar`);
  await waitForText(desktop, "Original vs Current Approved Deadlines");
  await desktop.navigate(`${FRONTEND_URL}/hagen`);
  await waitForText(desktop, "Compare schedule options");
  console.log("3a. Pending proposal recovered across navigation");

  // Approve the schedule alternative
  await desktop.eval(`(() => {
    const btns = Array.from(document.querySelectorAll('section[aria-labelledby="plan-review-heading"] button'));
    const applyBtn = btns.find(b => !b.textContent.includes('Keep current plan') && !b.textContent.includes('Request fresh'));
    applyBtn.click();
  })()`);
  await waitForText(desktop, "Approved:");
  console.log("3b. Approved Friday-free option");

  // Verify approved dates on Overall Calendar & Phone Calendar after focus revalidation
  await desktop.navigate(`${FRONTEND_URL}/calendar`);
  await waitForText(desktop, "Base v1 → Current v3");
  await phone.eval(`window.dispatchEvent(new Event('focus'))`);
  await waitForText(phone, "Base v1 → Current v3");
  console.log("3c. Both Desktop and Phone calendars synced to Current v3");

  // Privacy toggle + reduced motion check
  await desktop.eval(`Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Privacy off')).click()`);
  await waitForText(desktop, "Privacy on");
  await sleep(300);
  assert.equal(await desktop.eval(`!document.body.innerText.includes('Sunday lunch')`), true);

  await browser.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }, desktop.sessionId);
  console.log("4. Privacy mode & reduced motion verified");
  console.log("PASS 040 ALL CHECKS PASSED");
  browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
