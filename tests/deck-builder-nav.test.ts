import assert from "node:assert/strict";
import test from "node:test";
import { onDeckBuilder, openDeckBuilder } from "../src/lib/deckBuilderNav";

test("a builder asked for before the Decks page exists opens as soon as it does, and only once", () => {
  const page = globalThis as { window?: unknown };
  page.window = new EventTarget();
  try {
    openDeckBuilder("syncing");
    const seen: string[] = [];
    // Two listeners, like the pane switch and the finder: only the finder takes the wish off the list.
    const offPane = onDeckBuilder((id) => seen.push("pane " + id));
    const offFinder = onDeckBuilder((id, done) => { seen.push("finder " + id); done(); });
    assert.deepEqual(seen, ["pane syncing", "finder syncing"]);
    offPane();
    offFinder();
    onDeckBuilder((id) => seen.push("again " + id))();
    assert.equal(seen.length, 2);

    const off = onDeckBuilder((id, done) => { seen.push("open " + id); done(); });
    openDeckBuilder("excellent");
    off();
    openDeckBuilder("global");
    assert.deepEqual(seen.slice(2), ["open excellent"]);
  } finally {
    delete page.window;
  }
});
