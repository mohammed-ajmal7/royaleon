import { hdCardArt, hdCharacter } from "../src/lib/hdArt";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { api, clearCache } from "../server/service";
import type { Battle, Card, Snapshot } from "../src/lib/model";
import { buildPlayerSignature, cardCutout, deckFace, sectionStars, signatureCaption, signatureSquad } from "../src/lib/playerSignature";

const TAG = "#VUYRP9GQL";
const card = (id: number, name: string, extra: Partial<Card> = {}) =>
  ({ id, name, rarity: "common", roles: [], owned: true, elixir: 3, level: 11, ...extra }) as unknown as Card;

const archers = card(26000001, "Archers");
const knight = card(26000000, "Knight");
const pekka = card(26000004, "P.E.K.K.A", { elixir: 7 });
const poison = card(28000009, "Poison");
const princess = card(159000000, "Tower Princess", { tower: true });

const battle = (id: string, outcome: string, cards: Card[], tag = TAG) =>
  ({ id, outcome, time: "", mode: "Ladder", team: [{ tag, name: "aju", cards }], opponent: [] }) as unknown as Battle;

const player = (raw: unknown, battles: Battle[] = []) =>
  ({ tag: TAG, name: "aju", cards: [archers, knight, pekka, poison], catalog: [archers, knight, pekka, poison], towers: [princess], deck: [knight, poison], battles, raw }) as unknown as Snapshot;

const log = [
  battle("1", "win", [knight, poison, princess]),
  battle("2", "win", [knight, pekka]),
  battle("3", "loss", [knight, poison]),
  battle("4", "win", [archers], "#SOMEONE"),
];

test("signature takes the favourite from the official profile and counts only this player's battles", () => {
  const signature = buildPlayerSignature(player({ currentFavouriteCard: { id: archers.id, name: "Archers" }, currentDeckSupportCards: [{ id: princess.id }] }), log);
  assert.equal(signature.battles, 3);
  assert.equal(signature.favourite?.card.name, "Archers");
  assert.equal(signature.favourite?.games, 0, "a favourite that was never fielded is not credited with battles");
  assert.deepEqual(signature.mostUsed.map((entry) => [entry.card.name, entry.games, entry.wins, entry.losses]), [
    ["Knight", 3, 2, 1],
    ["Poison", 2, 1, 1],
    ["P.E.K.K.A", 1, 1, 0],
  ]);
  assert.equal(signature.tower?.name, "Tower Princess");
});

test("signature never invents a favourite or a usage count", () => {
  const signature = buildPlayerSignature(player({}), []);
  assert.equal(signature.favourite, null);
  assert.deepEqual(signature.mostUsed, []);
  assert.equal(signature.tower, null);
  const [first] = signatureSquad(signature, [knight]);
  assert.equal(first.games, 0);
  assert.equal(signatureCaption(first, signature.battles), "In your current deck");
  assert.deepEqual(sectionStars(null), {});
});

test("sections are fronted by the favourite first, then different regulars, with troops ahead of spells", () => {
  const signature = buildPlayerSignature(player({ currentFavouriteCard: { id: archers.id } }), log);
  const stars = sectionStars(signature, [knight, poison]);
  assert.equal(stars.Profile?.card.name, "Archers");
  assert.equal(stars.Cards?.card.name, "Knight");
  assert.equal(stars.Decks?.card.name, "P.E.K.K.A");
  assert.ok(!Object.values(stars).some((entry) => entry.card.name === "Poison"));
});

test("deck face prefers the win condition and copes with an empty deck", () => {
  const hog = card(26000021, "Hog Rider", { roles: ["Win condition"] });
  assert.equal(deckFace([pekka, hog])?.name, "Hog Rider");
  assert.equal(deckFace([knight, pekka, poison])?.name, "P.E.K.K.A");
  assert.equal(deckFace([]), null);
});

