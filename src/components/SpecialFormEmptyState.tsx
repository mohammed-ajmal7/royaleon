"use client";

import type { FormStatusFilter } from "../lib/collectionFilter";
import { ChevronRight } from "./GameGlyphs";
import { SpecialFormEmptyArt } from "./CardFormIcon";
import { Button } from "./ui";

/** Explains an empty Evolution or Hero filter and offers the way out. */
export function SpecialFormEmptyState({
  type,status,onShowAll,
}:{
  type: "Heroes" | "Evolutions";
  status: FormStatusFilter;
  onShowAll:()=>void;
}){
  const isHero=type==="Heroes";
  const label=isHero?"Hero":"Evolution";
  const title=status==="Unlocked"
    ? "You haven’t unlocked any "+label+" cards yet"
    : status==="Locked"
      ? "No locked "+label+" cards found"
      : "No "+label+" cards in your collection yet";
  const description=status==="Unlocked"
    ? "Your collection has no owned cards with an unlocked "+label+" form right now. Browse all "+label+" cards to explore the cards that support it."
    : status==="Locked"
      ? "Your collection has no owned cards with a locked "+label+" form right now. Browse all "+label+" cards to explore the available cards."
      : "There are no owned cards with a "+label+" form in your collection right now. Browse all "+label+" cards to explore the available cards.";
  return <section className="ri-empty-state ri-special-empty" aria-labelledby="ri-special-empty-title">
    <div className={"ri-special-empty-art "+(isHero?"is-hero":"is-evolution")} aria-hidden="true">
      <svg viewBox="0 0 180 150" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="90" cy="72" r="59" fill={isHero?"#EEF3FC":"#F2EDFC"}/><SpecialFormEmptyArt isHero={isHero}/></svg>
    </div>
    <span className="ri-special-empty-eyebrow">{isHero?"HERO COLLECTION":"EVOLUTION COLLECTION"}</span>
    <h2 id="ri-special-empty-title">{title}</h2>
    <p>{description}</p>
    <Button className="ri-special-empty-action" onClick={onShowAll}>
      Browse all {label} cards <ChevronRight size={16}/>
    </Button>
  </section>;
}
