# Umbrella Bot Framework

Live page: https://ahsantheman55-blip.github.io/umbrella-bot-framework/

A voice-first umbrella layer over Ahsan's Grok Bots, built for a totally blind user who listens with VoiceOver or TalkBack in British English.

## What it does

- Rigorously Academic Channel: upgrades Ahsan into subjects he knows little about, with precise scientific and analytical vocabulary applied to historical, artistic and social topics. Each bot has a spoken Scientific Vocabulary Lens.
- Honing Channel: sharpens skills he already has decent ability in, with deliberate-practice framing and next drills.
- Umbrella Meta-Layer: reads digest.json plus entries logged in this browser, scores every record on recency (up to 4), active priority (up to 3), unfinished decision weight (up to 3) and channel balance (up to 1), and narrows them to the number set by the Priority Cutoff slider (default 3). Each item offers spoken advice.
- Auto plug-in for future bots: a bot added to bots.json, registered by voice ("Register bot History Bot in academic for medieval history"), imported as JSON, or opened through a link such as ?addBot=History%20Bot&channel=academic&focus=medieval%20history joins its channel, the priority filter, and gets a grokbot://app/v1/agent?id=ID link when an ID is known. Voice, link and JSON registrations are stored in this browser's localStorage.

## Voice commands

Brief me. Top priorities. Academic channel. Honing channel. List bots. Advice on item one (or two, three). Vocabulary lens, or vocabulary lens for Saladin. Next drill for chess. Open Saladin, or open any bot by name. Register bot NAME in academic or honing for FOCUS. Faster. Slower. Repeat. Stop. Start listening. Stop listening. Help.

## Sliders

Speech rate 0.6 to 1.8, priority cutoff 1 to 6 items, briefing depth 1 to 3 (concise, standard, scholarly).

## Data honesty and static hosting

digest.json holds verified status records from Ahsan's actual bots as of 18 December 2026. They are status records, not transcripts, and no conversations have been invented.

Because GitHub Pages is static, this page cannot read live bot transcripts by itself. Latest cross-bot discussions are brought in by refreshing digest.json in the repository, on demand or by a routine, alongside spoken or JSON entries logged in the browser.

## Files

- index.html, styles.css, app.js, engine.js (shared logic, also used by the Node tests)
- bots.json: the linked bot registry
- digest.json: verified status records
- tests/unit.test.js: Node unit tests (node --test tests/)
- tests/e2e.cjs: headless Chrome end-to-end check

No external CDNs are used.