test("character art resolves to files that ship with the app", () => {
  const files = readdirSync(new URL("../public/game-art/cards/", import.meta.url));
  assert.ok(files.length >= 120);
  for (const name of ["P.E.K.K.A", "Mega Knight", "Archer Queen", "Tower Princess", "X-Bow", "Mini P.E.K.K.A"]) {
    const url = cardCutout(name);
    assert.ok(url && existsSync(new URL("../public" + url, import.meta.url)), name);
  }
  // Every small cut-out has its full-size twin, and every sharp card picture the app asks for ships with it.
  for (const file of files) assert.ok(existsSync(new URL("../public" + hdCharacter("/game-art/cards/" + file), import.meta.url)), file);
  const sharp = readdirSync(new URL("../public/game-art/hd/", import.meta.url));
  const folder: Record<string, string> = { c: "cards", e: "cardevolutions", h: "cardheroes" };
  for (const file of sharp) {
    const url = `https://api-assets.clashroyale.com/${folder[file[0]]}/300/${file.slice(1, -5)}rest-of-the-name.png`;
    assert.equal(hdCardArt(url), "/game-art/hd/" + file);
  }
  assert.equal(hdCardArt("https://api-assets.clashroyale.com/cards/300/newCard00rest.png"), null, "a card added later uses the official picture");
  assert.equal(cardCutout("Fireball"), null, "cards without a cut-out use the official card image");
});

const env = { CLASH_API_TOKEN: "test-api-token", VAULT_SECRET: "test-vault-hmac-secret-key" };
const ask = (tags: string[], fetcher: typeof fetch) =>
  api(new Request("https://royaleon.test/api/favourites", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tags }) }), env, fetcher);

test("favourites endpoint reports official favourites, omits failures and reuses answers", async () => {
  clearCache();
  const calls: string[] = [];
  const upstream = (async (input: RequestInfo | URL) => {
    const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
    calls.push(url);
    if (url.includes("#2PP")) return Response.json({ tag: "#2PP", currentFavouriteCard: { id: 26000004, name: "P.E.K.K.A", iconUrls: { medium: "https://api-assets.clashroyale.com/cards/300/x.png" } } });
    if (url.includes("#8QQ")) return Response.json({ tag: "#8QQ" });
    return Response.json({ reason: "notFound" }, { status: 404 });
  }) as typeof fetch;

  const response = await ask(["#2PP", "8QQ", "#9RR", "#2PP"], upstream);
  assert.equal(response.status, 200);
  const { favourites } = (await response.json()) as { favourites: Record<string, { name: string } | null> };
  assert.equal(favourites["#2PP"]?.name, "P.E.K.K.A");
  assert.equal(favourites["#8QQ"], null, "a profile with no favourite is a real answer");
  assert.ok(!("#9RR" in favourites), "a failed lookup is unknown, not empty");
  assert.equal(calls.filter((url) => url.includes("#2PP")).length, 1);

  const before = calls.length;
  await ask(["#2PP", "#8QQ"], upstream);
  assert.equal(calls.length, before, "known players are served from cache");
});

test("favourites endpoint limits the batch and keeps player tags out of URLs", async () => {
  clearCache();
  const never = (async () => { throw new Error("must not be called"); }) as typeof fetch;
  assert.equal((await ask([], never)).status, 400);
  assert.equal((await ask(Array.from({ length: 26 }, (_, i) => "#2PP" + "0289PYLQGR"[i % 10]), never)).status, 400);
  const client = readFileSync(new URL("../src/lib/playerFavourites.ts", import.meta.url), "utf8");
  assert.match(client, /method: "POST"/);
  assert.doesNotMatch(client, /favourites\?/);
});

test("footer carries every section, builder, live status and the Supercell notice", () => {
  const footer = readFileSync(new URL("../src/components/SiteFooter.tsx", import.meta.url), "utf8");
  for (const text of ["Arena map", "Deck forge", "War chest", "Official links", "Back to top", "Live game data", "Fan Content Policy", "not endorsed by Supercell"]) assert.ok(footer.includes(text), text);
  for (const id of ["global", "favourite", "collection", "syncing", "excellent"]) assert.ok(footer.includes(`id: "${id}"`), id);
});
