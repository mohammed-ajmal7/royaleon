"use client";

import { useDeferredValue, useMemo, useState } from "react";
import type { FormUsageStats } from "../lib/formUsageClient";
import { TRENDS } from "../lib/battle/patches";
import { ARCHER_QUEEN } from "../lib/battle/rules";
import { ARCHER_QUEEN_EVOLUTION_IMAGE, type Card } from "../lib/model";
import { FORM_MATCHES } from "../lib/upgrade/formMatches";
import { formKey } from "../lib/upgrade/formWorth";
import { HERO_VOTES, TIER_LISTS, WIN_TABLES, type FormKind } from "../lib/upgrade/formSources";
import type { FormPick } from "../lib/upgrade/forms";
import { CardFormIcon } from "./CardFormIcon";
import { ArrowUpRight, ExternalLink, Trophy } from "./GameGlyphs";
import { Button, EmptyState, Segment, Segmented, Unfold } from "./ui";
import { byTopUse, passes, topUse, topUseText, TopUseMissing, UpgradeFace, UpgradeFilters, UpgradeGroup, UpgradeMeter, UpgradeRow, UpgradeStage, wins } from "./UpgradeParts";

export type FormOwnership = "all" | "owned" | "locked";
const WORDS = {
  evolution: { one: "Evolution", many: "Evolutions", item: "shards", of: "Evolved ", spend: "Evolution Shards" },
  hero: { one: "Hero", many: "Heroes", item: "coins", of: "Hero ", spend: "Hero Coins" },
} as const;
const day = (date: string) => new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const artOf = (card: Card, kind: FormKind) => (kind === "hero" ? card.heroImage : card.evolutionImage ?? (card.id === ARCHER_QUEEN ? ARCHER_QUEEN_EVOLUTION_IMAGE : undefined)) ?? card.image;
/** Whether the deck in use wins more with it. */
const helps = (pick: FormPick) => pick.value >= 0.2;
const CoinIcon = () => <img src="/game-icons/card-forms/hero-coin.svg" alt="" />;

const names = (list: string[]) => (list.length < 2 ? list[0] ?? "other cards" : list.slice(0, -1).join(", ") + " and " + list.at(-1));

function noteOf(pick: FormPick): string {
  if (pick.status === "unlocked") return "Unlocked" + (pick.inDeck ? " · in your deck" : "");
  if (pick.status === "no-card") return "You need the card first";
  if (pick.slot === "free") return `In your deck, and a slot is free for it`;
  if (pick.slot === "replaces" && pick.replaces) return `In your deck. It would take the slot of ${WORDS[pick.replaces.form].of}${pick.replaces.card.name}`;
  if (pick.slot === "full") return `In your deck, but ${names(pick.holders)} ${pick.holders.length === 1 ? "fills" : "fill"} your special slots`;
  if (pick.share >= 5 && pick.behind < 1) return `In ${pick.share} of 100 of your matches, not in the deck you use now`;
  const parts = [pick.share >= 5 ? `In ${pick.share} of 100 of your matches` : `Needs a deck with ${pick.card.name}`];
  if (pick.behind >= 1) parts.push(`${Math.round(pick.behind)} ${Math.round(pick.behind) === 1 ? "level" : "levels"} below your deck`);
  return parts.join(" · ");
}

