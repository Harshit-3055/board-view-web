import { type Board, printKey } from "./catalog";

/** A rectangle in a square picture, from 0 to 1, with the origin at the top left. */
export type Box = { x: number; y: number; w: number; h: number };

/** A part found in a picture. */
export type Reading = {
  board: Board;
  label: string;
  score: number;
  box: Box;
  /** Found by its shape, or by the name printed on it. */
  evidence: "shape" | "print";
  /** Another part scored almost as high in the same place. */
  contested?: boolean;
  /** The box covers only the lettering, because no part was detected around it. */
  isLettering?: boolean;
};

/** A catalog name read from the board itself. */
export type Mark = {
  board: Board;
  text: string;
  score: number;
  box: Box;
  /** The full name is distinctive enough to count without a detected part. */
  standsAlone: boolean;
};

export type ScanResult =
  | { type: "searching" | "confirming" | "uncertain" }
  | { type: "match"; reading: Reading }
  /** Separate parts in one photo, strongest first. */
  | { type: "several"; readings: Reading[] };

/** A printed name, or a score near the model's best validation threshold of 0.72. */
export const isSure = (reading: Reading) => reading.evidence === "print" || (reading.score >= 0.75 && !reading.contested);

const area = (box: Box) => Math.max(0, box.w) * Math.max(0, box.h);
const shared = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Intersection over union. */
export function overlap(a: Box, b: Box): number {
  const common = shared(a, b);
  return common / Math.max(1e-6, area(a) + area(b) - common);
}

