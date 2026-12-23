import projectsJson from "@/data/Projects.json";
import { PACKS } from "./catalog";
import { type Language, findController } from "./controllers";

export type Part = {
  /** A name for this part within the project, such as "left sensor". Wires refer to it. */
  ref: string;
  /** Catalog identifier, or null for things like a box or a robot frame. */
  board: string | null;
  name: string;
  quantity: number;
  note: string | null;
};
export type Wire = { part: string; pin: string; to: string; toPin: string };
export const LEVELS = ["Beginner", "Intermediate", "Advanced"] as const;
export type Level = (typeof LEVELS)[number];

/** Something to build: the parts, every connection, the steps and a starter program. */
export type Project = {
  id: string;
  title: string;
  summary: string;
  level: Level;
  minutes: number;
  /** The part that runs the program. */
  controller: string;
  /** Other boards with the same pin names, so the wiring and code don't change. */
  alternatives: string[] | null;
  parts: Part[];
  wires: Wire[];
  steps: string[];
  libraries: string[];
  code: string;
  /** What someone asked for, on projects written by the AI. */
  idea: string | null;
};

export const builtInProjects = projectsJson as Project[];

export const partOf = (project: Project, ref: string) => project.parts.find((part) => part.ref === ref);
export const controllerPart = (project: Project) => partOf(project, project.controller);
export const languageOf = (project: Project): Language => findController(controllerPart(project)?.board)?.language ?? "Arduino";
export const extrasOf = (project: Project) => project.parts.filter((part) => part.board === null);
export const usesBoard = (project: Project, id: string) => project.parts.some((part) => part.board === id) || (project.alternatives?.includes(id) ?? false);

/** An ordinary LED, which needs a resistor. Light strips and modules have their own. */
export function isLight(part: Part): boolean {
  if (part.board !== null && part.board !== "led") return false;
  const words = `${part.name} ${part.note ?? ""}`.toLowerCase();
  if (part.board === "led") return !words.includes("built-in resistor");
  return /\bleds?\b/i.test(part.name) && !/strip|ring|matrix|module|display|panel|driver|light bar|traffic|built-in|neopixel|ws28/i.test(words);
}

/** A bare motor, pump or fan. Servos have their own electronics. */
export function isMotor(part: Part): boolean {
  if (part.board !== null) return part.board === "dc-motor" || part.board === "stepper-motor";
  return /\b(?:motors?|pump|fan|solenoid)\b/i.test(part.name) && !/driver|controller|shield|module|servo|relay|mosfet|transistor|bridge|mount|bracket/i.test(part.name);
}

/** The catalog's basic part for a plain description, such as "220 Ω resistor". */
export function basicPart(part: Part): string | null {
  const { name } = part;
  if (isLight(part)) return "led";
  if (/jumper|hook-?up wire|dupont/i.test(name)) return "jumper-wires";
  if (/breadboard/i.test(name)) return "breadboard";
  if (/\bresistors?\b/i.test(name)) return "resistor";
  if (/push ?-?button|tactile/i.test(name)) return "push-button";
  if (/\bpotentiometer\b/i.test(name)) return "potentiometer";
  if (/\bbatter(?:y|ies)\b/i.test(name) && !/charg|clip|connector/i.test(name)) return "battery-pack";
  return isMotor(part) && /\bmotors?\b/i.test(name) && !/stepper|vibration/i.test(name) ? "dc-motor" : null;
}

/** Link plain descriptions, such as "LED", to the catalog's basic parts. */
export const recognizeBasics = (project: Project): Project => ({
  ...project,
  parts: project.parts.map((part) => (part.board === null ? { ...part, board: basicPart(part) } : part)),
});

export type Need = { id: string; count: number };

/** Catalog parts that aren't in the kit yet. */
export function missingParts(project: Project, kit: Record<string, number>): Need[] {
  const needed = new Map<string, number>();
  for (const part of project.parts) if (part.board) needed.set(part.board, (needed.get(part.board) ?? 0) + part.quantity);
  return [...needed].flatMap(([id, count]) => {
    let owned = kit[id] ?? 0;
    if (id === controllerPart(project)?.board) owned += (project.alternatives ?? []).reduce((sum, other) => sum + (kit[other] ?? 0), 0);
    // Resistors and wires come in packs, so owning some is enough.
    if (owned > 0 && PACKS.has(id)) return [];
    return owned >= count ? [] : [{ id, count: count - owned }];
  });
}

const IGNORED = new Set(["a", "an", "the", "with", "my", "to", "for", "and", "that", "i", "want", "build", "make", "robot", "project"]);

/** Words someone might type to find this project. */
export function matchesIdea(project: Project, query: string): boolean {
  const words = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const useful = words.filter((word) => !IGNORED.has(word) && word.length > 2);
  const terms = useful.length ? useful : words.filter((word) => word.length > 2);
  const text = [project.title, project.summary, ...project.parts.map((part) => part.name)].join(" ").toLowerCase();
  return terms.length > 0 && terms.every((term) => text.includes(term.length > 4 && term.endsWith("ing") ? term.slice(0, -3) : term));
}

/** A wire in words, such as "Trig on the Ultrasonic sensor to D9". */
export function describeWire(project: Project, wire: Wire): string {
  const end = wire.to === project.controller ? wire.toPin : `${wire.toPin} on the ${partOf(project, wire.to)?.name ?? wire.to}`;
  return `${wire.pin} on the ${partOf(project, wire.part)?.name ?? wire.part} to ${end}`;
}

export function buildTime(minutes: number): string {
  return minutes < 60 ? `${minutes} min` : `${Math.round((minutes / 60) * 10) / 10} h`;
}
