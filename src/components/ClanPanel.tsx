"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Shield, Trophy, Users } from "lucide-react";

type ClanMember = {
  tag: string;
  name: string;
  role?: string;
  trophies?: number;
  donations?: number;
  [key: string]: unknown;
};

export type ClanProfileData = {
  clan: {
    tag: string;
    name: string;
    description?: string;
    type?: string;
    clanScore?: number;
    clanWarTrophies?: number;
    requiredTrophies?: number;
    members?: number;
    location?: { name?: string };
    [key: string]: unknown;
  };
  members: ClanMember[];
  riverRace: {
    periodType?: string;
    clan?: {
      tag?: string;
      name?: string;
      fame?: number;
      boatAttacks?: number;
      participants?: unknown[];
      [key: string]: unknown;
    };
    [key: string]: unknown;
  } | null;
  warnings: string[];
  fetchedAt: string;
};

function num(source: unknown, key: string): number | null {
  if (!source || typeof source !== "object") return null;
  const val = (source as Record<string, unknown>)[key];
  return typeof val === "number" && Number.isFinite(val) ? val : null;
}

const fmt = (n: number | null) => (n == null ? "—" : n.toLocaleString("en-IN"));

function formatRole(role?: string) {
  if (!role) return "Member";
  if (role === "leader") return "Leader";
  if (role === "coLeader") return "Co-leader";
  if (role === "elder") return "Elder";
  return "Member";
}

