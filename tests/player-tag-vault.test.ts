import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { api, clearCache } from "../server/service";
import { PlayerTagVaultModal } from "../src/components/PlayerTagVaultModal";

const env = {
  VAULT_SECRET: "test-vault-hmac-secret-key",
  CLASH_API_TOKEN: "test-api-token",
};

test("Player Tag Vault stores tags in HMAC-signed HttpOnly cookies and loads player without URL params", async () => {
  clearCache();
  // 1. Save a tag to Vault via POST /api/player-tags
  const saveRes = await api(
    new Request("https://royaleon.test/api/player-tags", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "save", tag: "VUYRP9GQL", label: "Main" }),
    }),
    env,
  );
  assert.equal(saveRes.status, 200);
  const setCookie = saveRes.headers.get("set-cookie");
  assert.ok(setCookie, "expected signed HttpOnly Set-Cookie header");
  assert.match(setCookie, /royaleon_tag_vault=/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);
  assert.match(setCookie, /Secure/);

  const savedBody = (await saveRes.json()) as {
    activeTag: string | null;
    tags: { tag: string; label?: string }[];
  };
  assert.equal(savedBody.activeTag, "#VUYRP9GQL");
  assert.equal(savedBody.tags[0].label, "Main");

  // 2. Read Vault using the signed cookie
  const cookiePair = setCookie.split(";")[0];
  const readRes = await api(
    new Request("https://royaleon.test/api/player-tags", {
      method: "GET",
      headers: { cookie: cookiePair },
    }),
    env,
  );
  assert.equal(readRes.status, 200);
  const readBody = (await readRes.json()) as { activeTag: string | null };
  assert.equal(readBody.activeTag, "#VUYRP9GQL");

  // 3. Tampered cookie is rejected cleanly (signature verification fails)
  const forged = cookiePair.slice(0, -4) + "AAAA";
  const forgedRes = await api(
    new Request("https://royaleon.test/api/player-tags", {
      method: "GET",
      headers: { cookie: forged },
    }),
    env,
  );
  const forgedBody = (await forgedRes.json()) as { activeTag: string | null; tags: unknown[] };
  assert.equal(forgedBody.activeTag, null);
  assert.equal(forgedBody.tags.length, 0);

  // 4. POST /api/player without body tag uses activeTag from signed HttpOnly vault cookie!
  const cardItem = { id: 26000000, name: "Knight", level: 13, maxLevel: 16 };
  const fakeFetch: typeof fetch = async (input) => {
    const u = String(input);
    if (u.endsWith("/cards")) return Response.json({ items: [cardItem] });
    if (u.endsWith("/battlelog") || u.endsWith("/upcomingchests")) return Response.json([]);
    if (u.includes("/players/%23VUYRP9GQL")) {
      return Response.json({
        tag: "#VUYRP9GQL",
        name: "VaultOwner",
        trophies: 7777,
        cards: [cardItem],
        currentDeck: [cardItem],
      });
    }
    return new Response("", { status: 404 });
  };
  const sessionLoadRes = await api(
    new Request("https://royaleon.test/api/player", {
      method: "POST",
      headers: { cookie: cookiePair, "content-type": "application/json" },
      body: JSON.stringify({ refresh: true }),
    }),
    env,
    fakeFetch,
  );
  assert.equal(sessionLoadRes.status, 200);
  const loadedSnap = (await sessionLoadRes.json()) as { tag: string; name: string };
  assert.equal(loadedSnap.tag, "#VUYRP9GQL");
  assert.equal(loadedSnap.name, "VaultOwner");
});

test("Client source code never sends player tags in URL parameters or writes ?tag= into browser history", () => {
  for (const rel of [
    "../src/app/page.tsx",
    "../src/components/LegacyWorkspace.tsx",
    "../src/components/MetaPanel.tsx",
    "../src/components/PlayerComparisonPanel.tsx",
    "../src/components/MatchupPanel.tsx",
  ]) {
    const src = readFileSync(new URL(rel, import.meta.url), "utf8");
    assert.doesNotMatch(src, /\/api\/player\?tag=/, `${rel} must not pass player tag in /api/player URL`);
    assert.doesNotMatch(src, /\/api\/scout\?tag=/, `${rel} must not pass player tag in /api/scout URL`);
    assert.doesNotMatch(src, /searchParams\.set\(["']tag["']/, `${rel} must not write ?tag= to URL`);
  }
});

test("PlayerTagVaultModal renders stored tags, security notice, and add form with zero native selects", () => {
  const html = renderToStaticMarkup(
    React.createElement(PlayerTagVaultModal, {
      open: true,
      onClose: () => {},
      activeTag: "#VUYRP9GQL",
      loading: false,
      tags: [
        {
          tag: "#VUYRP9GQL",
          label: "Main",
          name: "Ajmal",
          kingLevel: 15,
          trophies: 8450,
          pinned: true,
          savedAt: "2026-12-28T09:00:00.000Z",
        },
      ],
      onSaveTag: async () => {},
      onActivateTag: () => {},
      onTogglePin: async () => {},
      onRemoveTag: async () => {},
      onClearAll: async () => {},
    }),
  );

  assert.match(html, /Player Tag Vault/);
  assert.match(html, /HttpOnly/);
  assert.match(html, /#VUYRP9GQL/);
  assert.match(html, /Main/);
  assert.doesNotMatch(html, /<select/);
});