export function UpgradeForms({ kind, picks, strongest, usage, loading, onSelectCard }: {
  kind: FormKind;
  /** Best for this player first, and the strongest for anybody first. */
  picks: FormPick[]; strongest: FormPick[];
  usage: FormUsageStats | null; loading: boolean; onSelectCard: (card: Card) => void;
}) {
  const words = WORDS[kind];
  const [order, setOrder] = useState<"you" | "all" | "top">("you"), [owned, setOwned] = useState<FormOwnership>("all"), [query, setQuery] = useState(""), [rarity, setRarity] = useState("All");
  const search = useDeferredValue(query);
  const shown = useMemo(() => {
    const list = order === "all" ? strongest : order === "top" ? [...picks].sort((a, b) => byTopUse(topUse(usage, a.card.id, kind), topUse(usage, b.card.id, kind))) : picks;
    return list.filter((pick) => (owned === "all" || (owned === "owned") === (pick.status === "unlocked")) && passes(pick.card, search, rarity));
  }, [order, picks, strongest, usage, kind, owned, search, rarity]);
  const first = picks.find((pick) => pick.status === "open"), best = strongest.find((pick) => pick.status !== "unlocked");
  const meter = (pick: FormPick) => <UpgradeMeter label={words.item} have={pick.have} need={pick.need} tone={kind === "evolution" ? "shards" : "coins"} icon={kind === "evolution" ? <CardFormIcon form="evolution" decorative /> : <CoinIcon />} />;
  const tier = (pick: FormPick) => pick.power && <span className={"ri-ug-tier is-" + pick.power.tier.toLowerCase()} title={`${pick.power.tier} tier: number ${pick.power.rank} of ${pick.power.of}`}>{pick.power.tier}</span>;
  const trend = (pick: FormPick) => { const change = TRENDS[formKey(pick.card.id, kind)]; return change && <span className={"is-" + change.change}>{change.change === "buff" ? "Stronger" : "Weaker"} since {day(change.date)}</span>; };

  const row = (pick: FormPick, place: number) => {
    const use = topUse(usage, pick.card.id, kind);
    return (
      <UpgradeRow
        key={pick.card.id} rank={place}
        face={<UpgradeFace card={pick.card} src={artOf(pick.card, kind)} level={pick.card.level ?? undefined} elixir />}
        name={pick.card.name}
        tags={<>{tier(pick)}{pick.inDeck && <span className="is-deck">Deck</span>}{trend(pick)}</>}
        note={order === "top" && use ? topUseText(use) : noteOf(pick)}
        gain={!pick.power || (pick.status === "unlocked" && order !== "all") ? undefined : order !== "all" && helps(pick) ? <><b>{wins(pick.value)}</b><small>wins of 100 for you</small></> : <><b>{wins(pick.power.points)}</b><small>against the average</small></>}
        meter={pick.status === "unlocked" ? <span className="ri-ug-done">Unlocked</span> : meter(pick)}
      >
        {() => <FormDetails pick={pick} kind={kind} usage={use} onSelect={() => onSelectCard(pick.card)} />}
      </UpgradeRow>
    );
  };

  return (
    <>
      {first && (
        <UpgradeStage
          kicker={`Unlock this ${words.one} first`}
          card={first.card} src={artOf(first.card, kind)}
          title={words.of + first.card.name} badge={tier(first)}
          reasons={[
            ...(helps(first)
              ? [<>About <b>{first.value.toFixed(1)} more wins of 100</b> for you.</>, <>{noteOf(first)}.</>]
              : [first.inDeck ? <>{noteOf(first)}. It is still the best one to unlock next.</> : <>No {words.one} wins your deck more matches today, so this is the best one to build your next deck around.</>, ...(first.behind >= 1 ? [<>{first.card.name} is {Math.round(first.behind)} {Math.round(first.behind) === 1 ? "level" : "levels"} below your deck. Level it up first.</>] : [])]),
            ...(first.power ? [<>Number {first.power.rank} of {first.power.of} {words.many} in {first.power.opinions.length} sources from December.</>] : []),
            ...(best && best.card.id !== first.card.id ? [<>The strongest one you do not have is <b>{words.of}{best.card.name}</b>{best.inDeck ? "" : ", but you do not play that card"}.</>] : []),
          ]}
          side={meter(first)}
          next={picks.filter((pick) => pick.status === "open" && pick !== first).slice(0, 3).map((pick) => ({ card: pick.card, src: artOf(pick.card, kind), label: [pick.power && pick.power.tier + " tier", helps(pick) ? wins(pick.value) + " for you" : pick.inDeck ? "in your deck" : null].filter(Boolean).join(", ") }))}
          onSelect={onSelectCard}
        />
      )}
      <section className="ri-panel ri-ug-ranking">
        <UpgradeFilters
          query={query} onQuery={setQuery} rarity={rarity} onRarity={setRarity} rarities={[...new Set(picks.map((pick) => pick.card.rarity.toLowerCase()))]}
          title="Order and filters" summary={{ you: "Best for you", all: "Strongest", top: "Top 50 players" }[order]} active={(order === "you" ? 0 : 1) + (owned === "all" ? 0 : 1)} done={`Show ${shown.length} ${words.many}`}
        >
          <Segmented label="Order">
            <Segment active={order === "you"} onClick={() => setOrder("you")}>Best for you</Segment>
            <Segment active={order === "all"} onClick={() => setOrder("all")}>Strongest</Segment>
            <Segment active={order === "top"} onClick={() => setOrder("top")}><Trophy size={14} aria-hidden="true" /> Top 50 players</Segment>
          </Segmented>
          <Segmented label={words.many}>
            {([["all", "All"], ["locked", "Locked"], ["owned", "Unlocked"]] as const).map(([id, label]) => <Segment key={id} active={owned === id} onClick={() => setOwned(id)}>{label}</Segment>)}
          </Segmented>
        </UpgradeFilters>
        {order === "top" && !usage ? <TopUseMissing loading={loading} /> : shown.length ? (
          <UpgradeGroup
            key={order + owned + rarity + search} items={shown} first={15} render={(pick) => row(pick, (order === "all" && pick.power ? pick.power.rank : shown.indexOf(pick) + 1))}
            title={{ you: `Your order of ${words.many}`, all: `The strongest ${words.many}`, top: `${words.many} the best players win with` }[order]}
            note={{
              you: `Strong ones on cards you already play come first, when your levels keep up. ${words.spend} are rare, so a strong ${words.one} you never play is worth less to you.`,
              all: `For any deck. Matches won of 100, above or below the average ${words.one}, from all sources together. ${kind === "evolution" ? `An average Evolution wins about ${Math.round(FORM_MATCHES.usual.evolution)} more of 100 matches than the plain card.` : "An average Hero wins hardly more matches than the plain card, so choose one of the best."}`,
              top: "Sorted by the Ranked matches the top 50 players won with them.",
            }[order]}
          />
        ) : <EmptyState title={`No ${words.one} fits`} character="Goblins" action={<Button variant="secondary" onClick={() => { setQuery(""); setRarity("All"); setOwned("all"); }}>Show all {words.many}</Button>}>Try another name, rarity or choice.</EmptyState>}
      </section>
      <Sources kind={kind} />
    </>
  );
}