/** Displays official clan profile, current River Race stats, and clickable member roster. */
export function ClanPanel({
  clanTag,
  onInspectPlayer,
}: {
  clanTag: string;
  onInspectPlayer: (tag: string) => void;
}) {
  const [data, setData] = useState<ClanProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!clanTag) {
      setData(null);
      setError("");
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    fetch("/api/clan?tag=" + encodeURIComponent(clanTag))
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Unable to load clan data.");
        return json as ClanProfileData;
      })
      .then((payload) => {
        if (active) setData(payload);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clanTag]);

  if (!clanTag) {
    return (
      <section className="ri-panel ri-empty">
        <p>This player is not currently in a clan.</p>
      </section>
    );
  }

  if (loading) {
    return (
      <section className="ri-panel ri-empty" aria-busy="true">
        <p>Loading clan profile and River Race standings…</p>
      </section>
    );
  }

  if (error) {
    return <div className="ri-alert" role="alert">{error}</div>;
  }

  if (!data) {
    return (
      <section className="ri-panel ri-empty">
        <p>Clan details are unavailable right now.</p>
      </section>
    );
  }

  const sortedMembers = [...data.members]
    .sort((a, b) => (num(b, "trophies") ?? 0) - (num(a, "trophies") ?? 0))
    .filter((m) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return m.name.toLowerCase().includes(q) || m.tag.toLowerCase().includes(q);
    });

  const totalDonations = data.members.some((m) => num(m, "donations") != null)
    ? data.members.reduce((sum, m) => sum + (num(m, "donations") ?? 0), 0)
    : null;

  return (
    <div className="ri-stack">
      <section className="ri-panel ri-revamp-hero">
        <div className="ri-revamp-hero-main">
          <div className="ri-profile-icon" aria-hidden="true">
            <Shield size={24} />
          </div>
          <div>
            <p className="ri-eyebrow">CLAN PROFILE</p>
            <h2>
              {data.clan.name} <span className="ri-tag">{data.clan.tag}</span>
            </h2>
            <p className="ri-muted ri-tiny">
              {data.clan.location?.name ?? "Location unavailable"} ·{" "}
              {String(data.clan.type ?? "Open")} · Required {fmt(num(data.clan, "requiredTrophies"))}
            </p>
          </div>
        </div>
        <div className="ri-profile-stats" aria-label="Clan highlights">
          <div className="ri-profile-stat">
            <span className="ri-profile-stat-label">Clan score</span>
            <strong>{fmt(num(data.clan, "clanScore"))}</strong>
          </div>
          <div className="ri-profile-stat">
            <span className="ri-profile-stat-label">War trophies</span>
            <strong>{fmt(num(data.clan, "clanWarTrophies"))}</strong>
          </div>
          <div className="ri-profile-stat">
            <span className="ri-profile-stat-label">Members</span>
            <strong>{fmt(num(data.clan, "members") ?? data.members.length)}</strong>
          </div>
          <div className="ri-profile-stat">
            <span className="ri-profile-stat-label">Weekly donations</span>
            <strong>{fmt(totalDonations)}</strong>
          </div>
        </div>
      </section>

      <div className="ri-revamp-two-col">
        <section className="ri-panel">
          <div className="ri-section-title">
            <div>
              <h2><Trophy size={17} aria-hidden="true" /> Current River Race</h2>
              <p>Live war week progress reported by the official API.</p>
            </div>
          </div>
          {data.riverRace?.clan ? (
            <div className="ri-revamp-facts">
              <div className="ri-revamp-fact">
                <span>Phase</span>
                <strong>{String(data.riverRace.periodType ?? "—")}</strong>
              </div>
              <div className="ri-revamp-fact">
                <span>Clan fame</span>
                <strong>{fmt(num(data.riverRace.clan, "fame"))}</strong>
              </div>
              <div className="ri-revamp-fact">
                <span>Boat attacks</span>
                <strong>{fmt(num(data.riverRace.clan, "boatAttacks"))}</strong>
              </div>
              <div className="ri-revamp-fact">
                <span>Participants</span>
                <strong>
                  {Array.isArray(data.riverRace.clan.participants)
                    ? data.riverRace.clan.participants.length
                    : "—"}
                </strong>
              </div>
            </div>
          ) : (
            <p className="ri-muted">No current River Race data was returned.</p>
          )}
        </section>

        <section className="ri-panel">
          <div className="ri-section-title">
            <div>
              <h2>About clan</h2>
              <p>Leadership & public details.</p>
            </div>
          </div>
          {data.clan.description && (
            <p className="ri-revamp-description">{data.clan.description}</p>
          )}
          <div className="ri-revamp-facts">
            <div className="ri-revamp-fact">
              <span>Co-leaders</span>
              <strong>{data.members.filter((m) => m.role === "coLeader").length}</strong>
            </div>
            <div className="ri-revamp-fact">
              <span>Elders</span>
              <strong>{data.members.filter((m) => m.role === "elder").length}</strong>
            </div>
          </div>
        </section>
      </div>

      <section className="ri-panel">
        <div className="ri-section-title">
          <div>
            <h2><Users size={17} aria-hidden="true" /> Member roster</h2>
            <p>Click any member to inspect their profile and deck.</p>
          </div>
          <input
            type="search"
            className="ri-revamp-inline-search"
            aria-label="Filter clan members"
            placeholder="Filter members…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {sortedMembers.length ? (
          <div className="ri-revamp-table-wrap">
            <table className="ri-revamp-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Member</th>
                  <th>Role</th>
                  <th>Trophies</th>
                  <th>Donations</th>
                  <th aria-label="Action" />
                </tr>
              </thead>
              <tbody>
                {sortedMembers.map((member, index) => (
                  <tr key={member.tag}>
                    <td>{index + 1}</td>
                    <td>
                      <strong>{member.name}</strong>
                      <div className="ri-muted ri-tiny">{member.tag}</div>
                    </td>
                    <td>{formatRole(member.role)}</td>
                    <td>{fmt(num(member, "trophies"))}</td>
                    <td>{fmt(num(member, "donations"))}</td>
                    <td>
                      <button
                        type="button"
                        className="ri-text-button"
                        onClick={() => onInspectPlayer(member.tag)}
                      >
                        Inspect <ArrowUpRight size={14} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="ri-muted">No members matched this filter.</p>
        )}
      </section>

      {data.warnings.length > 0 && (
        <details className="ri-muted ri-tiny">
          <summary>Clan notes ({data.warnings.length})</summary>
          <ul>
            {data.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
