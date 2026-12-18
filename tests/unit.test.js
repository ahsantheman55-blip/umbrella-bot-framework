const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const E = require("../engine.js");

const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const botsJson = JSON.parse(read("bots.json"));
const digest = JSON.parse(read("digest.json"));

const REQUIRED = {
  "Chess Commentary Bot": ["fbed2b61-7500-4e63-adba-4518a049e9c2", "honing"],
  "Self-Help Bot": ["9190023d-4110-405a-a6e2-d12a241ecf17", "honing"],
  "Language Learning Bot": ["96a16730-d33a-45ae-b6df-5ebfc05fb0f9", "honing"],
  "The Maths Companion": ["25c34316-dd4a-40ce-9fb9-f7dc4fa469ec", "academic"],
  "Complex Studies Bot": ["dfafc213-36e0-4d13-969b-34bd70140829", "academic"],
  "Big Ideas and Hard Arguments Bot": ["c8bf815a-122e-47f3-9c43-41c6cff9791a", "academic"],
  "Deeply High-Brow but Mightily Readable Bot": ["6b3ea615-9bca-4c60-965f-bdbf510ed36a", "academic"],
  "Introductions to Unknown Disciplines Bot": ["a8faa30c-5b94-4e32-9c23-eebc1c6be168", "academic"],
  "Saladin Bot": ["1a7d16d7-4fa1-429c-a254-037501822069", "academic"]
};

test("bots.json schema", () => {
  assert.equal(botsJson.schemaVersion, 1);
  assert.ok(Array.isArray(botsJson.bots));
  assert.deepEqual(botsJson.channels.map((c) => c.id).sort(), ["academic", "honing"]);
  for (const b of botsJson.bots) {
    assert.equal(typeof b.name, "string");
    assert.match(b.id, /^[0-9a-f-]{36}$/);
    assert.ok(["academic", "honing"].includes(b.channel), b.name);
    assert.equal(typeof b.focus, "string");
    assert.ok(Array.isArray(b.vocabulary) && b.vocabulary.length >= 2, b.name + " vocabulary");
    for (const v of b.vocabulary) { assert.ok(v.term && v.definition); }
    assert.ok(Array.isArray(b.drills) && b.drills.length >= 1, b.name + " drills");
  }
});

test("all 9 required bots, IDs and channels present", () => {
  assert.equal(botsJson.bots.length, 9);
  for (const [name, [id, channel]] of Object.entries(REQUIRED)) {
    const b = botsJson.bots.find((x) => x.name === name);
    assert.ok(b, name);
    assert.equal(b.id, id, name);
    assert.equal(b.channel, channel, name);
    assert.equal(E.agentLink(b.id), "grokbot://app/v1/agent?id=" + id);
  }
  const chess = botsJson.bots.find((b) => b.name === "Chess Commentary Bot");
  assert.equal(chess.appUrl, "https://ahsantheman55-blip.github.io/pretty-chess/");
});

