"use client";

import { useEffect, useState } from "react";
import { readApiJson } from "./safeFetchJson";

const LIST = "https://royaleapi.github.io/cr-api-data/json/alliance_badges.json";
const ART = "https://royaleapi.github.io/cr-api-assets/badges/";

let known: Map<number, string> | null = null;
let loading: Promise<Map<number, string>> | null = null;

function loadBadges() {
  loading ??= fetch(LIST, { cache: "force-cache" })
    .then((response) => readApiJson<unknown>(response, "Unable to load the clan badges."))
    .then((list) => {
      if (!Array.isArray(list)) throw new Error("Invalid clan badge list");
      return (known = new Map((list as { id: number; name: string }[]).map((badge) => [badge.id, ART + badge.name + ".png"])));
    })
    .catch((error) => { loading = null; throw error; });
  return loading;
}

/** Turns the badge number of a clan into its real badge. Null until the list is there, or when it cannot be read. */
export function useClanBadges(needed = true): (id: number | null | undefined) => string | null {
  const [badges, setBadges] = useState(known);
  useEffect(() => {
    if (!needed || badges) return;
    let live = true;
    loadBadges().then((next) => { if (live) setBadges(next); }, () => { /* A shield stands in. */ });
    return () => { live = false; };
  }, [needed, badges]);
  return (id) => (id == null ? null : badges?.get(id) ?? null);
}
