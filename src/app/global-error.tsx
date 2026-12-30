"use client";

/** Replaces the whole page when even the layout fails, so it brings its own few styles. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeContent: "center", justifyItems: "center", gap: 14, padding: 24, textAlign: "center", background: "#0a1a4a", color: "#fff", fontFamily: "system-ui, sans-serif" }}>
        <h1 style={{ margin: 0, fontSize: 24 }}>Royaleon could not start</h1>
        <p style={{ margin: 0, maxWidth: "40ch", lineHeight: 1.5 }}>Your saved players and decks are safe. Try again in a moment.</p>
        <button type="button" onClick={reset} style={{ padding: "12px 22px", border: 0, borderRadius: 12, background: "#ffc93c", color: "#3a2400", font: "inherit", fontWeight: 700, cursor: "pointer" }}>Try again</button>
      </body>
    </html>
  );
}
