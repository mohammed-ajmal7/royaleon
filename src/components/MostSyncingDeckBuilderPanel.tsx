"use client";

import { useEffect, useState } from "react";
import { levelOf, type ForgeCard } from "../lib/battle/forge";
import { partnersIn, pairsOf, PARTNERS_AT, syncOf } from "../lib/battle/partners";
import { PARTNERS_FROM } from "../lib/battle/partnerTable";
import type { Card } from "../lib/model";
import { CardWishes } from "./CardPicker";
import { BuilderLayout, ChoicePills, FinderIntro } from "./FinderKit";
import { ForgeButton, ForgeDecks, forgeCard, useForgeDecks, type ForgeBuilderProps } from "./ForgeDecks";
import { pairSection } from "./ForgeReport";
import { Handshake, Lock, Sparkles, Trophy, Unlock, Users } from "./GameGlyphs";
import { GameElixirIcon } from "./GameIcons";
import type { GraphicalSelectOption } from "./GraphicalSelect";

const TEAMS: GraphicalSelectOption<number>[] = [
  { value: 70, label: "Good team", subtitle: "More teamwork than 70 of 100 real decks. Leaves the most room for your best cards.", icon: <Handshake size={18} /> },
  { value: 80, label: "Close team", subtitle: "More teamwork than 80 of 100 real decks.", icon: <Users size={18} /> },
  { value: 90, label: "Perfect team", subtitle: "More teamwork than 90 of 100 real decks: the well-known classics.", icon: <Trophy size={18} /> },
];
const COSTS = [0, 2.8, 3.1, 3.4, 3.8, 4.2].map((value) => ({ value, label: value ? `≤ ${value.toFixed(1)}` : "Any elixir" }));
const DECKS = 50, PAGE = 5;

/** Locked cards join as if they were at the level of the deck in use. */
function lockedCards({ cards, catalog, inGameDeck }: ForgeBuilderProps): { extra: ForgeCard[]; level: number } {
  const owned = new Set(cards.filter((card) => card.owned && card.level !== null).map((card) => card.id));
  const deck = (inGameDeck.some((card) => card.level !== null) ? inGameDeck : cards).filter((card): card is Card & { level: number } => !card.tower && card.level !== null);
  const level = Math.max(1, Math.round(levelOf(deck)));
  return { level, extra: catalog.filter((card) => !card.tower && card.elixir !== null && !owned.has(card.id)).map((card) => forgeCard(card, level, true)) };
}

