import { playJob, studyJob, takeNotes, type Notes, type PlayJob, type PlayMatches, type Rival, type StudyJob, type Tally } from "./forge";
import type { FighterCard } from "./match";
import type { ForgeProgress } from "./search";
import { runForge, type ForgeTask } from "./tasks";

/*
 * Two kinds of workers share this file. Players only play matches. The captain does the thinking:
 * it hands out work to the players, over a direct line to each, and plays along itself.
 */
type Message =
  | { role: "player"; rivals: Rival[]; line: MessagePort }
  | { role: "captain"; task: ForgeTask; lines: MessagePort[] };
type Order = { id: number; play?: PlayJob; study?: StudyJob; notes?: Notes };
type Answer = { id: number; tallies?: Tally[]; notes?: Notes };
const scope = self as unknown as { onmessage: (event: MessageEvent<Message>) => void; postMessage: (value: unknown) => void };

function carryOut(order: Order, rivals: Rival[]): Answer {
  if (order.notes) takeNotes(order.notes);
  return { id: order.id, tallies: order.play && playJob(order.play, rivals), notes: order.study && studyJob(order.study, rivals) };
}
const breath = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Matches a search of normal length plays, and the seconds it may take. */
const USUAL = 21600, SECONDS = 9;

async function captain(task: ForgeTask, lines: MessagePort[]) {
  const { rivals } = task.request, waiting = new Map<number, (answer: Answer) => void>();
  let next = 0;
  for (const line of lines) line.onmessage = (event: MessageEvent<Answer>) => {
    waiting.get(event.data.id)?.(event.data);
    waiting.delete(event.data.id);
  };
  const ask = (line: MessagePort | null, order: Omit<Order, "id">): Promise<Answer> => {
    const id = ++next;
    if (!line) return Promise.resolve(carryOut({ ...order, id }, rivals));
    return new Promise((resolve) => { waiting.set(id, resolve); line.postMessage({ ...order, id } satisfies Order); });
  };
  const crew = [...lines, null];
  /** Small helpings: whoever is quick gets more of them, so a slow core never holds up a round. */
  async function share<T, R>(work: T[], helping: number, order: (part: T[]) => Omit<Order, "id">, read: (answer: Answer) => R): Promise<{ from: number; result: R }[]> {
    const done: { from: number; result: R }[] = [];
    let at = 0;
    await Promise.all(crew.map(async (line) => {
      while (at < work.length) {
        const from = at;
        at += helping;
        done.push({ from, result: read(await ask(line, order(work.slice(from, from + helping)))) });
        // The captain reads its mail only between two helpings.
        if (!line) await breath();
      }
    }));
    return done.sort((a, b) => a.from - b.from);
  }
  // The counter on the page moves with every helping, not only after a whole round.
  let played = 0, told = 0, last: ForgeProgress = { stage: "scouting", share: 0.02, matches: 0, decks: 0, best: null };
  const tell = (progress: ForgeProgress = last) => {
    last = progress;
    told = performance.now();
    scope.postMessage({ progress: { ...last, matches: played } });
  };
  const count = (tallies: Tally[]) => {
    for (const tally of tallies) played += tally.games;
    if (performance.now() - told > 120) tell();
    return tallies;
  };
  const known = new Set<string>();
  const play: PlayMatches = async (job) => {
    const fresh = new Map<string, { card: FighterCard; tower: StudyJob["tower"] }>();
    for (const deck of job.decks) for (const card of deck.cards) {
      const key = [card.id, card.level, card.form, deck.tower.id, deck.tower.level].join();
      if (!known.has(key)) fresh.set(key, { card, tower: deck.tower });
    }
    if (fresh.size > 2 && job.against.length > 4) {
      for (const key of fresh.keys()) known.add(key);
      const parts = await share([...fresh.values()], 1, (part) => ({ study: { cards: [part[0].card], tower: part[0].tower } }), (answer) => answer.notes!);
      const notes: Notes = { keys: parts.flatMap((part) => part.result.keys), values: parts.flatMap((part) => part.result.values) };
      await Promise.all(crew.map((line) => ask(line, { notes })));
    }
    const parts = await share(job.decks, Math.max(1, Math.ceil(job.decks.length / crew.length / 3)), (decks) => ({ play: { ...job, decks } }), (answer) => count(answer.tallies!));
    return parts.flatMap((part) => part.result);
  };
  tell();
  if (task.kind === "decks" || task.kind === "trials") {
    // Slow devices play fewer matches and quick ones more, so everybody waits about as long.
    const deck = (task.kind === "decks" ? task.request.current : task.fighter) ?? rivals[0].fighter, against = rivals.map((_, i) => i);
    await play({ decks: [deck], against, rounds: 1, seed: 1 });
    const from = performance.now();
    await play({ decks: Array(crew.length * 2).fill(deck), against, rounds: 1, seed: 2 });
    const speed = (crew.length * 2 * rivals.length) / Math.max(1, performance.now() - from) * 1000;
    task.request.effort *= Math.round(4 * Math.max(0.5, Math.min(1.5, (speed * SECONDS) / USUAL))) / 4;
  }
  const result = await runForge(task, play, tell);
  if ("matches" in result) result.matches = played;
  return result;
}

scope.onmessage = ({ data }) => {
  if (data.role === "player") {
    data.line.onmessage = (event: MessageEvent<Order>) => data.line.postMessage(carryOut(event.data, data.rivals));
    return;
  }
  captain(data.task, data.lines).then(
    (result) => scope.postMessage({ result }),
    (error: unknown) => scope.postMessage({ error: error instanceof Error ? error.message : "The test matches stopped." }),
  );
};
