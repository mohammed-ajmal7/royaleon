"use client";

import { useEffect } from "react";
import { LostPage } from "../components/LostPage";
import { Button, ButtonLink } from "../components/ui";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <LostPage character="Skeletons" title="This page fell apart" actions={<><Button onClick={reset}>Try again</Button><ButtonLink href="/">Go to Home</ButtonLink></>}>
      Your saved players and decks are safe. Try again, or start over from Home.
    </LostPage>
  );
}
