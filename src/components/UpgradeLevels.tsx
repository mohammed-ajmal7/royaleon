"use client";

import { useDeferredValue, useMemo, useState } from "react";
import type { FormUsageStats } from "../lib/formUsageClient";
import type { Rival } from "../lib/battle/forge";
import { formAt } from "../lib/battle/rules";
import type { Card } from "../lib/model";
import { breakpointsOf } from "../lib/upgrade/breakpoints";
import type { KingPath, LevelPick } from "../lib/upgrade/levels";
import { LEVEL_MATCHES } from "../lib/upgrade/levelWorth";
import type { Trials } from "../lib/upgrade/tested";
import type { useUpgradeTrials } from "../lib/upgrade/useUpgradeTrials";
import { InlineLoader } from "./ArenaLoader";
import { ArrowUpRight, Coins, Crown, Layers, Swords, Trophy } from "./GameGlyphs";
import { Button, EmptyState, Fill, Notice, Segment, Segmented } from "./ui";
import { byTopUse, count, passes, topUse, topUseText, TopUseMissing, UpgradeFace, UpgradeFilters, UpgradeGroup, UpgradeMeter, UpgradeRow, UpgradeStage, wins } from "./UpgradeParts";

export type LevelScope = "all" | "collection" | "deck";
const SCOPES = [["all", "All cards", Crown], ["collection", "My cards", Layers], ["deck", "My deck", Swords]] as const;
const cardsLabel = (pick: LevelPick) => (pick.missing ? `${count(pick.missing)} more ${pick.missing === 1 ? "card" : "cards"} needed` : pick.wild ? `Ready with ${count(pick.wild)} Wild Cards` : "You have the cards");

/** Why this card, in one line. */
function noteOf(pick: LevelPick, king: KingPath | null): string {
  if (pick.when === "locked") return "Not in your collection yet";
  if (pick.when === "max") return `Highest level reached`;
  if (pick.when === "cheap") return `+1 Collection Level for ${count(pick.gold)} gold`;
  if (pick.when === "save") return `${pick.inDeck ? "In your deck" : `In ${pick.share} of 100 of your matches`} · little won for the gold`;
  const parts = [pick.inDeck ? "In your deck" : pick.share >= 5 ? `In ${pick.share} of 100 of your matches` : "Not in the decks you play"];
  if (pick.king && king) parts.push(`counts for King Tower ${king.level}`);
  parts.push(cardsLabel(pick).toLowerCase());
  return parts.join(" · ");
}

