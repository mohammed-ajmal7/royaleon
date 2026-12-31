import type { Battle, Card, Snapshot } from "./model";

export type CardForm = "base" | "evolution" | "hero";

/** One card tied to a player, with the evidence behind it. */
export type SignatureCard = {
  card: Card;
  form: CardForm;
  /** Battles in the loaded log where this player fielded the card. */
  games: number;
  wins: number;
  losses: number;
  /** True only for the card the official profile reports as the player's favourite. */
  favourite: boolean;
};

export type PlayerSignature = {
  /** Battles that listed this player's own deck. */
  battles: number;
  favourite: SignatureCard | null;
  /** Every card the player fielded, most used first. */
  mostUsed: SignatureCard[];
  /** Tower troop guarding the current deck. */
  tower: Card | null;
};

export type SectionName = "Profile" | "Cards" | "Decks" | "Battles" | "Clan" | "Meta" | "Explore" | "Home";

const SECTIONS: readonly SectionName[] = ["Profile", "Cards", "Decks", "Battles", "Clan", "Meta", "Explore", "Home"];

/** Cards with no cut-out artwork; they show their official card image instead. */
const NO_CUTOUT = new Set(["poison", "fireball", "giantsnowball", "royalchef"]);

export function cardArtSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Transparent character artwork for a card, or null when only the framed card exists. */
export function cardCutout(name: string): string | null {
  const slug = cardArtSlug(name);
  return slug && !NO_CUTOUT.has(slug) ? `/game-art/cards/${slug}.webp` : null;
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const formOf = (card: Card): CardForm =>
  card.active === "evolution" ? "evolution" : card.active === "hero" ? "hero" : "base";

/** Spells and buildings can be favourites too, but troops read better as a standing character. */
export function isTroop(card: Pick<Card, "id" | "tower">): boolean {
  return !card.tower && Math.floor(card.id / 1_000_000) === 26;
}

type Tally = { card: Card; games: number; wins: number; losses: number; forms: Record<CardForm, number> };

function tallyCards(battles: Battle[], playerTag: string) {
  const tally = new Map<number, Tally>();
  let counted = 0;
  for (const battle of battles) {
    const own = battle.team.find((person) => person.tag === playerTag);
    if (!own?.cards.length) continue;
    counted += 1;
    const seen = new Set<number>();
    for (const card of own.cards) {
      if (card.tower || seen.has(card.id)) continue;
      seen.add(card.id);
      const entry = tally.get(card.id) ?? { card, games: 0, wins: 0, losses: 0, forms: { base: 0, evolution: 0, hero: 0 } };
      entry.games += 1;
      if (battle.outcome === "win") entry.wins += 1;
      else if (battle.outcome === "loss") entry.losses += 1;
      entry.forms[formOf(card)] += 1;
      tally.set(card.id, entry);
    }
  }
  return { tally, counted };
}

/**
 * Reads who this player is from live data only: the favourite card on the official
 * profile, plus how often each card appears in the loaded battle log.
 */
export function buildPlayerSignature(player: Snapshot, battles: Battle[] = player.battles): PlayerSignature {
  const known = new Map<number, Card>();
  for (const card of [...player.catalog, ...player.cards]) known.set(card.id, card);
  const { tally, counted } = tallyCards(battles, player.tag);

  const rawFavourite = asRecord(asRecord(player.raw).currentFavouriteCard);
  const favouriteId = typeof rawFavourite.id === "number" ? rawFavourite.id : null;

  const mostUsed = [...tally.values()]
    .map<SignatureCard>(({ card, games, wins, losses, forms }) => ({
      card: known.get(card.id) ?? card,
      form: forms.evolution > 0 && forms.evolution >= forms.hero ? "evolution" : forms.hero > 0 ? "hero" : "base",
      games,
      wins,
      losses,
      favourite: card.id === favouriteId,
    }))
    .sort((a, b) => b.games - a.games || b.wins - a.wins || a.card.name.localeCompare(b.card.name));

  const favouriteCard = favouriteId == null ? undefined : known.get(favouriteId);
  const favourite: SignatureCard | null =
    mostUsed.find((entry) => entry.favourite) ??
    (favouriteCard ? { card: favouriteCard, form: "base", games: 0, wins: 0, losses: 0, favourite: true } : null);

  const support = asRecord(player.raw).currentDeckSupportCards;
  const supportId = Array.isArray(support) ? asRecord(support[0]).id : undefined;
  const tower =
    typeof supportId === "number"
      ? player.towers.find((card) => card.id === supportId) ?? player.catalog.find((card) => card.id === supportId) ?? null
      : null;

  return { battles: counted, favourite, mostUsed, tower };
}

/** Most-used cards, padded with the current deck when the battle log is short or empty. */
export function signatureSquad(signature: PlayerSignature, deck: Card[] = [], limit = 6): SignatureCard[] {
  const squad = signature.mostUsed.slice(0, limit);
  for (const card of deck) {
    if (squad.length >= limit) break;
    if (card.tower || squad.some((entry) => entry.card.id === card.id)) continue;
    squad.push({ card, form: formOf(card), games: 0, wins: 0, losses: 0, favourite: signature.favourite?.card.id === card.id });
  }
  return squad;
}

/**
 * Gives each section its own character from the cards this player really uses, so the
 * favourite fronts the profile and a different regular fronts every other screen.
 */
export function sectionStars(
  signature: PlayerSignature | null,
  deck: Card[] = [],
): Partial<Record<SectionName, SignatureCard>> {
  if (!signature) return {};
  const line: SignatureCard[] = [];
  const add = (entry: SignatureCard | null) => {
    if (entry && !line.some((item) => item.card.id === entry.card.id)) line.push(entry);
  };
  const regulars = signatureSquad(signature, deck, 24);
  add(signature.favourite);
  for (const entry of regulars) if (isTroop(entry.card)) add(entry);
  for (const entry of regulars) if (cardCutout(entry.card.name)) add(entry);
  if (!line.length) return {};
  return Object.fromEntries(SECTIONS.map((section, index) => [section, line[index % line.length]]));
}

/** Short, factual caption for why a card is on screen. */
export function signatureCaption(entry: SignatureCard, battles: number): string {
  if (entry.favourite) return entry.games > 0 ? `Favourite · ${entry.games} of ${battles} battles` : "Favourite card";
  if (entry.games > 0) return `${entry.games} of last ${battles} battles`;
  return "In your current deck";
}

/** The card that best identifies a deck: win condition, then Champion, then the priciest troop. */
export function deckFace(cards: Card[]): Card | null {
  const pool = cards.filter((card) => !card.tower);
  return (
    pool.find((card) => card.roles.includes("Win condition")) ??
    pool.find((card) => card.rarity.toLowerCase() === "champion") ??
    pool.filter(isTroop).sort((a, b) => (b.elixir ?? 0) - (a.elixir ?? 0))[0] ??
    pool[0] ??
    null
  );
}
