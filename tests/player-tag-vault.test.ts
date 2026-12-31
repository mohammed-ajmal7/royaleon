import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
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

type Vault = { activeTag: string | null; tags: { tag: string; name?: string; label?: string; pinned?: boolean }[] };
/** A browser: keeps cookies between calls and refuses any that is too long. */
function browser() {
  const jar = new Map<string, string>();
  return {
    jar,
    async post(body: object) {
      const response = await api(new Request("https://royaleon.test/api/player-tags", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; ") },
        body: JSON.stringify(body),
      }), env);
      for (const cookie of response.headers.getSetCookie()) {
        assert.ok(cookie.length <= 4096, `a browser drops a ${cookie.length} byte cookie`);
        const [pair] = cookie.split(";"), cut = pair.indexOf("=");
        if (/Max-Age=0/.test(cookie)) jar.delete(pair.slice(0, cut));
        else jar.set(pair.slice(0, cut), pair.slice(cut + 1));
      }
      return { status: response.status, body: (await response.json()) as Vault & { error?: unknown } };
    },
  };
}
const DIGITS = "0289PYLQGRJCUV";
const tagOf = (index: number) => "#2PP" + DIGITS[Math.floor(index / 14)] + DIGITS[index % 14] + "LQGR";

test("the vault keeps fifty players, never replaces the owner, and says when it is full", async () => {
  const { jar, post } = browser();
  await post({ action: "activate", tag: "VUYRP9GQL", name: "aju", label: "Main" });
  for (let index = 0; index < 49; index++) {
    const saved = await post({ action: "save", activate: false, tag: tagOf(index), name: "王者" + index + " Player", kingLevel: 70, trophies: 12000 + index });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.activeTag, "#VUYRP9GQL");
  }
  const kept = await post({ action: "update", tag: tagOf(3), pinned: true });
  assert.equal(kept.body.tags.length, 50);
  assert.equal(kept.body.tags[0].tag, tagOf(3));
  assert.equal(kept.body.tags.find((entry) => entry.tag === tagOf(48))?.name, "王者48 Player");
  assert.equal(kept.body.tags.find((entry) => entry.tag === "#VUYRP9GQL")?.label, "Main");
  assert.equal(jar.size, 2);

  const extra = await post({ action: "save", activate: false, tag: "#9999" });
  assert.equal(extra.status, 409);
  assert.match(JSON.stringify(extra.body), /vault is full/);

  // Shrinking back to one piece leaves no stale cookie behind to break the signature.
  for (let index = 0; index < 45; index++) await post({ action: "remove", tag: tagOf(index) });
  assert.equal(jar.size, 1);
  const after = await post({ action: "save", activate: false, tag: "#9999" });
  assert.equal(after.body.tags.length, 6);
  assert.equal(after.body.activeTag, "#VUYRP9GQL");

  // News about a player who was removed a moment ago must not bring them back.
  const late = await post({ action: "update", tag: tagOf(2), name: "Late news", trophies: 9000 });
  assert.equal(late.status, 200);
  assert.deepEqual(late.body.tags.map((entry) => entry.tag), after.body.tags.map((entry) => entry.tag));
});

test("fifty long nicknames still fit, and a vault saved by an earlier version still opens", async () => {
  const { jar, post } = browser();
  await post({ action: "activate", tag: "VUYRP9GQL" });
  for (let index = 0; index < 49; index++) await post({ action: "save", activate: false, tag: tagOf(index), name: "王".repeat(15), label: "語".repeat(40), kingLevel: 70, trophies: 99999 });
  const full = await post({ action: "update", tag: "VUYRP9GQL", pinned: true });
  assert.equal(full.body.tags.length, 50);
  assert.equal(full.body.activeTag, "#VUYRP9GQL");

  const old = Buffer.from(JSON.stringify({ activeTag: "#VUYRP9GQL", tags: [{ tag: "#VUYRP9GQL", label: "Main", savedAt: "2026-12-28T09:00:00.000Z" }] }));
  jar.clear();
  jar.set("royaleon_tag_vault", old.toString("base64url") + "." + createHmac("sha256", env.VAULT_SECRET).update(old).digest("base64url"));
  const opened = await post({ action: "save", activate: false, tag: "#9999" });
  assert.equal(opened.body.activeTag, "#VUYRP9GQL");
  assert.deepEqual(opened.body.tags.map((entry) => entry.label), [undefined, "Main"]);
});

test("Client source code never sends player tags in URL parameters or writes ?tag= into browser history", () => {
  for (const rel of [
    "../src/app/page.tsx",
    "../src/lib/useArena.ts",
    "../src/lib/useVault.ts",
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
      onAdd: async () => {},
      onVisit: () => {},
      onOwn: () => {},
      onEdit: () => {},
      onRemove: () => {},
      onClearAll: () => {},
    }),
  );

  assert.match(html, /Player Tag Vault/);
  assert.match(html, /signed session that scripts cannot read/);
  assert.match(html, /#VUYRP9GQL/);
  assert.match(html, /Main[\s\S]*My account/);
  assert.match(html, /add a #TAG/);
  assert.doesNotMatch(html, /<select/);
});
