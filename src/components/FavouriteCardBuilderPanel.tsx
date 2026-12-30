"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { buildDeckPlaybook } from "../lib/deckPlaybook";
import { averageLevel } from "../lib/deckEvidence";
import type { DeckJobResult } from "../lib/deckJobs";
import { key } from "../lib/engine";
import { FAVOURITE_STRATEGIES, type FavouriteBuildResult, type FavouriteStrategyId } from "../lib/favouriteDeckBuilder";
import type { FavouriteDeck, FavouriteFind } from "../lib/favouriteFinder";
import { MOST_SETS, readFavouriteChoice, sameCards, writeFavouriteChoice } from "../lib/favouriteSets";
import { fetchSharedFormUsage, getCachedFormUsage, subscribeFormUsage, type FormUsageStats } from "../lib/formUsageClient";
import { scanIsFresh } from "../lib/liveDeckLab";
import type { MechanicsCatalog } from "../lib/mechanics";
import type { Card } from "../lib/model";
import { deckPoolKey, useDeckResult } from "../lib/useDeckJob";
import type { RankedScan } from "../lib/useRankedScan";
import { ArenaLoader, ElixirSpinner, InlineLoader } from "./ArenaLoader";
import { CardTile, CardWishes } from "./CardPicker";
import { useSignature } from "./CharacterArt";
import { DeckCombosStrip } from "./DeckCombosStrip";
import { DeckPlaybookPanel } from "./DeckPlaybookPanel";
import { DeckResultCard, ProsCons, ScoreBars, type DeckSection } from "./DeckResultCard";
import { activeCardArt } from "./DeckSlotUI";
import { DeckStage } from "./DeckStage";
import { BuilderLayout, ChoicePills, FinderIntro } from "./FinderKit";
import { Bookmark, BookOpen, Handshake, Lock, Scale, Search, Shield, Swords, Undo2, Zap } from "./GameGlyphs";
import { Button, CardImage, EmptyState, Notice, PanelHead, Pill, Segment, Segmented } from "./ui";
import { useDeckShelf, WinBaseline, WinDecks } from "./WinDecks";

const STRATEGY_ICONS: Record<FavouriteStrategyId, ReactNode> = {
  balanced: <Scale size={14} />,
  aggressive: <Swords size={14} />,
  defensive: <Shield size={14} />,
  "fast-cycle": <Zap size={14} />,
};
const list = (names: string[]) => (names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names.at(-1));
/** A favourite this far below the rest of its deck is held back by its level, not by the card. */
const FAR_BELOW = 1;

/**
 * Decks around the cards a player loves: one, or as many as eight. All of them stay locked. With a
 * scan, decks are ranked by the win estimate of the Global Deck Finder and each favourite shows what
 * it costs. Without one, the builder still drafts decks at once from its own rules.
 */
