"use client";

import { useMemo, useState } from "react";
import { usePlayerFavourites } from "../lib/playerFavourites";
import { readApiJson } from "../lib/safeFetchJson";
import { ArenaLoader, ShapeLoader, SyncStrip } from "./ArenaLoader";
import { CharacterArt, FavouritePortrait } from "./CharacterArt";
import { ArrowUpRight, ChevronRight, Gift, Heart, MapPin, Users } from "./GameGlyphs";
import {
  GameClanWarTrophyIcon,
  GameCrownIcon,
  GameTrophyIcon,
} from "./GameIcons";
import { PhoneMore, PhonePage, PhonePages } from "./PhoneKit";
import { CLAN_PAGES } from "./phonePageTabs";
import { ClanBadge, ClanStanding, type OpenClan } from "./Leaderboards";
import { Button, EmptyState, Notice, PanelHead, SearchField, Segment, Segmented } from "./ui";
import { KeepButton } from "./VaultKit";
import { useLiveData } from "../lib/useLiveData";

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
  playerTag,
  ownTag = playerTag,
  onInspectPlayer,
  onOpenClan,
}: {
  clanTag: string;
  /** Highlights the loaded player inside their own roster. */
  playerTag?: string;
  /** The visitor's own tag, when the clan belongs to someone they are visiting. */
  ownTag?: string | null;
  onInspectPlayer: (tag: string) => void;
  /** Opens the profile of another clan, such as a River Race rival. */
  onOpenClan?: OpenClan;
}) {
  const { data, loading, refreshing, error, reload } = useLiveData<ClanProfileData>(
    clanTag ? "clan:" + clanTag : null,
    () => fetch("/api/clan?tag=" + encodeURIComponent(clanTag)).then((res) => readApiJson<ClanProfileData>(res, "Unable to load clan data.")),
  );
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "leadership" | "elder">("all");

  const memberTags = useMemo(
    () => [...(data?.members ?? [])].sort((a, b) => (num(b, "trophies") ?? 0) - (num(a, "trophies") ?? 0)).map((member) => member.tag),
    [data],
  );
  const favourites = usePlayerFavourites(memberTags);
  const clanFavourites = useMemo(() => {
    const tally = new Map<string, { name: string; image?: string; members: string[] }>();
    for (const member of data?.members ?? []) {
      const favourite = favourites.get(member.tag);
      if (!favourite) continue;
      const entry = tally.get(favourite.name) ?? { name: favourite.name, image: favourite.image, members: [] };
      entry.members.push(member.name);
      tally.set(favourite.name, entry);
    }
    return [...tally.values()].sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name)).slice(0, 6);
  }, [data, favourites]);

  if (!clanTag) {
    return (
      <section className="ri-panel">
        <EmptyState character="Barbarian King" title="No clan joined">This player is not in a clan right now.</EmptyState>
      </section>
    );
  }

  if (loading) {
    return (
      <section className="ri-panel">
        <ArenaLoader label="Calling the clan" hint="Fetching the roster, River Race and clan stats." />
        <ShapeLoader count={6} label="Member roster" />
      </section>
    );
  }

  if (error && !data) {
    return <Notice title="The clan could not be loaded" onRetry={() => void reload()}>{error}</Notice>;
  }

  if (!data) return null;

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
  const rivals = (Array.isArray(data.riverRace?.clans) ? (data.riverRace.clans as unknown[]) : [])
    .flatMap((item) => {
      const { tag, name } = (item ?? {}) as { tag?: unknown; name?: unknown };
      return typeof tag === "string" && typeof name === "string" ? [{ tag, name, badge: num(item, "badgeId"), fame: num(item, "fame") }] : [];
    })
    .sort((a, b) => (b.fame ?? 0) - (a.fame ?? 0));
  // Before the first battle day everyone has nothing, so nobody leads yet.
  const started = rivals.some((rival) => (rival.fame ?? 0) > 0);
  const avgFamePerParticipant =
    clanFame != null && participantCount && participantCount > 0
      ? Math.round(clanFame / participantCount)
      : null;

  return (
    <div className="ri-stack">
      <section className="ri-panel ri-revamp-hero">
        <SyncStrip active={refreshing} />
        <div className="ri-revamp-hero-main">
          <div className="ri-profile-icon" aria-hidden="true">
            <ClanBadge id={num(data.clan, "badgeId")} size={52} />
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
        <ClanStanding tag={data.clan.tag} />
      </section>

      <PhonePages group="clan" label="Clan pages" pages={CLAN_PAGES}>
      <div className="ri-revamp-two-col">
        <PhonePage on="race">
        <section className="ri-panel">
          <PanelHead
            title={<><GameClanWarTrophyIcon size={19} /> Current River Race</>}
            sub="Live war week standings."
          >
            {data.riverRace?.periodType && (
              <span className="ri-status">{formatRacePhase(data.riverRace.periodType)}</span>
            )}
          </PanelHead>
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
          {rivals.length > 1 && (
            <ol className="ri-ranks ri-race" aria-label="Clans in this River Race">
              {rivals.map((rival, index) => {
                const here = rival.tag === data.clan.tag;
                const row = <><b>{started ? index + 1 : "–"}</b><ClanBadge id={rival.badge} size={34} /><span><strong>{rival.name}</strong>{here && <small>This clan</small>}</span><em>{fmt(rival.fame)}<small>fame</small></em></>;
                return (
                  <li key={rival.tag} className={"ri-rank-row" + (here ? " is-mine" : "")}>
                    {here || !onOpenClan ? <div>{row}</div> : <Button variant="plain" aria-label={`Open ${rival.name}`} onClick={() => onOpenClan(rival.tag, rival.name)}>{row}</Button>}
                  </li>
                );
              })}
            </ol>
          )}
        </section>
        </PhonePage>

        <PhonePage on="about">
        <section className="ri-panel">
          <PanelHead
            title={<><GameCrownIcon size={18} /> About &amp; Leadership</>}
            sub="Clan info and role breakdown."
          />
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
        </PhonePage>
      </div>

      <PhonePage on="about">
      {clanFavourites.length > 0 && (
        <section className="ri-panel ri-clan-favourites" aria-labelledby="ri-clan-favourites-title">
          <PanelHead
            id="ri-clan-favourites-title"
            title={<><Heart size={18} aria-hidden="true" /> Clan favourites</>}
            sub={<>Favourite cards of {favourites.size} {favourites.size === 1 ? "member" : "members"}, read from their official profiles.</>}
          />
          <ul>
            {clanFavourites.map((entry) => (
              <li key={entry.name}>
                <span className="ri-squad-stage"><CharacterArt name={entry.name} image={entry.image} /></span>
                <strong>{entry.name}</strong>
                <small title={entry.members.join(", ")}>{entry.members.length > 1 ? `${entry.members.length} members` : entry.members[0]}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
      </PhonePage>

      <PhonePage on="members">
      <section className="ri-panel">
        <PanelHead
          className="ri-clan-roster-head"
          title={<><Users size={17} aria-hidden="true" /> Member roster{" "}
              <span className="ri-count-pill">{sortedMembers.length}</span></>}
          sub={<>Select any member to inspect their profile &amp; deck.</>}
        >
          <div className="ri-clan-roster-controls">
            <Segmented label="Filter by role">
              {(
                [
                  ["all", "All"],
                  ["leadership", "Leaders"],
                  ["elder", "Elders"],
                ] as const
              ).map(([value, label]) => (
                <Segment active={roleFilter === value} key={value} onClick={() => setRoleFilter(value)}>
                  {label}
                </Segment>
              ))}
            </Segmented>
            <SearchField label="Filter clan members" placeholder="Search member…" value={query} onChange={setQuery} />
          </div>
        </PanelHead>
        {sortedMembers.length ? (
          <PhoneMore first={12} total={sortedMembers.length} what="members">
          <div className="ri-revamp-table-wrap">
            <table className="ri-revamp-table ri-clan-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Member</th>
                  <th>Role</th>
                  <th>Trophies</th>
                  <th><span className="ri-hide-phone">Donations</span><span className="ri-only-phone">Given</span></th>
                  <th aria-label="Action" />
                </tr>
              </thead>
              <tbody className="ri-pm-list">
                {sortedMembers.map((member, index) => (
                  <tr key={member.tag} className={member.tag === ownTag || member.tag === playerTag ? "is-you" : undefined}>
                    <td>
                      <span className={"ri-rank-badge" + (index < 3 ? ` is-top-${index + 1}` : "")}>
                        #{index + 1}
                      </span>
                    </td>
                    <td>
                      <div className="ri-member">
                        <FavouritePortrait favourite={favourites.get(member.tag)} size={42} />
                        <div>
                          <strong>{member.name}{(member.tag === ownTag || member.tag === playerTag) && <span className="ri-you-pill">{member.tag === ownTag ? "You" : "Visiting"}</span>}</strong>
                          <span className={"ri-only-phone ri-clan-role-pill " + roleClass(member.role)}>{formatRole(member.role)}</span>
                          <div className="ri-muted ri-tiny ri-hide-phone">{member.tag}{favourites.get(member.tag) && <span className="ri-member-favourite"> · {favourites.get(member.tag)!.name}</span>}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={"ri-clan-role-pill " + roleClass(member.role)}>
                        {formatRole(member.role)}
                      </span>
                    </td>
                    <td className="ri-num-cell">{fmt(num(member, "trophies"))}</td>
                    <td className="ri-num-cell">{fmt(num(member, "donations"))}</td>
                    <td className="ri-action-cell">
                      <KeepButton compact player={{ tag: member.tag, name: member.name, trophies: num(member, "trophies") }} />
                      <Button variant="text" className="ri-icon-phone" aria-label={"Inspect " + member.name} onClick={() => onInspectPlayer(member.tag)}>
                        <span>Inspect</span> <ArrowUpRight size={14} aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </PhoneMore>
        ) : (
          <EmptyState title="No members match">Try another name or role.</EmptyState>
        )}
      </section>
      </PhonePage>
      </PhonePages>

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
