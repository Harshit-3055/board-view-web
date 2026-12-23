import boardsJson from "@/data/Boards.json";
import labelsJson from "@/data/class-names.json";

export type Board = {
  id: string;
  name: string;
  kind: string;
  maker: string;
  labels: string[];
  markings: string[];
  /** Short printed names, such as "DUE", that only count on a part the detector has found. */
  badges?: string[];
  /** Modules mounted on this board. Their printed names don't rename the board. */
  carries?: string[];
  overview: string;
  check: string;
  reference: string;
  specs: { name: string; value: string }[];
  interfaces: string[];
  /** Connection names and roles. The physical order varies between makers. */
  pins?: { name: string; role: string }[];
  projects: string[];
  related: string[];
  link: string | null;
  datasheet: string | null;
  pinout: string | null;
};

export const BASIC_KIND = "Basic part";
/** Small parts sold in packs. Owning some is enough for any project. */
export const PACKS = new Set(["led", "resistor", "jumper-wires"]);
/** What almost every project needs. */
export const BASICS = ["breadboard", "jumper-wires", "led", "resistor"];

export const boards = boardsJson as Board[];
export const modelLabels = labelsJson as string[];

const byId = new Map(boards.map((board) => [board.id, board]));
export const findBoard = (id: string | null | undefined): Board | undefined => (id ? byId.get(id) : undefined);

export const kinds = [...new Set(boards.map((board) => board.kind))];
export const kindTitle = (kind: string) => (kind === "Single-board computer" ? "Computers" : `${kind}s`);

const key = (raw: string) => raw.toLowerCase().replace(/[^\p{L}\p{N}+]/gu, "");

/** Printed text, with characters that text recognition often confuses treated as equal. */
export const printKey = (raw: string) =>
  key(raw.normalize("NFD").replace(/\p{M}/gu, "")).replace(/0/g, "o").replace(/[1lı]/g, "i");

const byLabel = new Map(boards.flatMap((board) => board.labels.map((label) => [key(label), board] as const)));
const printed = new Map(boards.flatMap((board) => board.markings.map((mark) => [printKey(mark), board] as const)));
const badges = new Map(boards.flatMap((board) => (board.badges ?? []).map((badge) => [printKey(badge), board] as const)));
const covered = new Set(modelLabels.map((label) => byLabel.get(key(label))?.id));

export const resolveLabel = (label: string) => byLabel.get(key(label));
/** The scanner was trained on this part. */
export const isScannable = (board: Board) => covered.has(board.id);

/** Match a whole printed line to a known name, never a loose search. */
export function readMark(line: string): Board | undefined {
  const exact = printed.get(printKey(line));
  if (exact) return exact;
  // Leave off a revision, as in "Rev 1.1", or a year, as in "©2020".
  const base = line.replace(/\s*(?:rev\.?\s*[0-9.]+|(?:©|\(c\))\s*20[0-9]{2})\s*$/i, "");
  return base === line ? undefined : printed.get(printKey(base));
}

/** Match text on a detected part. The infinity logo beside Arduino names is often read as "OO" or "CO". */
export function readBadge(line: string): Board | undefined {
  const exact = readMark(line);
  if (exact) return exact;
  const word = line.split(/\s+/).filter(Boolean).map(printKey)
    .filter((part) => part.length > 2 || !/^[ocxyq8]*$/.test(part)).join("");
  return printed.get(word) ?? badges.get(word);
}

export function matchesQuery(board: Board, query: string): boolean {
  const values = [board.name, board.kind, board.maker, board.reference, ...board.labels, ...board.markings, ...board.interfaces, ...board.specs.map((spec) => spec.value)].map(key);
  return query.split(/\s+/).filter(Boolean).map(key).every((term) => term !== "" && values.some((value) => value.includes(term)));
}

// Pin names

export type PinRole = "power" | "ground" | "signal";

export const pinKey = (raw: string) => raw.toUpperCase().replace(/\s/g, "").replace(/[−–]/g, "-");

const GROUND = new Set(["GND", "-", "G", "VSS", "BROWN", "BLACK", "K"]);
const POWER = new Set(["VCC", "VIN", "VDD", "+", "5V", "+5V", "3.3V", "3V3", "RED", "12V", "VS", "A"]);

export function pinRole(raw: string): PinRole {
  const pin = pinKey(raw);
  return GROUND.has(pin) ? "ground" : POWER.has(pin) ? "power" : "signal";
}

const hasChoice = (label: string) => label.includes(" or ");
const firstName = (label: string) => label.split(/,| or /)[0].trim();

/** A part's connections as single names: "Brown or black" becomes "Brown", and "VSS, VDD" becomes two names. */
export const pinNames = (board: Board): string[] => (board.pins ?? []).flatMap((pin) => (hasChoice(pin.name) ? [firstName(pin.name)] : pin.name.split(",").map((name) => name.trim())));

/** The single name for a pin, so the wiring checker, wire colors and simulator all recognize it. */
export function singlePinName(id: string | null, raw: string): string {
  const pin = findBoard(id)?.pins?.find((candidate) => hasChoice(candidate.name) && pinKey(candidate.name) === pinKey(raw));
  return pin ? firstName(pin.name) : raw;
}

const labelCache = new Map<string, Map<string, string>>();

/** Every connection name in a part's pin list, with "A or B", lists and ranges spelled out. */
export function pinLabels(board: Board): Map<string, string> {
  const cached = labelCache.get(board.id);
  if (cached) return cached;
  const names = new Map<string, string>();
  const split = (text: string) => ({ word: text.replace(/\p{N}/gu, ""), number: parseInt(text.replace(/\P{N}/gu, ""), 10) });
  for (const pin of board.pins ?? []) {
    for (const label of pin.name.replaceAll(" or ", ",").split(",").map((part) => part.trim()).filter(Boolean)) {
      const entry = pinKey(label);
      const ends = entry.split("TO").map(split);
      if (ends.length === 2 && ends[0].word === ends[1].word && ends[0].number < ends[1].number) {
        for (let n = ends[0].number; n <= ends[1].number; n++) names.set(`${ends[0].word}${n}`, `${ends[0].word}${n}`);
      } else {
        names.set(entry, label);
      }
    }
  }
  labelCache.set(board.id, names);
  return names;
}
