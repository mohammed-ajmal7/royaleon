import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import config from "../next.config";
import ErrorPage from "../src/app/error";
import GlobalError from "../src/app/global-error";
import NotFound from "../src/app/not-found";

test("every page is sent with security headers, and art may stay in the browser for a day", async () => {
  const rules = await config.headers!();
  const all = new Map(rules.find((rule) => rule.source === "/:path*")!.headers.map(({ key, value }) => [key, value]));
  assert.equal(all.get("X-Content-Type-Options"), "nosniff");
  assert.equal(all.get("X-Frame-Options"), "SAMEORIGIN");
  assert.match(all.get("Content-Security-Policy")!, /frame-ancestors 'self'/);
  assert.ok(all.has("Referrer-Policy") && all.has("Permissions-Policy"));
  const art = rules.find((rule) => rule.source.includes("game-art"))!;
  assert.match(art.headers[0].value, /max-age=86400/);
  for (const folder of art.source.match(/\((.+)\)/)![1].split("|")) assert.ok(existsSync(new URL("../public/" + folder, import.meta.url)), folder);
  assert.equal(config.poweredByHeader, false);
});

test("a wrong address and a crash both leave a way on", () => {
  const broken = { error: new Error("secret detail"), reset: () => {} };
  const lost = renderToStaticMarkup(createElement(NotFound)), crashed = renderToStaticMarkup(createElement(ErrorPage, broken));
  for (const page of [lost, crashed]) assert.match(page, /<h1>[^<]+<\/h1>[\s\S]*href="\/"/);
  assert.match(crashed, /Try again/);
  const last = renderToStaticMarkup(createElement(GlobalError, broken));
  assert.match(last, /^<html lang="en">[\s\S]*Try again/);
  // What went wrong inside is for the console, never for the visitor.
  assert.doesNotMatch(crashed + last, /secret detail/);
});

test("the README names the pages and builders the app really has", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
  for (const [, name] of read("components/DeckLaboratory.tsx").matchAll(/\{id:"\w+",name:"([^"]+)"/g)) assert.ok(readme.includes(name), name);
  for (const name of ["Home", "Meta", "Profile", "Battles", "Clan", "Cards", "Decks"]) assert.ok(readme.includes(`| ${name} |`), name);
});
