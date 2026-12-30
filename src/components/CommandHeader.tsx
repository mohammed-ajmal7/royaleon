"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { BUILDER_ICONS } from "./builderIcons";
import {
  ArrowUpCircle,
  Award,
  Bell,
  BookOpen,
  Bookmark,
  BoostPotion,
  CheckCheck,
  ChevronDown,
  Coins,
  Crown,
  Edit3,
  Heart,
  KeyRound,
  LogOut,
  Moon,
  RefreshCw,
  Scale,
  Search,
  SlidersHorizontal,
  SoundOff,
  SoundOn,
  Sun,
  Swords,
  Trophy,
  Users,
  X,
  Zap,
} from "./GameGlyphs";
import type { Card, Snapshot } from "../lib/model";
import {
  normalizeTagValue,
  type SavedVaultTag,
} from "../lib/playerTagVault";
import {
  buildAppNotifications,
  readDismissedNotificationIds,
  writeDismissedNotificationIds,
  type AppNotificationItem,
} from "../lib/appNotifications";
import type { SavedCardBoostMap } from "../lib/cardBoost";
import { readVeil } from "../lib/arenaMoves";
import { ARENA_TABS, GAME_TABS, type NavTab, type Tab } from "../lib/sections";
import { playArenaSound } from "../lib/arenaSound";
import { openDeckBuilder, type DeckBuilderId } from "../lib/deckBuilderNav";
import { usePlayerFavourites } from "../lib/playerFavourites";
import { turnPhonePage } from "./PhoneKit";
import { ownsHorizontalGesture, swipeStep } from "../lib/swipeTabs";
import { BusyIcon, ElixirSpinner } from "./ArenaLoader";
import { CharacterArt, FavouritePortrait, useSignature } from "./CharacterArt";
import { GameBattleIcon, GameCardsIcon, GameDeckIcon, GameExpStarIcon, GameTrophyIcon, NavGameBadge } from "./GameIcons";
import { useThemeControl } from "./ThemeProvider";
import { Button, CardImage } from "./ui";

export type { NavTab };
export type AnyTab = Tab;

type Props = {
  brandLabel?: string;
  brandMark?: string;
  navItems: readonly NavTab[];
  tab: AnyTab;
  onSelectTab: (tab: AnyTab, opts?: { cardsMode?: "catalog" | "upgrades"; deckBuilder?: string }) => void;
  player: Snapshot | null;
  collection: Card[];
  savedBoosts: SavedCardBoostMap;
  battles: Snapshot["battles"];
  apiReady: boolean | null;
  loading: boolean;
  error: string;
  nowMs: number;
  tagInput: string;
  onTagInputChange: (next: string) => void;
  /** The visitor's own account. It stays in the header while someone else's section is open. */
  own?: SavedVaultTag | null;
  onLoadTag: (tag: string, fresh?: boolean) => void;
  /** Changes whose account this is. */
  onOwnTag?: (tag: string) => void;
  /** Ends the visit under way and opens a page of the visitor's own. */
  onReturn?: (tab?: NavTab) => void;
  onRefresh: () => void;
  onLogout: () => void;
  onSelectCard: (card: Card) => void;
  vaultTags?: SavedVaultTag[];
  onOpenVault?: () => void;
  onRemoveVaultTag?: (tag: string) => void;
};

/** Saved players listed in the account menu; the vault window holds the rest. */
const MENU_ACCOUNTS = 5;

/** One-line purpose for each section, shown under its name in the desktop side rail. */
const NAV_HINT: Record<NavTab, string> = {
  Home: "Cards, events, top players",
  Profile: "Headquarters & season",
  Cards: "Collection & upgrades",
  Decks: "Laboratory & builders",
  Battles: "Intelligence & log",
  Clan: "Roster & river race",
  Meta: "Rankings & rivals",
};

type AppFunctionItem = {
  label: string;
  subtitle: string;
  keywords: string;
  tab: AnyTab;
  cardsMode?: "catalog" | "upgrades";
  deckBuilder?: DeckBuilderId;
  action?: "vault";
  Icon: typeof Search;
};

