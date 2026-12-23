import { findBoard } from "@/lib/catalog";
import { askAbout } from "@/lib/server/gemini";
import { respond } from "@/lib/server/reply";
import { z } from "zod";

export const maxDuration = 300;

const input = z.object({ question: z.string().trim().min(2).max(300), id: z.string().max(60).refine((id) => findBoard(id) !== undefined) });

export const POST = (request: Request) => respond(request, (body) => input.safeParse(body).data ?? null, ({ question, id }, _, signal) => askAbout(question, id, signal));
