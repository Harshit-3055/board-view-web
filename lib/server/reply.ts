import "server-only";
import { GeminiError } from "./gemini";
import { type Refusal, admit } from "./guard";

/** One line of JSON at a time, so the page can show progress while the AI works. */
export type Line<Value> = { type: "progress"; text: string } | { type: "done"; value: Value } | { type: "error"; code: string; message: string };

const failed = ({ status, code, message }: Refusal) => Response.json({ type: "error", code, message }, { status });

export async function respond<Input, Value>(request: Request, read: (body: unknown) => Input | null, work: (input: Input, progress: (text: string) => void, signal: AbortSignal) => Promise<Value>): Promise<Response> {
  const entry = await admit(request);
  if ("refusal" in entry) return failed(entry.refusal);
  const input = read(entry.body);
  if (input === null) return failed({ status: 400, code: "invalid", message: "The request couldn't be read." });
  const stop = new AbortController();
  request.signal.addEventListener("abort", () => stop.abort());
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      const send = (line: Line<Value>) => { if (!stop.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`)); };
      try {
        send({ type: "done", value: await work(input, (text) => send({ type: "progress", text }), stop.signal) });
      } catch (error) {
        if (!(error instanceof GeminiError) && !stop.signal.aborted) console.error("AI request failed:", error instanceof Error ? error.message : error);
        send(error instanceof GeminiError ? { type: "error", code: error.code, message: error.message } : { type: "error", code: "unreadable", message: "Something went wrong. Try again." });
      }
      if (!stop.signal.aborted) controller.close();
    },
    cancel() { stop.abort(); },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
