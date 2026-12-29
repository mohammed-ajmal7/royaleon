"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Bookmark,
  CheckCheck,
  ChevronDown,
  Crown,
  Edit3,
  KeyRound,
  Layers3,
  LogOut,
  Moon,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Swords,
  Tag,
  X,
} from "lucide-react";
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
import { GameGauntletIcon, NavGameBadge } from "./GameIcons";
import { useThemeControl } from "./ThemeProvider";

export type NavTab = "Profile" | "Cards" | "Decks" | "Battles" | "Clan" | "Meta";
export type AnyTab = NavTab | "Explore";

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
  onLoadTag: (tag: string, fresh?: boolean) => void;
  onRefresh: () => void;
  onLogout: () => void;
  onSelectCard: (card: Card) => void;
  vaultTags?: SavedVaultTag[];
  onOpenVault?: () => void;
  onRemoveVaultTag?: (tag: string) => void;
};

type AppFunctionItem = {
  label: string;
  subtitle: string;
  keywords: string;
  tab: AnyTab;
  cardsMode?: "catalog" | "upgrades";
  deckBuilder?: "global" | "favourite" | "collection" | "syncing" | "excellent";
  action?: "vault";
};

const QUICK_TOOLS: AppFunctionItem[] = [
  { label: "Global Deck Finder", subtitle: "Top 100–300 Ranked decks adapted to your levels", keywords: "global meta top ranked finder search swap", tab: "Decks", deckBuilder: "global" },
  { label: "Most Syncing Decks", subtitle: "Top 50 combinational 8-card teams by card synergy", keywords: "sync synergy combo teamwork pagination", tab: "Decks", deckBuilder: "syncing" },
  { label: "Collection Builder", subtitle: "10 role-balanced teams + top 5 swaps per card", keywords: "collection builder swap replace 6 factor", tab: "Decks", deckBuilder: "collection" },
  { label: "Favourite Card Builder", subtitle: "Build a custom 8-card synergy deck around 1 card", keywords: "favourite anchor card custom", tab: "Decks", deckBuilder: "favourite" },
  { label: "Excellent Cycle Deck", subtitle: "Fast 3.0–3.4 elixir & 10–11 card cycle builder", keywords: "excellent fast cycle elixir minitank", tab: "Decks", deckBuilder: "excellent" },
  { label: "Upgrade Priority", subtitle: "Rank card copies, Evo shards & Hero coins to upgrade next", keywords: "upgrade level copies evolution shards hero coins", tab: "Cards", cardsMode: "upgrades" },
  { label: "CR Resources Vault", subtitle: "Simulate gold, wild cards, gems, shards & hero coins", keywords: "resources coins gems wild cards potions star points", tab: "Cards", cardsMode: "upgrades" },
  { label: "Card Catalog & Filters", subtitle: "Inspect cards, Evos, Heroes, DPS & hit speed stats", keywords: "cards catalog evolutions heroes filters sort dps", tab: "Cards", cardsMode: "catalog" },
  { label: "Card Level Boosts", subtitle: "Manage timed boosted cards & countdown days", keywords: "boost boosted temporary level countdown", tab: "Cards", cardsMode: "catalog" },
  { label: "Battle Intelligence", subtitle: "Decks played by mode, win/loss streaks & threats", keywords: "battle log streaks mode ladder 2v2", tab: "Battles" },
  { label: "Saved Deck Comparison", subtitle: "Compare saved battle decks, risks & win tips", keywords: "saved deck compare weaknesses", tab: "Battles" },
  { label: "Clan & River Race", subtitle: "Roster, war fame, donations & clan leaderboard", keywords: "clan war river race members roster", tab: "Clan" },
  { label: "Meta Leaderboards", subtitle: "Tracked threat rates, global pro decks & stats", keywords: "meta leaderboards ranked trophy road usage", tab: "Meta" },
  { label: "Player Comparison", subtitle: "Compare stats and cards against another player", keywords: "compare player rival stats", tab: "Meta" },
  { label: "Player Tag Vault", subtitle: "Manage saved & pinned Clash Royale accounts", keywords: "tag vault switch account save player pin", tab: "Profile", action: "vault" },
  { label: "Profile & Season Progress", subtitle: "Trophy progression, current deck & arena standing", keywords: "profile overview trophies chest progress", tab: "Profile" },
  { label: "API Explorer", subtitle: "Inspect live Clash Royale API endpoints", keywords: "api explorer endpoints raw json", tab: "Explore" },
];

