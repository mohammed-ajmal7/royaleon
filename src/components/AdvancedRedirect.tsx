"use client";

import { useEffect } from "react";
import { ArenaLoader } from "./ArenaLoader";
import { ButtonLink } from "./ui";

/** Redirects legacy /advanced links directly into the unified main app. */
export function AdvancedRedirect() {
  useEffect(() => {
    const search = window.location.search || "";
    window.location.replace("/" + search);
  }, []);

  return (
    <main className="ri-main">
      <div className="ri-welcome">
        <ArenaLoader label="Opening Royaleon" />
        <ButtonLink variant="primary" href="/">Open Royaleon</ButtonLink>
      </div>
    </main>
  );
}
