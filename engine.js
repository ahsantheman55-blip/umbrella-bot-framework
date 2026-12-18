/* Umbrella Bot Framework core logic. Shared by the browser page and the Node tests. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.UmbrellaEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var CHANNELS = {
    academic: "Rigorously Academic Channel",
    honing: "Honing Channel"
  };

  var ORDINALS = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
    first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6,
    "1": 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6,
    won: 1, to: 2, too: 2, for: 4, tree: 3
  };

  function normalise(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/[\u2018\u2019']/g, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normaliseChannel(value) {
    var v = normalise(value);
    if (!v) return null;
    if (/^(academic|rigorously academic|rigorously academic channel|academic channel|the academic channel|the academic)$/.test(v)) return "academic";
    if (/^(honing|honing channel|the honing channel|the honing|hone)$/.test(v)) return "honing";
    if (v.indexOf("academic") !== -1) return "academic";
    if (v.indexOf("hon") === 0 || v.indexOf("honing") !== -1) return "honing";
    return null;
  }

  function slugify(name) {
    return normalise(name).replace(/\s+/g, "-") || "bot";
  }

  function agentLink(id) {
    return id ? "grokbot://app/v1/agent?id=" + encodeURIComponent(id) : null;
  }

  function defaultVocabulary(channel, focus) {
    if (channel === "honing") {
      return [
        { term: "Deliberate practice", definition: "Practice aimed at a specific weakness, with immediate feedback and repetition just beyond current comfort." },
        { term: "Feedback loop", definition: "A cycle in which the result of an attempt is measured and used to adjust the next attempt." }
      ];
    }
    return [
      { term: "Operational definition", definition: "A definition stated in terms of how something is observed or measured, so it can be checked." },
      { term: "Causal mechanism", definition: "The specific chain of processes by which one thing brings about another." },
      { term: "Primary source", definition: "Evidence produced at the time of the events or by the original author, as opposed to later commentary." }
    ];
  }

  function defaultDrills(channel) {
    if (channel === "honing") return ["Choose one narrow weakness in this skill and practise it for ten focused minutes with feedback."];
    return ["Ask this bot for its subject's central questions, then ask for one key term defined precisely."];
  }

  /* Turn any bot description (from bots.json, voice, URL or JSON import) into a complete record. */
  function makeBotRecord(input, source) {
    var name = String(input.name || "").trim();
    var channel = normaliseChannel(input.channel) || "academic";
    var id = input.id ? String(input.id).trim() : null;
    if (id && !/^[A-Za-z0-9-]{3,80}$/.test(id)) id = null;
    var focus = String(input.focus || "").trim() || ("Focus to be set with " + name + ".");
    var rec = {
      id: id,
      key: id || ("local-" + slugify(name)),
      name: name,
      channel: channel,
      aliases: Array.isArray(input.aliases) ? input.aliases.map(String) : [],
      focus: focus,
      appUrl: input.appUrl || null,
      appLabel: input.appLabel || null,
      added: input.added || new Date().toISOString().slice(0, 10),
      source: source || "registry",
      vocabulary: Array.isArray(input.vocabulary) && input.vocabulary.length ? input.vocabulary : defaultVocabulary(channel, focus),
      drills: Array.isArray(input.drills) && input.drills.length ? input.drills : defaultDrills(channel)
    };
    return rec;
  }

  function sameBot(a, b) {
    if (a.id && b.id && a.id === b.id) return true;
    return normalise(a.name) === normalise(b.name);
  }

  /* Merge base registry with extra lists (localStorage, URL, imports). Later entries update earlier ones. */
  function mergeRegistry(baseBots, extraLists) {
    var out = (baseBots || []).map(function (b) { var r = makeBotRecord(b, "bots.json"); r.vocabulary = b.vocabulary || r.vocabulary; r.drills = b.drills || r.drills; return r; });
    (extraLists || []).forEach(function (list) {
      (list || []).forEach(function (raw) {
        if (!raw || !raw.name) return;
        var rec = makeBotRecord(raw, raw.source || "local");
        var idx = -1;
        for (var i = 0; i < out.length; i++) if (sameBot(out[i], rec)) { idx = i; break; }
        if (idx === -1) out.push(rec);
        else {
          var prev = out[idx];
          out[idx] = Object.assign({}, prev, {
            channel: raw.channel ? rec.channel : prev.channel,
            focus: raw.focus ? rec.focus : prev.focus,
            id: rec.id || prev.id,
            appUrl: rec.appUrl || prev.appUrl
          });
          out[idx].key = out[idx].id || prev.key;
        }
      });
    });
    return out;
  }

  function findBot(bots, query) {
    var q = normalise(query).replace(/\b(the|bot)\b/g, " ").replace(/\s+/g, " ").trim();
    if (!q) return null;
    var best = null, bestScore = 0;
    bots.forEach(function (b) {
      var names = [b.name].concat(b.aliases || []).map(function (n) { return normalise(n).replace(/\b(the|bot)\b/g, " ").replace(/\s+/g, " ").trim(); });
      names.forEach(function (n) {
        if (!n) return;
        var s = 0;
        if (n === q) s = 100;
        else if (q.indexOf(n) !== -1 && n.length >= 3) s = 50 + n.length;
        else if (n.indexOf(q) !== -1 && q.length >= 3) s = 40 + q.length;
        if (s > bestScore) { bestScore = s; best = b; }
      });
    });
    return best;
  }

  /* Parse ?addBot=... Accepts JSON, "Name|channel|focus|id", or a plain name with &channel= &focus= &id=. */
  function parseAddBotParams(search) {
    var params = new URLSearchParams(String(search || "").replace(/^\?/, ""));
    var values = params.getAll("addBot");
    var result = [];
    values.forEach(function (raw) {
      raw = String(raw || "").trim();
      if (!raw) return;
      var obj = null;
      if (raw.charAt(0) === "{") {
        try { obj = JSON.parse(raw); } catch (e) { obj = null; }
      }
      if (!obj && raw.indexOf("|") !== -1) {
        var parts = raw.split("|").map(function (p) { return p.trim(); });
        obj = { name: parts[0], channel: parts[1], focus: parts[2], id: parts[3] };
      }
      if (!obj) obj = { name: raw };
      if (!obj.channel && params.get("channel")) obj.channel = params.get("channel");
      if (!obj.focus && params.get("focus")) obj.focus = params.get("focus");
      if (!obj.id && params.get("id") && values.length === 1) obj.id = params.get("id");
      if (obj.name) { obj.source = "url"; result.push(obj); }
    });
    return result;
  }

  /* Parse a JSON import: an array of bots, {bots:[...]}, or a single bot. */
  function parseJsonImport(text) {
    var data = JSON.parse(text);
    var list = Array.isArray(data) ? data : (data && Array.isArray(data.bots) ? data.bots : [data]);
    return list.filter(function (b) { return b && b.name; }).map(function (b) { b.source = "import"; return b; });
  }

  function daysBetween(a, b) {
    var da = Date.parse(a + "T00:00:00Z"), db = Date.parse(b + "T00:00:00Z");
    if (isNaN(da) || isNaN(db)) return 30;
    return Math.max(0, Math.round((db - da) / 86400000));
  }

  function round1(x) { return Math.round(x * 10) / 10; }

  /* Score every digest item transparently. */
  function scoreItems(items, bots, asOf) {
    var byId = {};
    bots.forEach(function (b) { if (b.id) byId[b.id] = b; byId[b.key] = b; });
    var byName = {};
    bots.forEach(function (b) { byName[normalise(b.name)] = b; });
    return (items || []).map(function (it) {
      var bot = byId[it.botId] || byName[normalise(it.botName)] || null;
      var channel = bot ? bot.channel : (normaliseChannel(it.channel) || "academic");
      var age = daysBetween(it.date, asOf);
      var recency = Math.max(0, 10 - age) / 10 * 4;
      var active = Math.max(0, Math.min(5, Number(it.activePriority) || 0)) / 5 * 3;
      var unfinished = Math.max(0, Math.min(5, Number(it.unfinishedDecision) || 0)) / 5 * 3;
      return {
        item: it,
        bot: bot,
        botName: bot ? bot.name : (it.botName || "Unknown bot"),
        channel: channel,
        ageDays: age,
        parts: { recency: round1(recency), activePriority: round1(active), unfinishedDecision: round1(unfinished) },
        baseScore: round1(recency + active + unfinished)
      };
    });
  }

  /* Greedy selection of the top N with a channel-balance bonus of 1.0 for the channel with fewer picks so far. */
  function narrow(items, bots, asOf, cutoff) {
    var n = Math.max(1, Math.min(6, Number(cutoff) || 3));
    var scored = scoreItems(items, bots, asOf);
    var remaining = scored.slice();
    var picked = [];
    var counts = { academic: 0, honing: 0 };
    while (picked.length < n && remaining.length) {
      var bothChannels = scored.some(function (s) { return s.channel === "academic"; }) && scored.some(function (s) { return s.channel === "honing"; });
      var bestIdx = 0, bestVal = -Infinity, bestBonus = 0;
      remaining.forEach(function (s, i) {
        var other = s.channel === "academic" ? "honing" : "academic";
        var bonus = bothChannels && counts[s.channel] < counts[other] ? 1.0 : 0;
        var val = s.baseScore + bonus;
        if (val > bestVal + 1e-9 || (Math.abs(val - bestVal) < 1e-9 && s.ageDays < remaining[bestIdx].ageDays)) {
          bestVal = val; bestIdx = i; bestBonus = bonus;
        }
      });
      var chosen = remaining.splice(bestIdx, 1)[0];
      counts[chosen.channel]++;
      picked.push(Object.assign({}, chosen, { channelBalance: bestBonus, totalScore: round1(chosen.baseScore + bestBonus), rank: picked.length + 1 }));
    }
    return picked;
  }

  function explainScore(p) {
    return "Score " + p.totalScore.toFixed(1) + " out of 11: recency " + p.parts.recency.toFixed(1) + " of 4, active priority " + p.parts.activePriority.toFixed(1) + " of 3, unfinished decision " + p.parts.unfinishedDecision.toFixed(1) + " of 3, channel balance " + p.channelBalance.toFixed(1) + " of 1.";
  }

  function formatDate(d) {
    var months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ""));
    if (!m) return String(d || "an unknown date");
    return Number(m[3]) + " " + months[Number(m[2]) - 1] + " " + m[1];
  }

  var NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  function numberWord(n) { return NUMBER_WORDS[n] || String(n); }

  /* Advice for one narrowed item at a given depth (1 concise, 2 standard, 3 scholarly). */
  function adviceFor(p, depth) {
    var it = p.item;
    var d = Math.max(1, Math.min(3, Number(depth) || 2));
    var lines = [];
    lines.push("Item " + numberWord(p.rank) + ". " + p.botName + ", " + CHANNELS[p.channel] + ". " + it.title + ".");
    var advice = it.advice || [];
    if (d === 1) {
      lines.push(advice[0] || ("Open " + p.botName + " and ask where you left off."));
    } else {
      lines.push(it.summary);
      if (it.unfinishedNote && Number(it.unfinishedDecision) >= 2) lines.push(it.unfinishedNote);
      advice.forEach(function (a, i) { lines.push("Advice " + numberWord(i + 1) + ": " + a); });
      if (p.bot && p.channel === "honing" && p.bot.drills && p.bot.drills.length) lines.push("Next drill: " + p.bot.drills[0]);
    }
    if (d === 3) {
      if (it.adviceScholarly) lines.push("Scholarly note: " + it.adviceScholarly);
      if (p.bot && p.bot.vocabulary && p.bot.vocabulary.length) {
        var v = p.bot.vocabulary.slice(0, 2).map(function (x) { return x.term + ": " + x.definition; });
        lines.push("Vocabulary lens: " + v.join(" "));
      }
      lines.push(explainScore(p));
    }
    return lines.join(" ");
  }

  function channelIntro(channel, bots) {
    var list = bots.filter(function (b) { return b.channel === channel; });
    var names = list.map(function (b) { return b.name; });
    if (channel === "academic") {
      return "Rigorously Academic Channel. This channel upgrades you into subjects you know little about, using precise scientific and analytical vocabulary for historical, artistic and social topics, such as hydrology and supply-line throughput in military history, structural acoustics and prosody in literature and music, and game theory and institutional incentives in social questions. It holds " + numberWord(list.length) + " bots: " + names.join(", ") + ". Say vocabulary lens to hear the precise terms for a bot.";
    }
    return "Honing Channel. This channel sharpens skills you already have decent ability in, with deliberate practice and a concrete next drill each time. It holds " + numberWord(list.length) + " bots: " + names.join(", ") + ". Say next drill to hear a practice drill.";
  }

  function vocabularyLens(bot) {
    var v = bot.vocabulary || [];
    var lines = ["Scientific Vocabulary Lens for " + bot.name + ", " + CHANNELS[bot.channel] + "."];
    v.forEach(function (x) { lines.push(x.term + ". " + x.definition); });
    return lines.join(" ");
  }

  /* Voice and typed command parser. Returns {intent, ...}. */
  function parseCommand(text) {
    var raw = String(text || "").trim();
    var t = normalise(raw);
    if (!t) return { intent: "empty" };
    if (/^(\{|\[)/.test(raw)) return { intent: "importJson", json: raw };

    var m;
    m = /^(?:please )?(?:register|add|plug in|plugin)(?: a| the)?(?: new)? bot(?: called| named)? (.+)$/.exec(t);
    if (m) {
      var rest = m[1];
      var channel = null, focus = "", id = null;
      var idm = /\b(?:with )?(?:id|agent id) ([a-z0-9]{8}(?: [a-z0-9]{4}){3} [a-z0-9]{12}|[a-z0-9-]{6,80})\b/.exec(rest);
      if (idm) { id = idm[1].replace(/\s+/g, "-"); rest = rest.replace(idm[0], " ").replace(/\s+/g, " ").trim(); }
      var fm = /\b(?:for|about|focused on|covering) (.+)$/.exec(rest);
      if (fm) { focus = fm[1].trim(); rest = rest.slice(0, fm.index).trim(); }
      var cm = /\b(?:in|into|on|to|under)(?: the)? (rigorously academic|academic|honing)(?: channel)?\b/.exec(rest);
      if (cm) { channel = normaliseChannel(cm[1]); rest = (rest.slice(0, cm.index) + " " + rest.slice(cm.index + cm[0].length)).replace(/\s+/g, " ").trim(); }
      var name = rest.replace(/\b(in|into|on|to|under|the|channel)\b\s*$/g, "").trim();
      if (name && !/\bbot$/.test(name)) name = name + " Bot";
      name = name.replace(/\b\w/g, function (c) { return c.toUpperCase(); });
      return { intent: "register", name: name, channel: channel, focus: focus, id: id };
    }

    m = /^(?:advice|help|advise me|tell me more|more)(?: on| about| for)?(?: item)?(?: number)? (\w+)$/.exec(t);
    if (m && ORDINALS[m[1]]) return { intent: "advice", index: ORDINALS[m[1]] };
    m = /^(?:item) (\w+)(?: advice)?$/.exec(t);
    if (m && ORDINALS[m[1]]) return { intent: "advice", index: ORDINALS[m[1]] };

    m = /^(?:vocabulary lens|scientific vocabulary lens|vocabulary|lens)(?: for| on| about)?\s*(.*)$/.exec(t);
    if (m) return { intent: "vocabulary", target: m[1].trim() };
    m = /^(?:next drill|drill|practice drill|drills)(?: for| on)?\s*(.*)$/.exec(t);
    if (m) return { intent: "drill", target: m[1].trim() };

    if (/^(?:start listening|listen|continuous listening on|start continuous listening)$/.test(t)) return { intent: "listen", on: true };
    if (/^(?:stop listening|continuous listening off|stop continuous listening)$/.test(t)) return { intent: "listen", on: false };
    m = /^(?:open|go to|launch|start)(?: the)? (.+?)(?: bot)?$/.exec(t);
    if (m && !/^(academic|honing)/.test(m[1])) return { intent: "open", target: m[1].trim() };

    if (/^(brief me|brief|briefing|give me a brief|umbrella brief|what s new|whats new)$/.test(t)) return { intent: "brief" };
    if (/^(top priorities|priorities|my priorities|top priority|priority list)$/.test(t)) return { intent: "priorities" };
    if (/^(academic channel|rigorously academic channel|academic|the academic channel|go to academic channel|show academic channel)$/.test(t)) return { intent: "channel", channel: "academic" };
    if (/^(honing channel|honing|the honing channel|go to honing channel|show honing channel)$/.test(t)) return { intent: "channel", channel: "honing" };
    if (/^(list bots|list the bots|bots|list all bots|what bots|which bots|show bots)$/.test(t)) return { intent: "listBots" };
    if (/^(faster|speak faster|speed up)$/.test(t)) return { intent: "faster" };
    if (/^(slower|speak slower|slow down)$/.test(t)) return { intent: "slower" };
    if (/^(repeat|say again|repeat that|again)$/.test(t)) return { intent: "repeat" };
    if (/^(stop|stop speaking|quiet|be quiet|silence|shut up)$/.test(t)) return { intent: "stop" };
    if (/^(help|commands|what can i say|list commands)$/.test(t)) return { intent: "help" };
    if (/^(start listening|listen|continuous listening on)$/.test(t)) return { intent: "listen", on: true };
    if (/^(stop listening|continuous listening off)$/.test(t)) return { intent: "listen", on: false };
    if (/^(deeper|more depth|increase depth)$/.test(t)) return { intent: "depth", delta: 1 };
    if (/^(shallower|less depth|decrease depth)$/.test(t)) return { intent: "depth", delta: -1 };
    m = /^(?:set )?(?:priority )?cutoff(?: to)? (\w+)$/.exec(t);
    if (m && ORDINALS[m[1]]) return { intent: "cutoff", value: ORDINALS[m[1]] };
    return { intent: "unknown", text: raw };
  }

  var COMMAND_HELP = "You can say: Brief me. Top priorities. Academic channel. Honing channel. List bots. Advice on item one, two or three. Vocabulary lens, or vocabulary lens for Saladin. Next drill. Open Saladin, or open any bot by name. Register bot, followed by a name, in academic or honing, optionally followed by for and a focus. Faster. Slower. Repeat. Stop. Start listening. Stop listening.";

  return {
    CHANNELS: CHANNELS,
    COMMAND_HELP: COMMAND_HELP,
    normalise: normalise,
    normaliseChannel: normaliseChannel,
    makeBotRecord: makeBotRecord,
    mergeRegistry: mergeRegistry,
    findBot: findBot,
    parseAddBotParams: parseAddBotParams,
    parseJsonImport: parseJsonImport,
    scoreItems: scoreItems,
    narrow: narrow,
    explainScore: explainScore,
    adviceFor: adviceFor,
    channelIntro: channelIntro,
    vocabularyLens: vocabularyLens,
    parseCommand: parseCommand,
    formatDate: formatDate,
    numberWord: numberWord,
    agentLink: agentLink
  };
});