const center = (box: Box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
const contains = (box: Box, point: { x: number; y: number }, margin = 0) =>
  point.x >= box.x - margin && point.x <= box.x + box.w + margin && point.y >= box.y - margin && point.y <= box.y + box.h + margin;

/** Two boxes on the same object, including a smaller duplicate of the same part. */
export function samePlace(a: Reading, b: Reading): boolean {
  return overlap(a.box, b.box) > 0.45 || (a.board.id === b.board.id && shared(a.box, b.box) > Math.min(area(a.box), area(b.box)) * 0.6);
}

const carriedByAny = (hosts: Board[], id: string) => hosts.some((host) => host.carries?.includes(id));

/** Combine what a part looks like with what is printed on it. The print wins, because look-alike boards often carry their name. */
export function merge(objects: Reading[], marks: Mark[]): Reading[] {
  const owned = new Map<Reading, Mark[]>();
  const loose: Mark[] = [];
  for (const mark of marks) {
    const owner = objects.filter((object) => contains(object.box, center(mark.box), 0.02)).sort((a, b) => area(a.box) - area(b.box))[0];
    if (owner) owned.set(owner, [...(owned.get(owner) ?? []), mark]);
    else if (mark.standsAlone) loose.push(mark);
  }
  const checked = objects.map((object) => nameFrom(object, owned.get(object) ?? []));
  const named = checked.filter((reading) => reading.evidence === "print");
  const result = [...named, ...checked.filter((reading) => reading.evidence === "shape" && !named.some((other) => samePlace(other, reading)))];
  for (const mark of loose.toSorted((a, b) => b.score - a.score)) {
    if (carriedByAny(loose.map((other) => other.board), mark.board.id)) continue;
    if (result.some((reading) => reading.evidence === "print" && reading.board.id === mark.board.id)) continue;
    result.push({ board: mark.board, label: mark.text, score: mark.score, box: mark.box, evidence: "print", isLettering: true });
  }
  return result;
}

function nameFrom(object: Reading, marks: Mark[]): Reading {
  const readable = marks.filter((mark) => {
    // "GND" can read as "UNO" upside down. Pin labels are tiny, while board names are not.
    const isShort = printKey(mark.text).length <= 3;
    return !isShort || mark.board.id === object.board.id || Math.min(mark.box.w, mark.box.h) >= Math.max(object.box.w, object.box.h) * 0.04;
  });
  const hosts = [...readable.map((mark) => mark.board), object.board];
  const names = readable.filter((mark) => !carriedByAny(hosts, mark.board.id));
  const best = names.toSorted((a, b) => b.score - a.score)[0];
  if (!best || names.some((mark) => mark.board.id !== best.board.id)) return object;
  return { board: best.board, label: best.text, score: Math.max(object.score, best.score), box: object.box, evidence: "print" };
}

const MINIMUM_SCORE = 0.5;
export const PHOTO_SCORE = 0.4;

const usable = (readings: Reading[]) =>
  readings.filter((reading) => area(reading.box) > 0 && Number.isFinite(reading.score) && reading.score >= 0.25)
    .sort((a, b) => Number(b.evidence === "print") - Number(a.evidence === "print") || b.score - a.score);

const areRivals = (a: Reading, b: Reading) => a.evidence === "shape" && a.board.id !== b.board.id && samePlace(a, b) && a.score - b.score < 0.12;

/** Waits for the same part in several camera frames before naming it. */
export class Stabilizer {
  private previous?: Reading;
  private lastTime = 0;
  private streak = 0;

  constructor(private readonly requiredHits = 3, private readonly maxGap = 0.8) {}

  reset() {
    this.previous = undefined;
    this.streak = 0;
  }

  push(readings: Reading[], time: number): ScanResult {
    const ordered = usable(readings);
    if (!ordered.length) {
      this.reset();
      return { type: "searching" };
    }
    // Never combine votes across physical objects. Prefer the one in the middle of the frame.
    const strong = ordered.filter((reading) => reading.evidence === "print" || reading.score >= MINIMUM_SCORE);
    const centered = strong.filter((reading) => contains(reading.box, { x: 0.5, y: 0.5 }));
    const candidates = centered.length ? centered : strong;
    const pick = candidates[0];
    if (!pick || !candidates.every((reading) => samePlace(reading, pick)) || ordered.some((reading) => areRivals(pick, reading))) {
      this.reset();
      return { type: "uncertain" };
    }
    const last = this.previous;
    const isSame = last && time >= this.lastTime && time - this.lastTime <= this.maxGap && last.board.id === pick.board.id && overlap(last.box, pick.box) >= 0.35;
    this.streak = isSame ? this.streak + 1 : 1;
    this.previous = pick;
    this.lastTime = time;
    return this.streak >= this.requiredHits ? { type: "match", reading: pick } : { type: "confirming" };
  }
}

/** A photo is a single observation, so list every separate part in it. */
export function readPhoto(readings: Reading[]): ScanResult {
  const ordered = usable(readings);
  const parts: Reading[] = [];
  for (const reading of ordered) {
    const same = parts.findIndex((part) => samePlace(part, reading));
    if (same >= 0) {
      if (areRivals(parts[same], reading)) parts[same] = { ...parts[same], contested: true };
    } else if (reading.evidence === "print" || reading.score >= PHOTO_SCORE) parts.push(reading);
  }
  if (!parts.length) return { type: ordered.length ? "uncertain" : "searching" };
  return parts.length === 1 ? { type: "match", reading: parts[0] } : { type: "several", readings: parts };
}

export const readingsIn = (result: ScanResult): Reading[] => (result.type === "match" ? [result.reading] : result.type === "several" ? result.readings : []);

/** Reading text is slower than detecting shapes, so read it occasionally and keep the name attached to its part between readings. */
export class NameTracker {
  private name?: Reading;
  private isLoose = false;
  private seen = 0;
  private confirmed = 0;
  private lastRead = -Infinity;
  /** Quarter turn to try next. It stays put while it keeps finding a name. */
  turn = 0;

  /** Seconds a part may be out of sight before its name is dropped. Slow phones need longer. */
  constructor(private readonly patience = 0.6) {}

  reset() {
    this.name = undefined;
    this.lastRead = -Infinity;
    this.turn = 0;
  }

  wantsText(time: number, hasObjects: boolean): boolean {
    const interval = this.name && !this.isLoose ? 1.5 : hasObjects || this.name ? 0.45 : 1;
    return time - this.lastRead >= interval;
  }

  learn(readings: Reading[], objects: Reading[], time: number) {
    this.lastRead = time;
    const fromMiddle = (reading: Reading) => Math.hypot(center(reading.box).x - 0.5, center(reading.box).y - 0.5);
    const fresh = readings.filter((reading) => reading.evidence === "print").sort((a, b) => fromMiddle(a) - fromMiddle(b))[0];
    if (!fresh) {
      this.turn = (this.turn + 1) % 4;
      return;
    }
    this.name = fresh;
    this.isLoose = !objects.some((object) => object.box === fresh.box);
    this.seen = time;
    this.confirmed = time;
  }

  apply(objects: Reading[], time: number): Reading[] {
    const { name } = this;
    if (!name) return objects;
    if (time - this.seen > (this.isLoose ? Math.max(1, this.patience) : this.patience) || time - this.confirmed > 6) {
      this.name = undefined;
      return objects;
    }
    if (this.isLoose) return [...objects, name];
    const part = objects.filter((object) => overlap(object.box, name.box) >= 0.35).sort((a, b) => overlap(b.box, name.box) - overlap(a.box, name.box))[0];
    if (!part) return objects;
    const current = { ...name, box: part.box };
    this.name = current;
    this.seen = time;
    return [current, ...objects.filter((object) => !samePlace(object, current))];
  }
}
