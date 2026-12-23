import { z } from "zod";
import { LEVELS, type Project } from "./project";

const text = (length: number) => z.string().max(length);

/** Projects from a link or an AI answer aren't trusted until they match this. */
export const projectSchema = z.object({
  id: text(80), title: text(120).min(1), summary: text(600), level: z.enum(LEVELS), minutes: z.number().int().min(1).max(5000), controller: text(60),
  alternatives: z.array(text(60)).max(20).nullable(),
  parts: z.array(z.object({ ref: text(60), board: text(60).nullable(), name: text(120), quantity: z.number().int().min(1).max(50), note: text(300).nullable() })).min(1).max(40),
  wires: z.array(z.object({ part: text(60), pin: text(60), to: text(60), toPin: text(60) })).max(120),
  steps: z.array(text(800)).min(1).max(30), libraries: z.array(text(120)).max(20), code: text(20_000), idea: text(1000).nullable(),
}) satisfies z.ZodType<Project>;

async function squeeze(data: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream, limit = Infinity) {
  const reader = new Blob([data]).stream().pipeThrough(stream).getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    // A tiny link could unpack into something huge.
    if (size > limit) throw new Error("too large");
    chunks.push(value as Uint8Array<ArrayBuffer>);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/** A whole project inside a link. It stays in the part after #, which browsers don't send to the server. */
export async function shareLink(project: Project, origin: string): Promise<string> {
  const packed = await squeeze(new TextEncoder().encode(JSON.stringify(project)), new CompressionStream("deflate-raw"));
  const letters = btoa(Array.from(packed, (byte) => String.fromCharCode(byte)).join("")).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  return `${origin}/shared#${letters}`;
}

export async function readShared(letters: string): Promise<Project | null> {
  try {
    const packed = Uint8Array.from(atob(letters.replaceAll("-", "+").replaceAll("_", "/")), (letter) => letter.charCodeAt(0));
    const data = await squeeze(packed, new DecompressionStream("deflate-raw"), 200_000);
    return projectSchema.parse(JSON.parse(new TextDecoder().decode(data)));
  } catch {
    return null;
  }
}
