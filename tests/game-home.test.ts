import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { api, clearCache } from "../server/service";
import { publicGame } from "../server/publicGame";
import { ArenaDock, MyArenaTabs, VisitBar } from "../src/components/ArenaNav";
import { VaultProvider } from "../src/components/VaultKit";
import { HomePage } from "../src/components/HomePage";
import { PlayerGate } from "../src/components/PlayerGate";
import { cardKind, galleryCards, type GameHome } from "../src/lib/gameHome";

const art = { medium: "https://api-assets.clashroyale.com/cards/300/a.png" };
const CARDS = {
  items: [
    { id: 26000000, name: "Knight", rarity: "common", elixirCost: 3, maxLevel: 16, maxEvolutionLevel: 3, iconUrls: { ...art, evolutionMedium: "https://api-assets.clashroyale.com/e.png", heroMedium: "https://api-assets.clashroyale.com/h.png" } },
    { id: 27000000, name: "Cannon", rarity: "common", elixirCost: 3, maxLevel: 16, iconUrls: art },
    { id: 28000011, name: "The Log", rarity: "legendary", elixirCost: 2, maxLevel: 8, iconUrls: art },
    { nonsense: true },
  ],
  supportItems: [{ id: 159000000, name: "Tower Princess", rarity: "common", maxLevel: 16, iconUrls: art }],
};
const answer: Record<string, unknown> = {
  "/cards": CARDS,
  "/events": [{ eventTag: "#1", title: "Classic Challenge", description: null }, { eventTag: "#2" }],
  "/locations/global/pathoflegend/players": { items: [{ tag: "#P89P2JYUP", name: "VanguardX", rank: 1, eloRating: 3428, clan: { name: "happy" } }] },
  "/locations/global/rankings/clans": { items: [{ tag: "#RYG", name: "Top", rank: 1, clanScore: 140000, members: 50, location: { name: "Ecuador" } }] },
};
const load = async (path: string) => {
  const found = answer[path.split("?")[0]];
  if (!found) throw new Error("down");
  return { at: Date.now(), value: found };
};
const noop = () => {};
const home = (game: GameHome | null, extra = {}) => renderToStaticMarkup(createElement(HomePage, {
  game, gameLoading: !game, gameError: "", onRetry: noop, player: null, own: null, winRate: null, loading: false, visiting: false, savedCount: 0,
  onLoad: noop, onReturn: noop, onVisit: noop, onOpenClan: noop, onOpenBoard: noop, onOpenTab: noop, onOpenVault: noop, onSelectCard: noop, ...extra,
}));

test("Home data comes from public sources, and a failed source is empty with a warning", async () => {
  const game = await publicGame(load);
  assert.deepEqual(game.cards.map((card) => card.name), ["Knight", "Cannon", "The Log", "Tower Princess"]);
  assert.ok(game.cards.every((card) => !card.owned && card.level === null));
  assert.deepEqual(game.events, [{ id: "#1", title: "Classic Challenge", description: "" }]);
  assert.equal(game.players[0].rating, 3428);
  assert.equal(game.clans[0].place, "Ecuador");
  assert.deepEqual(game.wars, []);
  assert.deepEqual(game.warnings, ["Top war clans are unavailable right now."]);
});

test("the gallery sorts cards by kind and form", async () => {
  const { cards } = await publicGame(load);
  const names = (filter: Parameters<typeof galleryCards>[1], query = "") => galleryCards(cards, filter, query).map((card) => card.name);
  assert.deepEqual(names("Buildings"), ["Cannon"]);
  assert.deepEqual(names("Spells"), ["The Log"]);
  assert.deepEqual(names("Tower Troops"), ["Tower Princess"]);
  assert.deepEqual(names("Evolutions"), ["Knight"]);
  assert.deepEqual(names("Heroes"), ["Knight"]);
  assert.deepEqual(names("All", "kni"), ["Knight"]);
  assert.equal(names("All").at(-1), "Tower Princess");
  assert.equal(cardKind({ id: 26000000, tower: false }), "Troops");
});

