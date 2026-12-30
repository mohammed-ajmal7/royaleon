import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { rolesFor, type Card, type Snapshot } from "../src/lib/model";
import { buildAppNotifications } from "../src/lib/appNotifications";
import { CommandHeader } from "../src/components/CommandHeader";
import { HubShowcase } from "../src/components/HubShowcase";

function makeCard(
  id: number,
  name: string,
  elixir = 3,
  level = 15,
  extras: Partial<Card> = {},
): Card {
  return {
    id,
    name,
    rarity: "Common",
    level,
    elixir,
    owned: true,
    evo: false,
    hero: false,
    active: "base",
    tower: false,
    roles: rolesFor(name),
    image: `/cards/${name.toLowerCase().replace(/\s+/g, "-")}.png`,
    ...extras,
  };
}

const sampleDeck: Card[] = [
  makeCard(26000021, "Hog Rider", 4, 15, { evo: true }),
  makeCard(26000000, "Knight", 3, 15, { hero: true }),
  makeCard(26000064, "Firecracker", 3, 15, { evo: true }),
  makeCard(27000000, "Cannon", 3, 15),
  makeCard(28000014, "Earthquake", 3, 15),
  makeCard(28000011, "The Log", 2, 15),
  makeCard(26000010, "Skeletons", 1, 15),
  makeCard(26000030, "Ice Spirit", 1, 15),
];

const samplePlayer: Snapshot = {
  mode: "live",
  tag: "#VUYRP9GQL",
  name: "Ajmal",
  fetchedAt: "2026-12-28T07:00:00.000Z",
  trophies: 8450,
  bestTrophies: 8600,
  kingLevel: 15,
  arena: "Legendary Arena",
  clan: "Royaleon Elite",
  cards: sampleDeck,
  catalog: sampleDeck,
  deck: sampleDeck,
  towers: [],
  battles: [
    {
      id: "b1",
      time: "20261228T060000.000Z",
      mode: "Ladder",
      outcome: "win",
      trophyChange: 30,
      team: [{ tag: "#VUYRP9GQL", name: "Ajmal", crowns: 2, cards: sampleDeck }],
      opponent: [{ tag: "#OPP1", name: "Rival", crowns: 1, cards: sampleDeck }],
    },
    {
      id: "b2",
      time: "20261228T055000.000Z",
      mode: "Ladder",
      outcome: "win",
      trophyChange: 31,
      team: [{ tag: "#VUYRP9GQL", name: "Ajmal", crowns: 1, cards: sampleDeck }],
      opponent: [{ tag: "#OPP2", name: "Rival2", crowns: 0, cards: sampleDeck }],
    },
    {
      id: "b3",
      time: "20261228T054000.000Z",
      mode: "Ladder",
      outcome: "win",
      trophyChange: 29,
      team: [{ tag: "#VUYRP9GQL", name: "Ajmal", crowns: 3, cards: sampleDeck }],
      opponent: [{ tag: "#OPP3", name: "Rival3", crowns: 0, cards: sampleDeck }],
    },
  ],
  chests: [],
  raw: null,
  warnings: [],
  cap: 16,
};

test("sword pointer PNG assets exist and theme.css wires cursor + cosmic tokens", () => {
  const defaultCursorUrl = new URL("../public/brand/royaleon-cursor.png", import.meta.url);
  const hoverCursorUrl = new URL("../public/brand/royaleon-cursor-hover.png", import.meta.url);
  assert.equal(existsSync(defaultCursorUrl), true);
  assert.equal(existsSync(hoverCursorUrl), true);

  const theme = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8");
  assert.match(theme, /--royaleon-cursor-default: url\(\/brand\/royaleon-cursor\.png\) 4 3, auto/);
  assert.match(theme, /--royaleon-cursor-hover: url\(\/brand\/royaleon-cursor-hover\.png\) 4 3, pointer/);
  assert.match(theme, /font-family: "Clash Royale Display"/);
  for (const weight of ["light", "regular", "bold", "heavy"]) {
    assert.equal(existsSync(new URL(`../public/fonts/clash-royale-${weight}.otf`, import.meta.url)), true);
  }
  assert.match(theme, /html:not\(\[data-royaleon-cursor="off"\]\)/);
  assert.match(theme, /\.ri-cmd-bar/);
  assert.match(theme, /\.ri-hub-doors/);
  assert.match(theme, /\.is-frame-evo/);
  assert.match(theme, /\.is-frame-hero/);
});