export function UpgradeLevels({ picks, king, usage, loading, trial, deck, cap, goldKnown, scope, onScope, onSelectCard, onOpenResources }: {
  picks: LevelPick[]; king: KingPath | null; usage: FormUsageStats | null; loading: boolean;
  trial: ReturnType<typeof useUpgradeTrials>;
  deck: Card[]; cap: number;
  /** Gold the player entered, or null when they have not. */
  goldKnown: number | null;
  scope: LevelScope; onScope: (scope: LevelScope) => void;
  onSelectCard: (card: Card) => void; onOpenResources: () => void;
}) {
  const { trials, field } = trial;
  const [order, setOrder] = useState<"you" | "top">("you"), [query, setQuery] = useState(""), [rarity, setRarity] = useState("All");
  const search = useDeferredValue(query);
  const inScope = useMemo(() => picks.filter((pick) => scope === "all" || (scope === "deck" ? pick.inDeck : pick.when !== "locked" && pick.when !== "max")), [picks, scope]);
  const shown = useMemo(() => inScope.filter((pick) => passes(pick.card, search, rarity)), [inScope, search, rarity]);
  const rank = useMemo(() => new Map(picks.map((pick, i) => [pick.card.id, i + 1])), [picks]);
  const byTop = useMemo(() => [...shown].sort((a, b) => byTopUse(topUse(usage, a.card.id, "card"), topUse(usage, b.card.id, "card"))), [shown, usage]);
  const first = picks[0]?.when === "now" || picks[0]?.when === "collect" ? picks[0] : undefined;
  const forms = useMemo(() => new Map(deck.map((card, place) => [card.id, formAt(card, place)])), [deck]);
  const breaks = (pick: LevelPick, most?: number) => breakpointsOf({ id: pick.card.id, level: pick.from, form: forms.get(pick.card.id) ?? "base" }, field.rivals as Rival[], most);

  const row = (pick: LevelPick, place: number) => {
    const open = pick.when !== "max" && pick.when !== "locked", use = topUse(usage, pick.card.id, "card");
    return (
      <UpgradeRow
        key={pick.card.id}
        rank={place}
        face={<UpgradeFace card={pick.card} level={pick.from || undefined} elixir />}
        name={pick.card.name}
        tags={<>
          {pick.inDeck && <span className="is-deck">Deck</span>}
          {pick.king && <span className="is-king">King Tower</span>}
        </>}
        note={order === "top" && use ? topUseText(use) : noteOf(pick, king)}
        gain={open && <><b>{wins(pick.gain)}</b><small>{pick.inDeck || pick.share >= 5 ? "wins of 100" : "if you play it"}</small></>}
        meter={open ? <>
          <UpgradeMeter label="cards" have={pick.have + pick.wild} need={pick.need} tone="cards" icon={<img src="/game-icons/ui/cards.webp" alt="" />} />
          <span className="ri-ug-gold"><img src="/game-icons/ui/gold.webp" alt="" />{count(pick.gold)}</span>
        </> : undefined}
      >
        {() => <LevelDetails pick={pick} king={king} breaks={open ? breaks(pick, 6) : []} usage={use} cap={cap} onSelect={() => onSelectCard(pick.card)} />}
      </UpgradeRow>
    );
  };
  const group = (when: LevelPick["when"]) => shown.filter((pick) => pick.when === when);
  const numbered = (pick: LevelPick) => row(pick, rank.get(pick.card.id)!);
  const none = <EmptyState title="No card fits" character="Goblins" action={<Button variant="secondary" onClick={() => { setQuery(""); setRarity("All"); onScope("all"); }}>Show all cards</Button>}>Try another name, rarity or part of your collection.</EmptyState>;

  return (
    <>
      {first && (
        <UpgradeStage
          kicker={first.when === "now" ? "Upgrade this first" : "Collect cards for this first"}
          card={first.card}
          title={<>{first.card.name} <span className="ri-ug-jump">{first.from} → {first.to}</span></>}
          reasons={[
            <>Your deck wins <b>{Math.max(0, first.gain).toFixed(1)} more of 100 matches</b> with it.</>,
            first.king && king ? <>One of the {king.short} cards you still need for <b>King Tower {king.level}</b>.</> : first.inDeck ? <>It is in the deck you use{first.share >= 70 ? <>, and in almost all of your matches</> : null}.</> : <>You play it in {first.share} of 100 matches.</>,
            ...breaks(first, 1).map((change) => <>{change.text} <em>({change.seen} of your last {change.of} opponents)</em></>),
          ]}
          side={<>
            <UpgradeMeter label="cards" have={first.have + first.wild} need={first.need} tone="cards" icon={<img src="/game-icons/ui/cards.webp" alt="" />} />
            <span className={"ri-ug-gold is-large" + (goldKnown !== null && goldKnown < first.gold ? " is-short" : "")}><img src="/game-icons/ui/gold.webp" alt="" />{count(first.gold)}<small>gold</small></span>
          </>}
          next={picks.slice(1, 4).filter((pick) => pick.when === "now" || pick.when === "collect").map((pick) => ({ card: pick.card, label: `${pick.from} → ${pick.to}${pick.missing ? `, ${count(pick.missing)} ${pick.missing === 1 ? "card" : "cards"} to go` : ""}` }))}
          onSelect={onSelectCard}
        />
      )}

      <DeckValue picks={picks} deck={deck} trials={trials} trial={trial} onSelectCard={onSelectCard} />
      {king && <KingTower king={king} onSelectCard={onSelectCard} />}

      <section className="ri-panel ri-ug-ranking">
        <UpgradeFilters
          query={query} onQuery={setQuery} rarity={rarity} onRarity={setRarity} rarities={[...new Set(inScope.map((pick) => pick.card.rarity.toLowerCase()))]}
          title="Order and filters" summary={`${order === "you" ? "Best for you" : "Top 50 players"} · ${SCOPES.find(([id]) => id === scope)![1]}`} active={(order === "you" ? 0 : 1) + (scope === "all" ? 0 : 1)} done={`Show ${shown.length} cards`}
        >
          <Segmented label="Order">
            <Segment active={order === "you"} onClick={() => setOrder("you")}>Best for you</Segment>
            <Segment active={order === "top"} onClick={() => setOrder("top")}><Trophy size={14} aria-hidden="true" /> Top 50 players</Segment>
          </Segmented>
          <Segmented label="Cards">
            {SCOPES.map(([id, label, Icon]) => <Segment key={id} active={scope === id} onClick={() => onScope(id)}><Icon size={14} aria-hidden="true" /> {label}</Segment>)}
          </Segmented>
        </UpgradeFilters>
        {!shown.length ? none : order === "top" && !usage ? <TopUseMissing loading={loading} /> : order === "top" ? (
          <UpgradeGroup key={"top" + scope + rarity + search} title="Cards the best players win with" note="Sorted by the Ranked matches the top 50 players won with them. It says nothing about your deck or your levels." items={byTop} first={20} render={(pick) => row(pick, byTop.indexOf(pick) + 1)} />
        ) : (
          <>
            <UpgradeGroup title="Upgrade now" note="You have the cards, and your own decks win more with them. The most wins for your gold come first." items={group("now")} first={12} render={numbered} />
            <UpgradeGroup title="Collect cards for these" note="Just as useful, but cards are missing. Ask your clan for them and keep your Wild Cards for them." items={group("collect")} first={12} render={numbered} />
            <UpgradeGroup title="Save your gold here" note="These are in your decks, but one more level hardly wins you matches. The same gold does far more for the cards above." items={group("save")} first={12} render={numbered} />
            <UpgradeGroup title="Cheap Collection Levels" note="These win you no matches, but cost next to nothing. Every upgrade adds a Collection Level, and every tenth brings a reward." items={group("cheap")} render={numbered} />
            <UpgradeGroup title="Wait with these" note="You do not play them. Gold spent here is missing in your deck." items={group("later")} render={numbered} />
            <UpgradeGroup title="Highest level" note={`Nothing left to do at level ${cap}.`} items={group("max")} render={numbered} />
            <UpgradeGroup title="Not in your collection" note="They appear above as soon as you unlock them." items={group("locked")} render={numbered} />
          </>
        )}
      </section>

      <p className="ri-ug-source">
        {trials ? `Your deck was tested in ${count(trials.matches)} simulated matches against ${trials.met >= 8 ? `the last ${trials.met} opponents you met` : "typical decks of your trophies"}. ` : ""}
        Other cards are judged by {count(LEVEL_MATCHES.matches)} real matches of other players ({LEVEL_MATCHES.date}), which show what one more level is worth. Costs are Supercell’s own.{" "}
        {goldKnown === null && <Button variant="text" onClick={onOpenResources}><Coins size={14} aria-hidden="true" /> Enter your gold and Wild Cards</Button>}
      </p>
    </>
  );
}

