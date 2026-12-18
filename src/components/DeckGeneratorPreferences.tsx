"use client";

import type { Card } from "../lib/model";
import { CardPreferenceChips, GraphicalCardSelect } from "./GraphicalSelect";

type Props = {
  cards: Card[];
  includeIds: number[];
  excludeIds: number[];
  onInclude: (id: number) => void;
  onExclude: (id: number) => void;
  onRemoveInclude: (id: number) => void;
  onRemoveExclude: (id: number) => void;
};

export function DeckGeneratorPreferences({
  cards, includeIds, excludeIds, onInclude, onExclude,
  onRemoveInclude, onRemoveExclude,
}: Props) {
  const available = cards.filter(card =>
    card.owned && !card.tower &&
    !includeIds.includes(card.id) && !excludeIds.includes(card.id)
  );
  return <div className="ri-generator-preferences">
    <div className="ri-field"><span>Must include — cards you like</span>
      <GraphicalCardSelect
        compact
        cards={available}
        tone="include"
        ariaLabel="Must include cards"
        placeholder="Choose an owned card…"
        placeholderSubtitle="Lock card with art & level"
        onSelect={card => onInclude(card.id)}
      />
    </div>
    <div className="ri-field"><span>Avoid — cards you do not want</span>
      <GraphicalCardSelect
        compact
        cards={available}
        tone="avoid"
        ariaLabel="Avoid cards"
        placeholder="Choose a card to avoid…"
        placeholderSubtitle="Exclude from build"
        onSelect={card => onExclude(card.id)}
      />
    </div>
    <CardPreferenceChips
      cards={cards}
      includeIds={includeIds}
      excludeIds={excludeIds}
      ariaLabel="Collection builder card preferences"
      onRemoveInclude={onRemoveInclude}
      onRemoveExclude={onRemoveExclude}
    />
  </div>;
}