/** Decks whose cards real players put together, ranked by how often they win their test matches. */
export function MostSyncingDeckBuilderPanel(props: ForgeBuilderProps) {
  const { cards, playerTag } = props;
  const [pool, setPool] = useState<"all" | "unlocked">("unlocked");
  const [team, setTeam] = useState(70);
  const [cost, setCost] = useState(0);
  const [include, setInclude] = useState<number[]>([]);
  const [exclude, setExclude] = useState<number[]>([]);
  const forge = useForgeDecks("syncing", props), { clear, search: { busy } } = forge;
  useEffect(() => { setInclude([]); setExclude([]); }, [playerTag]);
  const change = <T,>(set: (value: T) => void) => (value: T) => { set(value); clear(); };
  const locked = lockedCards(props), unlocked = cards.filter((card) => card.owned && !card.tower).length, all = pool === "all";
  const find = () => void forge.find({ include, exclude, maxElixir: cost || 9, rules: { sync: team }, team: 0.3, decks: DECKS, ...(all ? { extra: locked.extra, select: false } : {}) });

  return (
    <BuilderLayout
      name="Most Syncing Decks"
      className="ri-sync-panel"
      batch={forge.found?.result}
      summary={`${TEAMS.find((option) => option.value === team)?.label} · ${all ? "all cards" : "unlocked only"} · ${COSTS.find((option) => option.value === cost)?.label.toLowerCase()}`}
      intro={<FinderIntro star={2} fallback="Goblin Gang" title="Most Syncing Decks" blurb="Up to 50 decks of cards that real players put together, ranked by how often they win their test matches." />}
      action={<ForgeButton forge={forge} label="Find my best teams" onClick={find} />}
      stage={(
        <ForgeDecks
          forge={forge}
          label="Synced decks"
          again={find}
          pageSize={PAGE}
          note={(deck) => `Teamwork ${Math.round(syncOf(deck.fighter.cards))}`}
          info={all && locked.extra.length > 0 ? `Cards you have not unlocked play at level ${locked.level}, the average of your deck.` : undefined}
          idle={{ character: "Goblin Gang", label: "Your best teams land here", hint: "Press the button. Only decks whose cards belong together may play, and the ones that win the most test matches come first." }}
          extras={(deck, { shown, faceOf }) => {
            const own = deck.fighter.cards, sync = Math.round(syncOf(own)), pairs = pairsOf(own).filter((pair) => pair.times >= PARTNERS_AT).length;
            const missing = shown.filter((card) => !card.owned).length, partners = new Map(own.map((card) => [card.id, partnersIn(own, card.id)]));
            const names = new Map(shown.map((card) => [card.id, card.name]));
            return {
              why: `More teamwork than ${sync} of 100 real decks. It won ${Math.round((100 * deck.tally.won) / deck.tally.games)} of 100 test matches; real players are harder to predict, so expect about ${Math.round(deck.chance * 100)}.`,
              tags: [missing ? { label: `${missing} locked`, tone: "warn", icon: <Lock size={13} aria-hidden="true" /> } : { label: "All unlocked", tone: "good", icon: <Unlock size={13} aria-hidden="true" /> }],
              stats: [{ label: "Teamwork", value: `${sync}/100`, pct: sync }, { label: "Partner pairs", value: `${pairs}/28`, pct: (100 * pairs) / 28 }],
              useLabel: missing ? "Preview deck" : undefined,
              tileNote: (card) => { const count = partners.get(card.id)?.length ?? 0; return `${count} ${count === 1 ? "partner" : "partners"}`; },
              tileTitle: (card) => { const list = partners.get(card.id) ?? []; return list.length ? `${card.name} goes with ${list.map((other) => names.get(other.id)).join(", ")}` : undefined; },
              sections: [pairSection(deck, faceOf)],
            };
          }}
        >
          <p>Two cards are partners when players put them in one deck at least {PARTNERS_AT} times as often as chance would, counted over {PARTNERS_FROM.decks.toLocaleString("en-US")} real decks. Teamwork is the average over all 28 pairs of a deck. Teamwork alone does not win: players who switched to a closer team did not win more because of it. That is why the decks are ranked by win chance.</p>
        </ForgeDecks>
      )}
    >
      <CardWishes cards={cards} include={include} exclude={exclude} disabled={busy} onChange={(next) => { setInclude(next.include); setExclude(next.exclude); clear(); }} />
      <ChoicePills label={<><Handshake size={15} aria-hidden="true" /> Teamwork</>} ariaLabel="Teamwork" value={team} options={TEAMS} disabled={busy} onChange={change(setTeam)} />
      <ChoicePills
        label="Card pool"
        ariaLabel="Card pool filter"
        value={pool}
        disabled={busy}
        options={[
          { value: "unlocked", label: `Unlocked only (${unlocked})`, subtitle: "Only decks you can play right now.", icon: <Unlock size={18} /> },
          { value: "all", label: `All cards (${unlocked + locked.extra.length})`, subtitle: "Shows locked cards too, so you can plan ahead.", icon: <Sparkles size={18} /> },
        ]}
        onChange={change(setPool)}
      />
      <ChoicePills label={<><GameElixirIcon size={18} /> Average elixir</>} ariaLabel="Max average elixir filter" value={cost} options={COSTS} disabled={busy} note={cost ? `Only decks that average ${cost.toFixed(1)} elixir or less.` : "Decks of every cost."} onChange={change(setCost)} />
    </BuilderLayout>
  );
}
