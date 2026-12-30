"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { motionAllowed, turnPage } from "./arenaMoves";
import { emptyHistory, readLocalHistory, withSnapshot, writeLocalHistory, type PlayerHistory } from "./localHistory";
import type { Card, Snapshot } from "./model";
import { fetchServerVault, normalizeTagValue, readLocalVaultCache, stripTagFromBrowserUrl, VAULT_LIMIT } from "./playerTagVault";
import { readApiJson } from "./safeFetchJson";
import { roomLabel } from "./leaderboards";
import { keepSpot, openSection, pageLabel, readEntry, sameRoom, tabFromHash, writeTabToUrl, type BoardId, type Place, type Room, type Tab } from "./sections";
import { applySpecialSlotAssignments } from "./specialDeckSlots";
import { useVault } from "./useVault";

/** Everything on screen about one player, including the deck being edited. */
export type Shown = { player: Snapshot; deck: Card[]; battles: Snapshot["battles"]; history: PlayerHistory };

/** Players kept in memory, so going back to one is instant. */
const KEPT = 8;
/** A kept player older than this is refreshed behind the page. */
const FRESH_MS = 15000;

const NO_CARDS: Card[] = [];
const NO_BATTLES: Snapshot["battles"] = [];
const sameDeck = (a: Card[], b: Card[]) => a.length === b.length && a.every((card, index) => card.id === b[index].id);

/**
 * Which page is open, whose arena it shows, and whose app this is.
 * Opening anyone else is a visit: the visitor's own account, their edited deck and the page they
 * left all stay as they were, and every way back returns to them.
 */
