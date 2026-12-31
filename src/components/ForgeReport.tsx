"use client";

import type { ReactNode } from "react";
import { getPairComboDetail } from "../lib/deckComboEngine";
import type { Card } from "../lib/model";
import { towerFor } from "../lib/battle/cards";
import { coverOf, type Cover } from "../lib/battle/cover";
import type { Rival } from "../lib/battle/forge";
import type { ForgeDeck, ForgeProgress } from "../lib/battle/search";
import { pairsOf, PARTNERS_AT } from "../lib/battle/partners";
import { PARTNERS_FROM } from "../lib/battle/partnerTable";
import { levelChecks, momentsOf, planFor, threatsTo, workOf } from "../lib/battle/report";
import { ArenaLoader } from "./ArenaLoader";
import { activeCardArt } from "./DeckSlotUI";
import { ScoreBars, type DeckSection } from "./DeckResultCard";
import { BookOpen, Check, CheckCircle2, Clock, Handshake, Shield, Users, X } from "./GameGlyphs";
import { Button, CardImage, CountUp, Fill } from "./ui";

/** Finds a card's art by its number and the form it is played in. */
export type FaceOf = (id: number, form: string) => Card | undefined;
const number = (value: number) => Math.round(value).toLocaleString("en-US");
const percent = (value: number) => Math.round(value) + "%";

function Face({ card, name, level }: { card: Card | undefined; name?: string; level?: number }) {
  const art = card && activeCardArt(card);
  return (
    <span className="ri-face" title={(name ?? card?.name ?? "") + (level ? `, level ${level}` : "")}>
      {art ? <CardImage src={art} fallback={card.image} alt={name ?? card.name} /> : <em>{(name ?? "?").slice(0, 2)}</em>}
      {level !== undefined && <small>{level}</small>}
    </span>
  );
}

const STAGES = [["scouting", "Scouting"], ["improving", "Improving"], ["final", "Final"]] as const;
const STAGE_TEXT = {
  scouting: ["Sending out the first decks", "Your own deck, real decks you can play, and new mixtures of your best cards."],
  improving: ["Improving the best decks", "Cards that win stay. Cards that lose are replaced, and the new deck plays again."],
  final: ["Playing the final", "The best decks meet every opponent again, in matches the search has not seen."],
} as const;

/** What the test matches are doing right now. */
export function ForgeLive({ progress, faceOf, onStop }: { progress: ForgeProgress | null; faceOf: FaceOf; onStop: () => void }) {
  const stage = progress?.stage ?? "scouting", at = STAGES.findIndex(([id]) => id === stage);
  return (
    <div className="ri-live">
      <ArenaLoader reveal variant="deck" label={STAGE_TEXT[stage][0]} hint={STAGE_TEXT[stage][1]} progress={progress ? { done: Math.round(progress.share * 100), total: 100 } : null} />
      <ol className="ri-live-steps">
        {STAGES.map(([id, label], index) => <li key={id} className={index < at ? "is-done" : index === at ? "is-now" : ""}>{index < at ? <Check size={14} aria-hidden="true" /> : <b>{index + 1}</b>}{label}</li>)}
      </ol>
      <dl className="ri-live-counts">
        <div><dt>Test matches</dt><dd><CountUp>{number(progress?.matches ?? 0)}</CountUp></dd></div>
        <div><dt>Decks tried</dt><dd><CountUp>{number(progress?.decks ?? 0)}</CountUp></dd></div>
        <div><dt>Best so far</dt><dd>{progress?.best ? percent(progress.best.chance * 100) : "—"}</dd></div>
      </dl>
      {progress?.best && <div className="ri-faces is-eight" aria-label="Best deck so far">{progress.best.cards.map((card) => <Face key={card.id + card.form} card={faceOf(card.id, card.form)} />)}</div>}
      <Button variant="secondary" onClick={onStop}><X size={15} aria-hidden="true" /> Stop</Button>
    </div>
  );
}