export function FavouriteCardBuilderPanel({
  ownedCards,
  currentDeck,
  playerCap,
  playerTag = "",
  mechanics,
  onUseDeck,
  scan = null,
  scanning = false,
  scanStatus,
  onScan,
  initialResult,
}: {
  ownedCards: Card[];
  currentDeck: Card[];
  playerCap: number;
  playerTag?: string;
  playerName?: string;
  mechanics: MechanicsCatalog | null;
  onUseDeck: (cards: Card[]) => void;
  /** Real games, shared with the other builders. */
  scan?: RankedScan | null;
  scanning?: boolean;
  /** Progress of the scan, or what went wrong. */
  scanStatus?: ReactNode;
  /** Reads the games. Missing when this player has no live profile. */
  onScan?: () => void;
  /** A finished result to open with, instead of building one. */
  initialResult?: DeckJobResult<"favourite">;
}) {
  const cards = scan?.cards ?? ownedCards;
  const selectable = useMemo(
    () => cards.filter((card) => card.owned && !card.tower && card.level != null && card.elixir != null).sort((a, b) => a.name.localeCompare(b.name)),
    [cards],
  );
  const unplaced = useMemo(() => cards.filter((card) => card.owned && !card.tower && card.level != null && card.elixir == null).map((card) => card.name), [cards]);
  const byId = useMemo(() => new Map(selectable.map((card) => [card.id, card])), [selectable]);
  const { signature } = useSignature();

  /** Before the player chooses: the card their profile calls the favourite, or the one their deck wins with. */
  const first = useMemo(() => {
    const own = (card?: Card) => (card && byId.has(card.id) ? card.id : null);
    return own(signature?.favourite?.card)
      ?? own(currentDeck.find((card) => byId.has(card.id) && card.roles.includes("Win condition")))
      ?? own(currentDeck.find((card) => byId.has(card.id)))
      ?? selectable[0]?.id ?? null;
  }, [signature, currentDeck, byId, selectable]);
  const [chosen, setChosen] = useState<number[] | null>(null);
  const [banned, setBanned] = useState<number[]>([]);
  const [sets, setSets] = useState<number[][]>([]);
  useEffect(() => {
    const saved = readFavouriteChoice(playerTag);
    setChosen(saved?.picks ?? null);
    setBanned(saved?.banned ?? []);
    setSets(saved?.sets ?? []);
  }, [playerTag]);
  const picks = useMemo(() => {
    const opening = initialResult ? ("decks" in initialResult ? initialResult.favourites : initialResult.anchors).map((card) => card.id) : first === null ? [] : [first];
    return (chosen ?? opening).filter((id) => byId.has(id));
  }, [chosen, first, byId, initialResult]);
  const [strategyId, setStrategyId] = useState<FavouriteStrategyId>("balanced");
  const [source, setSource] = useState<"all" | "real" | "built">("all");
  const [dropped, setDropped] = useState<Card | null>(null);

  function choose(next: number[], without = banned, kept = sets) {
    setChosen(next);
    setBanned(without);
    setSets(kept);
    setDropped(null);
    writeFavouriteChoice(playerTag, { picks: next, banned: without, sets: kept });
  }
  const toggle = (id: number) => choose(picks.includes(id) ? picks.filter((other) => other !== id) : [...picks, id].slice(0, 8), banned.filter((other) => other !== id));
  function drop(card: Card) {
    choose(picks.filter((id) => id !== card.id));
    setDropped(card);
  }

  const [formUsage, setFormUsage] = useState<FormUsageStats | null>(() => getCachedFormUsage());
  useEffect(() => {
    const unsubscribe = subscribeFormUsage(setFormUsage);
    if (!getCachedFormUsage()) {
      void fetchSharedFormUsage({ fresh: false }).then((usage) => {
        if (usage) setFormUsage(usage);
      });
    }
    return unsubscribe;
  }, []);

  // A page left open for long holds games that are too old to search. It then waits for new ones.
  const games = scan && scanIsFresh(scan.meta) ? scan : null;
  const ids = [...picks].sort((a, b) => a - b);
  const { result, updating, error, retry } = useDeckResult(
    "favourite",
    [ids, [...banned].sort((a, b) => a - b), strategyId, playerCap, deckPoolKey(cards), mechanics ? "stats" : "", games ? games.meta.id + ":" + games.deck.map((card) => card.id) : "draft" + (formUsage?.fetchedAt ?? "")].join("|"),
    () => [cards, ids, { strategy: strategyId, cap: playerCap, mechanics, formUsage, exclude: banned }, games && { meta: games.meta, currentDeck: games.deck, catalog: games.catalog }],
    initialResult,
  );
  const wins = result && "decks" in result ? result : null;
  const drafts = result && "recommendations" in result ? result : null;
  const shelf = useDeckShelf(playerTag, wins);
  const favourites = picks.flatMap((id) => byId.get(id) ?? []);
  const names = list(favourites.map((card) => card.name));
  const strategy = FAVOURITE_STRATEGIES.find((option) => option.id === strategyId);

  /** The favourite first, then the active deck, then other cards this player keeps fielding. */
  const regulars = useMemo(() => {
    const seen = new Set<number>();
    return [
      ...(signature?.favourite ? [signature.favourite.card] : []),
      ...currentDeck,
      ...(signature?.mostUsed.map((entry) => entry.card) ?? []),
    ]
      .flatMap((card) => (byId.has(card.id) && !seen.has(card.id) && seen.add(card.id) ? [byId.get(card.id)!] : []))
      .slice(0, 8);
  }, [signature, currentDeck, byId]);

  const origins = useMemo(() => new Set(wins?.decks.map((deck) => (deck.evidence.origin === "built" ? "built" : "real"))), [wins]);
  const shown = useMemo(
    () => (source === "all" || origins.size < 2 ? wins?.decks ?? [] : wins!.decks.filter((deck) => (deck.evidence.origin === "built") === (source === "built"))),
    [wins, source, origins],
  );
  const batch = useMemo(() => ({ wins, source }), [wins, source]);
  const issues = wins?.issues ?? drafts?.issues ?? [];
  const around = `${favourites.length === 1 ? "around" : "with"} ${favourites.length > 3 ? `your ${favourites.length} favourites` : names}`;

  return (
    <BuilderLayout
      name="Favourite card builder"
      className="ri-fav-panel"
      decksFirst
      summary={`${favourites.length > 2 ? favourites.length + " favourites" : names || "No card"} · ${strategy?.label ?? ""}`}
      intro={(
        <FinderIntro
          star={0}
          fallback="Musketeer"
          character={favourites[0]}
          title="Build Around Your Favourite Cards"
          blurb="Pick one to eight cards. They stay in every deck, and the rest is chosen to win."
        />
      )}
      action={onScan && (
        <Button className="ri-find-go" disabled={scanning} onClick={onScan}>
          {scanning ? <><ElixirSpinner size={24} /> Reading real games…</> : scan ? "Read new games" : "Find decks that win"}
        </Button>
      )}
      stage={(
        <>
          {scanStatus}
          {error && <Notice onRetry={retry}>{error}</Notice>}
          {dropped && (
            <p className="ri-fav-undo" role="status">
              <span>{dropped.name} is no longer locked.</span>
              <Button variant="text" onClick={() => choose([...picks, dropped.id].slice(0, 8))}><Undo2 size={15} aria-hidden="true" /> Put it back</Button>
            </p>
          )}
          {!favourites.length && (
            <EmptyState title="Pick your first favourite" character="Princess">Tap a card you love playing. Add as many as you like, up to eight.</EmptyState>
          )}
          {!scanning && favourites.length > 0 && (
            <>
              {!result && updating && <ArenaLoader variant="deck" label={`Building ${around}`} hint="Testing partners, defenders and spells from your collection." />}
              {result && !updating && issues.length > 0 && (
                <Notice tone="warn" title="Missing requirements">
                  <ul className="ri-fav-issues">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
                </Notice>
              )}
              {wins && wins.decks.length > 0 && (
                <>
                  <FavouriteReport find={wins} />
                  {origins.size > 1 && (
                    <Segmented label="Which decks to show" className="ri-fav-source">
                      {([["all", "All"], ["real", "From real decks"], ["built", "Built for you"]] as const).map(([value, label]) => (
                        <Segment key={value} active={source === value} onClick={() => setSource(value)}>{label}</Segment>
                      ))}
                    </Segmented>
                  )}
                </>
              )}
              {drafts && drafts.recommendations.length > 0 && onScan && !updating && (
                <div className="ri-fav-draft">
                  <p><strong>These are quick drafts.</strong> Their score follows rules, not results. Read real games to see which decks win with your cards and levels. It takes about 25 seconds.</p>
                  <Button onClick={onScan}>Find decks that win</Button>
                </div>
              )}
              {(shown.length > 0 || (drafts && drafts.recommendations.length > 0)) && (
                <p className="ri-find-count" aria-live="polite">
                  {updating
                    ? <InlineLoader>Finding better decks…</InlineLoader>
                    : <><strong>{shown.length || drafts?.recommendations.length} {(shown.length || drafts?.recommendations.length) === 1 ? "deck" : "decks"} {around}</strong><span>{strategy?.label}</span></>}
                </p>
              )}
              {wins && shown.length > 0 && (
                <WinDecks
                  label="Favourite card decks"
                  batch={batch}
                  busy={updating}
                  candidates={shown}
                  player={{ tag: playerTag, cards, cap: playerCap }}
                  deck={currentDeck}
                  ownDeck={scan?.deck}
                  meta={scan?.meta ?? null}
                  mechanics={mechanics}
                  swapPool={selectable.filter((card) => !banned.includes(card.id))}
                  asked={wins.favourites.map((card) => card.id)}
                  locked
                  shelf={shelf}
                  onChoose={onUseDeck}
                  sections={(deck, now) => winSections(deck, now, wins, mechanics)}
                />
              )}
              {drafts && drafts.recommendations.length > 0 && <Drafts drafts={drafts} busy={updating} currentDeck={currentDeck} onUseDeck={onUseDeck} />}
              {wins && wins.costs.length > 0 && <FavouriteCosts find={wins} onDrop={favourites.length > 1 ? drop : undefined} />}
              {wins && wins.partners.length > 0 && favourites.length < 8 && (
                <section className="ri-fav-block" aria-label="Cards that fit your favourites">
                  <PanelHead level={4} title="Good partners" sub={`Real players put these beside ${favourites.length > 2 ? `at least ${Math.ceil(favourites.length / 2)} of your favourites` : favourites.length === 2 ? "one or both of your favourites" : "your favourite"}, and they are strong for you. Tap one to lock it too.`} />
                  <div className="ri-anchor-quick">
                    {wins.partners.flatMap((partner) => {
                      const card = byId.get(partner.id);
                      return card ? [<CardTile key={card.id} card={card} mark={picks.includes(card.id) ? "locked" : null} note={`In ${Math.round(partner.share * 100)}%`} label={`${card.name}, in ${Math.round(partner.share * 100)}% of those real decks`} onClick={() => toggle(card.id)} />] : [];
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}
    >
      <CardWishes
        cards={selectable}
        include={picks}
        exclude={banned}
        disabled={scanning}
        label="Favourite cards"
        title="Your favourite cards"
        hint={"Tap as many as you like, up to eight. Every deck will hold them all." + (unplaced.length ? ` ${list(unplaced)} cannot be locked, because the elixir cost changes in battle.` : "")}
        noteFor={(card) => (picks.includes(card.id) ? "Locked" : undefined)}
        onChange={(next) => choose(next.include, next.exclude)}
      />
      {regulars.length > 0 && (
        <div className="ri-choice" role="group" aria-label="Your regulars">
          <span className="ri-choice-label">Your regulars</span>
          <div className="ri-anchor-quick">
            {regulars.map((card) => (
              <CardTile
                key={card.id}
                card={card}
                mark={picks.includes(card.id) ? "locked" : null}
                note={card.id === signature?.favourite?.card.id ? "Favourite" : undefined}
                onClick={() => toggle(card.id)}
              />
            ))}
          </div>
        </div>
      )}
      {playerTag && (sets.length > 0 || favourites.length > 1) && (
        <div className="ri-choice" role="group" aria-label="Saved favourites">
          <span className="ri-choice-label">Saved favourites</span>
          <div className="ri-fav-sets">
            {sets.map((set) => {
              const team = set.flatMap((id) => byId.get(id) ?? []);
              const teamNames = list(team.map((card) => card.name));
              return team.length > 0 && (
                <Pill key={set.join()} active={sameCards(set, picks)} aria-label={"Use " + teamNames} title={teamNames} onClick={() => choose(set)}>
                  {team.map((card) => <CardImage key={card.id} src={activeCardArt(card) ?? ""} alt="" />)}
                </Pill>
              );
            })}
            {favourites.length > 1 && (sets.some((set) => sameCards(set, picks))
              ? <Button variant="text" onClick={() => choose(picks, banned, sets.filter((set) => !sameCards(set, picks)))}>Forget this set</Button>
              : <Button variant="text" onClick={() => choose(picks, banned, [picks, ...sets].slice(0, MOST_SETS))}><Bookmark size={15} aria-hidden="true" /> Save these {favourites.length}</Button>)}
          </div>
        </div>
      )}
      <ChoicePills
        label="Strategy"
        ariaLabel="Deck strategy"
        value={strategyId}
        disabled={scanning}
        options={FAVOURITE_STRATEGIES.map((option) => ({ value: option.id, label: option.label, icon: STRATEGY_ICONS[option.id] }))}
        onChange={setStrategyId}
        note={strategy?.description}
      />
      {!onScan && <Notice tone="warn">Load a live player profile to rank decks by real games.</Notice>}
    </BuilderLayout>
  );
}

/** What insisting on these cards means for the best win chance. */
function FavouriteReport({ find }: { find: FavouriteFind }) {
  const best = find.decks[0].estimate.chance;
  const free = Math.max(best, find.freeChance ?? 0);
  const price = Math.round(free) - Math.round(best);
  const many = find.favourites.length > 1;
  const worse = find.currentDeckChance !== null && Math.round(find.currentDeckChance) > Math.round(best);
  return (
    <WinBaseline
      current={find.currentDeckChance}
      best={best}
      bestLabel={many ? "With your favourites" : "With your favourite"}
      extra={price > 0 && <span>Without {many ? "them" : "it"} <b>{free.toFixed(0)}%</b></span>}
    >
      {price > 0
        ? `Keeping ${many ? "them" : "it"} costs you about ${price} ${price === 1 ? "win" : "wins"} in every 100 games, against players of your skill.`
        : `Your ${many ? "favourites belong" : "favourite belongs"} in your best deck. Keeping ${many ? "them" : "it"} costs you nothing.`}
      {worse && " The deck you use now wins more often than any deck with " + (many ? "these favourites." : "this favourite.")}
      {many && " " + togetherText(find)}
    </WinBaseline>
  );
}

function togetherText({ favourites, together }: FavouriteFind): string {
  if (together.decks > 0) return `${together.decks} real ${together.decks === 1 ? "deck" : "decks"} in this scan ${together.decks === 1 ? "plays" : "play"} them together.`;
  const most = favourites.filter((card) => together.most.includes(card.id)).map((card) => card.name);
  return most.length > 1 ? `No real deck in this scan plays them all together. The closest hold ${list(most)}.` : "No real deck in this scan plays them together.";
}

/** Every favourite with the win points it costs, the dearest first. */
function FavouriteCosts({ find, onDrop }: { find: FavouriteFind; onDrop?: (card: Card) => void }) {
  const others = find.decks[0]?.cards ?? [];
  const rows = find.favourites
    .map((card) => ({ card, cost: find.costs.find((item) => item.id === card.id)! }))
    .sort((a, b) => b.cost.points - a.cost.points);
  return (
    <section className="ri-fav-block" aria-label="What each favourite costs">
      <PanelHead level={4} title="What each favourite costs" sub="Win points your best deck would gain without that card." />
      <ul className="ri-fav-costs">
        {rows.map(({ card, cost }) => {
          const art = activeCardArt(card);
          const rest = averageLevel(others.filter((other) => other.id !== card.id));
          const low = (card.level ?? 0) < rest - FAR_BELOW ? ` It is level ${card.level}, the rest of the deck averages ${rest.toFixed(1)}. Upgrading it lowers the price.` : "";
          const free = cost.points < 0.5;
          return (
            <li key={card.id} className={free ? "is-free" : ""}>
              {art && <CardImage src={art} alt="" />}
              <div>
                <strong>{card.name}</strong>
                <small>{free ? "Belongs in your best deck." : `Without it: ${cost.chance.toFixed(0)}%${cost.instead.length ? `, with ${list(cost.instead)} instead` : ""}.${low}`}</small>
              </div>
              <b>{free ? "Free" : "−" + cost.points.toFixed(1)}</b>
              {!free && onDrop && <Button variant="text" aria-label={"Unlock " + card.name} onClick={() => onDrop(card)}>Unlock</Button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const whyLabel = (count: number) => `Why ${count === 1 ? "this" : "these " + count}`;

function winSections(deck: FavouriteDeck, cards: Card[], find: FavouriteFind, mechanics: MechanicsCatalog | null): DeckSection[] {
  const support = deck.support.filter((item) => cards.some((card) => card.id === item.card.id));
  return [
    ...(support.length ? [{
      id: "support",
      label: whyLabel(support.length),
      hint: `Why these ${support.length} supporting cards`,
      icon: <Lock size={18} aria-hidden="true" />,
      render: () => (
        <ul className="ri-find-pairs">
          {support.map((item) => (
            <li key={item.card.id}>
              <strong>{item.card.name}</strong><b>{item.primaryRole}</b>
              <p>{item.reason}.{item.instead && (item.worth >= 0.5 ? ` ${item.worth.toFixed(1)} points better than the next choice, ${item.instead}.` : ` ${item.instead} would do almost as well.`)}</p>
            </li>
          ))}
        </ul>
      ),
    }] : []),
    { id: "scores", label: "Strengths", icon: <Shield size={18} aria-hidden="true" />, render: () => <ProsCons pros={deck.strategy.strengths} cons={deck.strategy.risks} /> },
    {
      id: "play", label: "How to play", icon: <BookOpen size={18} aria-hidden="true" />,
      render: () => {
        const guide = buildDeckPlaybook(cards, mechanics, find.strategy.focus);
        return guide ? <DeckPlaybookPanel guide={guide} /> : <p className="ri-muted">No guide for this deck yet.</p>;
      },
    },
  ];
}

/** Decks from the builder's own rules, there at once and without any scan. */
function Drafts({ drafts, busy, currentDeck, onUseDeck }: { drafts: FavouriteBuildResult; busy: boolean; currentDeck: Card[]; onUseDeck: (cards: Card[]) => void }) {
  const locked = new Set(drafts.anchors.map((card) => card.id));
  return (
    <DeckStage
      label="Favourite card decks"
      batch={drafts}
      busy={busy}
      currentDeck={currentDeck}
      decks={drafts.recommendations.map((rec) => ({ id: key(rec.cards), rank: rec.rank, title: rec.playstyle.archetype, score: rec.score, cards: rec.cards, note: rec.avgElixir != null ? `${rec.avgElixir.toFixed(1)} elixir` : undefined }))}
    >
      {(index) => {
        const rec = drafts.recommendations[index];
        return (
          <DeckResultCard
            rank={rec.rank}
            title={rec.playstyle.archetype}
            score={{ value: rec.score, label: "Fit" }}
            why={rec.strengths[0]}
            tags={[{ label: "Quick draft" }, ...rec.specialSlots.map((slot) => ({ label: `${slot.slot === "Wild" ? "Evo / Hero" : slot.slot}: ${slot.card}`, tone: "info" as const }))]}
            stats={[
              { label: "Avg elixir", value: rec.avgElixir?.toFixed(2) ?? "—" },
              { label: "4-card cycle", value: String(rec.fourCardCycle ?? "—") },
              { label: "Synergy", value: rec.composition.synergy.toFixed(0), pct: rec.composition.synergy },
              { label: "Defense", value: rec.composition.defense.toFixed(0), pct: rec.composition.defense },
              { label: "Levels", value: rec.composition.levelsAndStats.toFixed(0), pct: rec.composition.levelsAndStats },
            ]}
            cards={rec.cards}
            selected={key(rec.cards) === key(currentDeck)}
            compareTo={currentDeck}
            onUse={() => onUseDeck(rec.cards)}
            tileClass={(card) => (locked.has(card.id) ? "is-fav-anchor" : "")}
            tileOverlay={(card) => locked.has(card.id) && <span className="ri-fav-lock-badge" title="Locked favourite card"><Lock size={12} aria-hidden="true" /></span>}
            sections={[
              { id: "combos", label: "Combos", icon: <Handshake size={18} aria-hidden="true" />, render: () => <DeckCombosStrip summary={rec.combos} /> },
              {
                id: "scores",
                label: "Strengths",
                icon: <Shield size={18} aria-hidden="true" />,
                render: () => (
                  <>
                    <ScoreBars
                      items={[
                        { label: "Synergy", score: rec.composition.synergy },
                        { label: "Defense", score: rec.composition.defense },
                        { label: "Tank stops", score: rec.composition.tankCounters },
                        { label: "Win support", score: rec.composition.winSupport },
                        { label: "Spells", score: rec.composition.spellCoverage },
                        { label: "Cycle", score: rec.composition.elixirCycle },
                        { label: "Levels", score: rec.composition.levelsAndStats },
                      ]}
                    />
                    <ProsCons pros={rec.strengths} cons={rec.weaknesses} />
                  </>
                ),
              },
              ...(rec.supportingCards.length ? [{
                id: "support",
                label: whyLabel(rec.supportingCards.length),
                hint: `Why these ${rec.supportingCards.length} supporting cards`,
                icon: <Search size={18} aria-hidden="true" />,
                render: () => (
                  <ul className="ri-find-pairs">
                    {rec.supportingCards.map((item) => (
                      <li key={item.card.id}><strong>{item.card.name}</strong><b>{item.primaryRole}</b><p>{item.reason}</p></li>
                    ))}
                  </ul>
                ),
              }] : []),
              { id: "play", label: "How to play", icon: <BookOpen size={18} aria-hidden="true" />, render: () => <DeckPlaybookPanel guide={rec.playbook} /> },
            ]}
          />
        );
      }}
    </DeckStage>
  );
}
