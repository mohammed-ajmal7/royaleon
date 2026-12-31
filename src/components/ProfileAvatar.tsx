import { CharacterArt } from "./CharacterArt";

type Props = {
  playerTag: string;
  playerName: string;
  /** Official favourite card of this player; it replaces the King when known. */
  favourite?: { name: string; image?: string } | null;
};

/** King portrait for players whose profile reports no favourite card. */
export const CLASH_ROYALE_KING_AVATAR =
  "https://clashroyale.inbox.supercell.com/9jtsgmsiuthj/4y08ldhCwzyvwFtI6WF7Xl/b3d1badaccadd8bd722de304fcdf6a90/king2.png";

export function ProfileAvatar({ playerTag, playerName, favourite }: Props) {
  return (
    <div
      className={"ri-profile-avatar-wrap" + (favourite ? " has-favourite" : "")}
      title={playerName + " · " + playerTag + (favourite ? " · Favourite: " + favourite.name : "")}
      aria-label={playerName + " profile portrait"}
    >
      {favourite ? <><span className="ri-profile-avatar" aria-hidden="true" /><CharacterArt name={favourite.name} image={favourite.image} eager /></> : <img
        className="ri-profile-avatar"
        src={CLASH_ROYALE_KING_AVATAR}
        alt="Clash Royale King"
        width={96}
        height={96}
        loading="eager"
        decoding="async"
      />}
    </div>
  );
}