export function useArena({ main, onTurn, onArrive }: {
  main: RefObject<HTMLElement | null>;
  /** A page turn starts. What it returns runs when the page on screen is swapped. */
  onTurn: () => () => void;
  /** A newly loaded player is on screen. */
  onArrive: () => void;
}) {
  const store = useVault();
  const { vault, live: vaultNow, setVault, inLine, change, say } = store;
  const [tab, setTab] = useState<Tab>("Home");
  const [shown, setShown] = useState<Shown | null>(null);
  const [own, setOwn] = useState<Shown | null>(null);
  const [cameFrom, setCameFrom] = useState<Place | null>(null);
  /** The page on top of the section, if one is open: a ranking or a clan. */
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [booted, setBooted] = useState(false);
  const [target, setTarget] = useState("");
  const [tagInput, setTagInput] = useState("");

  const loadSeq = useRef(0);
  const shownNow = useRef<Shown | null>(null);
  const kept = useRef(new Map<string, Shown>());
  /** The tab being opened. Runs ahead of `tab` while the veil is up. */
  const heading = useRef<Tab>("Home");
  /** The player being visited, or null at home. Runs ahead of what is on screen while they load. */
  const away = useRef<string | null>(null);
  const from = useRef<Place | null>(null);
  /** The room being opened. Runs ahead of `room` while the veil is up. */
  const inside = useRef<Room | null>(null);

  function put(next: Shown | null) {
    shownNow.current = next;
    setShown(next);
    if (!next) return;
    const { tag } = next.player;
    kept.current.delete(tag);
    kept.current.set(tag, next);
    for (const old of kept.current.keys()) {
      if (kept.current.size <= KEPT) break;
      if (old !== vaultNow.current.activeTag) kept.current.delete(old);
    }
    if (tag === vaultNow.current.activeTag) setOwn(next);
  }
  const setDeck = (cards: Card[]) => {
    if (shownNow.current) put({ ...shownNow.current, deck: applySpecialSlotAssignments(cards) });
  };
  function leaveFrom(place: Place | null) {
    from.current = place;
    setCameFrom(place);
  }

  /* --- Loading a player ------------------------------------------------------ */

  function shownFrom(snap: Snapshot, keepHistory: boolean): Shown {
    const deck = applySpecialSlotAssignments(snap.deck);
    const next: Shown = { player: { ...snap, deck }, deck, battles: snap.battles, history: emptyHistory() };
    try {
      next.history = withSnapshot(readLocalHistory(snap.tag), snap);
      next.battles = next.history.battles;
      if (keepHistory) writeLocalHistory(snap.tag, next.history);
    } catch { /* Private browsing: the page works without a history. */ }
    return next;
  }

  function arrive(snap: Snapshot, visit: boolean, silent: boolean) {
    const before = shownNow.current?.player.tag === snap.tag ? shownNow.current : null;
    // A refresh behind the page must not throw away a deck the player is building.
    const editing = silent && before && !sameDeck(before.deck, before.player.deck);
    const saved = vaultNow.current.tags.find((entry) => entry.tag === snap.tag);
    // Saved players keep their progress history too; a passing visit leaves nothing behind.
    const next = shownFrom(snap, !visit || !!saved);
    if (editing) next.deck = before.deck;
    try {
      if (!visit) localStorage.setItem("ri-last-player-tag", snap.tag.replace(/^#/, ""));
    } catch { /* Storage is optional. */ }
    if (!visit) {
      const { activeTag, tags } = vaultNow.current;
      const entry = { ...saved, tag: snap.tag, name: snap.name, kingLevel: snap.kingLevel, trophies: snap.trophies, savedAt: new Date().toISOString() };
      setVault({ activeTag: snap.tag, tags: [entry, ...tags.filter((item) => item.tag !== snap.tag)].slice(0, VAULT_LIMIT) });
      if (activeTag !== snap.tag) setOwn(null);
    } else if (saved && (saved.name !== snap.name || saved.kingLevel !== snap.kingLevel || saved.trophies !== snap.trophies)) {
      void change({ action: "update", tag: snap.tag, name: snap.name.slice(0, 60), kingLevel: snap.kingLevel, trophies: snap.trophies }).catch(() => {});
    }
    put(next);
    setTagInput(snap.tag.replace(/^#/, ""));
    if (!silent) onArrive();
  }

  const ask = async (tag: string, visit: boolean, fresh: boolean) => readApiJson<Snapshot>(await fetch("/api/player", {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...(tag ? { tag } : {}), refresh: fresh, ...(visit ? { visit } : {}) }),
  }), "Unable to load player.");

  /** A visit can start before the own account has loaded. It loads beside the visit, for comparing and for a quick way home. */
  async function loadOwnAside() {
    const mine = vaultNow.current.activeTag;
    if (!mine || kept.current.has(mine)) return;
    try {
      const snap = await ask(mine, true, true);
      if (snap.mode !== "live" || !isMine(snap.tag) || kept.current.has(snap.tag)) return;
      const next = shownFrom(snap, true);
      kept.current.set(snap.tag, next);
      setOwn(next);
    } catch { /* Going home loads it again, and says so if that fails. */ }
  }

  /** Takes over the vault as the server has it. */
  async function readVault() {
    const server = await fetchServerVault();
    if (server.activeTag !== vaultNow.current.activeTag) setOwn(kept.current.get(server.activeTag ?? "") ?? null);
    setVault(server);
  }

  /** Resolves to what went wrong, or null. `visit` looks at someone without making them this visitor's own account. */
  async function load(raw: string, { visit = false, silent = false, fresh = true } = {}): Promise<string | null> {
    // A quiet refresh never outranks a load the player asked for.
    const seq = silent ? loadSeq.current : ++loadSeq.current;
    if (!silent) { setTarget(raw); setLoading(true); setError(""); }
    try {
      const tag = raw.trim();
      const snap = await (visit ? ask(tag, visit, fresh) : inLine(() => ask(tag, visit, fresh)));
      if (seq !== loadSeq.current || (silent && shownNow.current?.player.tag !== snap.tag)) {
        // The server already made this player the own account, so ask it where things stand.
        if (!visit) void inLine(readVault).catch(() => {});
        return null;
      }
      if (snap.mode !== "live") throw new Error("The official player profile is unavailable.");
      arrive(snap, visit, silent);
      return null;
    } catch (reason) {
      return seq === loadSeq.current && !silent ? (reason as Error).message : null;
    } finally {
      if (!silent && seq === loadSeq.current) setLoading(false);
    }
  }
  const loadOrTell = (tag: string, visit = false, fresh = true) => load(tag, { visit, fresh }).then((problem) => { if (problem) setError(problem); return problem; });
  const isMine = (tag: string) => tag === vaultNow.current.activeTag;

  /* --- Moving between pages and players -------------------------------------- */

  /** Pages fill in after they open, which moves the old spot, so hold it until the page settles or the player scrolls. */
  function scrollBack(y: number) {
    const page = main.current;
    page?.scrollTo({ top: 0 });
    if (!page || !y) return;
    const until = performance.now() + 3000;
    let given = false;
    let height = 0;
    let steady = 0;
    const giveUp = () => { given = true; };
    for (const act of ["wheel", "touchstart", "pointerdown", "keydown"]) window.addEventListener(act, giveUp, { once: true, passive: true });
    const hold = () => {
      if (given || performance.now() > until) return;
      page.scrollTo({ top: y });
      steady = page.scrollHeight === height && page.scrollTop >= y - 2 ? steady + 1 : 0;
      height = page.scrollHeight;
      if (steady < 8) window.setTimeout(hold, 80);
    };
    hold();
  }

  function showTab(next: Tab, y = 0, into: Room | null = null) {
    const before = heading.current;
    const was = inside.current;
    heading.current = next;
    inside.current = into;
    const turned = onTurn();
    const update = () => { setTab(next); setRoom(into); turned(); scrollBack(y); };
    if (before !== next) openSection(before, next, update);
    else if (sameRoom(was, into)) turned();
    else turnPage({ section: !into ? next.toLowerCase() : "board" in into ? "meta" : "clan", label: into ? roomLabel(into) : pageLabel(next), direction: was && sameRoom(was.up?.room ?? null, into) ? -1 : 1 }, update);
  }
  function chooseTab(next: Tab) {
    if (next === heading.current && !inside.current) { main.current?.scrollTo({ top: 0, behavior: motionAllowed() ? "smooth" : "auto" }); return; }
    writeTabToUrl(next, away.current);
    showTab(next);
  }

  const spotNow = (): Place => ({ tab: heading.current, y: main.current?.scrollTop ?? 0, room: inside.current && { ...inside.current, behind: false } });
  /** Opens a whole ranking or a clan on top of this page. The section and whoever is open in it stay. */
  function openRoom(next: { board: BoardId } | { clan: string; name: string }) {
    if (sameRoom(inside.current, next)) { main.current?.scrollTo({ top: 0, behavior: motionAllowed() ? "smooth" : "auto" }); return; }
    const up = spotNow();
    const into: Room = { ...next, up, behind: true };
    keepSpot(up.y);
    writeTabToUrl(heading.current, away.current, false, into);
    showTab(heading.current, 0, into);
  }
  /** Shows another ranking in the room that is already open. */
  function switchBoard(board: BoardId) {
    const into: Room = { board, up: inside.current?.up, behind: inside.current?.behind };
    writeTabToUrl(heading.current, away.current, true, into);
    inside.current = into;
    setRoom(into);
  }
  /** Back to where the room was opened, at the same row. */
  function leaveRoom() {
    if (inside.current?.behind) { window.history.back(); return; }
    const up = inside.current?.up ?? { tab: heading.current, y: 0 };
    writeTabToUrl(up.tab, away.current, false, up.room ?? null);
    showTab(up.tab, up.y, up.room ?? null);
  }

  /** Turns to a page and to a player in one move. A kept player is there at once. */
  function travel(next: Tab, tag: string | null, { y = 0, deck, room: into = null }: { y?: number; deck?: Card[]; room?: Room | null } = {}): Promise<string | null> {
    const visit = !tag || !isMine(tag);
    const had = tag ? kept.current.get(tag) : null;
    const swap = tag !== (shownNow.current?.player.tag ?? null);
    heading.current = next;
    inside.current = into;
    if (had || !tag) {
      loadSeq.current++;
      setLoading(false);
      setError("");
    }
    const turned = onTurn();
    turnPage({ section: next.toLowerCase(), label: swap && had ? had.player.name : pageLabel(next), direction: tag && visit ? 1 : -1 }, () => {
      setTab(next);
      setRoom(into);
      turned();
      if (had || !tag) {
        if (swap) onArrive();
        put(had ? { ...had, ...(deck ? { deck: applySpecialSlotAssignments(deck) } : {}) } : null);
        setTagInput(tag?.replace(/^#/, "") ?? "");
      }
      scrollBack(y);
      // `visit` even for the own account: a reply that sets cookies here could undo a save made meanwhile.
      if (had && !(Date.now() - Date.parse(had.player.fetchedAt) < FRESH_MS)) void load(had.player.tag, { visit: true, silent: true });
    });
    return had || !tag ? Promise.resolve(null) : load(tag, { visit });
  }

  /** Opens anyone's arena. The visitor's own tag stays theirs. */
  async function visit(raw: string) {
    const tag = normalizeTagValue(raw);
    if (!tag) return;
    if (isMine(tag)) { goHome(); return; }
    if (tag === shownNow.current?.player.tag && !loading) { chooseTab("Profile"); return; }
    const spot = spotNow();
    const before = away.current;
    keepSpot(spot.y);
    if (!before) leaveFrom(spot);
    away.current = tag;
    writeTabToUrl("Profile", tag);
    const problem = await travel("Profile", tag);
    if (!problem) { void loadOwnAside(); return; }
    // Nobody there: put the visitor back where they were, with a way to try again.
    away.current = before;
    if (!before) leaveFrom(null);
    writeTabToUrl(spot.tab, before, true, spot.room);
    showTab(spot.tab, spot.y, spot.room);
    say({ bad: true, text: `${tag} could not be opened. ${problem}`, action: { label: "Try again", run: () => void visit(tag) } });
  }

  /** Ends a visit: the visitor's own account, on the page asked for. */
  function goHome(next: Tab = "Profile", options?: { y?: number; deck?: Card[]; room?: Room | null }) {
    const mine = vaultNow.current.activeTag;
    away.current = null;
    leaveFrom(null);
    writeTabToUrl(next, null, false, options?.room);
    void travel(next, mine, options).then((problem) => { if (problem) setError(problem); });
  }
  /** Ends a visit where it began: the same list, at the same row. */
  const goBack = () => {
    const place = from.current ?? { tab: "Home" as Tab, y: 0 };
    goHome(place.tab, { y: place.y, room: place.room });
  };

  /** Makes a player the visitor's own account. */
  async function makeMine(raw: string) {
    const tag = normalizeTagValue(raw);
    if (!tag) return;
    const had = vaultNow.current.activeTag;
    away.current = null;
    leaveFrom(null);
    if (heading.current === "Profile" && !inside.current) writeTabToUrl("Profile", null, true);
    else { writeTabToUrl("Profile", null); showTab("Profile"); }
    const problem = await loadOrTell(tag);
    if (problem) {
      const on = shownNow.current?.player.tag;
      if (on && !isMine(on)) { away.current = on; writeTabToUrl(heading.current, on, true); }
    } else if (had && had !== tag) {
      say({ text: `${shownNow.current?.player.name ?? tag} is your account now`, tag, action: { label: "Undo", run: () => void makeMine(had) } });
    }
  }

  /** A tag typed anywhere: the first one becomes theirs, every later one is a visit. */
  function openTag(raw: string) {
    if (vaultNow.current.activeTag) void visit(raw);
    else void makeMine(raw);
  }

  /** Finds a tag in the game first, so the vault holds a name and never a tag nobody has. */
  async function addTag(tag: string) {
    const found = await readApiJson<{ tag: string; name: string; kingLevel: number | null; trophies: number | null }>(await fetch("/api/scout", {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tag }),
    }), "That player could not be found.");
    await change({ action: "save", activate: false, tag: found.tag, name: found.name.slice(0, 60), kingLevel: found.kingLevel, trophies: found.trophies });
    say({ text: `${found.name} saved to your vault`, tag: found.tag });
  }
  /** Taking the own account out of the vault signs the visitor out. */
  function removeTag(tag: string) {
    const mine = isMine(tag);
    void store.drop(tag).then((done) => { if (done && mine) void disconnect(); });
  }

  async function disconnect(clear = false) {
    loadSeq.current++;
    setLoading(false);
    away.current = null;
    leaveFrom(null);
    if (window.history.state?.visit) writeTabToUrl(heading.current, null, true, inside.current);
    put(null);
    setOwn(null);
    setError("");
    setTagInput("");
    onArrive();
    try { localStorage.removeItem("ri-last-player-tag"); } catch { /* Storage is optional. */ }
    try {
      await change({ action: clear ? "clear" : "disconnect" });
    } catch {
      setVault({ ...vaultNow.current, activeTag: null });
    }
  }

  /* --- First visit, browser back and forward, returning to the browser tab ---- */

  const act = useRef({ showTab, travel, leaveFrom, spotNow });
  act.current = { showTab, travel, leaveFrom, spotNow };
  useEffect(() => {
    // Every move through history already went through `onPop`; this only catches an address changed in place.
    const onHash = () => { if (tabFromHash() !== heading.current) act.current.showTab(tabFromHash()); };
    const onPop = (event: PopStateEvent) => {
      const next = tabFromHash();
      const { visit: seen, room: into = null, y } = readEntry(event.state);
      const wanted = seen ?? null;
      // An entry without state is a hash typed by hand; it changes the page, not the player.
      if (!event.state || wanted === away.current) { act.current.showTab(next, y, into); return; }
      const place = from.current;
      if (!away.current) act.current.leaveFrom(act.current.spotNow());
      if (!wanted) act.current.leaveFrom(null);
      away.current = wanted;
      void act.current.travel(next, wanted ?? vaultNow.current.activeTag, { y: y ?? (!wanted && place?.tab === next ? place.y : 0), room: into })
        .then((problem) => { if (problem) setError(problem); });
    };
    setTab(heading.current = tabFromHash());
    setRoom(inside.current = readEntry(window.history.state).room ?? null);
    window.addEventListener("hashchange", onHash);
    window.addEventListener("popstate", onPop);
    const linked = stripTagFromBrowserUrl();
    const cached = readLocalVaultCache();
    setVault(cached);
    void (async () => {
      let mine = cached.activeTag;
      const began = loadSeq.current;
      try {
        const server = await fetchServerVault();
        if (loadSeq.current !== began) {
          // On a slow line the player opened someone meanwhile. That outranks what was saved before.
          setBooted(true);
          await inLine(readVault);
          return;
        }
        setVault(server);
        mine = server.activeTag || mine;
      } catch { /* Offline: the cached list still works. */ }
      if (loadSeq.current !== began) { setBooted(true); return; }
      try { mine ||= localStorage.getItem("ri-last-player-tag"); } catch { /* Storage is blocked: start as a guest. */ }
      mine = normalizeTagValue(mine || "");
      const first = linked || mine;
      if (first) {
        setTagInput(first.replace(/^#/, ""));
        // An old link can name someone else; that is a visit too.
        const visiting = !!mine && first !== mine;
        if (visiting) { away.current = first; writeTabToUrl(heading.current, first, true, inside.current); }
        else if (window.history.state?.visit) writeTabToUrl(heading.current, null, true, inside.current); // A reload comes back to the own account.
        void loadOrTell(first, visiting).then(() => { if (visiting) void loadOwnAside(); });
      }
      setBooted(true);
    })();
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("popstate", onPop);
    };
    // Runs once: everything it calls reads the latest state through refs.
  }, []);

  const player = shown?.player ?? null;
  useEffect(() => {
    if (!player?.tag || player.mode !== "live") return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (!(Date.now() - Date.parse(player.fetchedAt) <= FRESH_MS)) void load(player.tag, { silent: true, visit: true }); // Never sets cookies: it could undo a change of account made meanwhile.
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [player?.tag, player?.mode, player?.fetchedAt]);

  const visiting = !!player && player.tag !== vault.activeTag;
  const account = useMemo(() => vault.tags.find((entry) => entry.tag === vault.activeTag) ?? null, [vault]);
  return {
    store, tab, heading, booted, loading, target, error, setError, tagInput, setTagInput,
    player, deck: shown?.deck ?? NO_CARDS, setDeck, battles: shown?.battles ?? NO_BATTLES, history: shown?.history,
    /** The visitor's own account: as saved, and in full once it has loaded. */
    account, mine: visiting ? own : shown,
    visiting, cameFrom, room, openRoom, switchBoard, leaveRoom, chooseTab, visit, goHome, goBack, makeMine, openTag, addTag, removeTag, disconnect,
    refresh: () => { if (player) void loadOrTell(player.tag, visiting); },
    retry: () => { if (target) void loadOrTell(target, !!vault.activeTag && normalizeTagValue(target) !== vault.activeTag); },
  };
}
