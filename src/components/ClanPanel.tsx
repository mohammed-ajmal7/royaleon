"use client";

import { useEffect, useState } from "react";
import { readApiJson } from "../lib/safeFetchJson";
import { ArrowUpRight, ChevronRight, Gift, MapPin, Search, Users, X } from "lucide-react";
import {
  GameClanShieldIcon,
  GameClanWarTrophyIcon,
  GameCrownIcon,
  GameTrophyIcon,
} from "./GameIcons";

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

function roleClass(role?: string): string {
  if (role === "leader") return "is-leader";
  if (role === "coLeader") return "is-coleader";
  if (role === "elder") return "is-elder";
  return "is-member";
}

function formatClanType(type?: string): string {
  if (!type) return "Open";
  if (type === "inviteOnly") return "Invite only";
  if (type === "closed") return "Closed";
  if (type === "open") return "Open";
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function formatRacePhase(phase?: string): string {
  if (!phase) return "—";
  if (phase === "warDay") return "Battle Days";
  if (phase === "training") return "Training";
  if (phase === "colosseum") return "Colosseum";
  return phase.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase());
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
  const [roleFilter, setRoleFilter] = useState<"all" | "leadership" | "elder">("all");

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
      .then((res) => readApiJson<ClanProfileData>(res, "Unable to load clan data."))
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
      <section className="ri-panel ri-empty-card">
        <GameClanShieldIcon size={32} />
        <strong>No clan joined</strong>
        <p>This player is not currently in a clan.</p>
      </section>
    );
  }

  if (loading) {
    return (
      <section className="ri-panel ri-empty-card" aria-busy="true">
        <GameClanShieldIcon size={32} />
        <strong>Loading clan &amp; River Race…</strong>
        <p>Fetching roster, war fame, and clan stats.</p>
      </section>
    );
  }

  if (error) {
    return <div className="ri-alert" role="alert">{error}</div>;
  }

  if (!data) {
    return (
      <section className="ri-panel ri-empty-card">
        <GameClanShieldIcon size={32} />
        <strong>Clan details unavailable</strong>
      </section>
    );
  }

  const sortedMembers = [...data.members]
    .sort((a, b) => (num(b, "trophies") ?? 0) - (num(a, "trophies") ?? 0))
    .filter((m) => {
      if (roleFilter === "leadership" && m.role !== "leader" && m.role !== "coLeader") return false;
      if (roleFilter === "elder" && m.role !== "elder") return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return m.name.toLowerCase().includes(q) || m.tag.toLowerCase().includes(q);
    });

  const totalDonations = data.members.some((m) => num(m, "donations") != null)
    ? data.members.reduce((sum, m) => sum + (num(m, "donations") ?? 0), 0)
    : null;
  const leaderMember = data.members.find((m) => m.role === "leader");
  const participantCount = Array.isArray(data.riverRace?.clan?.participants)
    ? data.riverRace.clan.participants.length
    : null;
  const clanFame = num(data.riverRace?.clan, "fame");
  const avgFamePerParticipant =
    clanFame != null && participantCount && participantCount > 0
      ? Math.round(clanFame / participantCount)
      : null;

  return (
    <div className="ri-stack">
      <section className="ri-panel ri-revamp-hero">
        <div className="ri-revamp-hero-main">
          <div className="ri-profile-icon" aria-hidden="true">
            <GameClanShieldIcon size={34} />
          </div>
          <div>
            <p className="ri-eyebrow">CLAN PROFILE</p>
            <h2>
              {data.clan.name} <span className="ri-tag">{data.clan.tag}</span>
            </h2>
            <p className="ri-clan-meta-line">
              <span className="ri-inline-metric">
                <MapPin size={12} aria-hidden="true" />
                {data.clan.location?.name ?? "Global"}
              </span>
              <span>· {formatClanType(data.clan.type)}</span>
              <span>· Req {fmt(num(data.clan, "requiredTrophies"))}</span>
            </p>
          </div>
        </div>
        <div className="ri-profile-stats" aria-label="Clan highlights">
          <div className="ri-profile-stat">
            <span className="ri-profile-stat-label"><GameTrophyIcon size={15} /> Clan score</span>
            <strong>{fmt(num(data.clan, "clanScore"))}</strong>
          </div>
          <div className="ri-profile-stat">
            <span className="ri-profile-stat-label"><GameClanWarTrophyIcon size={15} /> War trophies</span>
            <strong>{fmt(num(data.clan, "clanWarTrophies"))}</strong>
          </div>
          <div className="ri-profile-stat">
            <span className="ri-profile-stat-label"><Users size={12} aria-hidden="true" /> Members</span>
            <strong>{fmt(num(data.clan, "members") ?? data.members.length)} / 50</strong>
          </div>
          <div className="ri-profile-stat">
            <span className="ri-profile-stat-label"><Gift size={12} aria-hidden="true" /> Donations</span>
            <strong>{fmt(totalDonations)}</strong>
          </div>
        </div>
      </section>

      <div className="ri-revamp-two-col">
        <section className="ri-panel">
          <div className="ri-section-title">
            <div>
              <h2><GameClanWarTrophyIcon size={19} /> Current River Race</h2>
              <p>Live war week standings.</p>
            </div>
            {data.riverRace?.periodType && (
              <span className="ri-status">{formatRacePhase(data.riverRace.periodType)}</span>
            )}
          </div>
          {data.riverRace?.clan ? (
            <div className="ri-revamp-facts">
              <div className="ri-revamp-fact">
                <span>Clan fame</span>
                <strong>{fmt(clanFame)}</strong>
              </div>
              <div className="ri-revamp-fact">
                <span>Boat attacks</span>
                <strong>{fmt(num(data.riverRace.clan, "boatAttacks"))}</strong>
              </div>
              <div className="ri-revamp-fact">
                <span>Participants</span>
                <strong>{participantCount ?? "—"}</strong>
              </div>
              {avgFamePerParticipant != null && (
                <div className="ri-revamp-fact">
                  <span>Avg fame / participant</span>
                  <strong>{fmt(avgFamePerParticipant)}</strong>
                </div>
              )}
            </div>
          ) : (
            <p className="ri-muted">No current River Race data returned.</p>
          )}
        </section>

        <section className="ri-panel">
          <div className="ri-section-title">
            <div>
              <h2><GameCrownIcon size={18} /> About &amp; Leadership</h2>
              <p>Clan info and role breakdown.</p>
            </div>
          </div>
          {data.clan.description && (
            <p className="ri-revamp-description">{data.clan.description}</p>
          )}
          <div className="ri-revamp-facts">
            <div className="ri-revamp-fact">
              <span>Leader</span>
              <strong>{leaderMember ? leaderMember.name : "—"}</strong>
            </div>
            <div className="ri-revamp-fact">
              <span>Co-leaders</span>
              <strong>{data.members.filter((m) => m.role === "coLeader").length}</strong>
            </div>
            <div className="ri-revamp-fact">
              <span>Elders</span>
              <strong>{data.members.filter((m) => m.role === "elder").length}</strong>
            </div>
            <div className="ri-revamp-fact">
              <span>Members</span>
              <strong>{data.members.filter((m) => m.role === "member" || !m.role).length}</strong>
            </div>
          </div>
        </section>
      </div>

      <section className="ri-panel">
        <div className="ri-section-title ri-clan-roster-head">
          <div>
            <h2>
              <Users size={17} aria-hidden="true" /> Member roster{" "}
              <span className="ri-count-pill">{sortedMembers.length}</span>
            </h2>
            <p>Select any member to inspect their profile &amp; deck.</p>
          </div>
          <div className="ri-clan-roster-controls">
            <div className="ri-ownership-toggle" role="group" aria-label="Filter by role">
              {(
                [
                  ["all", "All"],
                  ["leadership", "Leaders"],
                  ["elder", "Elders"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={roleFilter === value}
                  className={roleFilter === value ? "is-active" : ""}
                  onClick={() => setRoleFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="ri-clan-search-box">
              <Search size={14} aria-hidden="true" />
              <input
                type="text"
                aria-label="Filter clan members"
                placeholder="Search member…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="ri-clan-search-clear"
                  aria-label="Clear member search"
                  onClick={() => setQuery("")}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </label>
          </div>
        </div>
        {sortedMembers.length ? (
          <div className="ri-revamp-table-wrap">
            <table className="ri-revamp-table ri-clan-table">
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
                    <td>
                      <span className={"ri-rank-badge" + (index < 3 ? ` is-top-${index + 1}` : "")}>
                        #{index + 1}
                      </span>
                    </td>
                    <td>
                      <strong>{member.name}</strong>
                      <div className="ri-muted ri-tiny">{member.tag}</div>
                    </td>
                    <td>
                      <span className={"ri-clan-role-pill " + roleClass(member.role)}>
                        {formatRole(member.role)}
                      </span>
                    </td>
                    <td className="ri-num-cell">{fmt(num(member, "trophies"))}</td>
                    <td className="ri-num-cell">{fmt(num(member, "donations"))}</td>
                    <td className="ri-action-cell">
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
          <p className="ri-muted">No members match your filter.</p>
        )}
      </section>

      {data.warnings.length > 0 && (
        <details className="ri-disclosure ri-muted ri-tiny">
          <summary><ChevronRight size={13} className="ri-disclosure-chevron" aria-hidden="true" /> Clan notes ({data.warnings.length})</summary>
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
