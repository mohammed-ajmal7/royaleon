"use client";

import type { CSSProperties } from "react";
import { Check, ChevronDown, Clock, Globe2, Layers, ShieldCheck, Users } from "./GameGlyphs";
import type { GlobalRankedLimit, LabProgress, LiveMeta } from "../lib/liveMeta";
import type { LiveCandidate } from "../lib/liveDeckLab";
import { ArenaLoader } from "./ArenaLoader";
import { ElixirIcon } from "./ElixirIcon";
import { Button } from "./ui";

function computeProgressPercent(
  busy: boolean,
  meta: LiveMeta | null,
  progress: LabProgress | null,
): number {
  if (meta && !busy) return 100;
  if (!busy) return 0;
  if (!progress) return 8;
  const ratio =
    progress.total > 0
      ? Math.max(0, Math.min(1, progress.completed / progress.total))
      : 0;
  switch (progress.stage) {
    case 1:
      return Math.max(8, Math.round(ratio * 25));
    case 2:
      return Math.round(25 + ratio * 50);
    case 3:
      return Math.round(75 + ratio * 20);
    case 4:
      return Math.round(95 + ratio * 5);
    default:
      return 8;
  }
}

export function LiveMetaPanel({meta,progress,busy,error,failed,cancel,retry,target}:{
  meta:LiveMeta|null;progress:LabProgress|null;busy:boolean;error:string;
  failed:{rank:number;tag?:string;name:string;reason:string}[];
  cancel:()=>void;retry:()=>void;target:GlobalRankedLimit;
}) {
  const size=meta?.requestedCount ?? target;
  const skippedCount=meta?.unavailable.length ?? failed.length;
  const progressPercent = computeProgressPercent(busy, meta, progress);
  const steps = [
    { label: `Global top ${size}`, fullLabel: `Fetch current global top ${size}` },
    { label: "Ranked decks", fullLabel: `Read up to ${size} Ranked battle decks` },
    { label: "Count cards", fullLabel: "Count observed cards, forms and roles" },
    { label: "Adapt decks", fullLabel: "Adapt suitable decks to your collection" },
  ];
  return <section className="live-meta is-compact-meta" aria-label={"Live top "+size+" deck analysis"} aria-busy={busy}>
    {busy&&<ArenaLoader reveal variant="deck" label="Scanning the top players" progress={{done:progressPercent,total:100}}/>}
    <div className="live-meta-stepper">
      <div
        className="live-meta-track"
        role="progressbar"
        aria-label="Global Ranked scan progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progressPercent}
      >
        <div
          className={
            "live-meta-track-fill" +
            (busy ? " is-running" : meta ? " is-done" : "")
          }
          style={{ width: `${progressPercent}%` }}
        />
      </div>
      <ol className="live-meta-steps is-compact">
        {steps.map((step, i) => {
          const stepNumber = i + 1;
          const active = busy && (progress?.stage ?? 1) === stepNumber;
          const done = (!!meta && !busy) || (busy && (progress?.stage ?? 1) > stepNumber);
          return (
            <li
              key={step.fullLabel}
              title={step.fullLabel}
              data-active={active}
              data-done={done}
            >
              <span className="live-meta-circle" aria-hidden="true">
                {done ? <Check size={14} strokeWidth={3} /> : stepNumber}
              </span>
              <strong className="live-meta-step-label">{step.label}</strong>
            </li>
          );
        })}
      </ol>
    </div>
    <div className="live-meta-status-row">
      <p className="live-meta-status-text" role="status" aria-live="polite">{busy?progress?.message??"Starting live Ranked scan…":
        meta?(meta.evidence?.games?"Read "+meta.evidence.games.toLocaleString("en-US")+" top Ranked games"+
          (meta.evidence.nearby?" and "+meta.evidence.nearby.games.toLocaleString("en-US")+" games near your rating.":"."):
          "Analyzed "+meta.sampleSize+"/"+meta.requestedCount+" Ranked decks."):
        error?"Scan stopped.":"Ready to scan global top "+size+" Ranked decks."}</p>
      {busy&&<Button variant="secondary" className="is-small ri-live-meta-cancel" onClick={cancel}>Cancel scan</Button>}
      {meta&&!busy&&(
        <span className="live-meta-time-pill" title="Click Find global decks to refresh">
          <Clock size={12} aria-hidden="true" />
          {new Date(meta.completedAt).toLocaleTimeString()}
        </span>
      )}
    </div>
    {error&&<div className="live-meta-incomplete" role="alert">
      <strong>{meta?"No eligible deck found.":"The scan did not finish."}</strong>
      <p>{error}</p>
      {!busy&&<Button variant="secondary" onClick={retry}>
        Retry top-{target} scan
      </Button>}
    </div>}
    {meta&&(meta.sampleSize<meta.requestedCount)&&<div className="live-meta-partial" role="status">
      <strong>Sampled {meta.sampleSize} of {meta.requestedCount} global players</strong>
      {skippedCount>0&&<p>
        Skipped {skippedCount} {skippedCount===1?"player":"players"} without a recent 1v1 Ranked deck.
      </p>}
      <p>Usage percentages use n={meta.sampleSize}.</p>
      {meta.leaderboardCount<meta.requestedCount&&<p>
        Leaderboard returned {meta.leaderboardCount}/{meta.requestedCount} accounts.
      </p>}
      {meta.leaderboardWarning&&<p>{meta.leaderboardWarning}</p>}
    </div>}
    {!meta&&failed.length>0&&<p className="micro" role="status">
      Skipped {failed.length} unavailable Ranked
      {failed.length===1?" account":" accounts"}; no eligible sample returned.
    </p>}
    {meta&&<div className="live-meta-accordions">
      <details className="live-meta-accordion">
        <summary>
          <span className="live-meta-acc-title"><Layers size={14} aria-hidden="true" /> Card usage — {meta.sampleSize} accounts</span>
          <ChevronDown size={15} className="live-meta-acc-chevron" aria-hidden="true" />
        </summary>
        <div className="live-meta-acc-body">
          <div className="live-meta-scroll"><table><thead><tr><th>Card</th><th>Accounts</th><th>Played forms</th></tr></thead>
            <tbody>{meta.usage.map(c=><tr key={c.id}><td>{c.name}</td><td>{c.count}/{meta.sampleSize} ({(c.count/meta.sampleSize*100).toFixed(1)}%)</td>
              <td>{Object.entries(c.forms).map(([form,n])=>`${form}: ${n}`).join(" · ")}</td></tr>)}</tbody></table></div>
        </div>
      </details>
      <details className="live-meta-accordion">
        <summary>
          <span className="live-meta-acc-title"><ShieldCheck size={14} aria-hidden="true" /> Role coverage &amp; most-used cards</span>
          <ChevronDown size={15} className="live-meta-acc-chevron" aria-hidden="true" />
        </summary>
        <div className="live-meta-acc-body">
          <p className="micro">Roles overlap. Deck coverage counts a role once per account; card slots count every card carrying that role.
            {" "}Role definitions are editorial (version {meta.roleVersion}), not official API labels.</p>
          <div className="live-meta-scroll"><table><thead><tr><th>Role</th><th>Decks</th><th>Card slots</th><th>Cards and counts</th></tr></thead>
            <tbody>{meta.roleUsage.map(r=><tr key={r.role}><td>{r.role}</td><td>{r.decks}/{meta.sampleSize}</td><td>{r.slots}</td>
              <td>{r.cards.map(c=>`${c.name} (${c.count})`).join(" · ")}</td></tr>)}</tbody></table></div>
        </div>
      </details>
      <details className="live-meta-accordion">
        <summary>
          <span className="live-meta-acc-title"><Users size={14} aria-hidden="true" /> Observed accounts ({meta.sampleSize})</span>
          <ChevronDown size={15} className="live-meta-acc-chevron" aria-hidden="true" />
        </summary>
        <div className="live-meta-acc-body">
          <div className="live-meta-scroll"><table><thead><tr><th>Rank / account</th><th>Latest available Ranked battle</th><th>Eight cards</th><th>Tower</th></tr></thead>
            <tbody>{meta.players.map(p=><tr key={p.tag}>
              <td>#{p.rank} <a href={`https://royaleapi.com/player/${encodeURIComponent(p.tag.slice(1))}/battles`} target="_blank" rel="noreferrer">{p.name}</a><small>{p.tag}</small></td>
              <td>{new Date(p.battleTime).toLocaleString()}
                <small>Fetched {new Date(p.fetchedAt).toLocaleTimeString()}</small>
                <small>{p.evidenceOrigin==="other-top100-log"
                  ? "Confirmed as opponent in top-100 rank #"+p.evidenceSourceRank+" Ranked battle"
                  : "From this player's Ranked battle log"}</small>
              </td>
              <td>{p.cards.map(c=>`${c.name}${c.active!=="base"?` [${c.active}]`:""}`).join(" · ")}</td>
              <td>{p.towerNames.join(" · ")||"Not provided"}</td>
            </tr>)}</tbody></table></div>
        </div>
      </details>
      <details className="live-meta-accordion">
        <summary>
          <span className="live-meta-acc-title"><Globe2 size={14} aria-hidden="true" /> Source &amp; freshness limits</span>
          <ChevronDown size={15} className="live-meta-acc-chevron" aria-hidden="true" />
        </summary>
        <div className="live-meta-acc-body">
          <p className="micro">Official API through {new URL(meta.source).host}.
            Requested top {meta.requestedCount}; leaderboard returned {meta.leaderboardCount};
            verified battle sample {meta.sampleSize}. No application response cache.
            Scan ID: {meta.id}.</p>
          <ul>{meta.warnings.map(w=><li key={w}>{w}</li>)}</ul>
        </div>
      </details>
    </div>}
  </section>;
}

