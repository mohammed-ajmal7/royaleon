import type { DeckBuilderId } from "../lib/deckBuilderNav";
import { Globe2, Handshake, Heart, Layers3, Zap } from "./GameGlyphs";

/** What each deck builder looks like wherever it is listed: its card, the footer and search. */
export const BUILDER_ICONS: Record<DeckBuilderId, typeof Globe2> = {
  global: Globe2,
  favourite: Heart,
  collection: Layers3,
  syncing: Handshake,
  excellent: Zap,
};