function Block({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return <section className="ri-report"><h5>{title}</h5>{note && <p>{note}</p>}{children}</section>;
}

function HowToWin({ deck, rivals }: { deck: ForgeDeck; rivals: Rival[] }) {
  const plan = planFor(deck, threatsTo(deck.fighter, rivals, 12));
  return (
    <>
      <Block title="Your plan by the clock">
        <ol className="ri-plan">{plan.map((step) => <li key={step.title}><strong>{step.title}</strong><small>{step.clock}</small><p>{step.text}</p></li>)}</ol>
      </Block>
      <Block title="When its matches end" note={`From ${number(deck.tally.games)} test matches in the final.`}>
        <ScoreBars items={momentsOf(deck).map((moment) => ({ label: moment.label, score: moment.share, detail: `${moment.clock}. ${moment.count >= 12 ? `Wins ${Math.round(moment.won)} of 100 that end here.` : moment.count ? "Too few matches to judge." : "No match ended here."}` }))} />
      </Block>
    </>
  );
}

function Stops({ deck, rivals, faceOf }: { deck: ForgeDeck; rivals: Rival[]; faceOf: FaceOf }) {
  const threats = threatsTo(deck.fighter, rivals), checks = levelChecks(deck.fighter, rivals);
  return (
    <>
      <Block title="The biggest threats, and your answer" note="The share of the threat’s tower damage that one card prevents, played alone at your level.">
        <ul className="ri-threats">
          {threats.map((threat) => (
            <li key={threat.card.id + threat.card.form}>
              <Face card={faceOf(threat.card.id, threat.card.form)} name={threat.name} level={threat.card.level} />
              <div>
                <strong>{threat.name}</strong>
                <small>{threat.air ? "Air" : "Ground"} · {percent(threat.seen)} of opponents · takes {percent(Math.min(100, threat.danger * 100))} of a tower alone</small>
              </div>
              {threat.answers.length ? (
                <span className="ri-answers">
                  {threat.answers.map((answer) => (
                    <span key={answer.card.id} className={answer.stops >= 0.75 ? "is-good" : answer.stops >= 0.4 ? "is-fair" : ""}>
                      <Face card={faceOf(answer.card.id, answer.card.form)} name={answer.name} /><b>{percent(answer.stops * 100)}</b>
                    </span>
                  ))}
                </span>
              ) : <em>No single card stops it. Use two together.</em>}
            </li>
          ))}
        </ul>
      </Block>
      {checks.length > 0 && (
        <Block title="Spell levels that matter" note="Close calls at your spell levels, against the levels you meet.">
          <ul className="ri-checks">
            {checks.map((check) => (
              <li key={check.spell.id + "-" + check.target.id} className={check.kills ? "is-good" : ""}>
                <span className="ri-faces"><Face card={faceOf(check.spell.id, check.spell.form)} name={check.spellName} level={check.spell.level} /><Face card={faceOf(check.target.id, "base")} name={check.targetName} level={check.target.level} /></span>
                <span><strong>{check.spellName} {check.kills ? "kills" : "does not kill"} {check.targetName}</strong><small>{check.kills ? "In one cast" : `${number(check.left)} health left${check.almost ? ". One more level kills it" : ""}`}</small></span>
              </li>
            ))}
          </ul>
        </Block>
      )}
    </>
  );
}

function Work({ deck, faceOf }: { deck: ForgeDeck; faceOf: FaceOf }) {
  const cards = workOf(deck), most = Math.max(1, ...cards.map((card) => card.work)), best = Math.max(0.1, ...cards.map((card) => card.harm));
  return (
    <Block title="What each card does in a match" note="Averages from the test matches. Card numbers are for one troop at your level.">
      <ul className="ri-work">
        {cards.map((card) => (
          <li key={card.card.id}>
            <header><Face card={faceOf(card.card.id, card.card.form)} name={card.name} level={card.card.level} /><div><strong>{card.name}</strong><small>{card.targets === "—" ? "No attack" : "Hits " + card.targets.toLowerCase()}{card.splash ? " · area damage" : ""}</small></div></header>
            <div className="ri-work-bar"><span>Tower damage</span><b>{number(card.work)}</b><i><Fill pct={(card.work / most) * 100} /></i></div>
            <div className="ri-work-bar is-guard"><span>Elixir destroyed</span><b>{card.harm.toFixed(1)}</b><i><Fill pct={(card.harm / best) * 100} /></i></div>
            <dl>
              {card.hp > 0 && <div><dt>Hit points</dt><dd>{number(card.hp)}</dd></div>}
              {card.damage > 0 && <div><dt>Damage</dt><dd>{number(card.damage)}</dd></div>}
              {card.hitEvery > 0 && <><div><dt>Hit speed</dt><dd>{card.hitEvery.toFixed(1)} s</dd></div><div><dt>Hits per second</dt><dd>{card.hitsPerSecond.toFixed(2)}</dd></div><div><dt>{card.count > 1 ? `DPS, all ${card.count}` : "DPS"}</dt><dd>{number(card.dps)}</dd></div></>}
              {card.towerDamage > 0 && <div><dt>On a tower</dt><dd>{number(card.towerDamage)}</dd></div>}
            </dl>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function Opponents({ deck, rivals, faceOf }: { deck: ForgeDeck; rivals: Rival[]; faceOf: FaceOf }) {
  const order = rivals.map((rival, i) => ({ rival, chance: deck.versus[i] })).sort((a, b) => a.chance - b.chance);
  const row = ({ rival, chance }: (typeof order)[number], index: number) => (
    <li key={index} className={chance >= 0.5 ? "is-good" : ""}>
      <span className="ri-faces is-eight">{rival.fighter.cards.map((card) => <Face key={card.id} card={faceOf(card.id, card.form)} level={card.level} />)}</span>
      <span><b>{percent(chance * 100)}</b><small>{rival.met ? "You met this deck" : "Typical near your trophies"}</small></span>
    </li>
  );
  return (
    <>
      <Block title="Its hardest opponents" note="Your win chance against each."><ol className="ri-rivals">{order.slice(0, 4).map(row)}</ol></Block>
      <Block title="Its easiest opponents"><ol className="ri-rivals">{order.slice(-3).reverse().map(row)}</ol></Block>
    </>
  );
}

/** Which card does each job of a complete deck, against cards of the level this player meets. */
export const coverFor = ({ fighter }: ForgeDeck, level: number): Cover[] => coverOf(fighter.cards, level, towerFor(fighter.tower.id, fighter.tower.level));
const MEASURED = new Set<Cover["id"]>(["tank", "rush", "swarm", "air", "flock"]);
const ABOUT: Record<Cover["id"], string> = {
  win: "Goes for towers", front: "Takes the hits in front", tank: "Against a Giant", rush: "Against a Hog Rider", swarm: "Against a Skeleton Army",
  air: "Against a Balloon", flock: "Against a Minion Horde", light: "3 elixir or less", heavy: "Hurts towers and big troops",
};
export const coverSection = (cover: Cover[], faceOf: FaceOf): DeckSection => ({
  id: "cover", label: "Coverage", icon: <CheckCircle2 size={18} aria-hidden="true" />,
  render: () => (
    <Block title="A card for every job" note="The share of the attack that one card prevents in a test fight, played alone at your level.">
      <ul className="ri-threats is-cover">
        {cover.map((job) => (
          <li key={job.id}>
            <span className={"ri-job" + (job.met ? " is-met" : "")}>{job.met ? <Check size={18} aria-label="Covered" /> : <X size={18} aria-label="Missing" />}</span>
            <div><strong>{job.label}</strong><small>{ABOUT[job.id]}</small></div>
            {job.met ? (
              <span className="ri-answers">
                {job.cards.slice(0, 3).map(({ card, name, score }) => (
                  <span key={card.id} className="is-good"><Face card={faceOf(card.id, card.form)} name={name} />{MEASURED.has(job.id) && <b>{percent(score * 100)}</b>}</span>
                ))}
              </span>
            ) : <em>No card here {job.missing}.</em>}
          </li>
        ))}
      </ul>
    </Block>
  ),
});

const often = (times: number) => (times >= 9.5 ? String(Math.round(times)) : times.toFixed(1)) + "×";
function Pairs({ deck, faceOf }: { deck: ForgeDeck; faceOf: FaceOf }) {
  const formOf = new Map(deck.fighter.cards.map((card) => [card.id, card.form]));
  const close = pairsOf(deck.fighter.cards).filter((pair) => pair.times >= PARTNERS_AT).slice(0, 8);
  if (!close.length) return <Block title="Cards that belong together" note="Real players do not pair these cards more than chance. This deck wins with strong single cards, not with a well-known team."><></></Block>;
  return (
    <Block title="Cards that belong together" note={`How much more often than chance real players put these two in one deck. Counted over ${number(PARTNERS_FROM.decks)} decks.`}>
      <ul className="ri-checks is-pairs">
        {close.map(({ a, b, times }) => {
          const one = faceOf(a, formOf.get(a) ?? "base"), two = faceOf(b, formOf.get(b) ?? "base"), why = one && two && getPairComboDetail(one, two);
          return one && two ? (
            <li key={a + "-" + b} className="is-good">
              <span className="ri-faces"><Face card={one} /><Face card={two} /></span>
              <span><strong>{one.name} + {two.name} <b>{often(times)}</b></strong>{why && <small>{why.reason}</small>}</span>
            </li>
          ) : null;
        })}
      </ul>
    </Block>
  );
}
export const pairSection = (deck: ForgeDeck, faceOf: FaceOf): DeckSection =>
  ({ id: "pairs", label: "Best pairs", icon: <Handshake size={18} aria-hidden="true" />, render: () => <Pairs deck={deck} faceOf={faceOf} /> });

/** The tabs under a deck that played its test matches. */
export function forgeSections(deck: ForgeDeck, rivals: Rival[], faceOf: FaceOf): DeckSection[] {
  return [
    { id: "plan", label: "How to win", icon: <Clock size={18} aria-hidden="true" />, render: () => <HowToWin deck={deck} rivals={rivals} /> },
    { id: "stops", label: "What it stops", icon: <Shield size={18} aria-hidden="true" />, render: () => <Stops deck={deck} rivals={rivals} faceOf={faceOf} /> },
    { id: "work", label: "Card by card", icon: <BookOpen size={18} aria-hidden="true" />, render: () => <Work deck={deck} faceOf={faceOf} /> },
    { id: "rivals", label: "Opponents", icon: <Users size={18} aria-hidden="true" />, render: () => <Opponents deck={deck} rivals={rivals} faceOf={faceOf} /> },
    pairSection(deck, faceOf),
  ];
}
