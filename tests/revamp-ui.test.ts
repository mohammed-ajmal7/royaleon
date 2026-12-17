import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Battle, Card } from "../src/lib/model";
import { rankUpgradePriorities, UpgradePriorityPanel } from "../src/components/UpgradePriorityPanel";
import { summarizeEncounteredCards } from "../src/components/MetaPanel";
import { buildMatchupAlerts, MatchupPanel } from "../src/components/MatchupPanel";

function makeCard(overrides: Partial<Card> = {}): Card {
  return {
    id: 26000000,
    name: "Knight",
    elixir: 3,
    rarity: "Common",
    level: 13,
    owned: true,
    tower: false,
    evo: false,
    hero: false,
    active: "base",
    roles: ["Mini tank"],
    image: "",
    ...overrides,
  };
}

test("main workspace removes top-right Advanced button and moves API Explorer to footer", () => {
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  const adv = readFileSync(new URL("../src/app/advanced/page.tsx", import.meta.url), "utf8");
  const lab = readFileSync(new URL("../src/components/DeckLaboratory.tsx", import.meta.url), "utf8");

  assert.doesNotMatch(page, /ri-advanced/);
  assert.doesNotMatch(page, /\{name:"Explore"/);
  assert.match(page, /API Explorer/);
  assert.match(page, /<ClanPanel /);
  assert.match(page, /<MetaPanel /);
  assert.match(page, /<UpgradePriorityPanel /);
  assert.match(adv, /AdvancedRedirect/);
  assert.match(lab, /Matchup Lab/);
});

test("rankUpgradePriorities prioritizes active deck, win conditions, spells, and level gaps", () => {
  const hog = makeCard({ id: 1, name: "Hog Rider", level: 12, roles: ["Win condition"] });
  const fireball = makeCard({ id: 2, name: "Fireball", level: 13, roles: ["Spell"] });
  const bench = makeCard({ id: 3, name: "Goblins", level: 11, roles: ["Swarm"] });
  const capped = makeCard({ id: 4, name: "Zap", level: 16, roles: ["Spell"] });

  const ranked = rankUpgradePriorities([bench, fireball, hog, capped], [hog, fireball], 16);
  assert.deepEqual(
    ranked.map((r) => r.card.name),
    ["Hog Rider", "Fireball", "Goblins"],
  );
  assert.equal(ranked[0].inSelectedDeck, true);
});

test("summarizeEncounteredCards counts each opponent card once per battle", () => {
  const mega = makeCard({ id: 10, name: "Mega Knight" });
  const bats = makeCard({ id: 11, name: "Bats" });
  const battles: Battle[] = [
    {
      id: "b1",
      time: "20261217T000000.000Z",
      mode: "Ladder",
      outcome: "win",
      team: [{ tag: "#YOU", name: "You", crowns: null, cards: [] }],
      opponent: [
        { tag: "#O1", name: "Opp1", crowns: null, cards: [mega, bats] },
        { tag: "#O2", name: "Opp2", crowns: null, cards: [mega] },
      ],
    },
    {
      id: "b2",
      time: "20261217T000100.000Z",
      mode: "Ladder",
      outcome: "loss",
      team: [{ tag: "#YOU", name: "You", crowns: null, cards: [] }],
      opponent: [{ tag: "#O3", name: "Opp3", crowns: null, cards: [bats] }],
    },
  ];

  const counts = summarizeEncounteredCards(battles);
  assert.deepEqual(counts, [
    ["Bats", 2],
    ["Mega Knight", 1],
  ]);
});

test("buildMatchupAlerts flags air vulnerability and tank killer gaps accurately", () => {
  const myDeck = Array.from({ length: 8 }, (_, idx) =>
    makeCard({ id: 100 + idx, name: `Ground${idx}`, roles: ["Mini tank"], elixir: 4 }),
  );
  const enemyDeck = [
    makeCard({ id: 201, name: "Balloon", roles: ["Win condition"], elixir: 5 }),
    makeCard({ id: 202, name: "Golem", roles: ["Win condition"], elixir: 8 }),
    ...Array.from({ length: 6 }, (_, idx) =>
      makeCard({ id: 203 + idx, name: `Support${idx}`, roles: ["Cycle"], elixir: 2 }),
    ),
  ];

  const result = buildMatchupAlerts(myDeck, enemyDeck, 16, null);
  assert.ok(result.alerts.some((a) => a.tone === "warn" && a.text.includes("air")));
  assert.ok(result.alerts.some((a) => a.tone === "warn" && a.text.includes("tank killer")));
});

test("UpgradePriorityPanel and MatchupPanel render cleanly", () => {
  const card = makeCard({ id: 1, name: "Hog Rider", level: 12, roles: ["Win condition"] });
  const upgradeHtml = renderToStaticMarkup(
    React.createElement(UpgradePriorityPanel, {
      playerTag: "#ABC",
      cards: [card],
      deck: [card],
      cap: 16,
      onSelectCard: () => {},
    }),
  );
  assert.match(upgradeHtml, /Upgrade Priority/);
  assert.match(upgradeHtml, /Hog Rider/);

  const matchupHtml = renderToStaticMarkup(
    React.createElement(MatchupPanel, {
      deck: [],
      catalog: [card],
      cap: 16,
      mechanics: null,
      battles: [],
    }),
  );
  assert.match(matchupHtml, /Matchup Lab/);
});