const QUICK_TOOLS: AppFunctionItem[] = [
  { label: "Home", Icon: Crown, subtitle: "Every card, live events, top players and clans", keywords: "home start game all cards events clans", tab: "Home" },
  { label: "Global Deck Finder", Icon: BUILDER_ICONS.global, subtitle: "Top 100–300 Ranked decks adapted to your levels", keywords: "global meta top ranked finder search swap", tab: "Decks", deckBuilder: "global" },
  { label: "Most Syncing Decks", Icon: BUILDER_ICONS.syncing, subtitle: "Up to 50 decks of cards that belong together, best win chance first", keywords: "sync synergy combo teamwork partners pairs", tab: "Decks", deckBuilder: "syncing" },
  { label: "Collection Builder", Icon: BUILDER_ICONS.collection, subtitle: "10 role-balanced teams + top 5 swaps per card", keywords: "collection builder swap replace 6 factor", tab: "Decks", deckBuilder: "collection" },
  { label: "Favourite Card Builder", Icon: BUILDER_ICONS.favourite, subtitle: "Build a custom 8-card synergy deck around 1 card", keywords: "favourite anchor card custom", tab: "Decks", deckBuilder: "favourite" },
  { label: "Excellent Cycle Deck", Icon: BUILDER_ICONS.excellent, subtitle: "Fast 3.0–3.4 elixir decks with an answer to everything", keywords: "excellent fast cycle elixir minitank", tab: "Decks", deckBuilder: "excellent" },
  { label: "Upgrade Priority", Icon: ArrowUpCircle, subtitle: "Rank card copies, Evo shards & Hero coins to upgrade next", keywords: "upgrade level copies evolution shards hero coins", tab: "Cards", cardsMode: "upgrades" },
  { label: "CR Resources Vault", Icon: Coins, subtitle: "Simulate gold, wild cards, gems, shards & hero coins", keywords: "resources coins gems wild cards potions star points", tab: "Cards", cardsMode: "upgrades" },
  { label: "Card Catalog & Filters", Icon: SlidersHorizontal, subtitle: "Inspect cards, Evos, Heroes, DPS & hit speed stats", keywords: "cards catalog evolutions heroes filters sort dps", tab: "Cards", cardsMode: "catalog" },
  { label: "Card Level Boosts", Icon: BoostPotion, subtitle: "Manage timed boosted cards & countdown days", keywords: "boost boosted temporary level countdown", tab: "Cards", cardsMode: "catalog" },
  { label: "Battle Intelligence", Icon: Swords, subtitle: "Decks played by mode, win/loss streaks & threats", keywords: "battle log streaks mode ladder 2v2", tab: "Battles" },
  { label: "Saved Deck Comparison", Icon: Bookmark, subtitle: "Compare saved battle decks, risks & win tips", keywords: "saved deck compare weaknesses", tab: "Battles" },
  { label: "Clan & River Race", Icon: Users, subtitle: "Roster, war fame, donations & clan leaderboard", keywords: "clan war river race members roster", tab: "Clan" },
  { label: "Meta Leaderboards", Icon: Award, subtitle: "Tracked threat rates, global pro decks & stats", keywords: "meta leaderboards ranked trophy road usage", tab: "Meta" },
  { label: "Player Comparison", Icon: Scale, subtitle: "Compare stats and cards against another player", keywords: "compare player rival stats", tab: "Meta" },
  { label: "Player Tag Vault", Icon: KeyRound, subtitle: "Visit, pin and add up to 50 saved players", keywords: "tag vault switch account save player pin", tab: "Profile", action: "vault" },
  { label: "Profile & Season Progress", Icon: Trophy, subtitle: "Trophy progression, current deck & arena standing", keywords: "profile overview trophies chest progress", tab: "Profile" },
  { label: "API Explorer", Icon: BookOpen, subtitle: "Inspect live Clash Royale API endpoints", keywords: "api explorer endpoints raw json", tab: "Explore" },
];

/**
 * Floating RoyaleTools-style Pill Command Bar:
 * - Icon-led main navigation tabs
 * - `/` / `⌘K` unified Command Search (#TAG, cards, and tools)
 * - Real-time Notification Center (boost expirations, upgrades, battle streaks)
 * - Sound, effects, sword pointer and theme switches + Account Switcher / Edit / Refresh / Logout
 */
