/**
 * Clash Royale UI sprites under the icon names the panels already use.
 *
 * Every glyph is an <svg> wrapping one sprite, so existing `svg` sizing, rotation
 * and disclosure rules keep working while the art itself is the real game icon.
 */
type GlyphProps = {
  size?: number;
  className?: string;
  /** Accepted for call-site compatibility; sprites have no stroke. */
  strokeWidth?: number;
  "aria-hidden"?: boolean | "true" | "false";
  "aria-label"?: string;
};

type GlyphOptions = {
  /** Quarter turns for one directional sprite. */
  rotate?: number;
  /** Keep the requested size: used by steppers, ticks and arrows in tight controls. */
  snug?: boolean;
  /** Mutes the sprite and strikes it out. */
  crossed?: boolean;
};

/** Painted sprites need more room than line icons to stay readable at text size. */
function roomy(size: number): number {
  return size > 20 ? size : Math.max(15, Math.round(size * 1.3));
}

function glyph(file: string, { rotate = 0, snug = false, crossed = false }: GlyphOptions = {}) {
  const href = file.startsWith("/") ? file : `/game-icons/ui/${file}.webp`;
  return function GameGlyph({ size = 24, className = "", strokeWidth: _stroke, ...rest }: GlyphProps) {
    const box = snug ? size : roomy(size);
    return (
      <svg
        viewBox="0 0 64 64"
        width={box}
        height={box}
        className={("ri-glyph " + className).trim()}
        aria-hidden={rest["aria-label"] ? undefined : true}
        focusable="false"
        {...rest}
      >
        <image
          href={href}
          width={64}
          height={64}
          transform={rotate ? `rotate(${rotate} 32 32)` : undefined}
          opacity={crossed ? 0.55 : undefined}
        />
        {crossed && <image href="/game-icons/ui/cross.webp" x={24} y={24} width={40} height={40} />}
      </svg>
    );
  };
}

// Combat and progression
export const Swords = glyph("/game-icons/app/battle.webp");
export const Trophy = glyph("/game-icons/app/trophy.webp");
export const Droplet = glyph("/game-icons/app/elixir.webp");
export const Crown = glyph("crown-gold");
export const Shield = glyph("shield");
export const Flame = glyph("flame");
export const Heart = glyph("heart");
export const Zap = glyph("bolt");
export const Crosshair = glyph("target");
export const Castle = glyph("king");
export const Sparkles = glyph("star");
export const Award = glyph("seal");
export const Gauge = glyph("medal");
export const ShieldCheck = glyph("verified");
export const ArrowUpCircle = glyph("upgrade");
export const BarChart3 = glyph("upgrade");
export const TrendingUp = glyph("trend-up");
export const TrendingDown = glyph("trend-down");
export const Smile = glyph("king-laugh");
export const Frown = glyph("king-cry");
export const AlertTriangle = glyph("skull");
export const ShieldAlert = glyph("danger");

// Cards, decks and inventory
export const Layers = glyph("cards");
export const Layers3 = glyph("cards");
export const Coins = glyph("coins");
export const BoostPotion = glyph("boost-potion");
export const Gift = glyph("request");
export const Handshake = glyph("synergy");
export const BrainCircuit = glyph("tactics");
export const BookOpen = glyph("book");
export const Lightbulb = glyph("tips");
export const Info = glyph("info");
export const Bookmark = glyph("saved");
export const BookmarkCheck = glyph("saved");
export const BookmarkPlus = glyph("saved");
export const KeyRound = glyph("chest");
export const Lock = glyph("lock");
export const Unlock = glyph("unlock");
export const ArrowLeftRight = glyph("swap");
export const Repeat2 = glyph("swap");
export const Shuffle = glyph("swap");
export const ArrowUpDown = glyph("sort");
export const Copy = glyph("copy");
export const Trash2 = glyph("discard");
export const Pin = glyph("star");

// People, places and time
export const User = glyph("player");
export const Users = glyph("people");
export const Tag = glyph("people");
export const Globe = glyph("globe");
export const Globe2 = glyph("globe");
export const MapPin = glyph("globe");
export const Calendar = glyph("calendar");
export const Clock = glyph("clock");
export const Timer = glyph("stopwatch");
export const History = glyph("log");
export const ListOrdered = glyph("log");
export const Activity = glyph("replay");
export const Scale = glyph("versus");
export const GitCompareArrows = glyph("versus");

// Controls
export const Search = glyph("search");
export const Bell = glyph("calendar");
export const SlidersHorizontal = glyph("gear");
export const Filter = glyph("gear");
export const ListFilter = glyph("gear");
export const RefreshCw = glyph("refresh");
export const RotateCcw = glyph("refresh");
export const Undo2 = glyph("refresh");
export const Edit3 = glyph("edit");
export const LogOut = glyph("arrow-left");
export const ArrowRight = glyph("arrow-right");
export const ExternalLink = glyph("open");
export const ArrowUpRight = glyph("open");
export const Share2 = glyph("open");
export const Link2 = glyph("open");
export const Sun = glyph("sun");
export const Moon = glyph("moon");
export const SoundOn = glyph("news");
export const SoundOff = glyph("news", { crossed: true });
/** White cross for the red close plate, where the red one would disappear. */
export const CloseX = glyph("plus", { snug: true, rotate: 45 });
export const CheckCircle2 = glyph("check-circle");
export const Check = glyph("check");
export const CheckCheck = glyph("check");
export const X = glyph("cross", { snug: true });
export const Ban = glyph("cross", { snug: true });
export const Plus = glyph("plus", { snug: true });
export const Minus = glyph("minus", { snug: true });
export const ChevronRight = glyph("chevron", { snug: true });
export const ChevronDown = glyph("chevron", { snug: true, rotate: 90 });
export const ChevronLeft = glyph("chevron", { snug: true, rotate: 180 });
export const ChevronUp = glyph("chevron", { snug: true, rotate: -90 });
