"use client";

import { useEffect, useState } from "react";
import type { ForgeRules } from "../lib/battle/forge";
import { CardWishes } from "./CardPicker";
import { BuilderLayout, FinderIntro, StepSlider } from "./FinderKit";
import { ForgeButton, ForgeDecks, useForgeDecks, type ForgeBuilderProps } from "./ForgeDecks";
import { coverFor, coverSection } from "./ForgeReport";
import { minLevelSelectOptions } from "./GraphicalSelect";

/** What makes a deck excellent: cheap to cycle, and complete. */
export const EXCELLENT = { cost: [3, 3.4], cycle: [10, 11], cover: true } satisfies ForgeRules;

/** Fast, complete decks: 3.0 to 3.4 elixir with a card for every job, chosen by test matches. */
export function ExcellentDeckBuilderPanel(props: ForgeBuilderProps) {
  const { cards, playerTag } = props;
  const [minLevel, setMinLevel] = useState(1);
  const [include, setInclude] = useState<number[]>([]);
  const [exclude, setExclude] = useState<number[]>([]);
  const forge = useForgeDecks("excellent", props), { clear, search: { busy } } = forge;
  useEffect(() => { setInclude([]); setExclude([]); }, [playerTag]);
  const find = () => void forge.find({ include, exclude, minLevel, rules: EXCELLENT });

  return (
    <BuilderLayout
      name="Excellent Deck Builder"
      className="ri-exc-panel"
      batch={forge.found?.result}
      summary={`Level ${minLevel}+ · ${include.length} must have · ${exclude.length} left out`}
      intro={(
        <FinderIntro star={3} fallback="Hog Rider" title="Excellent Deck Builder" blurb="Fast decks with an answer to everything, tested in thousands of matches against the decks you really meet.">
          <div className="ri-find-formula" aria-label="Fixed Playstyle: Excellent All-Range Cycle">
            <span>{EXCELLENT.cost.map((cost) => cost.toFixed(1)).join("–")} elixir</span>
            <span>{EXCELLENT.cycle.join("–")} cycle</span>
          </div>
        </FinderIntro>
      )}
      action={<ForgeButton forge={forge} label="Build Excellent Decks" onClick={find} />}
      stage={(
        <ForgeDecks
          forge={forge}
          label="Excellent decks"
          again={find}
          idle={{ character: "Hog Rider", label: "Your fast decks land here", hint: "Press the button. Only decks that are quick and complete may play: a win condition, a mini tank, two spells, and an answer to tanks, rushes, swarms and air." }}
          extras={(deck, { level, faceOf }) => {
            const cover = coverFor(deck, level), gaps = cover.filter((job) => !job.met).length;
            return {
              tags: [gaps ? { label: `${gaps} coverage ${gaps === 1 ? "gap" : "gaps"}`, tone: "warn" } : { label: "Full coverage", tone: "good" }],
              sections: [coverSection(cover, faceOf)],
            };
          }}
        >
          <p>An excellent deck costs {EXCELLENT.cost[0].toFixed(1)} to {EXCELLENT.cost[1].toFixed(1)} elixir, its four cheapest cards cost {EXCELLENT.cycle.join(" or ")}, and it has a card for each of nine jobs. A card gets a job by doing it in a test fight at your level, against the level you meet.</p>
        </ForgeDecks>
      )}
    >
      <CardWishes cards={cards} include={include} exclude={exclude} disabled={busy} onChange={(next) => { setInclude(next.include); setExclude(next.exclude); clear(); }} />
      <StepSlider label="Minimum card level" ariaLabel="Excellent deck minimum card level" value={minLevel} options={minLevelSelectOptions(cards)} disabled={busy} onChange={(value) => { setMinLevel(value); clear(); }} />
    </BuilderLayout>
  );
}
