import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const content=(path:string)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("Royaleon is the only visible app branding in both dashboards",()=>{
  for(const path of ["src/app/page.tsx","src/components/LegacyWorkspace.tsx"]){
    const s=content(path);
    assert.match(s,/Royaleon/);
    assert.doesNotMatch(s,/Royal Intelligence|ROYAL INTELLIGENCE|ROYALINTELLIGENCE|Crown.?pilot/i);
    assert.match(s,/\/brand\/royaleon-mark\.svg/);
  }
});

test("package, browser metadata and manifest agree on the new name",()=>{
  const pkg=JSON.parse(content("package.json"));
  const manifest=JSON.parse(content("public/manifest.webmanifest"));
  assert.equal(pkg.name,"royaleon");
  assert.equal(manifest.short_name,"Royaleon");
  assert.equal(manifest.display,"standalone");
  const metadata=content("src/app/layout.tsx");
  assert.match(metadata,/applicationName: "Royaleon"/);
  assert.match(metadata,/title: "Royaleon"/);
  assert.match(metadata,/manifest: "\/manifest\.webmanifest"/);
  assert.doesNotMatch(metadata,/Royal Intelligence|Crown.?pilot/i);
  assert.match(metadata,/https:\/\/royaleon\.vercel\.app/);
});

test("pnpm is the only package manager, and CI installs with it",()=>{
  assert.match(JSON.parse(content("package.json")).packageManager,/^pnpm@/);
  assert.ok(existsSync(new URL("../pnpm-lock.yaml",import.meta.url)));
  for(const other of ["package-lock.json","yarn.lock","bun.lock"])
    assert.ok(!existsSync(new URL("../"+other,import.meta.url)),other+" is a second lock file: delete it and run pnpm install");
  assert.doesNotMatch(content(".github/workflows/ci.yml"),/\bnpm (ci|test|run|install)\b/);
});

test("Royaleon has a native app icon, a scalable logo, and a launcher entry",()=>{
  const png=readFileSync(new URL("../public/brand/royaleon-192.png",import.meta.url));
  assert.equal(png.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
  assert.equal(png.readUInt32BE(16),192);
  assert.equal(png.readUInt32BE(20),192);
  const svg=content("public/brand/royaleon-mark.svg");
  assert.match(svg,/viewBox="0 0 128 128"/);
  assert.match(svg,/Royaleon/);
  const manifest=JSON.parse(content("public/manifest.webmanifest"));
  for(const icon of manifest.icons){
    assert.ok(icon.src.startsWith("/brand/royaleon-"));
    assert.ok(existsSync(new URL("../public"+icon.src,import.meta.url)));
  }
});

test("Royaleon old device history keys survive the brand migration",()=>{
  const oldKeys=content("src/lib/useArena.ts");
  assert.match(oldKeys,/ri-last-player-tag/);
});
