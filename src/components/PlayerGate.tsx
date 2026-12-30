"use client";

import { useRef, useState, type FormEvent } from "react";
import { recallCast } from "../lib/loaderCast";
import type { Tab } from "../lib/sections";
import { ArenaLoader } from "./ArenaLoader";
import { CharacterArt } from "./CharacterArt";
import { Button } from "./ui";

const HOST: Record<Tab, string> = {
  Home: "Prince",
  Profile: "Prince",
  Cards: "Wizard",
  Decks: "Musketeer",
  Battles: "P.E.K.K.A",
  Clan: "Barbarian King",
  Meta: "Mega Knight",
  Explore: "Miner",
};

const OFFER: Partial<Record<Tab, string>> = {
  Profile: "Your trophies, squad and season progress live here.",
  Battles: "Your record, your best decks and the cards that beat you live here.",
  Clan: "Your clan’s roster and River Race live here.",
  Decks: "Deck finders work from the cards and levels you own.",
};

const TAG = /^[0289PYLQGRJCUV]{3,15}$/;

/** The one step that opens a player's own section: their tag. */
export function TagForm({ loading, onLoad }: { loading: boolean; onLoad: (tag: string) => void }) {
  // The field keeps its own text: on a slow phone, a tag typed before the page has fully started would be lost otherwise.
  const field = useRef<HTMLInputElement>(null);
  const [wrong, setWrong] = useState(false);
  function submit(event: FormEvent) {
    event.preventDefault();
    const tag = (field.current?.value ?? "").trim().toUpperCase().replace(/^#/, "");
    setWrong(!TAG.test(tag));
    if (TAG.test(tag)) onLoad("#" + tag);
  }
  return (
    <form className="ri-tag-form" onSubmit={submit} noValidate>
      <label>
        <span>Player tag</span>
        <input ref={field} placeholder="#YOURTAG" autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-invalid={wrong || undefined}
          onChange={() => setWrong(false)} />
      </label>
      <Button type="submit" busy={loading}>Open my arena</Button>
      <small role={wrong ? "alert" : undefined} className={wrong ? "is-wrong" : undefined}>
        {wrong ? "That isn’t a player tag. Tags use only 0 2 8 9 and P Y L Q G R J C U V." : "Find it in the game: tap your name, then copy the tag under it."}
      </small>
    </form>
  );
}

/** Shown while a section has no player yet: a host character, and the one step that fills the screen. */
export function PlayerGate({ tab, loading, tag, saved = 0, onLoad, onOpenVault }: { tab: Tab; loading: boolean; tag: string; saved?: number; onLoad: (tag: string) => void; onOpenVault: () => void }) {
  // A returning player is greeted by their own cards while their data loads.
  if (loading) return <ArenaLoader className="ri-welcome is-loading" cast={recallCast(tag)} label="Loading your profile" hint="The game API is taking its time. Cards, decks and battles are on their way." />;
  return (
    <div className="ri-welcome">
      <CharacterArt className="ri-welcome-character" name={HOST[tab]} eager />
      <h2>{tab === "Profile" ? "Claim your arena" : `Load a player to open ${tab}`}</h2>
      <p>{OFFER[tab] ?? "Add your player tag once and every page here fills with your live data."}</p>
      <TagForm loading={loading} onLoad={onLoad} />
      {saved > 0 && <Button variant="text" onClick={onOpenVault}>Choose from {saved} saved {saved === 1 ? "account" : "accounts"}</Button>}
    </div>
  );
}