test("Home shows the game to a guest and offers a section of their own", async () => {
  const html = home(await publicGame(load));
  for (const text of ["Everything Clash Royale", "Your own arena", "Live in the game now", "Every card", "Top players", "VanguardX", "Top clans"]) assert.ok(html.includes(text), text);
  assert.match(html, /The game isn’t publishing this list right now/);
  assert.doesNotMatch(html, /Not owned/i);
  assert.match(home(null), /Loading the live game/);
  // A returning player gets a way back to their own arena even while someone else is open.
  assert.match(home(null, { visiting: true, own: { tag: "#VUYRP9GQL", name: "aju", trophies: 5268 } }), /aju’s arena[\s\S]*Back to my arena/);
});

test("My Arena holds the player's pages, and a visit is labelled with the way back", () => {
  const dock = renderToStaticMarkup(createElement(ArenaDock, { tab: "Battles", onOpen: noop }));
  assert.equal(dock.match(/<button/g)?.length, 5);
  assert.match(dock, /aria-current="page"[^>]*>[\s\S]*?<span>My Arena<\/span>/);
  assert.equal(renderToStaticMarkup(createElement(MyArenaTabs, { tab: "Clan", onOpen: noop })).match(/<button/g)?.length, 3);
  assert.equal(renderToStaticMarkup(createElement(MyArenaTabs, { tab: "Home", onOpen: noop })), "");
  const at = "2026-12-29T00:00:00.000Z", aju = { tag: "#VUYRP9GQL", name: "aju", savedAt: at };
  const player = { tag: "#2PP", name: "VanguardX", kingLevel: 70, trophies: 12000, clan: "NoA" };
  const bar = (activeTag: string | null, tags: typeof aju[]) => {
    const store = { vault: { activeTag, tags }, busyTags: [], open: false, note: null } as unknown as Parameters<typeof VaultProvider>[0]["store"];
    const own = tags.find((entry) => entry.tag === activeTag) ?? null;
    return renderToStaticMarkup(createElement(VaultProvider, { store, children: createElement(VisitBar, { player, own, back: "Clan", busy: false, onBack: noop, onHome: noop, onClaim: noop }) }));
  };
  assert.match(bar(aju.tag, [aju]), /Back to Clan[\s\S]*VanguardX[\s\S]*aria-pressed="false"[\s\S]*Save to vault[\s\S]*Back to aju/);
  assert.match(bar(null, []), /Save to vault[\s\S]*This is me/);
  assert.match(bar(aju.tag, [aju, { tag: "#2PP", name: "VanguardX", savedAt: at }]), /aria-pressed="true"[\s\S]*In your vault/);
  assert.match(renderToStaticMarkup(createElement(PlayerGate, { tab: "Profile", loading: false, tag: "", onLoad: noop, onOpenVault: noop })), /Claim your arena[\s\S]*Player tag/);
});

test("visiting a player never saves them as the visitor's own account", async () => {
  clearCache();
  const env = { CLASH_API_TOKEN: "test-token-not-real" };
  const fetcher: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/cards")) return Response.json({ items: CARDS.items.slice(0, 1) });
    if (url.includes("/battlelog")) return Response.json([]);
    if (url.includes("/players/")) return Response.json({ tag: "#VUYRP9GQL", name: "Visited", cards: [{ ...CARDS.items[0], level: 13, maxLevel: 16 }], currentDeck: [] });
    return Response.json({ items: [] });
  };
  const open = (visit: boolean) => api(new Request("https://x.test/api/player", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tag: "#VUYRP9GQL", visit }) }), env, fetcher);
  const visited = await open(true);
  assert.equal(visited.status, 200);
  assert.equal(visited.headers.get("set-cookie"), null);
  assert.ok((await open(false)).headers.get("set-cookie"));
  const session = readFileSync(new URL("../src/lib/useArena.ts", import.meta.url), "utf8");
  // Only a load that is not a visit may write the visitor's own account.
  assert.match(session, /if \(!visit\) localStorage\.setItem\("ri-last-player-tag"/);
  assert.match(session, /if \(!visit\) \{[\s\S]{0,420}setVault\(\{ activeTag: snap\.tag/);
  assert.equal(session.match(/activeTag: snap\.tag/g)?.length, 1);
  // The visited tag rides in the history entry, never in the address.
  assert.match(readFileSync(new URL("../src/lib/sections.ts", import.meta.url), "utf8"), /\(visit \? \{ visit \} : \{\}\)[\s\S]{0,160}\(entry, "", url\)/);
});
