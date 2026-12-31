import type { Card } from "../lib/model";
import type { MechanicsCatalog } from "../lib/mechanics";
import { key } from "../lib/engine";
import { buildDeckPlaybook } from "../lib/deckPlaybook";
import { DeckPlaybookPanel } from "./DeckPlaybookPanel";
import type { BrutalCandidate, BrutalResult } from "../lib/brutalDeckLab";
import { ElixirIcon } from "./ElixirIcon";
import { Button, CardImage } from "./ui";

function BrutalCard({card,reason}:{card:Card;reason?:string}) {
  return <div className="self-lab-card-tile">
    <small>{reason??card.roles[0]??"Flexible role"}</small>
    {card.image&&<CardImage src={card.image} alt="" />}
    <strong>{card.name}</strong>
    <span className="self-lab-card-cost">Lv {card.level??"?"} · <ElixirIcon cost={card.elixir} size={17} decorative/> elixir</span>
    {card.specialSlot
      ? <em>{card.specialSlot} slot · {card.active==="evolution"?"Evolution":card.active==="hero"?"Hero":card.active==="champion"?"Champion":"Base"}</em>
      : <>
          {card.evo===true&&<em>Evolution unlocked · base form</em>}
          {card.hero===true&&<em>Hero unlocked · base form</em>}
        </>}
  </div>;
}
function Candidate({item,index,selected,mechanics,onChoose}:{item:BrutalCandidate;index:number;selected:Card[];mechanics:MechanicsCatalog|null;onChoose:(cards:Card[])=>void}) {
  const chosen=key(item.cards)===key(selected);
  return <article className="self-lab-candidate brutal-candidate">
    <header className="self-lab-candidate-head">
      <div><span className="self-lab-kicker">BRUTAL MODE · TEAM {index+1}</span>
        <h4>Maximum-power collection deck</h4>
        <p>{item.playstyleArchetype} · {item.playstyleScore.toFixed(1)}/100 playstyle fit · {item.averageElixir?.toFixed(2)??"—"} average elixir · {item.cards.length} owned cards</p>
      </div>
      <div className="self-lab-score"><strong>{item.score.toFixed(1)}<small>/100</small></strong><span>Estimated suitability</span></div>
    </header>
    <div className="self-lab-card-row">{item.cards.map(card=><BrutalCard key={card.id} card={card} reason={item.reasons.find(r=>r.card.id===card.id)?.role}/>)}</div>
    <div className="self-lab-factors">
      <span>Collection power <b>{item.averagePower.toFixed(1)}</b></span>
      <span>Playstyle fit <b>{item.playstyleScore.toFixed(1)}</b></span>
      <span>Synergy <b>{item.synergy.toFixed(1)}</b></span>
      <span>Offense <b>{item.offense.toFixed(1)}</b></span>
      <span>Defense <b>{item.defense.toFixed(1)}</b></span>
    </div>
    <details className="self-lab-details" open>
      <summary>Why these cards were selected</summary>
      <div className="self-lab-role-grid">{item.reasons.map(r=><section className="self-lab-role" key={r.card.id}>
        <div className="self-lab-picked"><strong>{r.card.name} · {r.role}</strong><b>{r.score.toFixed(1)}</b></div>
        <p className="self-lab-note">{r.why}</p>
      </section>)}</div>
    </details>
    <details className="self-lab-details">
      <summary>Strongest cards by role across your eligible collection</summary>
      <p className="self-lab-note">These are the top owned cards in each role, not necessarily all included in this deck.</p>
      <div className="self-lab-role-grid">{item.strongestByRole.map(r=><section className="self-lab-role" key={r.role}>
        <div className="self-lab-picked"><strong>{r.role}</strong><b>{r.score.toFixed(1)}</b></div>
        <p className="self-lab-note">{r.card.name} — {r.why}</p>
      </section>)}</div>
    </details>
    <details className="self-lab-details" open>
      <summary>Best card combinations</summary>
      {item.combinations.length?<ul>{item.combinations.map(x=><li key={x}>{x}</li>)}</ul>:<p className="self-lab-note">No clear complementary pair could be established from the available role labels.</p>}
    </details>
    <div className="self-lab-role-grid">
      <section className="self-lab-role"><h5>Deck weaknesses</h5>
        {item.weaknesses.length?<ul>{item.weaknesses.map(x=><li key={x}>{x}</li>)}</ul>:<p className="self-lab-note">No major structural gap detected by current checks.</p>}
      </section>
      <section className="self-lab-role"><h5>Difficult matchups</h5>
        {item.difficultMatchups.length?<ul>{item.difficultMatchups.map(x=><li key={x}>{x}</li>)}</ul>:<p className="self-lab-note">No obvious difficult matchup flagged by current checks.</p>}
      </section>
    </div>
    <details className="deck-play-alternative"><summary>How to play this deck</summary>
      <DeckPlaybookPanel guide={buildDeckPlaybook(item.cards,mechanics,"balanced")}/>
    </details>
    <div className="self-lab-actions"><Button variant="secondary" onClick={()=>onChoose(item.cards)} disabled={chosen}>{chosen?"Current deck":"Use this brutal deck"}</Button></div>
  </article>;
}
export function BrutalDeckPanel({result,selected,mechanics,onChoose}:{result:BrutalResult|null;selected:Card[];mechanics:MechanicsCatalog|null;onChoose:(cards:Card[])=>void}) {
  if(!result)return null;
  return <div className="self-lab-results brutal-results">
    <p className="self-lab-note">{result.eligibleCardCount} eligible owned cards inspected · {result.candidates.length} brutal combinations shortlisted. Ranking uses owned-card stats, role coverage, offense and defense. {result.source?"Combat data: "+result.source+".":"Missing combat stats are not guessed."}</p>
    {result.issues.map(x=><p className="self-lab-error" key={x}>{x}</p>)}
    {result.candidates.map((item,i)=><Candidate key={key(item.cards)} item={item} index={i} selected={selected} mechanics={mechanics} onChoose={onChoose}/>)}
    <p className="self-lab-note">“100% WIN” is the mode name, not a guaranteed win rate. These are heuristic collection rankings, not measured battle win probabilities or a full matchup simulator.</p>
  </div>;
}
