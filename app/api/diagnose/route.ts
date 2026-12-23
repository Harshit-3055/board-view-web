import { describeWire } from "@/lib/project";
import { diagnose } from "@/lib/server/gemini";
import { respond } from "@/lib/server/reply";
import { projectSchema } from "@/lib/share";
import { z } from "zod";

export const maxDuration = 300;

const input = z.object({ problem: z.string().trim().min(2).max(400), project: projectSchema, loose: z.array(z.number().int().min(0).max(200)).max(120), messages: z.string().max(4000) });

export const POST = (request: Request) =>
  respond(request, (body) => input.safeParse(body).data ?? null, ({ problem, project, loose, messages }, _, signal) =>
    diagnose(problem, project, loose.flatMap((index) => (project.wires[index] ? [describeWire(project, project.wires[index])] : [])), messages, signal));