function LevelDetails({ pick, king, breaks, usage, cap, onSelect }: { pick: LevelPick; king: KingPath | null; breaks: ReturnType<typeof breakpointsOf>; usage: ReturnType<typeof topUse>; cap: number; onSelect: () => void }) {
  return (
    <>
      {pick.when !== "locked" && pick.when !== "max" && (
        <dl className="ri-ug-facts">
          <div><dt>One more level</dt><dd>{wins(pick.gain)} wins of 100 {pick.tested ? "in your deck, tested" : "in a deck with it, estimated"}</dd></div>
          <div><dt>How often you play it</dt><dd>{pick.share} of 100 matches</dd></div>
          <div><dt>Level {pick.from} → {pick.to}</dt><dd>{count(pick.gold)} gold and {count(pick.need)} cards. {cardsLabel(pick)}.</dd></div>
          {pick.king && king && <div><dt>King Tower {king.level}</dt><dd>Needs {king.cards} cards at level {king.at}. This would be number {king.done + 1}.</dd></div>}
          {usage && <div><dt>Top 50 players</dt><dd>{topUseText(usage)}</dd></div>}
        </dl>
      )}
      {pick.when === "locked" && usage && <p>Top 50 players: {topUseText(usage)}</p>}
      {pick.when === "max" && <p>Level {pick.from} of {cap}.{usage ? ` Top 50 players: ${topUseText(usage)}` : ""}</p>}
      {breaks.length > 0 && (
        <div className="ri-ug-breaks">
          <strong>What level {pick.to} changes against your opponents</strong>
          <ul>{breaks.map((change) => <li key={change.text}>{change.text}<small>{change.seen} of {change.of}</small></li>)}</ul>
        </div>
      )}
      <Button variant="secondary" onClick={onSelect}>Open {pick.card.name} <ArrowUpRight size={15} aria-hidden="true" /></Button>
    </>
  );
}

