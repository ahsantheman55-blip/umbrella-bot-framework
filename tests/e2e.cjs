const puppeteer = require("/workspace/chess-access/node_modules/puppeteer-core");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  const f = path.join(root, p);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end("no"); }
  res.writeHead(200, { "content-type": types[path.extname(f)] || "text/plain" });
  res.end(fs.readFileSync(f));
});
(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = "http://127.0.0.1:" + server.address().port + "/";
  const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox"] });
  const page = await browser.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => errors.push("requestfailed: " + r.url()));
  page.on("response", (r) => { if (r.status() >= 400) errors.push("http " + r.status() + ": " + r.url()); });
  const checks = [];
  const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " :: " + detail : "")); };
  const replyText = () => page.$eval("#reply", (e) => e.textContent.trim());
  const run = async (cmd) => {
    await page.$eval("#command-input", (e) => { e.value = ""; });
    await page.type("#command-input", cmd);
    await page.click("#run-command");
    await new Promise((r) => setTimeout(r, 150));
    return replyText();
  };
  await page.goto(base, { waitUntil: "networkidle0" });
  await page.waitForFunction(() => window.UmbrellaApp && (window.UmbrellaApp.ready || window.UmbrellaApp.error));
  check("app ready", await page.evaluate(() => window.UmbrellaApp.ready));
  check("welcome spoken text", /Welcome to your Umbrella Bot Framework/.test(await replyText()), await replyText());

  let t = await run("Brief me");
  check("Brief me", /Umbrella briefing/.test(t) && /Item one/.test(t), t.slice(0, 300));
  check("briefing includes Chess and Saladin", /Chess Commentary Bot/.test(t) && /Saladin Bot/.test(t));
  const liCount = await page.$$eval("#priorities-list > li", (l) => l.length);
  check("default cutoff shows 3 items", liCount === 3, String(liCount));

  t = await run("Academic channel");
  check("Academic channel", /Rigorously Academic Channel/.test(t) && /Saladin Bot/.test(t) && /hydrology/.test(t), t.slice(0, 200));
  t = await run("Honing channel");
  check("Honing channel", /Honing Channel/.test(t) && /Chess Commentary Bot/.test(t), t.slice(0, 200));
  t = await run("Top priorities");
  check("Top priorities", /priorit/.test(t), t.slice(0, 120));
  t = await run("Advice on item one");
  check("Advice on item one", /Item one/.test(t) && /Advice one/.test(t), t.slice(0, 300));
  t = await run("List bots");
  check("List bots", /nine linked bots/.test(t) && /Saladin Bot/.test(t), t);
  t = await run("Vocabulary lens for Saladin");
  check("Vocabulary lens for Saladin", /Scientific Vocabulary Lens for Saladin Bot/.test(t) && /Supply-line throughput/.test(t), t.slice(0, 200));
  t = await run("Open Saladin");
  const saladinHref = await page.$$eval("#reply a", (as) => as.map((a) => a.getAttribute("href")));
  check("Open Saladin link", /Saladin Bot/.test(t) && saladinHref.includes("grokbot://app/v1/agent?id=1a7d16d7-4fa1-429c-a254-037501822069"), saladinHref.join(" "));
  const saladinListed = await page.$$eval("#academic-list a", (as) => as.map((a) => a.getAttribute("href")));
  check("Saladin listed in academic channel with link", saladinListed.includes("grokbot://app/v1/agent?id=1a7d16d7-4fa1-429c-a254-037501822069"));
  const chessLinks = await page.$$eval("#honing-list a", (as) => as.map((a) => a.getAttribute("href")));
  check("Chess links to Web Pretty Chess", chessLinks.includes("https://ahsantheman55-blip.github.io/pretty-chess/"));
  const agentLinks = new Set([...saladinListed, ...chessLinks].filter((h) => h.startsWith("grokbot://")));
  check("all 9 agent links rendered", agentLinks.size === 9, String(agentLinks.size));

  t = await run("Register bot History Bot in academic for medieval history");
  const acadNames = await page.$$eval("#academic-list h3", (h) => h.map((x) => x.textContent));
  check("Register bot via command", /Registered History Bot in the Rigorously Academic Channel/.test(t) && acadNames.includes("History Bot"), t);
  t = await run("List bots");
  check("registered bot appears in list bots", /ten linked bots/.test(t) && /History Bot/.test(t), t);
  t = await run("Register bot Gardening Bot in honing for pruning");
  const honNames = await page.$$eval("#honing-list h3", (h) => h.map((x) => x.textContent));
  check("Register honing bot", honNames.includes("Gardening Bot"), t);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("umbrella.registeredBots.v1") || "[]").map((b) => b.name));
  check("registrations persist in localStorage", stored.includes("History Bot") && stored.includes("Gardening Bot"), stored.join(","));

  // sliders
  await page.$eval("#cutoff-slider", (e) => { e.value = "5"; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); });
  const li5 = await page.$$eval("#priorities-list > li", (l) => l.length);
  check("cutoff slider to 5 shows 5 items", li5 === 5 && (await page.$eval("#cutoff-value", (e) => e.textContent)) === "5", String(li5));
  await page.$eval("#rate-slider", (e) => { e.value = "1.4"; e.dispatchEvent(new Event("input", { bubbles: true })); });
  check("rate slider updates", (await page.$eval("#rate-value", (e) => e.textContent)) === "1.4" && (await page.evaluate(() => window.UmbrellaApp.state.settings.rate)) === 1.4);
  await page.$eval("#depth-slider", (e) => { e.value = "3"; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); });
  t = await run("Advice on item one");
  check("depth slider to scholarly adds score explanation", /Score/.test(t) && /scholarly/.test(await page.$eval("#depth-value", (e) => e.textContent)), t.slice(-200));
  t = await run("Faster");
  check("Faster command", /Speech rate is now 1.5/.test(t), t);
  t = await run("Slower");
  check("Slower command", /Speech rate is now 1.4/.test(t), t);
  t = await run("Repeat");
  check("Repeat command", /Speech rate is now 1.4/.test(t), t);
  await run("Stop");

  // persistence across reload
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForFunction(() => window.UmbrellaApp && window.UmbrellaApp.ready);
  const after = await page.$$eval("#academic-list h3", (h) => h.map((x) => x.textContent));
  check("registered bot persists after reload", after.includes("History Bot"));

  // URL auto-register
  await page.goto(base + "?addBot=Astronomy%20Bot&channel=academic&focus=observational%20astronomy&id=22222222-3333-4444-5555-666666666666", { waitUntil: "networkidle0" });
  await page.waitForFunction(() => window.UmbrellaApp && window.UmbrellaApp.ready);
  const urlNames = await page.$$eval("#academic-list h3", (h) => h.map((x) => x.textContent));
  const urlLinks = await page.$$eval("#academic-list a", (as) => as.map((a) => a.getAttribute("href")));
  check("URL auto-register addBot", urlNames.includes("Astronomy Bot") && urlLinks.includes("grokbot://app/v1/agent?id=22222222-3333-4444-5555-666666666666"), urlNames.join(","));

  // JSON import form
  await page.type("#import-input", '{"name":"Poetry Bot","channel":"honing","focus":"verse craft"}');
  await page.click("#import-form button[type=submit]");
  await new Promise((r) => setTimeout(r, 150));
  const poetry = await page.$$eval("#honing-list h3", (h) => h.map((x) => x.textContent));
  check("JSON import plugs in bot", poetry.includes("Poetry Bot"), await replyText());

  // log entry
  await page.type("#entry-bot", "Self-Help Bot");
  await page.type("#entry-text", "Reviewed the weekly focus plan.");
  await page.click("#entry-form button[type=submit]");
  await new Promise((r) => setTimeout(r, 150));
  const asof = await page.$eval("#digest-asof", (e) => e.textContent);
  check("logged entry joins digest", /of 10 records/.test(asof), asof);

  // rendered output hygiene
  const body = await page.$eval("body", (b) => b.innerText + " " + b.innerHTML);
  check("no em dashes in rendered output", !body.includes("\u2014"));
  check("no tables in rendered output", (await page.$$("table")).length === 0);
  check("no arrows in rendered output", !body.includes("\u2192") && !body.includes("->"));
  const lang = await page.$eval("html", (h) => h.lang);
  check("lang en-GB", lang === "en-GB");
  const ext = await page.$$eval("[src], link[href]", (ns) => ns.map((n) => n.src || n.href).filter((u) => !u.startsWith(location.origin)));
  check("no external resources", ext.length === 0, ext.join(","));

  check("zero console or page errors", errors.length === 0, errors.join(" | "));
  await browser.close();
  server.close();
  const failed = checks.filter((c) => !c.ok);
  console.log("E2E " + (checks.length - failed.length) + "/" + checks.length + " passed");
  fs.writeFileSync(path.join(__dirname, "e2e-report.json"), JSON.stringify({ checks, errors }, null, 2));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
