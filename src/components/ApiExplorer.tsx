"use client";

import { useEffect, useState } from "react";
import { ChevronRight, ExternalLink, Globe, Layers3, ListFilter, Shield, Trophy, User } from "./GameGlyphs";
import { API_RESOURCES, type ResourceParam } from "../lib/apiResources";
import { readApiJson } from "../lib/safeFetchJson";
import { ElixirSpinner, ShapeLoader } from "./ArenaLoader";
import { ApiResponseView } from "./ApiResponseView";
import { GraphicalSelect } from "./GraphicalSelect";
import { Button, Notice, Pill } from "./ui";

const asObject = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** Secondary Supercell API Explorer accessible from the footer. */
export function ApiExplorer({ playerTag, clanTag }: { playerTag: string; clanTag: string }) {
  const [group, setGroup] = useState("Player");
  const available = API_RESOURCES.filter((x) => x.group === group);
  const [resource, setResource] = useState("player");
  const [values, setValues] = useState<Record<ResourceParam, string>>({
    tag: playerTag,
    name: "",
    location: "global",
    season: "",
    leaderboard: "",
  });
  const [result, setResult] = useState<{ data: unknown; fetchedAt: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pageSize, setPageSize] = useState("25");
  const [cursor, setCursor] = useState("");

  useEffect(() => {
    if (playerTag) setValues((v) => ({ ...v, tag: playerTag }));
  }, [playerTag]);

  const selected = API_RESOURCES.find((x) => x.id === resource) ?? API_RESOURCES[0];
  const update = (k: ResourceParam, v: string) => {
    setValues((old) => ({ ...old, [k]: v }));
    setResult(null);
    setCursor("");
  };
  const choose = (id: string) => {
    setResource(id);
    setResult(null);
    setError("");
    setCursor("");
    if (["clan", "members", "race", "race-log"].includes(id) && clanTag)
      setValues((old) => ({ ...old, tag: clanTag.replace(/^#/, "") }));
    else if (["player", "battles", "chests"].includes(id) && playerTag)
      setValues((old) => ({ ...old, tag: playerTag.replace(/^#/, "") }));
  };

  async function load(after = "") {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const hasPlayerTag = ["player", "battles", "chests"].includes(resource);
      let response: Response;
      if (hasPlayerTag) {
        response = await fetch("/api/resources", {
          method: "POST",
          cache: "no-store",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            resource,
            limit: pageSize,
            ...(selected.needs.reduce((acc, field) => ({ ...acc, [field]: values[field] }), {})),
            ...(after ? { after } : {}),
          }),
        });
      } else {
        const q = new URLSearchParams({ resource, limit: pageSize });
        for (const field of selected.needs) q.set(field, values[field]);
        if (after) q.set("after", after);
        response = await fetch("/api/resources?" + q.toString(), { credentials: "same-origin" });
      }
      const json = await readApiJson<{ data: unknown; fetchedAt: string }>(
        response,
        "The API request failed.",
      );
      setResult(json);
      setCursor(after);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const data = asObject(result?.data);
  const cursors = asObject(asObject(data.paging).cursors);
  return (
    <div className="ri-stack">
      <div className="ri-section-title ri-explore-heading">
        <h2>Endpoints</h2>
        <a className="ri-text-link" href="https://developer.clashroyale.com/#/documentation" target="_blank" rel="noreferrer">
          API docs <ExternalLink size={14} />
        </a>
      </div>
      <div className="ri-panel">
        <div className="ri-chip-row">
          {(["Player", "Clan", "Tournament", "Rankings", "Game"] as const).map((x) => (
            <Pill
              key={x}
              active={group === x}
              disabled={busy}
              onClick={() => {
                setGroup(x);
                const first = API_RESOURCES.find((y) => y.group === x)!;
                choose(first.id);
              }}
            >
              {x}
            </Pill>
          ))}
        </div>
        <div className="ri-field">
          <span className="ri-label">Resource</span>
          <GraphicalSelect
            ariaLabel="API Resource"
            value={resource}
            disabled={busy}
            searchable={available.length > 5}
            options={available.map((x) => ({
              value: x.id,
              label: x.title,
              subtitle: x.needs.length ? `Requires ${x.needs.join(", ")}` : "Public endpoint · no tag required",
              badge: x.list ? "Paged list" : "Single",
              icon: x.group === "Player" ? <User size={14} /> : x.group === "Clan" ? <Shield size={14} /> : x.group === "Rankings" ? <Trophy size={14} /> : x.group === "Game" ? <Layers3 size={14} /> : <Globe size={14} />,
            }))}
            onChange={(val) => choose(val)}
          />
        </div>
        <form
          className="ri-explorer-form"
          onSubmit={(e) => {
            e.preventDefault();
            void load();
          }}
        >
          {selected.needs.map((field) => (
            <label key={field} className="ri-field">
              <span>
                {field === "tag"
                  ? "Player, clan or tournament tag"
                  : field === "name"
                    ? "Search name"
                    : field === "location"
                      ? "Location ID"
                      : field === "season"
                        ? "Season (YYYY-MM)"
                        : "Leaderboard ID"}
              </span>
              <input
                required
                disabled={busy}
                value={values[field]}
                onChange={(e) => update(field, e.target.value)}
                placeholder={
                  field === "tag"
                    ? "#VUYRP9GQL"
                    : field === "name"
                      ? "Search name"
                      : field === "location"
                        ? "global"
                        : field === "season"
                          ? "YYYY-MM"
                          : "ID"
                }
              />
            </label>
          ))}
          {selected.list && (
            <div className="ri-field ri-field-small">
              <span>Results per page</span>
              <GraphicalSelect
                compact
                ariaLabel="Results per page"
                value={pageSize}
                disabled={busy}
                options={[10, 25, 50, 100].map((x) => ({
                  value: String(x),
                  label: `${x} rows`,
                  subtitle: x <= 25 ? "Fast load" : "Extended page",
                  icon: <ListFilter size={13} />,
                }))}
                onChange={(val) => setPageSize(val)}
              />
            </div>
          )}
          <Button type="submit" disabled={busy}>
            {busy ? <><ElixirSpinner size={18} /> Loading…</> : "Fetch data"}
          </Button>
        </form>
      </div>
      {busy && !result && <section className="ri-panel"><ShapeLoader count={6} label="Fetching live game data" /></section>}
      {error && !busy && <Notice onRetry={() => void load(cursor)}>{error}</Notice>}
      {result && (
        <section className="ri-panel">
          <div className="ri-row ri-space">
            <div>
              <h3>{selected.title}</h3>
              <p className="ri-muted ri-tiny">{new Date(result.fetchedAt).toLocaleString()}</p>
            </div>
          </div>
          <ApiResponseView value={result.data}/>
          {selected.list && (typeof cursors.after === "string" || cursor) && (
            <div className="ri-row ri-pagination">
              {cursor && (
                <Button variant="secondary" onClick={() => void load()}>
                  First page
                </Button>
              )}
              {typeof cursors.after === "string" && (
                <Button variant="secondary" onClick={() => void load(cursors.after as string)}>
                  Next page <ChevronRight size={15} />
                </Button>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
