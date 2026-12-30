import { runDeckJob, type DeckJobArgs, type DeckJobName } from "./deckJobs";

type Request = { job: DeckJobName; args: DeckJobArgs<DeckJobName> };
const scope = self as unknown as { onmessage: (event: MessageEvent<Request>) => void; postMessage: (value: unknown) => void };

scope.onmessage = (event) => {
  try {
    scope.postMessage({ result: runDeckJob(event.data.job, event.data.args) });
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : "The deck build failed." });
  }
};
