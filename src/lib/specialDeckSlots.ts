import type { Card } from "./model";

export type SpecialSlotName = "Evolution" | "Hero" | "Wild" | "Evolved Champion";
export type SpecialForm = "evolution" | "hero" | "champion";
export type SpecialSlotAssignment = {
  slot: SpecialSlotName;
  cardId: number;
  card: string;
  form: SpecialForm;
  score: number;
  position: 1 | 2 | 3;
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
  // Archer Queen's December 2026 Evolution is a Champion exception:
  // it occupies deck position 3, converts position 2 into the remaining Wild
  // slot, and leaves position 1 normal. It must not be placed in position 1.
  const evolvedChampion = cards.find(card =>
    card.name === "Archer Queen" && isChampion(card) && card.evo === true);
  if (evolvedChampion) {
    const remaining = candidates
      .filter(candidate => candidate.card.id !== evolvedChampion.id)
      .sort((a,b) => b.score-a.score ||
        a.card.id-b.card.id ||
        ["evolution","hero","champion"].indexOf(a.form) -
          ["evolution","hero","champion"].indexOf(b.form))[0];
    const result: SpecialSlotAssignment[] = [{
      slot: "Evolved Champion",
      cardId: evolvedChampion.id,
      card: evolvedChampion.name,
      form: "evolution",
      score: Math.round((roleWeight(evolvedChampion) +
        Math.max(0,evolvedChampion.level??0)*0.15 +
        (evolvedChampion.elixir==null?0:Math.max(0,5-evolvedChampion.elixir)*0.1))*10)/10,
      position: 3,
    }];
    if (remaining) result.push({
      slot: "Wild",
      cardId: remaining.card.id,
      card: remaining.card.name,
      form: remaining.form,
      score: Math.round(remaining.score*10)/10,
      position: 2,
    });
    return result.sort((a,b)=>a.position-b.position);
  }

  let best: SpecialSlotAssignment[] = [];
  let bestValue = -Infinity;
  // Current live-game rules: exactly one dedicated Evolution slot,
  // one Hero slot, and one Wild slot that accepts any unlocked special form.
  const slots: Exclude<SpecialSlotName, "Evolved Champion">[] = ["Evolution", "Hero", "Wild"];
  const choices = slots.map(slot => [
    null,
    ...candidates.filter(candidate =>
      slot === "Evolution" ? candidate.form === "evolution" :
      slot === "Hero" ? candidate.form === "hero" || candidate.form === "champion" :
      true),
  ]);
  const slotPriority: Record<Exclude<SpecialSlotName, "Evolved Champion">, number> = {Evolution:100,Hero:50,Wild:0};
  function search(index:number,picked:{slot:Exclude<SpecialSlotName, "Evolved Champion">;item:(typeof candidates)[number]}[]) {
    if(index===slots.length) {
      if(new Set(picked.map(entry=>entry.item.card.id)).size!==picked.length)return;
      const value=picked.length*100000+
        picked.reduce((sum,entry)=>sum+entry.item.score+slotPriority[entry.slot],0);
      if(value<=bestValue)return;
      bestValue=value;
      best=picked.map(({slot,item})=>({
        slot,cardId:item.card.id,card:item.card.name,form:item.form,
        score:Math.round(item.score*10)/10,
        position:slot==="Evolution"?1:slot==="Hero"?2:3,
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

/**
 * Annotate and arrange a complete eight-card deck using the game's fixed
 * special positions: Evolution = 1st, Hero = 2nd, Wild = 3rd.
 *
 * These are positions inside the existing eight cards, not extra cards.
 * Unassigned cards keep their relative order and fill the remaining positions.
 * Archer Queen Evolution is the documented exception: it occupies position 3
 * and turns position 2 into the remaining Wild position.
 * Partial decks are annotated but not rearranged until all eight cards exist.
 */
export function applySpecialSlotAssignments(cards: Card[]): Card[] {
  const assignments = assignSpecialSlots(cards);
  const byId = new Map(assignments.map(item => [item.cardId, item]));
  const annotated = cards.map(card => {
    const assignment = byId.get(card.id);
    return {
      ...card,
      active: assignment?.form ?? "base",
      specialSlot: assignment?.slot,
      specialSlotPosition: assignment?.position,
    };
  });
  if (annotated.length !== 8) return annotated;

  const arranged: (Card | undefined)[] = Array(8).fill(undefined);
  const assignedIds = new Set<number>();
  for (const assignment of assignments) {
    const index = assignment.position - 1;
    const card = annotated.find(item => item.id === assignment.cardId);
    if (!card || arranged[index]) continue;
    arranged[index] = card;
    assignedIds.add(card.id);
  }

  const remaining = annotated.filter(card => !assignedIds.has(card.id));
  let next = 0;
  for (let index = 0; index < arranged.length; index++) {
    if (!arranged[index]) arranged[index] = remaining[next++];
  }
  return arranged as Card[];
}
