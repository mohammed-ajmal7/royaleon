"use client";

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import type { Battle, Card, Snapshot } from "../lib/model";
import { hdCardArt, hdCharacter } from "../lib/hdArt";
import { castFrom, rememberCast } from "../lib/loaderCast";
import { rememberFavourite } from "../lib/playerFavourites";
import {
  buildPlayerSignature,
  cardCutout,
  sectionStars,
  type PlayerSignature,
  type SectionName,
  type SignatureCard,
} from "../lib/playerSignature";
import { Heart, Swords } from "./GameGlyphs";

type SignatureValue = {
  signature: PlayerSignature | null;
  stars: Partial<Record<SectionName, SignatureCard>>;
};

const SignatureContext = createContext<SignatureValue>({ signature: null, stars: {} });

/** Shares the loaded player's favourite and most-used cards with every screen below it. */
export function SignatureProvider({
  player,
  battles,
  children,
}: {
  player: Snapshot | null;
  battles: Battle[];
  children: ReactNode;
}) {
  const value = useMemo<SignatureValue>(() => {
    if (!player) return { signature: null, stars: {} };
    const signature = buildPlayerSignature(player, battles.length ? battles : player.battles);
    return { signature, stars: sectionStars(signature, player.deck) };
  }, [player, battles]);

  const tag = player?.tag;
  const favourite = value.signature?.favourite?.card;
  useEffect(() => {
    if (tag && favourite) rememberFavourite(tag, { id: favourite.id, name: favourite.name, image: favourite.image });
  }, [tag, favourite]);
  const cast = castFrom(value.signature, player?.deck).join("|");
  useEffect(() => {
    if (tag && cast) rememberCast(tag, cast.split("|"));
  }, [tag, cast]);

  return <SignatureContext.Provider value={value}>{children}</SignatureContext.Provider>;
}

export const useSignature = () => useContext(SignatureContext);

/** A card's character without its frame. Falls back to the official card image, then hides. */
export function CharacterArt({
  name,
  image,
  className = "",
  eager = false,
  thumb = false,
}: {
  name: string;
  image?: string;
  className?: string;
  eager?: boolean;
  /** Drawn under about 100px, where the small file is just as sharp and loads sooner. */
  thumb?: boolean;
}) {
  const cutout = cardCutout(name);
  const hd = cutout ? (thumb ? null : hdCharacter(cutout)) : hdCardArt(image);
  const src = cutout ?? image;
  if (!src) return null;
  return (
    <img
      key={src}
      className={"ri-character " + (cutout ? "is-cutout " : "is-framed ") + className}
      {...(hd ? { srcSet: hd + " 2x" } : { src })}
      alt=""
      aria-hidden="true"
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      data-art="loading"
      ref={(element) => {
        if (element?.complete && element.naturalWidth) element.dataset.art = "ready";
      }}
      onLoad={(event) => {
        event.currentTarget.dataset.art = "ready";
      }}
      onError={(event) => {
        const element = event.currentTarget;
        if (image && element.dataset.fallback !== "1") {
          element.dataset.fallback = "1";
          element.classList.replace("is-cutout", "is-framed");
          element.removeAttribute("srcset");
          element.src = image;
        } else {
          element.style.visibility = "hidden";
        }
      }}
    />
  );
}

/** Portrait of a player's favourite card, or the King when it is unknown. */
export function FavouritePortrait({
  favourite,
  size = 40,
  className = "",
}: {
  favourite?: Pick<Card, "name" | "image"> | null;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={"ri-portrait " + (favourite ? "has-favourite " : "is-king ") + className}
      style={{ width: size, height: size }}
      title={favourite ? "Favourite card: " + favourite.name : undefined}
      aria-hidden="true"
    >
      {favourite ? (
        <CharacterArt name={favourite.name} image={favourite.image} thumb={size <= 64} />
      ) : (
        <img src="/game-icons/ui/king-laugh.webp" alt="" loading="lazy" />
      )}
    </span>
  );
}

/** Marks a card the player favours or keeps fielding. Renders nothing for the rest. */
export function CardUsageTag({ cardId }: { cardId: number }) {
  const { signature } = useSignature();
  const isFavourite = signature?.favourite?.card.id === cardId;
  const games = signature?.mostUsed.find((entry) => entry.card.id === cardId)?.games ?? 0;
  if (!isFavourite && !games) return null;
  const label = [isFavourite && "Favourite card", games && `Used in ${games} of ${signature!.battles} battles`].filter(Boolean).join(" · ");
  return (
    <span className={"ri-usage-tag" + (isFavourite ? " is-favourite" : "")} title={label} aria-label={label}>
      {isFavourite ? <Heart size={14} aria-hidden="true" /> : <Swords size={13} aria-hidden="true" />}
      {games > 0 && <b>{games}×</b>}
    </span>
  );
}
