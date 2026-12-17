"use client";

import type { Card } from "../lib/model";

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
    <label className="ri-field"><span>Must include — cards you like</span>
      <select value="" onChange={event => {
        const id = Number(event.target.value);
        if (id) onInclude(id);
      }}>
        <option value="">Choose an owned card…</option>
        {available.map(card => <option key={card.id} value={card.id}>{card.name}</option>)}
      </select>
    </label>
    <label className="ri-field"><span>Avoid — cards you do not want</span>
      <select value="" onChange={event => {
        const id = Number(event.target.value);
        if (id) onExclude(id);
      }}>
        <option value="">Choose a card to avoid…</option>
        {available.map(card => <option key={card.id} value={card.id}>{card.name}</option>)}
      </select>
    </label>
    {(includeIds.length > 0 || excludeIds.length > 0) && <div className="ri-preference-chips">
      {includeIds.map(id => {
        const card = cards.find(item => item.id === id);
        return card ? <button type="button" className="is-include" key={id} onClick={() => onRemoveInclude(id)}>+ {card.name} <span>×</span></button> : null;
      })}
      {excludeIds.map(id => {
        const card = cards.find(item => item.id === id);
        return card ? <button type="button" className="is-exclude" key={id} onClick={() => onRemoveExclude(id)}>− {card.name} <span>×</span></button> : null;
      })}
    </div>}
  </div>;
}