test("buildAppNotifications emits boost alerts, upgrade priority, battle streaks & respects readIds", () => {
  const nowMs = Date.parse("2026-12-28T08:00:00.000Z");
  const boostedCollection = sampleDeck.map((c) =>
    c.id === 27000000
      ? {
          ...c,
          level: 10,
          boost: {
            level: 15,
            expiresAt: "2026-12-28T16:00:00.000Z",
            source: "manual",
          },
        }
      : c,
  );
  const items = buildAppNotifications({
    player: { ...samplePlayer, cards: boostedCollection },
    collection: boostedCollection,
    savedBoosts: {
      27000000: { level: 15, expiresAt: "2026-12-28T16:00:00.000Z", source: "manual" },
    },
    battles: samplePlayer.battles,
    apiReady: true,
    nowMs,
  });

  assert.ok(items.some((i) => i.title.includes("Cannon boost expiring soon")));
  assert.ok(items.some((i) => i.title.includes("3-win streak active")));
  assert.ok(items.some((i) => i.title.includes("Last match: +30 trophies")));
  assert.equal(items.every((i) => i.read === false), true);

  const readSet = new Set([items[0].id]);
  const updated = buildAppNotifications({
    player: { ...samplePlayer, cards: boostedCollection },
    collection: boostedCollection,
    savedBoosts: {
      27000000: { level: 15, expiresAt: "2026-12-28T16:00:00.000Z", source: "manual" },
    },
    battles: samplePlayer.battles,
    apiReady: true,
    nowMs,
    readIds: readSet,
  });
  assert.equal(updated.find((i) => i.id === items[0].id)?.read, true);
});

