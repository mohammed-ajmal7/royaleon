import type { ReactNode } from "react";
import { CharacterArt } from "./CharacterArt";

/** A full page for the moments when there is nothing else to show: a wrong address or a crash. */
export function LostPage({ character, title, children, actions }: { character: string; title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <div className="ri-shell">
      <main className="ri-lost">
        <CharacterArt className="ri-lost-character" name={character} eager />
        <h1>{title}</h1>
        <p>{children}</p>
        <div className="ri-lost-actions">{actions}</div>
      </main>
    </div>
  );
}