export function CommandHeader({
  brandLabel = "Royaleon",
  brandMark = "/brand/royaleon-mark.svg",
  navItems,
  tab,
  onSelectTab,
  player,
  collection,
  savedBoosts,
  battles,
  apiReady,
  loading,
  error,
  nowMs,
  tagInput,
  onTagInputChange,
  own,
  onLoadTag,
  onOwnTag = onLoadTag,
  onReturn,
  onRefresh,
  onLogout,
  onSelectCard,
  vaultTags = [],
  onOpenVault,
  onRemoveVaultTag,
}: Props) {
  const { theme, toggleTheme, customCursor, toggleCustomCursor, sound, toggleSound, effects, toggleEffects } =
    useThemeControl();

  const { signature } = useSignature();
  const favourite = signature?.favourite?.card ?? null;

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [editingTag, setEditingTag] = useState(false);
  const [draftTag, setDraftTag] = useState("");
  const [readIds, setReadIds] = useState<Set<string>>(() => readDismissedNotificationIds(player?.tag));

  const me = own === undefined || own?.tag === player?.tag ? player : own;
  const visiting = !!player && !!me && player.tag !== me.tag;
  const saved = vaultTags.filter((entry) => entry.tag !== me?.tag);
  const recent = saved.slice(0, MENU_ACCOUNTS);
  const savedFavourites = usePlayerFavourites([...(me && me !== player ? [me.tag] : []), ...(accountOpen ? recent.map((entry) => entry.tag) : [])]);
  const myFavourite = me === player ? favourite : (me && savedFavourites.get(me.tag)) || null;

  const notifRef = useRef<HTMLDivElement | null>(null);
  const accountRef = useRef<HTMLDivElement | null>(null);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const paletteInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setReadIds(readDismissedNotificationIds(me?.tag));
    if (me?.tag) {
      setDraftTag(me.tag.replace(/^#/, ""));
    } else {
      setDraftTag(tagInput ? tagInput.replace(/^#/, "") : "");
    }
  }, [player?.tag, me?.tag, tagInput]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(true);
        setNotifOpen(false);
        setAccountOpen(false);
        window.setTimeout(() => {
          paletteInputRef.current?.focus();
          paletteInputRef.current?.select();
        }, 0);
      } else if (e.key === "/" && !inInput) {
        e.preventDefault();
        setPaletteOpen(true);
        setNotifOpen(false);
        setAccountOpen(false);
        window.setTimeout(() => paletteInputRef.current?.focus(), 0);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
        setNotifOpen(false);
        setAccountOpen(false);
        paletteInputRef.current?.blur();
      }
    }
    function onPointerDown(e: PointerEvent) {
      if (!(e.target instanceof Node)) return;
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) setPaletteOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
      if (accountRef.current && !accountRef.current.contains(e.target)) setAccountOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  const latest = useMemo(
    () =>
      buildAppNotifications({
        player,
        collection,
        savedBoosts,
        battles,
        apiReady,
        error,
        nowMs,
        readIds,
      }),
    [player, collection, savedBoosts, battles, apiReady, error, nowMs, readIds],
  );
  // The bell is about the visitor's own account, so it keeps its last news while someone else is open.
  const myNews = useRef<AppNotificationItem[]>([]);
  if (!visiting) myNews.current = latest;
  const notifications = visiting ? myNews.current.map((item) => ({ ...item, read: readIds.has(item.id) })) : latest;
  const unreadCount = notifications.filter((n) => !n.read).length;

  function markAllRead() {
    const next = new Set(readIds);
    for (const n of notifications) next.add(n.id);
    setReadIds(next);
    writeDismissedNotificationIds(me?.tag, next);
  }

  function handleNotificationClick(item: AppNotificationItem) {
    const next = new Set(readIds);
    next.add(item.id);
    setReadIds(next);
    writeDismissedNotificationIds(me?.tag, next);
    setNotifOpen(false);
    if (visiting) {
      onReturn?.(item.targetTab as NavTab);
      return;
    }
    if (item.cardId) {
      const targetCard = collection.find((c) => c.id === item.cardId);
      if (targetCard) onSelectCard(targetCard);
    }
    onSelectTab(item.targetTab, { cardsMode: item.cardsMode });
  }

  const trimmedPalette = paletteQuery.trim();
  const normalizedPaletteTag = useMemo(() => {
    const clean = trimmedPalette.toUpperCase().replace(/^#/, "");
    return /^[0289PYLQGRJCUV]{3,15}$/.test(clean) ? "#" + clean : null;
  }, [trimmedPalette]);

  const paletteCards = useMemo(() => {
    const q = trimmedPalette.toLowerCase();
    const pool = collection.length ? collection : player?.catalog ?? [];
    if (!q) {
      // Before typing, offer the cards this player actually uses.
      const regulars = signature?.mostUsed.slice(0, 6).map((entry) => entry.card) ?? [];
      return regulars.length ? regulars : pool.filter((c) => !c.tower).slice(0, 6);
    }
    return pool.filter((c) => !c.tower && c.name.toLowerCase().includes(q)).slice(0, 8);
  }, [trimmedPalette, collection, player?.catalog, signature]);

  const palettePlayers = useMemo(() => {
    const q = trimmedPalette.toLowerCase();
    if (!q) return [];
    return vaultTags.filter((entry) => entry.tag !== normalizedPaletteTag && [entry.name, entry.label, entry.tag].some((value) => value?.toLowerCase().includes(q))).slice(0, 4);
  }, [trimmedPalette, vaultTags, normalizedPaletteTag]);

  function visitFromPalette(tag: string) {
    onTagInputChange(tag.replace(/^#/, ""));
    onLoadTag(tag, true);
    setPaletteOpen(false);
    setPaletteQuery("");
  }

  const paletteTools = useMemo(() => {
    const q = trimmedPalette.toLowerCase();
    if (!q) return QUICK_TOOLS;
    return QUICK_TOOLS.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.subtitle.toLowerCase().includes(q) ||
        t.keywords.toLowerCase().includes(q),
    );
  }, [trimmedPalette]);

  const paletteFavourites = usePlayerFavourites(palettePlayers.map((entry) => entry.tag));

  function openFunctionTool(tool: AppFunctionItem) {
    if (tool.action === "vault" && onOpenVault) {
      onOpenVault();
    } else {
      onSelectTab(tool.tab, { cardsMode: tool.cardsMode, deckBuilder: tool.deckBuilder });
      if (tool.deckBuilder) openDeckBuilder(tool.deckBuilder);
    }
    setPaletteOpen(false);
    setPaletteQuery("");
  }

  // A finished load answers like the game does: a crown fanfare, or the locked-chest thud.
  const wasLoading = useRef(false);
  useEffect(() => {
    if (wasLoading.current && !loading) {
      if (error) playArenaSound("denied");
      else if (player) playArenaSound("crown", 0.8);
    }
    wasLoading.current = loading;
  }, [loading, error, player]);

  // Touch layouts change section with a sideways swipe, like the game's main menu.
  const swipeState = useRef({ navItems, tab, onSelectTab });
  swipeState.current = { navItems, tab, onSelectTab };
  useEffect(() => {
    let start: { x: number; y: number; at: number; on: Element } | null = null;
    let settle = 0;
    function onStart(event: TouchEvent) {
      start = null;
      const target = event.target;
      if (event.touches.length !== 1 || window.innerWidth >= 1180 || !(target instanceof Element)) return;
      // While the page turns, touches on it land on the shell behind.
      const onPage = target.closest(".ri-main") || (document.documentElement.dataset.turn && target.matches("html, body, .ri-shell"));
      if (!onPage || document.querySelector("dialog[open]") || ownsHorizontalGesture(target)) return;
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY, at: event.timeStamp, on: target };
    }
    function onEnd(event: TouchEvent) {
      const from = start;
      const touch = event.changedTouches[0];
      start = null;
      if (!from || !touch || event.touches.length) return;
      const step = swipeStep({
        startX: from.x,
        startY: from.y,
        endX: touch.clientX,
        endY: touch.clientY,
        elapsedMs: event.timeStamp - from.at,
        viewportWidth: window.innerWidth,
      });
      // A section split into pages turns those first; its last page leads on to the next section.
      if (step && turnPhonePage(from.on, step)) return;
      const state = swipeState.current;
      // While the page is turning, count from where it is heading, not from the tab still on screen.
      const { shown, section } = readVeil();
      const index = state.navItems.findIndex((name) => (shown ? name.toLowerCase() === section : name === state.tab));
      const next = step && index >= 0 ? state.navItems[index + step] : undefined;
      if (!next) return;
      document.documentElement.dataset.swipe = step > 0 ? "next" : "previous";
      window.clearTimeout(settle);
      settle = window.setTimeout(() => delete document.documentElement.dataset.swipe, 340);
      state.onSelectTab(next);
    }
    const cancel = () => { start = null; };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", cancel, { passive: true });
    return () => {
      window.clearTimeout(settle);
      delete document.documentElement.dataset.swipe;
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", cancel);
    };
  }, []);

  const switches = [
    {
      label: "Night arena",
      hint: "Off switches to the Day arena",
      on: theme === "dark",
      toggle: toggleTheme,
      icon: theme === "light" ? <Sun size={26} /> : <Moon size={26} />,
    },
    {
      label: "Sound & haptics",
      hint: "A cue for every tap",
      on: sound,
      toggle: toggleSound,
      icon: sound ? <SoundOn size={28} /> : <SoundOff size={28} />,
    },
    { label: "Battle effects", hint: "Slashes, sparks and trails", on: effects, toggle: toggleEffects, icon: <Zap size={26} /> },
    {
      label: "Sword pointer",
      hint: "For mouse and trackpad",
      on: customCursor,
      toggle: toggleCustomCursor,
      icon: <img src="/brand/royaleon-cursor-2x.png" width={28} height={28} alt="" />,
      pointerOnly: true,
    },
  ];

  return (
    <header className="ri-header ri-cmd-header">
      <div className="ri-topbar ri-cmd-bar">
        <button
          type="button"
          className="ri-brand ri-cmd-brand"
          onClick={() => onSelectTab("Home")}
          aria-label="Royaleon home"
        >
          <span className="ri-logo">
            <img src={brandMark} width={34} height={34} alt="" />
          </span>
          <span>{brandLabel}</span>
        </button>

        <nav className="ri-nav ri-cmd-nav" aria-label="Main navigation">
          {navItems.map((name) => (<Fragment key={name}>
            {name === GAME_TABS[0] && <p className="ri-nav-group">The game</p>}
            {name === ARENA_TABS[0] && <p className="ri-nav-group">{player ? `${player.name}’s arena` : "My arena"}</p>}
            <button
              type="button"
              onClick={() => onSelectTab(name)}
              className={tab === name ? "is-active" : ""}
              aria-current={tab === name ? "page" : undefined}
            >
              <NavGameBadge tab={name} size={26} />
              <span>{name}</span>
              <small aria-hidden="true">{NAV_HINT[name]}</small>
            </button>
          </Fragment>))}
        </nav>

        <div className="ri-cmd-right">
          {/* Always-Ready Inline Top Function / Card / #TAG Search Bar */}
          <div className="ri-cmd-search-wrap" ref={searchWrapRef}>
            <form
              className={"ri-cmd-search-box" + (paletteOpen ? " is-open" : "")}
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                if (normalizedPaletteTag || palettePlayers[0]) {
                  visitFromPalette(normalizedPaletteTag ?? palettePlayers[0].tag);
                } else if (paletteTools[0]) {
                  openFunctionTool(paletteTools[0]);
                } else if (paletteCards[0]) {
                  onSelectCard(paletteCards[0]);
                  onSelectTab("Cards");
                  setPaletteOpen(false);
                  setPaletteQuery("");
                }
              }}
            >
              <Search size={16} aria-hidden="true" className="ri-cmd-search-icon" />
              <input
                ref={paletteInputRef}
                type="text"
                aria-label="Search functions, cards, or #TAG"
                placeholder="Search or #TAG"
                value={paletteQuery}
                onFocus={() => {
                  setPaletteOpen(true);
                  setNotifOpen(false);
                  setAccountOpen(false);
                }}
                onChange={(e) => {
                  setPaletteQuery(e.target.value);
                  setPaletteOpen(true);
                }}
              />
              {paletteQuery ? (
                <button
                  type="button"
                  className="ri-cmd-search-clear"
                  aria-label="Clear search"
                  onClick={() => {
                    setPaletteQuery("");
                    paletteInputRef.current?.focus();
                  }}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              ) : (
                <kbd className="ri-cmd-kbd" aria-hidden="true">⌘K</kbd>
              )}
            </form>

            {paletteOpen && (
              <div
                className="ri-cmd-popover ri-cmd-search-dropdown"
                role="dialog"
                aria-label="Search results"
              >
                <div className="ri-cmd-palette-results">
                  {normalizedPaletteTag && (
                    <button
                      type="button"
                      className="ri-cmd-palette-hit is-primary"
                      onClick={() => visitFromPalette(normalizedPaletteTag)}
                    >
                      <Crown size={26} />
                      <div>
                        <strong>{me && me.tag !== normalizedPaletteTag ? "Visit" : "Load Player"} {normalizedPaletteTag}</strong>
                        <small>Fetch live deck, trophies, battles &amp; upgrades</small>
                      </div>
                    </button>
                  )}

                  {palettePlayers.length > 0 && (
                    <div className="ri-cmd-palette-group">
                      <small>Players in your vault</small>
                      <div className="ri-cmd-palette-tool-list">
                        {palettePlayers.map((entry) => (
                          <button key={entry.tag} type="button" className="ri-cmd-palette-hit" onClick={() => visitFromPalette(entry.tag)}>
                            <FavouritePortrait favourite={paletteFavourites.get(entry.tag)} size={34} />
                            <div>
                              <strong>{entry.label || entry.name || entry.tag}</strong>
                              <small>{entry.tag === me?.tag ? "My account" : entry.tag}{entry.trophies != null ? ` · ${entry.trophies.toLocaleString("en-US")} trophies` : ""}</small>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {paletteTools.length > 0 && (
                    <div className="ri-cmd-palette-group">
                      <small>All App Functions &amp; Tools ({paletteTools.length})</small>
                      <div className="ri-cmd-palette-tool-list">
                        {paletteTools.slice(0, 8).map((tool) => (
                          <button
                            key={tool.label}
                            type="button"
                            className="ri-cmd-palette-hit"
                            onClick={() => openFunctionTool(tool)}
                          >
                            <tool.Icon size={28} />
                            <div>
                              <strong>{tool.label}</strong>
                              <small>{tool.subtitle}</small>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {paletteCards.length > 0 && (
                    <div className="ri-cmd-palette-group">
                      <small>{trimmedPalette ? "Matching Cards" : signature?.mostUsed.length ? "Your Most Used Cards" : "Cards"}</small>
                      <div className="ri-cmd-palette-card-row">
                        {paletteCards.map((card) => (
                          <button
                            key={card.id}
                            type="button"
                            className="ri-cmd-card-chip"
                            onClick={() => {
                              onSelectCard(card);
                              onSelectTab("Cards");
                              setPaletteOpen(false);
                              setPaletteQuery("");
                            }}
                          >
                            {card.image && <CardImage src={card.image} alt="" />}
                            <span>{card.name}</span>
                            {card.level != null && <small>Lv {card.level}</small>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!normalizedPaletteTag && !palettePlayers.length && paletteTools.length === 0 && paletteCards.length === 0 && (
                    <p className="ri-muted ri-tiny">No matching functions, cards, or player tags found.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Notification Center Bell */}
          <div className="ri-cmd-popover-wrap" ref={notifRef}>
            <button
              type="button"
              className={"ri-cmd-bell-btn" + (notifOpen ? " is-open" : "")}
              aria-label={`Notifications (${unreadCount} unread)`}
              aria-expanded={notifOpen}
              onClick={() => {
                setNotifOpen((v) => !v);
                setAccountOpen(false);
              }}
            >
              <Bell size={27} />
              {unreadCount > 0 && (
                <span className="ri-notif-dot-badge" aria-hidden="true" />
              )}
            </button>

            {notifOpen && (
              <div className="ri-cmd-popover ri-notif-drawer" role="dialog" aria-label="Notifications">
                <header className="ri-cmd-pop-head">
                  <div>
                    <strong>Notifications</strong>
                    <small>{unreadCount} unread</small>
                  </div>
                  {unreadCount > 0 && (
                    <Button variant="text" className="ri-tiny" onClick={markAllRead}>
                      <CheckCheck size={13} aria-hidden="true" /> Mark all read
                    </Button>
                  )}
                </header>
                <div className="ri-notif-list">
                  {!notifications.length && <p className="ri-muted">Your own alerts show here once your account has loaded.</p>}
                  {notifications.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={
                        "ri-notif-item tone-" +
                        item.tone +
                        (item.read ? " is-read" : " is-unread")
                      }
                      onClick={() => handleNotificationClick(item)}
                    >
                      {item.art
                        ? <CharacterArt className="ri-alert-art" name={item.art.name} image={item.art.image} />
                        : <span className="ri-notif-dot" aria-hidden="true" />}
                      <div className="ri-notif-body">
                        <strong>{item.title}</strong>
                        <p>{item.detail}</p>
                        <span>{item.actionLabel} →</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Account Switcher / Save Tag / Edit / Refresh / Logout Dropdown */}
          <div className="ri-cmd-popover-wrap" ref={accountRef}>
            <button
              type="button"
              className={"ri-cmd-account-trigger" + (accountOpen ? " is-open" : "")}
              aria-expanded={accountOpen}
              aria-label="Account and Player Tag menu"
              onClick={() => {
                setAccountOpen((v) => !v);
                setNotifOpen(false);
                setEditingTag(!me);
              }}
            >
              <FavouritePortrait className="ri-cmd-avatar" favourite={myFavourite} size={36} />
              <span className="ri-cmd-account-text">
                <strong>{me ? me.name ?? me.tag : "Load Player"}</strong>
                <small>
                  {me
                    ? `${me.tag} · Lv ${me.kingLevel ?? "?"}`
                    : "Tap to enter #TAG"}
                </small>
              </span>
              <ChevronDown size={15} className="ri-cmd-chevron" aria-hidden="true" />
            </button>

            {accountOpen && (
              <div className="ri-cmd-popover ri-account-menu" role="dialog" aria-label="Account actions">
                <div className="ri-account-menu-head">
                  <FavouritePortrait className="ri-cmd-avatar is-lg" favourite={myFavourite} size={72} />
                  <div>
                    <strong>{me ? me.name ?? me.tag : "Guest Session"}</strong>
                    <small>{me ? me.tag : "Save your Player Tag to unlock live data"}</small>
                    {me && (
                      <span className="ri-account-chips">
                        <span><GameTrophyIcon size={18} /> {me.trophies?.toLocaleString("en-US") ?? "—"}</span>
                        <span><GameExpStarIcon size={18} /> Level {me.kingLevel ?? "?"}</span>
                        {myFavourite && <span><Heart size={16} /> {myFavourite.name}</span>}
                      </span>
                    )}
                  </div>
                </div>

                {visiting && onReturn && (
                  <Button className="ri-account-return" onClick={() => { onReturn(); setAccountOpen(false); }}>
                    <GameTrophyIcon size={24} /> <span>Leave {player.name} and open my arena</span>
                  </Button>
                )}

                {/* Inline Edit / Load Tag Form */}
                {(editingTag || !me) && (
                  <form
                    className="ri-account-tag-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!draftTag.trim()) return;
                      onTagInputChange(draftTag);
                      onOwnTag(draftTag);
                      setEditingTag(false);
                      setAccountOpen(false);
                    }}
                  >
                    <label className="ri-account-tag-field">
                      <span aria-hidden="true">#</span>
                      <input
                        type="text"
                        aria-label="Enter Clash Royale Player Tag"
                        placeholder="Player tag (e.g. VUYRP9GQL)"
                        value={draftTag}
                        onChange={(e) => setDraftTag(e.target.value)}
                      />
                    </label>
                    <Button type="submit" className="ri-account-load-btn" disabled={loading}>
                      {loading ? <><ElixirSpinner size={18} /> Syncing…</> : "Load"}
                    </Button>
                  </form>
                )}

                <div className="ri-account-tiles">
                  {me && !editingTag && (
                    <button type="button" onClick={() => setEditingTag(true)}>
                      <Edit3 size={34} /> <span>Change my tag</span>
                    </button>
                  )}
                  {player && (
                    <button
                      type="button"
                      disabled={loading}
                      data-sfx="coins"
                      onClick={() => {
                        onRefresh();
                        setAccountOpen(false);
                      }}
                    >
                      <BusyIcon busy={loading} size={34}><RefreshCw size={34} /></BusyIcon>
                      <span>{loading ? "Syncing live data…" : "Sync live data"}</span>
                    </button>
                  )}
                  {onOpenVault && (
                    <button
                      type="button"
                      onClick={() => {
                        setAccountOpen(false);
                        onOpenVault();
                      }}
                    >
                      <KeyRound size={34} /> <span>Player Tag Vault ({vaultTags.length})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTab("Decks");
                      setAccountOpen(false);
                    }}
                  >
                    <GameDeckIcon size={34} /> <span>Deck Finder &amp; Saved</span>
                  </button>
                  {!player && (
                    <>
                      <button type="button" onClick={() => { onSelectTab("Cards"); setAccountOpen(false); }}>
                        <GameCardsIcon size={34} /> <span>Card Collection</span>
                      </button>
                      <button type="button" onClick={() => { onSelectTab("Battles"); setAccountOpen(false); }}>
                        <GameBattleIcon size={34} /> <span>Battle Log</span>
                      </button>
                    </>
                  )}
                </div>

                <div className="ri-account-switches">
                  {switches.map((item) => (
                    <button
                      key={item.hint}
                      type="button"
                      role="switch"
                      aria-checked={item.on}
                      className={"ri-account-switch" + (item.pointerOnly ? " is-pointer-only" : "")}
                      onClick={item.toggle}
                    >
                      <span className="ri-account-switch-art" aria-hidden="true">{item.icon}</span>
                      <span className="ri-account-switch-copy">
                        <strong>{item.label}</strong>
                        <small>{item.hint}</small>
                      </span>
                      <i className="ri-game-switch" aria-hidden="true" />
                    </button>
                  ))}
                </div>

                {/* Stored Player Tag Vault Switcher */}
                {saved.length > 0 && (
                  <div className="ri-account-recent">
                    <small className="ri-account-recent-title">
                      <Users size={18} /> Visit a saved player
                    </small>
                    <div className="ri-account-recent-list">
                      {recent.map((entry) => {
                        const isActive =
                          player?.tag && normalizeTagValue(player.tag) === entry.tag;
                        return (
                          <div
                            key={entry.tag}
                            className={"ri-account-recent-row" + (isActive ? " is-active" : "")}
                          >
                            <FavouritePortrait className="ri-cmd-avatar is-sm" favourite={savedFavourites.get(entry.tag)} size={40} />
                            <button
                              type="button"
                              className="ri-account-switch-btn"
                              onClick={() => {
                                onTagInputChange(entry.tag.replace(/^#/, ""));
                                onLoadTag(entry.tag, true);
                                setAccountOpen(false);
                              }}
                            >
                              <strong>{entry.label || entry.name || entry.tag}</strong>
                              <small>
                                {entry.tag}
                                {entry.kingLevel ? ` · Lv ${entry.kingLevel}` : ""}
                                {entry.trophies ? (
                                  <>
                                    {" · "}
                                    {entry.trophies.toLocaleString("en-US")} <GameTrophyIcon size={12} />
                                  </>
                                ) : null}
                              </small>
                            </button>
                            {onRemoveVaultTag && (
                              <button
                                type="button"
                                className="ri-account-remove-btn"
                                aria-label={`Remove ${entry.tag} from saved accounts`}
                                onClick={() => onRemoveVaultTag(entry.tag)}
                              >
                                <X size={12} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {saved.length > recent.length && onOpenVault && (
                      <Button variant="text" onClick={() => { onOpenVault(); setAccountOpen(false); }}>
                        See all {saved.length} saved players
                      </Button>
                    )}
                  </div>
                )}

                {(me || player) && (
                  <button
                    type="button"
                    className="ri-account-logout-btn"
                    onClick={() => {
                      onLogout();
                      setAccountOpen(false);
                    }}
                  >
                    <LogOut size={22} /> Disconnect player session
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      {loading && player && <span className="ri-sync-strip" role="status" aria-label="Syncing live data"><i /></span>}
    </header>
  );
}
