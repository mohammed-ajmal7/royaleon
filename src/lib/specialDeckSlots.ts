import type { Card } from "./model";

export type SpecialSlotName = "Evolution" | "Hero" | "Wild";
export type SpecialForm = "evolution" | "hero" | "champion";
export type SpecialSlotAssignment = {
  slot: SpecialSlotName;
  cardId: number;
  card: string;
  form: SpecialForm;
  score: number;
};

const isChampion = (card: Card) => card.rarity.toLowerCase() === "champion";
const formOptions = (card: Card): SpecialForm[] => [
  ...(card.evo === true ? ["evolution" as const] : []),
  ...(card.hero === true ? ["hero" as const] : []),
  ...(isChampion(card) ? ["champion" as const] : []),
];
const roleWeight = (card: Card) => {
  const roles = new Set(card.roles);
  return (roles.has("Win condition") ? 8 : 0) +
    (roles.has("Air defense") ? 7 : 0) +
    (roles.has("Tank killer") ? 6 : 0) +
    (roles.has("Ground defense") ? 4 : 0) +
    (roles.has("Swarm control") ? 4 : 0) +
    (roles.has("Support") ? 2 : 0) +
    (roles.has("Cycle") ? 1 : 0);
};

/**
 * One canonical rules engine for the current three-slot layout (Evolution, Hero and Wild).
 * It maximizes legal slot coverage first, then deterministically prioritizes
 * cards with stronger deck utility, level and role coverage. This is a
 * transparent heuristic, not a claim that an unlocked form guarantees wins.
 */
export function assignSpecialSlots(cards: Card[]): SpecialSlotAssignment[] {
  const candidates = cards.flatMap(card => formOptions(card).map(form => ({
    card, form,
    score: roleWeight(card) +
      Math.max(0, card.level ?? 0) * 0.15 +
      (card.elixir == null ? 0 : Math.max(0, 5 - card.elixir) * 0.1),
  })));
  let best: SpecialSlotAssignment[] = [];
  let bestValue = -Infinity;
  // Current live-game rules: exactly one dedicated Evolution slot,
  // one Hero slot, and one Wild slot that accepts any unlocked special form.
  const slots: SpecialSlotName[] = ["Evolution", "Hero", "Wild"];
  const choices = slots.map(slot => [
    null,
    ...candidates.filter(candidate =>
      slot === "Evolution" ? candidate.form === "evolution" :
      slot === "Hero" ? candidate.form === "hero" || candidate.form === "champion" :
      true),
  ]);
  const slotPriority: Record<SpecialSlotName, number> = {Evolution:100,Hero:50,Wild:0};
  function search(index:number,picked:{slot:SpecialSlotName;item:(typeof candidates)[number]}[]) {
    if(index===slots.length) {
      if(new Set(picked.map(entry=>entry.item.card.id)).size!==picked.length)return;
      const value=picked.length*100000+
        picked.reduce((sum,entry)=>sum+entry.item.score+slotPriority[entry.slot],0);
      if(value<=bestValue)return;
      bestValue=value;
      best=picked.map(({slot,item})=>({
        slot,cardId:item.card.id,card:item.card.name,form:item.form,
        score:Math.round(item.score*10)/10,
      }));
      return;
    }
    for(const item of choices[index]) {
      if(item&&picked.some(entry=>entry.item.card.id===item.card.id))continue;
      search(index+1,item?[...picked,{slot:slots[index],item}]:picked);
    }
  }
  search(0,[]);

  return best;
}

/** Annotate a selected deck without changing the player's unlocked capabilities. */
export function applySpecialSlotAssignments(cards: Card[]): Card[] {
  const assignments = assignSpecialSlots(cards);
  const byId = new Map(assignments.map(item => [item.cardId, item]));
  return cards.map(card => {
    const assignment = byId.get(card.id);
    return {
      ...card,
      active: assignment?.form ?? "base",
      specialSlot: assignment?.slot,
    };
  });
}
