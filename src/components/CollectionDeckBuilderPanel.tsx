"use client";

import { useEffect, useState } from "react";
import type { ForgeStyle } from "../lib/battle/forge";
import { CardWishes } from "./CardPicker";
import { BuilderLayout, ChoicePills, FinderIntro, StepSlider } from "./FinderKit";
import { ForgeButton, ForgeDecks, useForgeDecks, type ForgeBuilderProps } from "./ForgeDecks";
import { Crosshair, Flame, Repeat2, Shield, Swords, Trophy, Zap } from "./GameGlyphs";
import { maxElixirSelectOptions, minLevelSelectOptions, type GraphicalSelectOption } from "./GraphicalSelect";

const STYLES: GraphicalSelectOption<ForgeStyle>[] = [
  { value: "any", label: "Whatever wins", subtitle: "No limits: the test matches decide.", icon: <Trophy size={14} /> },
  { value: "cycle", label: "Fast cycle", subtitle: "3.3 elixir or less, so your best card is back sooner.", icon: <Repeat2 size={14} /> },
  { value: "beatdown", label: "Big push", subtitle: "A tank in front, support behind it.", icon: <Flame size={14} /> },
  { value: "bridge", label: "Bridge pressure", subtitle: "Two or more fast attackers at the bridge.", icon: <Swords size={14} /> },
  { value: "bait", label: "Spell bait", subtitle: "Three or more cards that ask for the same spell.", icon: <Zap size={14} /> },
  { value: "siege", label: "Siege", subtitle: "X-Bow or Mortar from your own side.", icon: <Crosshair size={14} /> },
  { value: "control", label: "Control", subtitle: "A defensive building and a heavy spell.", icon: <Shield size={14} /> },
];

/** The best deck this collection can make, whatever it looks like. */
export function CollectionDeckBuilderPanel(props: ForgeBuilderProps) {
  const { cards, playerTag } = props;
  const [style, setStyle] = useState<ForgeStyle>("any");
  const [maxElixir, setMaxElixir] = useState(5);
  const [minLevel, setMinLevel] = useState(1);
  const [include, setInclude] = useState<number[]>([]);
  const [exclude, setExclude] = useState<number[]>([]);
  const forge = useForgeDecks("collection", props), { clear, search: { busy } } = forge;
  useEffect(() => { setInclude([]); setExclude([]); }, [playerTag]);
  const change = <T,>(set: (value: T) => void) => (value: T) => { set(value); clear(); };
  const find = () => void forge.find({ include, exclude, maxElixir, minLevel, style });

  return (
    <BuilderLayout
      name="Collection deck builder"
      className="ri-col-panel"
      batch={forge.found?.result}
      summary={`${STYLES.find((option) => option.value === style)?.label} · ${maxElixir} elixir max · level ${minLevel}+`}
      intro={<FinderIntro star={1} fallback="Giant" title="Collection deck builder" blurb="Plays thousands of test matches with your cards, at your levels, against the decks you really meet." />}
      action={<ForgeButton forge={forge} label="Find my winning deck" onClick={find} />}
      stage={(
        <ForgeDecks
          forge={forge}
          label="Collection decks"
          again={find}
          idle={{ character: "Giant", label: "Your winning deck lands here", hint: "Press the button. Hundreds of decks from your collection play full matches, with 1×, 2× and 3× elixir and sudden death, until the best ones are left." }}
        />
      )}
    >
      <CardWishes cards={cards} include={include} exclude={exclude} disabled={busy} onChange={(next) => { setInclude(next.include); setExclude(next.exclude); clear(); }} />
      <ChoicePills label={<><Swords size={15} aria-hidden="true" /> Playstyle</>} ariaLabel="Collection deck playstyle" value={style} options={STYLES} disabled={busy} onChange={change(setStyle)} />
      <StepSlider label={<><Flame size={15} aria-hidden="true" /> Max elixir</>} ariaLabel="Collection max elixir" value={maxElixir} options={maxElixirSelectOptions()} disabled={busy} onChange={change(setMaxElixir)} />
      <StepSlider label="Minimum card level" ariaLabel="Collection minimum card level" value={minLevel} options={minLevelSelectOptions(cards)} disabled={busy} onChange={change(setMinLevel)} />
    </BuilderLayout>
  );
}