/**
 * Floating RoyaleTools-style Pill Command Bar:
 * - Icon-led main navigation tabs
 * - `/` / `⌘K` unified Command Search (#TAG, cards, and tools)
 * - Real-time Notification Center (boost expirations, upgrades, battle streaks)
 * - Custom Battle Gauntlet Cursor toggle + Theme toggle + Account Switcher / Edit / Refresh / Logout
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
  onLoadTag,
  onRefresh,
  onLogout,
  onSelectCard,
  vaultTags = [],
  onOpenVault,
  onRemoveVaultTag,
}: Props) {
  const { theme, toggleTheme, customCursor, toggleCustomCursor } = useThemeControl();

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [editingTag, setEditingTag] = useState(false);
  const [draftTag, setDraftTag] = useState("");
  const [readIds, setReadIds] = useState<Set<string>>(() => readDismissedNotificationIds(player?.tag));

  const notifRef = useRef<HTMLDivElement | null>(null);
  const accountRef = useRef<HTMLDivElement | null>(null);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const paletteInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setReadIds(readDismissedNotificationIds(player?.tag));
    if (player?.tag) {
      setDraftTag(player.tag.replace(/^#/, ""));
    } else {
      setDraftTag(tagInput ? tagInput.replace(/^#/, "") : "");
    }
  }, [player?.tag, tagInput]);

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

  const notifications = useMemo(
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
  const unreadCount = notifications.filter((n) => !n.read).length;

  function markAllRead() {
    const next = new Set(readIds);
    for (const n of notifications) next.add(n.id);
    setReadIds(next);
    writeDismissedNotificationIds(player?.tag, next);
  }

  function handleNotificationClick(item: AppNotificationItem) {
    const next = new Set(readIds);
    next.add(item.id);
    setReadIds(next);
    writeDismissedNotificationIds(player?.tag, next);
    setNotifOpen(false);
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
    if (!q) return pool.filter((c) => !c.tower).slice(0, 6);
    return pool.filter((c) => !c.tower && c.name.toLowerCase().includes(q)).slice(0, 8);
  }, [trimmedPalette, collection, player?.catalog]);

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

  function openFunctionTool(tool: AppFunctionItem) {
    if (tool.action === "vault" && onOpenVault) {
      onOpenVault();
    } else {
      onSelectTab(tool.tab, { cardsMode: tool.cardsMode, deckBuilder: tool.deckBuilder });
      if (tool.deckBuilder && typeof window !== "undefined") {
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent("royaleon:open-builder", { detail: tool.deckBuilder }));
        }, 0);
      }
    }
    setPaletteOpen(false);
    setPaletteQuery("");
  }

  const initials = player?.name
    ? player.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? "")
        .join("") || "CR"
    : "CR";

  return (
    <header className="ri-header ri-cmd-header">
      <div className="ri-topbar ri-cmd-bar">
        <button
          type="button"
          className="ri-brand ri-cmd-brand"
          onClick={() => onSelectTab("Profile")}
          aria-label="Royaleon home"
        >
          <span className="ri-logo">
            <img src={brandMark} width={34} height={34} alt="" />
          </span>
          <span>{brandLabel}</span>
        </button>

        <nav className="ri-nav ri-cmd-nav" aria-label="Main navigation">
          {navItems.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => onSelectTab(name)}
              className={tab === name ? "is-active" : ""}
              aria-current={tab === name ? "page" : undefined}
            >
              <NavGameBadge tab={name} size={26} />
              <span>{name}</span>
            </button>
          ))}
        </nav>

        <div className="ri-cmd-right">
          {/* Always-Ready Inline Top Function / Card / #TAG Search Bar */}
          <div className="ri-cmd-search-wrap" ref={searchWrapRef}>
            <form
              className={"ri-cmd-search-box" + (paletteOpen ? " is-open" : "")}
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                if (normalizedPaletteTag) {
                  onTagInputChange(normalizedPaletteTag.replace(/^#/, ""));
                  onLoadTag(normalizedPaletteTag, true);
                  setPaletteOpen(false);
                  setPaletteQuery("");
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
                placeholder="Search functions, cards, or #TAG…"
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
                      onClick={() => {
                        onTagInputChange(normalizedPaletteTag.replace(/^#/, ""));
                        onLoadTag(normalizedPaletteTag, true);
                        setPaletteOpen(false);
                        setPaletteQuery("");
                      }}
                    >
                      <Crown size={16} aria-hidden="true" />
                      <div>
                        <strong>Load Player {normalizedPaletteTag}</strong>
                        <small>Fetch live deck, trophies, battles &amp; upgrades</small>
                      </div>
                    </button>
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
                            {tool.tab === "Decks" ? (
                              <Swords size={15} aria-hidden="true" />
                            ) : tool.tab === "Cards" ? (
                              <Sparkles size={15} aria-hidden="true" />
                            ) : tool.action === "vault" ? (
                              <KeyRound size={15} aria-hidden="true" />
                            ) : (
                              <Layers3 size={15} aria-hidden="true" />
                            )}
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
                      <small>Matching Cards</small>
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
                            {card.image && <img src={card.image} alt="" />}
                            <span>{card.name}</span>
                            {card.level != null && <small>Lv {card.level}</small>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!normalizedPaletteTag && paletteTools.length === 0 && paletteCards.length === 0 && (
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
              <Bell size={19} aria-hidden="true" />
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
                    <button type="button" className="ri-text-button ri-tiny" onClick={markAllRead}>
                      <CheckCheck size={13} aria-hidden="true" /> Mark all read
                    </button>
                  )}
                </header>
                <div className="ri-notif-list">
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
                      <span className="ri-notif-dot" aria-hidden="true" />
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
                setEditingTag(!player);
              }}
            >
              <span className="ri-cmd-avatar" aria-hidden="true">
                {initials}
              </span>
              <span className="ri-cmd-account-text">
                <strong>{player ? player.name : "Load Player"}</strong>
                <small>
                  {player
                    ? `${player.tag} · Lv ${player.kingLevel ?? "?"}`
                    : "Tap to enter #TAG"}
                </small>
              </span>
              <ChevronDown size={15} className="ri-cmd-chevron" aria-hidden="true" />
            </button>

            {accountOpen && (
              <div className="ri-cmd-popover ri-account-menu" role="dialog" aria-label="Account actions">
                <div className="ri-account-menu-head">
                  <span className="ri-cmd-avatar is-lg" aria-hidden="true">
                    {initials}
                  </span>
                  <div>
                    <strong>{player ? player.name : "Guest Session"}</strong>
                    <small>
                      {player
                        ? `${player.tag} · ${player.trophies?.toLocaleString("en-US") ?? "—"} trophies`
                        : "Save your Player Tag to unlock live data"}
                    </small>
                  </div>
                </div>

                {/* Inline Edit / Load Tag Form */}
                {(editingTag || !player) && (
                  <form
                    className="ri-account-tag-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!draftTag.trim()) return;
                      onTagInputChange(draftTag);
                      onLoadTag(draftTag, true);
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
                    <button type="submit" className="ri-button ri-account-load-btn" disabled={loading}>
                      {loading ? "Syncing…" : "Load"}
                    </button>
                  </form>
                )}

                <div className="ri-account-menu-actions">
                  {player && !editingTag && (
                    <button type="button" onClick={() => setEditingTag(true)}>
                      <Edit3 size={14} aria-hidden="true" /> Edit Player Tag
                    </button>
                  )}
                  {player && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        onRefresh();
                        setAccountOpen(false);
                      }}
                    >
                      <RefreshCw size={14} className={loading ? "is-spinning" : ""} aria-hidden="true" />
                      {loading ? "Syncing live data…" : "Sync / Refresh live data"}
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
                      <KeyRound size={14} aria-hidden="true" /> Player Tag Vault ({vaultTags.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTab("Decks");
                      setAccountOpen(false);
                    }}
                  >
                    <Bookmark size={14} aria-hidden="true" /> Global Deck Finder &amp; Saved
                  </button>
                  <button type="button" onClick={toggleTheme}>
                    {theme === "light" ? <Moon size={14} aria-hidden="true" /> : <Sun size={14} aria-hidden="true" />}
                    Switch to {theme === "light" ? "Cosmic Dark" : "Clean White"} theme
                  </button>
                  <button type="button" onClick={toggleCustomCursor}>
                    <GameGauntletIcon size={14} />
                    Gauntlet Pointer: {customCursor ? "On" : "Off"}
                  </button>
                </div>

                {/* Stored Player Tag Vault Switcher */}
                {vaultTags.length > 0 && (
                  <div className="ri-account-recent">
                    <small className="ri-account-recent-title">
                      <Tag size={12} aria-hidden="true" /> Switch stored account
                    </small>
                    <div className="ri-account-recent-list">
                      {vaultTags.map((entry) => {
                        const isActive =
                          player?.tag && normalizeTagValue(player.tag) === entry.tag;
                        return (
                          <div
                            key={entry.tag}
                            className={"ri-account-recent-row" + (isActive ? " is-active" : "")}
                          >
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
                                {entry.trophies ? ` · ${entry.trophies.toLocaleString("en-US")}🏆` : ""}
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
                  </div>
                )}

                {player && (
                  <button
                    type="button"
                    className="ri-account-logout-btn"
                    onClick={() => {
                      onLogout();
                      setAccountOpen(false);
                    }}
                  >
                    <LogOut size={14} aria-hidden="true" /> Disconnect player session
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
