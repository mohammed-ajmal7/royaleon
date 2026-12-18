"use client";

import { Check, ChevronDown, Clock, Globe2, Layers, ShieldCheck, Users } from "lucide-react";
import type { GlobalRankedLimit, LabProgress, LiveMeta } from "../lib/liveMeta";
import type { LiveCandidate } from "../lib/liveDeckLab";
import { ElixirIcon } from "./ElixirIcon";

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
        meta?"Analyzed "+meta.sampleSize+"/"+meta.requestedCount+
          " Ranked decks · "+(meta.sampleSize*8)+" card slots.":
        "Ready to scan global top "+size+" Ranked decks."}</p>
      {busy&&<button type="button" className="btn secondary ri-live-meta-cancel" onClick={cancel}>Cancel scan</button>}
      {meta&&!busy&&(
        <span className="live-meta-time-pill" title="Click Find global decks to refresh">
          <Clock size={12} aria-hidden="true" />
          {new Date(meta.completedAt).toLocaleTimeString()}
        </span>
      )}
    </div>
    {error&&<div className="live-meta-incomplete" role="alert">
      <strong>No eligible deck found.</strong>
      <p>{error}</p>
      {!busy&&<button type="button" className="btn" onClick={retry}>
        Retry top-{target} scan
      </button>}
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

export function LiveCandidateEvidence({candidate}:{candidate:LiveCandidate}) {
  const e=candidate.evidence;
  return <details className="live-meta-evidence"><summary>Why these eight? Live evidence and substitutions</summary>
    <p>{e.adaptationMethod==="observed-usage-fallback"
      ? "Owned-level alternative built from observed global card usage; closest observed source:"
      : "Adapted from observed Ranked deck:"}
      {" "}#{e.sourceRank} {e.sourceName} ({e.sourceTag}); retains {e.sharedCards}/8 base cards.
      {" "}This exact base-card combination appeared in {e.exactBaseDeckAccounts}/{e.observedCount} verified source decks
      (from a requested global top {e.requestedCount}).</p>
    <p className="micro live-meta-source-cards">Observed source: {e.sourceCards.map((c,index)=>
      <span className="live-meta-source-card" key={c.name+":"+index}>
        {c.name} [Lv {c.level??"unknown"} · <ElixirIcon cost={c.elixir} size={15} decorative/> elixir, {c.active}]
      </span>)}</p>
    <div className="live-meta-replacement-heading">
      <strong>Actual owned levels and replacement rules</strong>
      <p>Level benchmark: <b>Lv {e.ownedLevelBenchmark}</b> (upper-quartile of
        eligible owned cards). Lowest recommended card: <b>Lv {e.lowestOwnedLevel}</b>.
        Direct slot replacements must preserve the required attack/defense
        functions and cost at most <b>+{e.maxSlotElixirIncrease} elixir</b>
        compared with the observed source card. Overall average elixir
        remains limited by your selected filter.</p>
    </div>
    {e.adaptationMethod==="observed-usage-fallback"&&
      <p className="live-meta-replacement-caution">
        Independently assembled from global observed card usage, card pairs
        and your eligible owned levels. It competes with direct pro-deck
        adaptations, but it is not a verified one-to-one replacement of a
        professional deck. The exact +1-per-source-slot rule applies to
        direct substitutions only; the owned-card alternative still obeys
        the max average elixir and minimum level you selected.
      </p>}
    {e.substitutions.length>0?
      <div className="live-meta-replacement-grid">
        {e.substitutions.map((c,i)=><article key={c.out+":"+c.in+":"+i}
          className="live-meta-replacement">
          <div className="live-meta-replacement-pair">
            <strong>{c.out} <span>→</span> {c.in}</strong>
            <small>Functional fit {c.score?.toFixed(1)??"—"}/100 · heuristic</small>
          </div>
          <div className="live-meta-replacement-facts">
            <span>Global player: <b>Lv {c.sourceLevel??"unknown"}</b></span>
            <span>Your {c.out}: <b>{c.originalOwnedLevel===null
              ?"Not owned / unknown":"Lv "+c.originalOwnedLevel}</b></span>
            <span>Your {c.in}: <b>Lv {c.ownedLevel??"unknown"}</b></span>
            <span className="live-meta-cost-change">Elixir: <b><ElixirIcon cost={c.sourceElixir} size={16} decorative/> → <ElixirIcon cost={c.ownedElixir} size={16} decorative/></b></span>
          </div>
          <p>{c.reason}</p>
          <p className="live-meta-replacement-combat">
            <b>Owned-level combat reference (where published)</b>
            <span>{c.out}: {c.originalOwnedStats.hp??"—"} HP,
              {" "}{c.originalOwnedStats.damage??"—"} damage/hit,
              {" "}{c.originalOwnedStats.dps===null?"—":
                c.originalOwnedStats.dps.toFixed(1)} DPS</span>
            <span>{c.in}: {c.replacementStats.hp??"—"} HP,
              {" "}{c.replacementStats.damage??"—"} damage/hit,
              {" "}{c.replacementStats.dps===null?"—":
                c.replacementStats.dps.toFixed(1)} DPS</span>
          </p>
          {c.preserved.length>0&&<p><b>Preserved:</b> {c.preserved.join(", ")}</p>}
          {c.gained.length>0&&<p><b>Additional benefits:</b> {c.gained.join("; ")}</p>}
          {c.limitations.length>0&&<p className="micro">
            <b>Data gaps:</b> {c.limitations.join("; ")}</p>}
        </article>)}
      </div>
    :e.adaptationMethod==="source-deck"?
      <p>All eight original base-card identities are retained at your actual
        owned levels. Their strengths are not assumed equal to those of the
        global player's higher-level or special-form cards.</p>:null}
    <p>{e.cardUsage.map(c=>`${c.name}: ${c.count}/${e.observedCount}`).join(" · ")}</p>
    <ul>{e.components.map(c=><li key={c.name}>{c.name}: {c.score.toFixed(1)}/100, weight {c.weight}%.</li>)}</ul>
    {e.formDifferences.length>0&&<ul>{e.formDifferences.map(s=><li key={s}>{s}</li>)}</ul>}
    <p className="micro">Combat-reference HP/damage information is available
      for {e.measuredCombatCoverage}/8 recommended cards at their owned levels
      (at least one value per card; the source can be outdated). Missing
      numbers are never manufactured. Owned levels and elixir costs come
      from your live Supercell account and catalog; target-capability labels
      fall back to editorial role definitions when numeric combat data is
      missing. Form effects, precise matchups and battle outcomes are not
      simulated. A 100/100 rating is not a 100% win chance.</p>
  </details>;
}