function FormDetails({ pick, kind, usage, onSelect }: { pick: FormPick; kind: FormKind; usage: ReturnType<typeof topUse>; onSelect: () => void }) {
  const { power } = pick;
  return (
    <>
      {power ? (
        <div className="ri-ug-opinions">
          <strong>What each source says</strong>
          <ul>
            {power.opinions.map(({ source, points, text }) => (
              <li key={source.id}>
                <a href={source.url} target="_blank" rel="noreferrer">{source.name}</a><span>{text}</span>
                <i className={points >= 0 ? "is-up" : "is-down"} aria-hidden="true"><em style={{ width: Math.min(50, Math.abs(points) * 14) + "%" }} /></i>
              </li>
            ))}
            {usage && <li><span>Top 50 players</span><span>{topUseText(usage)}</span></li>}
          </ul>
        </div>
      ) : <p>No source has judged this one yet, so it stands at the end.</p>}
      <Button variant="secondary" onClick={onSelect}>Open {pick.card.name} <ArrowUpRight size={15} aria-hidden="true" /></Button>
    </>
  );
}

function Sources({ kind }: { kind: FormKind }) {
  const sources = [FORM_MATCHES.source, ...WIN_TABLES.filter((table) => table.kind === kind), ...TIER_LISTS.filter((list) => list.kind === kind), ...(kind === "hero" ? [HERO_VOTES] : [])];
  return (
    <Unfold className="ri-ug-sources" summary={<><strong>Where this order comes from</strong><small>{sources.length} sources, {day(sources.map((source) => source.date).sort()[0])} to {day(sources.map((source) => source.date).sort().at(-1)!)}</small></>}>
      {() => (
        <div>
          <p>Win rates count 40 of 100, our own matches 30, tier lists {kind === "hero" ? "20 and players’ votes 10" : "20"}. A source that says nothing about a card is left out for that card.</p>
          <ul>{sources.map((source) => <li key={source.id + source.what}><a href={source.url} target="_blank" rel="noreferrer">{source.name} <ExternalLink size={13} aria-hidden="true" /></a><span>{source.what}. {day(source.date)}.</span></li>)}</ul>
        </div>
      )}
    </Unfold>
  );
}
