"use client";

import { useState } from "react";

type Form = "base" | "evolution" | "hero";

const HERO_ABILITY_FILE_STEMS: Record<string, string> = {
  wizard: "Wizard",
  "mini pekka": "Mini-P.E.K.K.A.",
  musketeer: "Musketeer",
  knight: "Knight",
  giant: "Giant",
  "ice golem": "Ice-Golem",
  goblins: "Goblins",
  "mega minion": "Mega-Minion",
  "barbarian barrel": "Barbarian-Barrel",
  "magic archer": "Magic-Archer",
  balloon: "Balloon",
  "dark prince": "Dark-Prince",
  bowler: "Bowler",
  tombstone: "Tombstone",
  valkyrie: "Valkyrie",
  berserker: "Berserker",
  "ice wizard": "Ice-Wizard",
  "electro wizard": "Electro-Wizard",
};

function heroAbilityFileName(cardName: string): string {
  const key = cardName.trim().toLowerCase().replace(/[.]/g, "").replace(/\s+/g, " ");
  const stem = HERO_ABILITY_FILE_STEMS[key] ??
    cardName.trim().replace(/\s+/g, "-").replace(/[’']/g, "");
  return "Ability-" + stem + "-Heroic.png";
}

/**
 * Clash Royale's game ability button artwork, distributed by the Clash Royale
 * community wiki. The Wizard file is verified as Ability-Wizard-Heroic.png.
 * Other Hero cards follow the same per-card file naming convention.
 */
export function heroAbilityIconUrl(cardName: string): string {
  return "https://clashroyale.fandom.com/wiki/Special:FilePath/" +
    encodeURIComponent(heroAbilityFileName(cardName));
}

export function CardAbilityIcon({
  cardName,
  form,
  abilityName,
  size = "normal",
}: {
  cardName: string;
  form: Form;
  abilityName: string;
  size?: "normal" | "small";
}) {
  const [failed, setFailed] = useState(false);
  const src = form === "hero" ? heroAbilityIconUrl(cardName) : null;

  if (!src || failed) {
    return (
      <span className={"ri-ability-icon ri-ability-icon-fallback" + (size === "small" ? " is-small" : "")} aria-hidden="true">
        <img src="/game-icons/ui/power.webp" alt="" />
      </span>
    );
  }

  return (
    <span className={"ri-ability-icon" + (size === "small" ? " is-small" : "")}>
      <img
        src={src}
        alt={abilityName + " in-game ability icon"}
        title={abilityName}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
    </span>
  );
}
