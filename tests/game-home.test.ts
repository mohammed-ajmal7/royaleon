import assert from "node:assert/strict";
import test from "node:test";
import { api, clearCache } from "../server/service";
import { publicGame } from "../server/publicGame";
import { cardKind, galleryCards } from "../src/lib/gameHome";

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