const signedPoints=(value:number)=>(value>0?"+":value<0?"−":"")+Math.abs(value).toFixed(1);

/** Why a deck got its win estimate: the parts that add up to it, every changed card, and the games behind it. */
export function LiveCandidateEvidence({candidate,open=false}:{candidate:LiveCandidate;open?:boolean}) {
  const e=candidate.evidence,estimate=candidate.estimate;
  const scale=Math.max(10,...estimate.parts.map(part=>Math.abs(part.points)));
  return <details className="live-meta-evidence" open={open||undefined}><summary>How the win estimate adds up</summary>
    <p>Against a typical opponent of equal skill: <b>50%</b> to start, <b>{estimate.chance.toFixed(0)}%</b> with this deck.
      {candidate.currentDeckChance!==null&&<> Your deck now: <b>{candidate.currentDeckChance.toFixed(0)}%</b>.</>}</p>
    <ul className="ri-estimate">
      {estimate.parts.map(part=><li key={part.id} className={part.points<0?"is-minus":"is-plus"}>
        <strong>{part.label}</strong><b>{signedPoints(part.points)}</b>
        <i aria-hidden="true" style={{"--w":Math.abs(part.points)/scale*100+"%"} as CSSProperties}/>
        <small>{part.detail}</small>
      </li>)}
    </ul>
    <div className="live-meta-replacement-heading">
      <strong>{e.origin==="global"?`Started from #${e.sourceRank} ${e.sourceName}'s deck`:
        e.origin==="nearby"?"Started from a deck played near your rating":
        e.origin==="built"?"Put together from single cards":"Started from the deck you use now"}</strong>
      <p>{e.origin==="built"&&<>The estimate was checked on 54,000 real games and is as accurate for unusual decks as for famous ones, but nobody in this scan has played these eight cards together. </>}
        {e.origin!=="built"&&e.sourceGames>0&&<>It won <b>{e.sourceWins} of {e.sourceGames}</b> games in this scan, played by <b>{e.exactBaseDeckAccounts}</b> {e.exactBaseDeckAccounts===1?"player":"players"}. </>}
        {e.origin==="built"?"":e.sharedCards===8?"All eight cards are kept.":`${e.sharedCards} of its 8 cards are kept.`}
        {" "}Your lowest card here is {e.lowestLevelCard}, level {e.lowestOwnedLevel}. One more level on any card is worth about 2 win points.</p>
    </div>
    {e.substitutions.length>0&&
      <div className="live-meta-replacement-grid">
        {e.substitutions.map(c=><article key={c.out+":"+c.in} className="live-meta-replacement">
          <div className="live-meta-replacement-pair">
            <strong>{c.out} <span>→</span> {c.in}</strong>
          </div>
          <div className="live-meta-replacement-facts">
            <span>{c.out}: <b>{c.originalOwnedLevel===null?"Not owned":"Lv "+c.originalOwnedLevel}</b></span>
            <span>{c.in}: <b>Lv {c.ownedLevel??"unknown"}</b></span>
            <span className="live-meta-cost-change">Elixir: <b><ElixirIcon cost={c.sourceElixir} size={16} decorative/> → <ElixirIcon cost={c.ownedElixir} size={16} decorative/></b></span>
          </div>
          <p>{c.reason}</p>
        </article>)}
      </div>}
    {e.formDifferences.length>0&&<ul>{e.formDifferences.map(s=><li key={s}>{s}</li>)}</ul>}
    <p className="micro">Learned from {e.gamesRead.toLocaleString("en-US")} Ranked games of the global top {e.requestedCount}
      {e.nearby?<> and {e.nearby.games.toLocaleString("en-US")} {e.nearby.mode} games of {e.nearby.players} players around you
        {e.nearby.lowRating!==null&&e.nearby.highRating!==null&&<> ({e.nearby.lowRating.toLocaleString("en-US")}–{e.nearby.highRating.toLocaleString("en-US")})</>}</>:null}.
      Card levels weigh most, because they decide the most games. Your skill, the matchup and single mistakes are not in this number.</p>
  </details>;
}
