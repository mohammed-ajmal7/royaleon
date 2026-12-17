"use client";

import { useEffect } from "react";

/** Redirects legacy /advanced links directly into the unified main app. */
export function AdvancedRedirect() {
  useEffect(() => {
    const search = window.location.search || "";
    window.location.replace("/" + search);
  }, []);

  return (
    <main className="ri-main">
      <div className="ri-welcome">
        <p>Redirecting to Royaleon…</p>
        <a className="ri-button" href="/">Open Royaleon</a>
      </div>
    </main>
  );
}