test("digest.json schema and every item maps to a linked bot", () => {
  assert.equal(digest.schemaVersion, 1);
  assert.equal(digest.asOf, "2026-12-18");
  assert.match(digest.staticNote, /static/);
  assert.match(digest.staticNote, /digest\.json/);
  assert.match(digest.sourceNote, /not transcripts|No conversations have been invented/);
  const ids = new Set(botsJson.bots.map((b) => b.id));
  assert.ok(digest.items.length >= 9);
  for (const it of digest.items) {
    for (const k of ["id", "botId", "date", "title", "summary"]) assert.equal(typeof it[k], "string", k);
    assert.ok(ids.has(it.botId), it.id);
    assert.match(it.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(it.activePriority >= 0 && it.activePriority <= 5);
    assert.ok(it.unfinishedDecision >= 0 && it.unfinishedDecision <= 5);
    assert.ok(Array.isArray(it.advice) && it.advice.length >= 1);
    assert.equal(it.kind, "verified-status");
  }
  const saladin = digest.items.find((i) => i.botId === REQUIRED["Saladin Bot"][0]);
  assert.match(saladin.title, /newly launched/);
  const chess = digest.items.find((i) => i.botId === REQUIRED["Chess Commentary Bot"][0]);
  assert.match(chess.title, /Web Pretty Chess/);
});

test("two-channel routing", () => {
  const bots = E.mergeRegistry(botsJson.bots, []);
  assert.equal(bots.filter((b) => b.channel === "academic").length, 6);
  assert.equal(bots.filter((b) => b.channel === "honing").length, 3);
  assert.match(E.channelIntro("academic", bots), /Saladin Bot/);
  assert.match(E.channelIntro("academic", bots), /hydrology/);
  assert.match(E.channelIntro("honing", bots), /deliberate practice/i);
  assert.equal(E.normaliseChannel("Rigorously Academic"), "academic");
  assert.equal(E.normaliseChannel("honing channel"), "honing");
});

test("priority narrowing respects cutoff and is transparent", () => {
  const bots = E.mergeRegistry(botsJson.bots, []);
  for (let n = 1; n <= 6; n++) {
    const p = E.narrow(digest.items, bots, digest.asOf, n);
    assert.equal(p.length, n, "cutoff " + n);
    p.forEach((x, i) => {
      assert.equal(x.rank, i + 1);
      assert.ok(x.parts.recency >= 0 && x.parts.recency <= 4);
      assert.ok(x.parts.activePriority >= 0 && x.parts.activePriority <= 3);
      assert.ok(x.parts.unfinishedDecision >= 0 && x.parts.unfinishedDecision <= 3);
      assert.match(E.explainScore(x), /recency/);
    });
  }
  const top3 = E.narrow(digest.items, bots, digest.asOf, 3);
  const names = top3.map((x) => x.botName);
  assert.ok(names.includes("Chess Commentary Bot"), names.join(","));
  assert.ok(names.includes("Saladin Bot"), names.join(","));
  assert.ok(top3.some((x) => x.channel === "honing") && top3.some((x) => x.channel === "academic"), "channel balance");
});

test("advice generation at each depth", () => {
  const bots = E.mergeRegistry(botsJson.bots, []);
  const top = E.narrow(digest.items, bots, digest.asOf, 3);
  for (const p of top) {
    const c = E.adviceFor(p, 1), s = E.adviceFor(p, 2), d = E.adviceFor(p, 3);
    assert.match(c, /Item (one|two|three)/);
    assert.ok(c.includes(p.item.advice[0]));
    assert.ok(s.includes("Advice one"));
    assert.ok(d.length > s.length);
    assert.match(d, /Score/);
  }
});

test("locally logged entries join the priority filter", () => {
  const bots = E.mergeRegistry(botsJson.bots, []);
  const entry = { id: "local-1", botId: REQUIRED["Self-Help Bot"][0], date: "2026-12-18", title: "Logged entry", summary: "Focus plan", activePriority: 5, unfinishedDecision: 5, advice: ["Check in."] };
  const scored = E.scoreItems(digest.items.concat([entry]), bots, digest.asOf);
  assert.equal(scored.length, digest.items.length + 1);
  const found = scored.find((s) => s.item.id === "local-1");
  assert.equal(found.botName, "Self-Help Bot");
  assert.equal(found.channel, "honing");
});

test("automatic plug-in of a future bot via registry, URL, voice and JSON", () => {
  // bots.json style
  const viaFile = E.mergeRegistry(botsJson.bots.concat([{ id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", name: "Future File Bot", channel: "honing", focus: "x" }]), []);
  assert.equal(viaFile.length, 10);
  // URL forms
  const u1 = E.parseAddBotParams("?addBot=History%20Bot&channel=academic&focus=medieval%20history&id=11111111-2222-3333-4444-555555555555");
  assert.equal(u1[0].name, "History Bot");
  const u2 = E.parseAddBotParams("?addBot=Poetry%20Bot%7Choning%7Cverse%20craft");
  assert.equal(u2[0].channel, "honing");
  const u3 = E.parseAddBotParams("?addBot=" + encodeURIComponent(JSON.stringify({ name: "Science Bot", channel: "academic" })));
  assert.equal(u3[0].name, "Science Bot");
  // voice
  const v = E.parseCommand("Register bot History Bot in academic for medieval history");
  assert.deepEqual([v.intent, v.name, v.channel, v.focus], ["register", "History Bot", "academic", "medieval history"]);
  const merged = E.mergeRegistry(botsJson.bots, [[Object.assign({}, u1[0])], [v]]);
  assert.equal(merged.length, 10, "same name from URL and voice merges into one");
  const hist = merged.find((b) => b.name === "History Bot");
  assert.equal(hist.channel, "academic");
  assert.equal(E.agentLink(hist.id), "grokbot://app/v1/agent?id=11111111-2222-3333-4444-555555555555");
  assert.ok(hist.vocabulary.length >= 1, "new bot gets a vocabulary lens");
  // new bot is in channel and meta-layer
  assert.ok(E.channelIntro("academic", merged).includes("History Bot"));
  const items = digest.items.concat([{ id: "h1", botName: "History Bot", date: "2026-12-18", title: "New", summary: "s", activePriority: 5, unfinishedDecision: 5, advice: ["a"] }]);
  const top = E.narrow(items, merged, digest.asOf, 3);
  assert.ok(top.some((x) => x.botName === "History Bot" && x.channel === "academic"));
  // JSON import
  const imp = E.parseJsonImport('{"bots":[{"name":"Garden Bot","channel":"honing"}]}');
  const m2 = E.mergeRegistry(botsJson.bots, [imp]);
  assert.equal(m2.find((b) => b.name === "Garden Bot").channel, "honing");
  const noId = E.mergeRegistry(botsJson.bots, [[{ name: "No Id Bot", channel: "academic" }]]).find((b) => b.name === "No Id Bot");
  assert.equal(noId.id, null);
});

test("voice command parsing", () => {
  const cases = [
    ["Brief me", "brief"], ["Brief me.", "brief"], ["Top priorities", "priorities"],
    ["Academic channel", "channel"], ["Honing channel.", "channel"], ["List bots", "listBots"],
    ["Advice on item one", "advice"], ["Advice on item 2", "advice"], ["advice on item three", "advice"],
    ["Vocabulary lens", "vocabulary"], ["Vocabulary lens for Saladin", "vocabulary"],
    ["Open Saladin", "open"], ["Open Chess Commentary Bot", "open"],
    ["Register bot Tennis Bot in honing", "register"],
    ["Faster", "faster"], ["Slower", "slower"], ["Repeat", "repeat"], ["Stop", "stop"], ["Help", "help"],
    ["Start listening", "listen"], ["blah blah", "unknown"]
  ];
  for (const [text, intent] of cases) assert.equal(E.parseCommand(text).intent, intent, text);
  assert.equal(E.parseCommand("Academic channel").channel, "academic");
  assert.equal(E.parseCommand("Honing channel").channel, "honing");
  assert.equal(E.parseCommand("Advice on item two").index, 2);
  assert.equal(E.parseCommand("Advice on item 3.").index, 3);
  assert.equal(E.parseCommand("Vocabulary lens for Saladin").target, "saladin");
  const r = E.parseCommand("Register bot Poetry Bot in the honing channel for verse craft with id 11111111-2222-3333-4444-555555555555");
  assert.equal(r.name, "Poetry Bot"); assert.equal(r.channel, "honing"); assert.equal(r.focus, "verse craft");
  assert.equal(r.id, "11111111-2222-3333-4444-555555555555");
  assert.equal(E.parseCommand("Register bot Music Bot").channel, null);
  const bots = E.mergeRegistry(botsJson.bots, []);
  assert.equal(E.findBot(bots, E.parseCommand("Open Saladin").target).name, "Saladin Bot");
  assert.equal(E.findBot(bots, "language learning").name, "Language Learning Bot");
  assert.equal(E.findBot(bots, "high brow").name, "Deeply High-Brow but Mightily Readable Bot");
});

test("zero em dashes, arrows, tables and external CDNs in shipped files", () => {
  for (const f of ["index.html", "app.js", "engine.js", "styles.css", "bots.json", "digest.json", "README.md"]) {
    const s = read(f);
    assert.ok(!s.includes("\u2014"), f + " em dash");
    assert.ok(!/<table/i.test(s), f + " table");
    assert.ok(!s.includes("\u2192") && !s.includes("->"), f + " arrow");
    assert.ok(!/(src|href)=["']https?:\/\/(cdn|unpkg|cdnjs|fonts\.googleapis)/i.test(s), f + " cdn");
  }
  const html = read("index.html");
  assert.match(html, /lang="en-GB"/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /aria-live="assertive"/);
  assert.match(html, /<main/);
  for (const id of ["rate-slider", "cutoff-slider", "depth-slider", "command-input"]) assert.ok(html.includes('id="' + id + '"'), id);
});
