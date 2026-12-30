import type { Metadata } from "next";
import { LostPage } from "../components/LostPage";
import { ButtonLink } from "../components/ui";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <LostPage character="Goblin Barrel" title="Nothing landed here" actions={<ButtonLink variant="primary" href="/">Go to Home</ButtonLink>}>
      This page doesn’t exist, or it has moved.
    </LostPage>
  );
}