test("CommandHeader renders icon navigation, ⌘K search, cursor toggle, notifications, and account dropdown", () => {
  const html = renderToStaticMarkup(
    React.createElement(CommandHeader, {
      navItems: ["Home", "Meta", "Profile", "Battles", "Clan", "Cards", "Decks"],
      tab: "Profile",
      onSelectTab: () => {},
      player: samplePlayer,
      collection: sampleDeck,
      savedBoosts: {},
      battles: samplePlayer.battles,
      apiReady: true,
      loading: false,
      error: "",
      nowMs: Date.now(),
      tagInput: "VUYRP9GQL",
      onTagInputChange: () => {},
      onLoadTag: () => {},
      onRefresh: () => {},
      onLogout: () => {},
      onSelectCard: () => {},
    }),
  );

  assert.match(html, /Royaleon/);
  assert.match(html, /⌘K/);
  assert.match(html, /Notifications/);
  assert.match(html, /Ajmal/);
  assert.match(html, /#VUYRP9GQL · Lv 15/);
  assert.doesNotMatch(html, /<select/);
});

test("HubShowcase renders RoyaleTools-style hero for guests and compact doors+timer for loaded players", () => {
  const guestHtml = renderToStaticMarkup(
    React.createElement(HubShowcase, {
      player: null,
      collection: sampleDeck,
      loading: false,
      onSearchSubmit: () => {},
      onOpenTab: () => {},
      onSelectCard: () => {},
    }),
  );

  assert.match(guestHtml, /<h1[^>]*>Everything Clash Royale,/);
  assert.match(guestHtml, /#YOURTAG, a tool or a card/);
  assert.match(guestHtml, /Decks/);
  assert.match(guestHtml, /Cards/);
  assert.match(guestHtml, /Battles/);
  assert.match(guestHtml, /Clan &amp; Meta/);
  assert.match(guestHtml, /Next season begins in/);
  assert.match(guestHtml, /DAYS/);
  assert.doesNotMatch(guestHtml, /<select/);

  const loadedHtml = renderToStaticMarkup(
    React.createElement(HubShowcase, {
      player: samplePlayer,
      collection: sampleDeck,
      loading: false,
      onSearchSubmit: () => {},
      onOpenTab: () => {},
      onSelectCard: () => {},
    }),
  );
  assert.match(loadedHtml, /ri-hub-compact/);
  assert.match(loadedHtml, /Next season begins in/);
});

test("official Clash Royale app UI sprites exist and render across CommandHeader and HubShowcase", () => {
  const requiredSprites = [
    "battle.webp",
    "cards.webp",
    "clan.webp",
    "decks.webp",
    "trophy.webp",
    "gems.webp",
    "elixir.webp",
    "ranked.webp",
    "tournament.webp",
    "star-points.webp",
    "mastery.webp",
    "crown-blue.png",
    "crown-red.png",
    "cw-trophy.png",
    "trophy-ribbon.png",
    "experience.png",
    "chest-king.png",
    "tt-common.png",
    "tt-rare.png",
    "tt-epic.png",
    "tt-legendary.png",
  ];
  for (const file of requiredSprites) {
    assert.ok(
      existsSync(new URL(`../public/game-icons/app/${file}`, import.meta.url)),
      `Missing official Clash Royale sprite: ${file}`,
    );
  }

  const headerHtml = renderToStaticMarkup(
    React.createElement(CommandHeader, {
      navItems: ["Home", "Meta", "Profile", "Battles", "Clan", "Cards", "Decks"],
      tab: "Decks",
      onSelectTab: () => {},
      player: samplePlayer,
      collection: sampleDeck,
      savedBoosts: {},
      battles: samplePlayer.battles,
      apiReady: true,
      loading: false,
      error: "",
      nowMs: Date.now(),
      tagInput: "VUYRP9GQL",
      onTagInputChange: () => {},
      onLoadTag: () => {},
      onRefresh: () => {},
      onLogout: () => {},
      onSelectCard: () => {},
    }),
  );

  for (const sprite of ["trophy.webp", "cards.webp", "decks.webp", "battle.webp", "clan.webp", "ranked.webp"]) {
    assert.ok(headerHtml.includes(`/game-icons/app/${sprite}`), `Header missing ${sprite}`);
  }

  const hubHtml = renderToStaticMarkup(
    React.createElement(HubShowcase, {
      player: samplePlayer,
      collection: sampleDeck,
      loading: false,
      onSearchSubmit: () => {},
      onOpenTab: () => {},
      onSelectCard: () => {},
    }),
  );
  for (const sprite of ["decks.webp", "cards.webp", "battle.webp", "clan.webp"]) {
    assert.ok(hubHtml.includes(`/game-icons/app/${sprite}`), `Hub missing ${sprite}`);
  }

  // Inline function search bar & bigger menu icons (26px)
  assert.match(headerHtml, /Search functions, cards, or #TAG/);
  assert.match(headerHtml, /width="26" height="26"/);

  // Viewport lock, heading-only Clash Royale font, and compact 8-card grid CSS rules
  const theme = readFileSync(new URL("../src/app/theme.css", import.meta.url), "utf8");
  assert.match(theme, /\.ri-shell \{\s*height:\s*calc\(100dvh \/ var\(--z, 1\)\);\s*min-height:\s*0 !important;\s*overflow:\s*hidden;/);
  assert.match(theme, /\.ri-main\s*\{[\s\S]*overflow-y:\s*auto;/);
  assert.match(theme, /\.royal-app \.sidebar\s*\{[\s\S]*overflow-y:\s*auto;/);
  assert.match(theme, /\.ri-overview-deck \.ri-overview-deck-grid\s*\{[\s\S]*max-width:\s*440px;/);
  assert.doesNotMatch(theme, /\.ri-shell \*:not\(svg\)/);
});

test("a door's shine stays inside its own plate", () => {
  const battle = readFileSync(new URL("../src/app/arena/battle.css", import.meta.url), "utf8");
  // Doors let their characters lean out, so nothing would clip a strip that slides past the edge.
  assert.match(battle, /\.ri-hub-door::after \{[^}]*inset:0;[^}]*\}/);
  assert.match(battle, /\.ri-hub-door:hover::after \{ animation:battle-door-shine/);
  assert.match(battle, /@keyframes battle-door-shine \{[^@]*background-position/);
});
