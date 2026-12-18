import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Battle, Card } from "../src/lib/model";
import { rankUpgradePriorities, UpgradePriorityPanel } from "../src/components/UpgradePriorityPanel";

function makeCard(id: number, name: string, level: number, roles: string[]): Card {
  return {
    id,
    name,
    rarity: "Common",
    level,
    elixir: 3,
    owned: true,
    tower: false,
    evo: false,
    hero: false,
    active: "base",
    roles,
  };
}

function makeBattle(id: string, outcome: "win" | "loss", mode: string, teamCards: Card[]): Battle {
  return {
    id,
    time: "20261218T000000.000Z",
    mode,
    outcome,
    team: [{ tag: "#YOU", name: "You", crowns: null, cards: teamCards }],
    opponent: [{ tag: "#OPP", name: "Opp", crowns: null, cards: [] }],
  };
}

test("rankUpgradePriorities boosts frequently used high-performing cards across decks", () => {
  const musk = makeCard(1, "Musketeer", 13, ["Air defense", "Support"]);
  const knight = makeCard(2, "Knight", 13, ["Mini tank", "Ground defense"]);
  const unused = makeCard(3, "Wizard", 13, ["Air defense", "Swarm control"]);

  const deckA = [musk, knight, ...Array.from({ length: 6 }, (_, i) => makeCard(20 + i, `FillerA${i}`, 15, []))];
  const deckB = [musk, ...Array.from({ length: 7 }, (_, i) => makeCard(40 + i, `FillerB${i}`, 15, []))];

  const battles: Battle[] = [
    makeBattle("b1", "win", "Ladder", deckA),
    makeBattle("b2", "win", "Ranked", deckB),
    makeBattle("b3", "win", "Ladder", deckA),
    makeBattle("b4", "win", "Ranked", deckB),
  ];

  const ranked = rankUpgradePriorities([unused, knight, musk], deckA, 16, {
    scope: "collection",
    battles,
    playerTag: "#YOU",
  });

  assert.equal(ranked[0].card.name, "Musketeer");
  assert.equal(ranked[0].battleAppearances, 4);
  assert.equal(ranked[0].battleWinRate, 100);
  assert.match(ranked[0].reason, /Used 4×/);
  assert.equal(ranked[ranked.length - 1].card.name, "Wizard");
});

test("UpgradePriorityPanel surfaces battle intelligence selector and telemetry counts", () => {
  const musk = makeCard(1, "Musketeer", 13, ["Air defense"]);
  const battles = [makeBattle("b1", "win", "Ladder", [musk])];
  const html = renderToStaticMarkup(
    React.createElement(UpgradePriorityPanel, {
      playerTag: "#YOU",
      cards: [{ ...musk, image: "https://api-assets.clashroyale.com/cards/300/musk.png" }],
      deck: [musk],
      cap: 16,
      battles,
      rawProfile: {
        starPoints: 4200,
        totalDonations: 1850,
        cards: [{ id: 1, count: 145 }],
      },
      onSelectCard: () => {},
    }),
  );
  assert.match(html, /Battle Intelligence/);
  assert.match(html, /Sample: n=1 battles/);
  assert.match(html, /Used 1×/);
  assert.match(html, /4,200 Star Pts/);
  assert.match(html, /145 card copies/);
  assert.match(html, /145 copies/);
  assert.match(html, /ri-up-card-img/);
});