/** The eight cards of the deck with what one more level of each is worth. */
function DeckValue({ picks, deck, trials, trial, onSelectCard }: { picks: LevelPick[]; deck: Card[]; trials: Trials | null; trial: ReturnType<typeof useUpgradeTrials>; onSelectCard: (card: Card) => void }) {
  const mine = deck.filter((card) => !card.tower).flatMap((card) => picks.find((pick) => pick.card.id === card.id) ?? []);
  if (mine.length !== 8) return (
    <section className="ri-panel ri-ug-deck"><Notice tone="warn" title="Your deck is not complete">Choose eight cards in Decks. This page can then test each upgrade in your own matches.</Notice></section>
  );
  const most = Math.max(0.5, ...mine.map((pick) => pick.gain)), levels = mine.map((pick) => pick.from), own = levels.reduce((sum, level) => sum + level, 0) / levels.length;
  const { field, busy, progress, error, stop, start } = trial, ahead = own - field.level;
  return (
    <section className="ri-panel ri-ug-deck" aria-label="What one more level is worth in your deck">
      <header>
        <div>
          <h3>One more level in your deck</h3>
          <p>
            {trials ? <>You win about <b>{Math.round(trials.chance)} of 100</b> matches now. The bars show how many more you win with one level on that card.</> : "How many more of 100 matches you win with one level on that card."}{" "}
            Your cards are level {own.toFixed(1)} on average, {field.met >= 5 ? <>your opponents’ {field.level.toFixed(1)}{Math.abs(ahead) >= 0.3 ? <>: you are <b>{Math.abs(ahead).toFixed(1)} {ahead > 0 ? "ahead" : "behind"}</b></> : null}</> : "and we have not seen enough opponents yet"}.
          </p>
        </div>
        {busy ? <Button variant="secondary" onClick={stop}>Stop</Button> : !trials && trial.possible && <Button variant="secondary" onClick={() => void start()}>Test my deck</Button>}
      </header>
      <ul className="ri-ug-eight">
        {mine.map((pick) => (
          <li key={pick.card.id}>
            <Button variant="plain" className="ri-ug-tile" aria-label={`${pick.card.name}, level ${pick.from}` + (pick.when === "max" ? ", highest level" : `, ${wins(pick.gain)} wins of 100 with one more level`)} onClick={() => onSelectCard(pick.card)}>
              <UpgradeFace card={pick.card} level={pick.from} />
              <span className="ri-ug-bar"><Fill pct={pick.when === "max" ? 0 : (100 * Math.max(0, pick.gain)) / most} /></span>
              <b>{pick.when === "max" ? "Max" : wins(pick.gain)}</b>
            </Button>
          </li>
        ))}
      </ul>
      {busy && <div className="ri-ug-testing"><InlineLoader>Testing every upgrade against {field.met >= 8 ? `your last ${field.met} opponents` : "decks of your trophies"}</InlineLoader><span className="ri-ug-bar"><Fill pct={100 * (progress?.share ?? 0)} /></span><small>{count(progress?.matches ?? 0)} matches</small></div>}
      {error && <Notice onRetry={() => void start()}>{error}</Notice>}
      {trials?.tower != null && trials.tower > 0 && <p className="ri-ug-foot">One more level of your tower troop: {wins(trials.tower)} wins of 100.</p>}
    </section>
  );
}

function KingTower({ king, onSelectCard }: { king: KingPath; onSelectCard: (card: Card) => void }) {
  return (
    <section className="ri-panel ri-ug-king" aria-label={"King Tower " + king.level}>
      <img src="/game-icons/ui/king.webp" alt="" />
      <div>
        <h3>King Tower {king.level}</h3>
        <p>{king.short === 0 ? "You have every card it needs." : <><b>{king.done} of {king.cards}</b> cards are level {king.at} or higher. {king.short === 1 ? "One more card" : `${king.short} more cards`} and your towers grow.</>}</p>
        <span className="ri-ug-bar"><Fill pct={(100 * king.done) / king.cards} /></span>
      </div>
      {king.picks.length > 0 && (
        <div className="ri-ug-king-picks">
          <strong>Cheapest way: {count(king.gold)} gold</strong>
          <ul>
            {king.picks.slice(0, 6).map((pick) => (
              <li key={pick.card.id}>
                <Button variant="plain" className="ri-ug-tile" aria-label={`${pick.card.name}, level ${pick.card.level} to ${king.at}`} onClick={() => onSelectCard(pick.card)}>
                  <UpgradeFace card={pick.card} level={pick.card.level} /><small className={pick.ready ? "is-ready" : ""}>{pick.ready ? "Ready" : `+${pick.levels}`}</small>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
