import { plan } from "@/lib/server/gemini";
import { respond } from "@/lib/server/reply";
import { projectSchema } from "@/lib/share";
import { z } from "zod";

export const maxDuration = 300;

const input = z.object({ idea: z.string().trim().min(2).max(400), kit: z.record(z.string().max(60), z.number().int().min(0).max(99)), project: projectSchema.nullable() });

export const POST = (request: Request) =>
  respond(request, (body) => input.safeParse(body).data ?? null, ({ idea, kit, project }, progress, signal) => plan(idea, kit, project, progress, signal));
