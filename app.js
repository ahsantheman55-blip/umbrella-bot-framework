/* Umbrella Bot Framework browser app. */
(function () {
  "use strict";
  var E = window.UmbrellaEngine;
  var LS_BOTS = "umbrella.registeredBots.v1";
  var LS_ENTRIES = "umbrella.loggedEntries.v1";
  var LS_SETTINGS = "umbrella.settings.v1";

  var state = {
    baseBots: [],
    digest: { items: [], asOf: "2026-12-18" },
    localBots: load(LS_BOTS, []),
    urlBots: [],
    entries: load(LS_ENTRIES, []),
    bots: [],
    priorities: [],
    lastReply: "",
    lastChannel: null,
    lastBotKey: null,
    settings: Object.assign({ rate: 1.0, cutoff: 3, depth: 2, speak: true }, load(LS_SETTINGS, {}))
  };

  function $(id) { return document.getElementById(id); }
  function load(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ }
  }

  /* ---------- speech output ---------- */
  var gbVoice = null;
  function pickVoice() {
    if (!window.speechSynthesis) return;
    var voices = window.speechSynthesis.getVoices() || [];
    gbVoice = voices.filter(function (v) { return /^en[-_]GB/i.test(v.lang); })[0] || null;
  }
  if (window.speechSynthesis) {
    pickVoice();
    window.speechSynthesis.onvoiceschanged = pickVoice;
  }
  function cleanForSpeech(text) {
    return String(text)
      .replace(/grokbot:\/\/\S+/g, "the bot link")
      .replace(/https?:\/\/\S+/g, "the web link")
      .replace(/[\u2014\u2013]/g, ", ")
      .replace(/\s*(?:-\x3e|\u2192)\s*/g, ", then ");
  }
  function speak(text, opts) {
    opts = opts || {};
    if (!window.speechSynthesis || (!state.settings.speak && !opts.force)) return;
    try {
      if (!opts.queue) window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(cleanForSpeech(text));
      u.lang = "en-GB";
      u.rate = state.settings.rate;
      if (gbVoice) u.voice = gbVoice;
      window.speechSynthesis.speak(u);
    } catch (e) { /* speech unavailable */ }
  }
  function stopSpeaking() { try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {} }

  function reply(text, opts) {
    opts = opts || {};
    var box = $("reply");
    box.textContent = "";
    String(text).split(/\n+/).forEach(function (para) {
      if (!para.trim()) return;
      var p = document.createElement("p");
      p.textContent = para.trim();
      box.appendChild(p);
    });
    if (opts.links && opts.links.length) {
      var ul = document.createElement("ul");
      opts.links.forEach(function (l) {
        var li = document.createElement("li");
        var a = document.createElement("a");
        a.href = l.href; a.textContent = l.label;
        li.appendChild(a); ul.appendChild(li);
      });
      box.appendChild(ul);
    }
    if (!opts.silent) state.lastReply = text;
    if (opts.alert) $("alerts").textContent = text;
    if (!opts.noSpeak) speak(text, { force: opts.forceSpeak });
  }

  /* ---------- data ---------- */
  function rebuildBots() {
    state.bots = E.mergeRegistry(state.baseBots, [state.localBots, state.urlBots]);
  }
  function allItems() {
    return (state.digest.items || []).concat(state.entries || []);
  }
  function recompute() {
    rebuildBots();
    state.priorities = E.narrow(allItems(), state.bots, state.digest.asOf || new Date().toISOString().slice(0, 10), state.settings.cutoff);
  }

  function el(tag, text, attrs) {
    var n = document.createElement(tag);
    if (text != null) n.textContent = text;
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }

  function botLinks(bot) {
    var links = [];
    if (bot.id) links.push({ href: E.agentLink(bot.id), label: "Open " + bot.name + " in Grok Bot" });
    if (bot.appUrl) links.push({ href: bot.appUrl, label: bot.appLabel || ("Open the web app for " + bot.name) });
    return links;
  }

  function renderBotList(channel, listId) {
    var ul = $(listId);
    ul.textContent = "";
    state.bots.filter(function (b) { return b.channel === channel; }).forEach(function (b) {
      var li = el("li");
      li.appendChild(el("h3", b.name));
      li.appendChild(el("p", b.focus));
      if (!b.id) li.appendChild(el("p", "No Grok Bot agent ID is registered for this bot yet, so there is no direct link. Register it again with its ID to add the link."));
      if (b.source !== "bots.json") li.appendChild(el("p", "Plugged in from " + (b.source === "url" ? "a link" : b.source === "import" ? "a JSON import" : "this browser") + "."));
      var links = botLinks(b);
      if (links.length) {
        var p = el("p");
        links.forEach(function (l, i) {
          if (i) p.appendChild(document.createTextNode(" "));
          var a = el("a", l.label, { href: l.href });
          p.appendChild(a);
        });
        li.appendChild(p);
      }
      var row = el("div", null, { "class": "row" });
      var vb = el("button", "Vocabulary lens for " + b.name, { type: "button" });
      vb.addEventListener("click", function () { state.lastBotKey = b.key; reply(E.vocabularyLens(b)); });
      row.appendChild(vb);
      if (channel === "honing") {
        var db = el("button", "Next drill for " + b.name, { type: "button" });
        db.addEventListener("click", function () { state.lastBotKey = b.key; reply(drillText(b)); });
        row.appendChild(db);
      }
      li.appendChild(row);
      if (b.vocabulary && b.vocabulary.length) {
        var d = el("details");
        d.appendChild(el("summary", "Scientific Vocabulary Lens for " + b.name));
        var dl = el("dl");
        b.vocabulary.forEach(function (v) { dl.appendChild(el("dt", v.term)); dl.appendChild(el("dd", v.definition)); });
        d.appendChild(dl);
        li.appendChild(d);
      }
      ul.appendChild(li);
    });
  }

  function drillText(bot) {
    var drills = bot.drills || [];
    return "Next drills for " + bot.name + ", using deliberate practice. " + drills.map(function (d, i) { return "Drill " + E.numberWord(i + 1) + ": " + d; }).join(" ");
  }

  function renderPriorities() {
    var ol = $("priorities-list");
    ol.textContent = "";
    state.priorities.forEach(function (p) {
      var li = el("li");
      li.appendChild(el("h3", p.botName + ": " + p.item.title));
      li.appendChild(el("p", E.CHANNELS[p.channel] + ". Recorded " + E.formatDate(p.item.date) + ". " + p.item.summary));
      li.appendChild(el("p", E.explainScore(p)));
      var row = el("div", null, { "class": "row" });
      var b = el("button", "Advice on item " + E.numberWord(p.rank), { type: "button" });
      (function (rank) { b.addEventListener("click", function () { adviceOn(rank); }); })(p.rank);
      row.appendChild(b);
      if (p.bot) botLinks(p.bot).forEach(function (l) { row.appendChild(el("a", l.label, { href: l.href })); });
      li.appendChild(row);
      ol.appendChild(li);
    });
    $("digest-asof").textContent = "Digest as of " + E.formatDate(state.digest.asOf) + ". Showing " + state.priorities.length + " of " + allItems().length + " records.";
  }

  function renderLocal() {
    var ul = $("local-list");
    ul.textContent = "";
    var extras = state.localBots.concat(state.urlBots);
    if (!extras.length) { ul.appendChild(el("li", "No bots have been registered in this browser yet.")); return; }
    extras.forEach(function (b) {
      ul.appendChild(el("li", b.name + ", " + E.CHANNELS[E.normaliseChannel(b.channel) || "academic"] + (b.focus ? ". Focus: " + b.focus : "")));
    });
  }

  function renderAll() {
    recompute();
    renderPriorities();
    renderBotList("academic", "academic-list");
    renderBotList("honing", "honing-list");
    renderLocal();
  }

  /* ---------- commands ---------- */
  function briefText(short) {
    var ps = state.priorities;
    var lines = [];
    lines.push("Umbrella briefing for " + E.formatDate(state.digest.asOf) + ". " + E.numberWord(state.bots.length).replace(/^./, function (c) { return c.toUpperCase(); }) + " bots are linked. Your top " + E.numberWord(ps.length) + (ps.length === 1 ? " priority is" : " priorities are") + " below.");
    ps.forEach(function (p) {
      var s = "Item " + E.numberWord(p.rank) + ". " + p.botName + ", " + E.CHANNELS[p.channel] + ". " + p.item.title + ".";
      if (state.settings.depth >= 2 && !short) s += " " + p.item.summary;
      if (state.settings.depth >= 3 && !short) s += " " + E.explainScore(p);
      if (state.settings.depth >= 2 || short) {
        var a = (p.item.advice || [])[0];
        if (a) s += " Suggested help: " + a;
      }
      lines.push(s);
    });
    lines.push("Say advice on item one, or another number, for fuller advice.");
    return lines.join("\n");
  }

  function adviceOn(index) {
    var p = state.priorities[index - 1];
    if (!p) { reply("There is no item " + E.numberWord(index) + " in the current briefing, which has " + E.numberWord(state.priorities.length) + " items. Move the priority cutoff slider to include more items."); return; }
    if (p.bot) state.lastBotKey = p.bot.key;
    reply(E.adviceFor(p, state.settings.depth), { links: p.bot ? botLinks(p.bot) : [] });
  }

  function contextBot(target) {
    if (target) return E.findBot(state.bots, target);
    if (state.lastBotKey) {
      var b = state.bots.filter(function (x) { return x.key === state.lastBotKey; })[0];
      if (b) return b;
    }
    return null;
  }

  function registerBot(cmd) {
    if (!cmd.name) { reply("Please say the bot's name, for example: Register bot History Bot in academic for medieval history."); return; }
    if (!cmd.channel) { reply("Which channel should " + cmd.name + " join, academic or honing? Say, for example: Register bot " + cmd.name + " in academic."); return; }
    var existing = state.bots.filter(function (b) { return E.normalise(b.name) === E.normalise(cmd.name); })[0];
    var rec = { name: cmd.name, channel: cmd.channel, source: "voice" };
    if (cmd.focus) rec.focus = cmd.focus;
    if (cmd.id) rec.id = cmd.id;
    state.localBots = state.localBots.filter(function (b) { return E.normalise(b.name) !== E.normalise(cmd.name); });
    state.localBots.push(rec);
    save(LS_BOTS, state.localBots);
    renderAll();
    var bot = state.bots.filter(function (b) { return E.normalise(b.name) === E.normalise(cmd.name); })[0];
    state.lastBotKey = bot ? bot.key : null;
    var msg = (existing ? "Updated " : "Registered ") + cmd.name + " in the " + E.CHANNELS[cmd.channel] + ". It now appears in that channel and in the Umbrella Meta-Layer priority filter." + (cmd.focus ? " Focus: " + cmd.focus + "." : "") + (bot && bot.id ? " A direct Grok Bot link is attached." : " No agent ID was given, so no direct link is attached yet.");
    reply(msg, { links: bot ? botLinks(bot) : [] });
  }

  function importBots(list, how) {
    if (!list.length) { reply("No bots were found in that " + how + "."); return []; }
    list.forEach(function (raw) {
      raw.source = raw.source || "import";
      state.localBots = state.localBots.filter(function (b) { return E.normalise(b.name) !== E.normalise(raw.name); });
      state.localBots.push(raw);
    });
    save(LS_BOTS, state.localBots);
    renderAll();
    return list;
  }

  function updateRate(delta) {
    var r = Math.round((state.settings.rate + delta) * 10) / 10;
    state.settings.rate = Math.max(0.6, Math.min(1.8, r));
    syncSettings();
    reply("Speech rate is now " + state.settings.rate.toFixed(1) + ".");
  }
  function setDepth(d) {
    state.settings.depth = Math.max(1, Math.min(3, d));
    syncSettings();
  }
  var DEPTH_NAMES = { 1: "concise", 2: "standard", 3: "scholarly" };

  function runCommand(text) {
    var cmd = E.parseCommand(text);
    switch (cmd.intent) {
      case "empty": reply("I did not hear a command. Say help to hear the commands."); break;
      case "brief": reply(briefText(false)); break;
      case "priorities": reply(briefText(true)); break;
      case "channel": {
        state.lastChannel = cmd.channel;
        var t = E.channelIntro(cmd.channel, state.bots);
        var links = [];
        state.bots.filter(function (b) { return b.channel === cmd.channel; }).forEach(function (b) { links = links.concat(botLinks(b)); });
        reply(t, { links: links });
        break;
      }
      case "listBots": {
        var a = state.bots.filter(function (b) { return b.channel === "academic"; }).map(function (b) { return b.name; });
        var h = state.bots.filter(function (b) { return b.channel === "honing"; }).map(function (b) { return b.name; });
        var links = [];
        state.bots.forEach(function (b) { links = links.concat(botLinks(b)); });
        reply("There are " + E.numberWord(state.bots.length) + " linked bots. Rigorously Academic Channel: " + a.join(", ") + ". Honing Channel: " + h.join(", ") + ".", { links: links });
        break;
      }
      case "advice": adviceOn(cmd.index); break;
      case "vocabulary": {
        var vb = contextBot(cmd.target);
        if (!vb && !cmd.target && state.lastChannel) vb = null;
        if (!vb && cmd.target) { reply("I could not find a bot called " + cmd.target + "."); break; }
        if (!vb) {
          var chan = state.lastChannel || "academic";
          var parts = ["Scientific Vocabulary Lens for the " + E.CHANNELS[chan] + "."];
          state.bots.filter(function (b) { return b.channel === chan; }).forEach(function (b) {
            var v = (b.vocabulary || [])[0];
            if (v) parts.push(b.name + ". " + v.term + ". " + v.definition);
          });
          reply(parts.join(" "));
          break;
        }
        state.lastBotKey = vb.key;
        reply(E.vocabularyLens(vb));
        break;
      }
      case "drill": {
        var db = contextBot(cmd.target);
        if (!db) { reply(cmd.target ? "I could not find a bot called " + cmd.target + "." : "Name a bot, for example: next drill for chess."); break; }
        state.lastBotKey = db.key;
        reply(drillText(db));
        break;
      }
      case "open": {
        var ob = E.findBot(state.bots, cmd.target);
        if (!ob) { reply("I could not find a bot called " + cmd.target + ". Say list bots to hear the linked bots."); break; }
        state.lastBotKey = ob.key;
        var links = botLinks(ob);
        var msg = ob.name + ", " + E.CHANNELS[ob.channel] + ". " + ob.focus;
        msg += links.length ? " Use the link below to open it." : " No direct link is registered for this bot yet.";
        reply(msg, { links: links });
        break;
      }
      case "register": registerBot(cmd); break;
      case "importJson": {
        try {
          var list = E.parseJsonImport(cmd.json);
          var added = importBots(list, "JSON");
          if (added.length) reply("Imported " + E.numberWord(added.length) + (added.length === 1 ? " bot: " : " bots: ") + added.map(function (b) { return b.name + " in the " + E.CHANNELS[E.normaliseChannel(b.channel) || "academic"]; }).join(", ") + ".");
        } catch (e) { reply("That JSON could not be read. Check the brackets and quotation marks."); }
        break;
      }
      case "faster": updateRate(0.1); break;
      case "slower": updateRate(-0.1); break;
      case "repeat": if (state.lastReply) reply(state.lastReply, { silent: true, forceSpeak: true }); else reply("There is nothing to repeat yet."); break;
      case "stop": stopSpeaking(); $("alerts").textContent = "Speech stopped."; break;
      case "help": reply(E.COMMAND_HELP); break;
      case "listen": setListening(cmd.on); break;
      case "depth": setDepth(state.settings.depth + cmd.delta); reply("Briefing depth is now " + state.settings.depth + ", " + DEPTH_NAMES[state.settings.depth] + "."); break;
      case "cutoff": state.settings.cutoff = cmd.value; syncSettings(); renderAll(); reply("Priority cutoff is now " + cmd.value + ". " + briefText(true)); break;
      default: reply("Sorry, I did not understand: " + cmd.text + ". Say help to hear the commands.");
    }
    return cmd;
  }

  /* ---------- listening ---------- */
  var Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  var recognition = null, listening = false, wantListening = false;

  function setListening(on) {
    if (!Rec) {
      $("mic-status").textContent = "Continuous listening is not available in this browser. Use the command field with keyboard or VoiceOver dictation instead.";
      reply("Continuous listening is not available in this browser. Use the command field with keyboard or VoiceOver dictation instead.");
      return;
    }
    wantListening = !!on;
    if (on) startRecognition(); else { listening = false; if (recognition) { try { recognition.stop(); } catch (e) {} } micUi(); }
  }
  function startRecognition() {
    if (!recognition) {
      recognition = new Rec();
      recognition.lang = "en-GB";
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.onresult = function (ev) {
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) {
            var said = ev.results[i][0].transcript;
            $("command-input").value = said;
            runCommand(said);
          }
        }
      };
      recognition.onerror = function (ev) {
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          wantListening = false;
          $("mic-status").textContent = "Microphone access was not allowed. Use the command field with dictation instead.";
        }
      };
      recognition.onend = function () {
        listening = false;
        if (wantListening) { try { recognition.start(); listening = true; } catch (e) {} }
        micUi();
      };
    }
    try { recognition.start(); listening = true; } catch (e) {}
    micUi();
  }
  function micUi() {
    var btn = $("mic-toggle");
    var on = wantListening && listening;
    btn.setAttribute("aria-pressed", wantListening ? "true" : "false");
    btn.textContent = wantListening ? "Stop continuous listening" : "Start continuous listening";
    $("mic-status").textContent = wantListening ? (on ? "Microphone listening is on. Speak a command." : "Microphone listening is starting.") : "Microphone listening is off.";
  }

  /* ---------- settings UI ---------- */
  function syncSettings() {
    $("rate-slider").value = state.settings.rate;
    $("rate-value").textContent = Number(state.settings.rate).toFixed(1);
    $("rate-slider").setAttribute("aria-valuetext", Number(state.settings.rate).toFixed(1) + " times normal speed");
    $("cutoff-slider").value = state.settings.cutoff;
    $("cutoff-value").textContent = String(state.settings.cutoff);
    $("cutoff-slider").setAttribute("aria-valuetext", state.settings.cutoff + (state.settings.cutoff === 1 ? " item" : " items"));
    $("depth-slider").value = state.settings.depth;
    $("depth-value").textContent = state.settings.depth + ", " + DEPTH_NAMES[state.settings.depth];
    $("depth-slider").setAttribute("aria-valuetext", state.settings.depth + ", " + DEPTH_NAMES[state.settings.depth]);
    $("speak-replies").checked = !!state.settings.speak;
    save(LS_SETTINGS, state.settings);
  }

  function bindUi() {
    $("command-form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var v = $("command-input").value;
      runCommand(v);
      $("command-input").value = "";
    });
    Array.prototype.forEach.call(document.querySelectorAll("#quick-commands button"), function (b) {
      b.addEventListener("click", function () { runCommand(b.getAttribute("data-command")); });
    });
    $("mic-toggle").addEventListener("click", function () { setListening(!wantListening); });
    $("stop-speech").addEventListener("click", function () { stopSpeaking(); });
    $("repeat-speech").addEventListener("click", function () { runCommand("repeat"); });
    $("rate-slider").addEventListener("input", function () { state.settings.rate = Number(this.value); syncSettings(); });
    $("rate-slider").addEventListener("change", function () { speak("Speech rate " + Number(state.settings.rate).toFixed(1)); });
    $("cutoff-slider").addEventListener("input", function () { state.settings.cutoff = Number(this.value); syncSettings(); renderAll(); });
    $("cutoff-slider").addEventListener("change", function () { reply("Priority cutoff is now " + state.settings.cutoff + ". " + briefText(true)); });
    $("depth-slider").addEventListener("input", function () { state.settings.depth = Number(this.value); syncSettings(); });
    $("depth-slider").addEventListener("change", function () { reply("Briefing depth is now " + state.settings.depth + ", " + DEPTH_NAMES[state.settings.depth] + "."); });
    $("speak-replies").addEventListener("change", function () { state.settings.speak = this.checked; syncSettings(); if (!this.checked) stopSpeaking(); });
    $("import-form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var t = $("import-input").value.trim();
      if (!t) { reply("Paste a bot as JSON first."); return; }
      runCommand(t.charAt(0) === "{" || t.charAt(0) === "[" ? t : "{" + t);
      $("import-input").value = "";
    });
    $("entry-form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var name = $("entry-bot").value.trim();
      var text = $("entry-text").value.trim();
      var bot = E.findBot(state.bots, name);
      if (!bot || !text) { reply("Please give a linked bot's name and what was discussed."); return; }
      state.entries.push({
        id: "local-entry-" + Date.now(), botId: bot.id || bot.key, botName: bot.name, channel: bot.channel,
        date: new Date().toISOString().slice(0, 10), kind: "logged-entry", title: "Logged entry for " + bot.name,
        summary: text, activePriority: 3, unfinishedDecision: 2, unfinishedNote: "Logged on this device.",
        advice: ["Revisit this entry with " + bot.name + " and decide the next step."], source: "localStorage"
      });
      save(LS_ENTRIES, state.entries);
      $("entry-bot").value = ""; $("entry-text").value = "";
      renderAll();
      reply("Saved an entry for " + bot.name + ". It is now included in the priority briefing on this device.");
    });
  }

  function handleUrlRegistration() {
    var list = E.parseAddBotParams(location.search);
    if (!list.length) return null;
    list.forEach(function (raw) {
      state.localBots = state.localBots.filter(function (b) { return E.normalise(b.name) !== E.normalise(raw.name); });
      raw.source = "url";
      state.localBots.push(raw);
    });
    save(LS_BOTS, state.localBots);
    try { history.replaceState(null, "", location.pathname); } catch (e) {}
    return list;
  }

  function init() {
    bindUi();
    syncSettings();
    Promise.all([
      fetch("bots.json", { cache: "no-cache" }).then(function (r) { return r.json(); }),
      fetch("digest.json", { cache: "no-cache" }).then(function (r) { return r.json(); })
    ]).then(function (res) {
      state.baseBots = res[0].bots || [];
      state.digest = res[1] || { items: [] };
      $("source-note").textContent = state.digest.sourceNote || "";
      $("static-note").textContent = state.digest.staticNote || "";
      var added = handleUrlRegistration();
      renderAll();
      var welcome = "Welcome to your Umbrella Bot Framework. " + E.numberWord(state.bots.length).replace(/^./, function (c) { return c.toUpperCase(); }) + " bots are linked across the Rigorously Academic Channel and the Honing Channel. Say brief me for your top priorities, or help to hear every command. You can speak into the command field using dictation.";
      if (added && added.length) welcome += " Registered from the link: " + added.map(function (b) { return b.name; }).join(", ") + ".";
      reply(welcome);
      window.UmbrellaApp.ready = true;
    }).catch(function (err) {
      reply("The bot registry or digest could not be loaded. Please reload the page.", { alert: true });
      window.UmbrellaApp.error = String(err);
    });
  }

  window.UmbrellaApp = {
    ready: false,
    state: state,
    runCommand: runCommand,
    renderAll: renderAll
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
