import type { Card } from "../lib/model";
import { deckFace } from "../lib/playerSignature";
import { CharacterArt } from "./CharacterArt";
import { CardImage } from "./ui";

/** The card a deck is built around, as the opponent's portrait. */
export function DeckFace({ cards, size = 46 }: { cards: Card[]; size?: number }) {
  const face = deckFace(cards);
  return (
    <span className={"ri-portrait is-face " + (face ? "has-favourite" : "is-king")} style={{ width: size, height: size }} title={face ? "Key card: " + face.name : undefined} aria-hidden="true">
      {face
        ? <CharacterArt name={face.name} image={face.image} />
        : <img src="/game-icons/ui/king-laugh.webp" alt="" loading="lazy" />}
    </span>
  );
}

/** Eight small cards showing what was played, without opening the match. */
export function DeckStrip({ cards, label }: { cards: Card[]; label: string }) {
  const deck = cards.filter((card) => !card.tower && card.image).slice(0, 8);
  if (!deck.length) return null;
  return (
    <span className="ri-deck-strip" role="img" aria-label={label + ": " + deck.map((card) => card.name).join(", ")}>
      {deck.map((card) => (
        <CardImage key={card.id} src={(card.active === "evolution" ? card.evolutionImage ?? card.image : card.image)!} fallback={card.image} title={card.name} />
      ))}
    </span>
  );
}
