import { printKey } from "../catalog";
import { type Point, bounds, distance, smallestRectangle } from "../geometry";
import type { PinLayout } from "../layouts";
import { type Box, overlap } from "../recognition";
import { type Brightness, alignToSockets } from "./sockets";
import type { Line } from "./text";

/** A board's corners in a picture, from 0 to 1, in the reading order of its printed name: top left first, then clockwise. */
export type Pose = Point[];
export type FoundPose = {
  corners: Pose;
  /** False when the direction is a guess or the shape doesn't fit. */
  isCertain: boolean;
  /** Part of the board is outside the picture, so its edges can't all be found. */
  isCut?: boolean;
};

export const quarterTurn = (pose: Pose): Pose => [pose[3], pose[0], pose[1], pose[2]];
export const halfTurn = (pose: Pose): Pose => quarterTurn(quarterTurn(pose));
export const boxPose = (box: Box): Pose => [{ x: box.x, y: box.y }, { x: box.x + box.w, y: box.y }, { x: box.x + box.w, y: box.y + box.h }, { x: box.x, y: box.y + box.h }];

/** A position on the board, from 0 to 1 in both directions, seen in perspective. */
export function pointOn([a, b, c, d]: Pose, u: number, v: number): Point {
  const sum = { x: a.x - b.x + c.x - d.x, y: a.y - b.y + c.y - d.y };
  const e = { x: b.x - c.x, y: b.y - c.y }, f = { x: d.x - c.x, y: d.y - c.y };
  const scale = e.x * f.y - f.x * e.y;
  if (Math.abs(scale) < 1e-9) return a;
  const g = (sum.x * f.y - f.x * sum.y) / scale, h = (e.x * sum.y - sum.x * e.y) / scale;
  const depth = g * u + h * v + 1;
  if (Math.abs(depth) < 1e-9) return a;
  return { x: ((b.x - a.x + g * b.x) * u + (d.x - a.x + h * d.x) * v + a.x) / depth, y: ((b.y - a.y + g * b.y) * u + (d.y - a.y + h * d.y) * v + a.y) / depth };
}

/** The other way round: where a picture position lies on the board. */
export function placeOn(pose: Pose, point: Point): Point {
  let u = 0.5, v = 0.5;
  // A few steps of Newton's method are exact enough for a flat board.
  for (let i = 0; i < 12; i++) {
    const at = pointOn(pose, u, v), du = pointOn(pose, u + 1e-4, v), dv = pointOn(pose, u, v + 1e-4);
    const m = [(du.x - at.x) / 1e-4, (dv.x - at.x) / 1e-4, (du.y - at.y) / 1e-4, (dv.y - at.y) / 1e-4];
    const scale = m[0] * m[3] - m[1] * m[2];
    if (Math.abs(scale) < 1e-12) break;
    const x = point.x - at.x, y = point.y - at.y;
    u += (x * m[3] - m[1] * y) / scale;
    v += (m[0] * y - x * m[2]) / scale;
  }
  return { x: u, y: v };
}

export const aspectOf = (pose: Pose) => (distance(pose[0], pose[1]) + distance(pose[3], pose[2])) / Math.max(1e-6, distance(pose[0], pose[3]) + distance(pose[1], pose[2]));

const EDGE = 320;

/** Finds a detected board's corners, then its direction from the words printed on it. Pass no box to use the whole picture. */
export function findPose(layout: PinLayout, picture: CanvasImageSource, side: number, box: Box | null, lines: Line[]): FoundPose {
  const outline = findOutline(layout, picture, side, box);
  let pose = outline ?? boxPose(box ?? { x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
  // Start with the long side the right way round, then check which way the words run.
  if (aspectOf(pose) > 1 !== layout.width > layout.height) pose = quarterTurn(pose);
  const direction = directionOf(pose, layout, lines);
  if (direction < 0) pose = halfTurn(pose);
  pose = fitted(pose, layout);
  const fit = aspectOf(pose) / (layout.width / layout.height);
  const area = box ?? bounds(pose), isCut = area.x < 0.01 || area.y < 0.01 || area.x + area.w > 0.99 || area.y + area.h > 0.99;
  if (layout.hasSockets) pose = alignToSockets(pose, layout, brightnessOf(picture));
  return { corners: pose, isCut, isCertain: !isCut && outline !== null && direction !== 0 && fit > 0.9 && fit < 1.1 };
}

function brightnessOf(picture: CanvasImageSource): Brightness {
  const size = 720, context = new OffscreenCanvas(size, size).getContext("2d", { willReadFrequently: true })!;
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, 0, 0, size, size);
  const { data } = context.getImageData(0, 0, size, size), place = (value: number) => Math.min(size - 1, Math.max(0, Math.floor(value * size)));
  return (x, y) => {
    const i = (place(y) * size + place(x)) * 4;
    return data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
  };
}

/** Move edges in where connectors stick out past the board, if that makes its shape right. */
function fitted(pose: Pose, layout: PinLayout): Pose {
  const wanted = layout.width / layout.height;
  const [left, right, top, bottom] = layout.overhang;
  let best = pose, error = Math.abs(Math.log(aspectOf(pose) / wanted));
  for (let choice = 1; choice < 16; choice++) {
    const used = [left, right, top, bottom].map((size, i) => (choice & (1 << i) ? size : 0));
    if (used.some((size, i) => choice & (1 << i) && size === 0)) continue;
    const width = layout.width + used[0] + used[1], height = layout.height + used[2] + used[3];
    const u = [used[0] / width, 1 - used[1] / width], v = [used[2] / height, 1 - used[3] / height];
    const trimmed = [pointOn(pose, u[0], v[0]), pointOn(pose, u[1], v[0]), pointOn(pose, u[1], v[1]), pointOn(pose, u[0], v[1])];
    const off = Math.abs(Math.log(aspectOf(trimmed) / wanted));
    // Only trim when it's clearly a better fit.
    if (off < error - 0.012) [best, error] = [trimmed, off];
  }
  return best;
}

/** The board's four edges, found by its color against the background. */
function findOutline(layout: PinLayout, picture: CanvasImageSource, side: number, box: Box | null): Pose | null {
  const margin = box ? 0.09 : 0;
  const left = Math.max(0, (box?.x ?? 0) - (box?.w ?? 0) * margin), top = Math.max(0, (box?.y ?? 0) - (box?.h ?? 0) * margin);
  const region = box ? { x: left, y: top, w: Math.min(1, box.x + box.w * (1 + margin)) - left, h: Math.min(1, box.y + box.h * (1 + margin)) - top } : { x: 0, y: 0, w: 1, h: 1 };
  const scale = EDGE / Math.max(region.w, region.h), width = Math.round(region.w * scale), height = Math.round(region.h * scale);
  const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })!;
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, region.x * side, region.y * side, region.w * side, region.h * side, 0, 0, width, height);
  const mask = separate(context.getImageData(0, 0, width, height).data, width, height);
  const area = largestArea(mask, width);
  if (!area || area.size < width * height * 0.12) return null;
  const start = smallestRectangle(area.edge);
  if (!start) return null;
  const corners = refine(start, area.edge).map(({ x, y }) => ({ x: region.x + x / scale, y: region.y + y / scale }));
  if (box && overlap(bounds(corners), box) < 0.6) return null;
  const aspect = aspectOf(corners), wanted = layout.width / layout.height;
  const fit = Math.max(aspect, 1 / aspect) / Math.max(wanted, 1 / wanted);
  return fit > 0.7 && fit < 1.4 ? corners : null;
}

/** Mark the pixels that don't look like the background around the edge of the picture. */
function separate(data: Uint8ClampedArray, width: number, height: number): Uint8Array {
  // Brightness counts for less than color, so soft shadows stay part of the background.
  const tone = (i: number): [number, number, number] => {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], light = 0.3 * r + 0.59 * g + 0.11 * b;
    return [light * 0.55, r - light, b - light];
  };
  const border: [number, number, number][] = [], rim = Math.max(2, Math.round(Math.min(width, height) * 0.03));
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) if (x < rim || y < rim || x >= width - rim || y >= height - rim) border.push(tone(y * width + x));
  // A few typical background colors.
  let colors = [0.1, 0.35, 0.65, 0.9].map((share) => border.toSorted((a, b) => a[0] - b[0])[Math.floor(share * (border.length - 1))]);
  const far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let spreads = colors.map(() => 0);
  for (let round = 0; round < 6; round++) {
    const groups = colors.map(() => [] as [number, number, number][]);
    for (const pixel of border) groups[colors.map((color) => far(color, pixel)).reduce((best, value, i, all) => (value < all[best] ? i : best), 0)].push(pixel);
    // Ignore small groups: the board itself may touch the edge.
    colors = colors.map((color, i) => (groups[i].length ? ([0, 1, 2].map((k) => groups[i].reduce((sum, pixel) => sum + pixel[k], 0) / groups[i].length) as [number, number, number]) : color));
    spreads = colors.map((color, i) => (groups[i].length > border.length * 0.08 ? Math.sqrt(groups[i].reduce((sum, pixel) => sum + far(color, pixel) ** 2, 0) / groups[i].length) : -1));
  }
  // A shadow has the background's color but is darker.
  const isShadow = (color: number[], pixel: number[]) => Math.hypot(color[1] - pixel[1], color[2] - pixel[2]) < 11 && pixel[0] > color[0] * 0.42 && pixel[0] < color[0] * 1.05;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) {
    const pixel = tone(i);
    mask[i] = colors.every((color, k) => spreads[k] < 0 || (far(color, pixel) > Math.max(16, Math.min(34, spreads[k] * 2.6)) && !isShadow(color, pixel))) ? 1 : 0;
  }
  return closeGaps(mask, width, height, 3);
}

/** Fill small holes, then remove small specks. */
function closeGaps(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const sweep = (from: Uint8Array, value: number, dx: number, dy: number) => {
    const to = from.slice();
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (from[y * width + x] !== value) continue;
      for (let step = -radius; step <= radius; step++) {
        const nx = x + dx * step, ny = y + dy * step;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height) to[ny * width + nx] = value;
      }
    }
    return to;
  };
  let result = mask;
  for (const value of [1, 0, 0, 1]) result = sweep(sweep(result, value, 1, 0), value, 0, 1);
  return result;
}

function largestArea(mask: Uint8Array, width: number): { edge: Point[]; size: number } | null {
  const seen = new Uint8Array(mask.length), stack: number[] = [];
  let best: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const area: number[] = [];
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const at = stack.pop()!, x = at % width;
      area.push(at);
      for (const next of [x > 0 ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width]) {
        if (next >= 0 && next < mask.length && mask[next] && !seen[next]) {
          seen[next] = 1;
          stack.push(next);
        }
      }
    }
    if (area.length > best.length) best = area;
  }
  if (!best.length) return null;
  const inside = new Uint8Array(mask.length);
  for (const at of best) inside[at] = 1;
  // Points where the area meets something else, on its inside and outside.
  const edge = best.filter((at) => {
    const x = at % width;
    return x === 0 || x === width - 1 || at < width || at >= mask.length - width || !inside[at - 1] || !inside[at + 1] || !inside[at - width] || !inside[at + width];
  }).map((at) => ({ x: (at % width) + 0.5, y: Math.floor(at / width) + 0.5 }));
  return { edge, size: best.length };
}

/** Fit a straight line to each side, so a tilted board keeps its perspective and connectors that stick out are ignored. */
function refine(corners: Point[], edge: Point[]): Point[] {
  const lines = corners.map((a, i) => {
    const b = corners[(i + 1) % 4], length = distance(a, b), depth = distance(b, corners[(i + 2) % 4]);
    const along = { x: (b.x - a.x) / length, y: (b.y - a.y) / length }, inward = { x: -along.y, y: along.x };
    // The outermost point at each position along this side.
    const bins = new Map<number, number>();
    for (const point of edge) {
      const u = (point.x - a.x) * along.x + (point.y - a.y) * along.y, v = (point.x - a.x) * inward.x + (point.y - a.y) * inward.y;
      if (u < length * 0.03 || u > length * 0.97 || v > depth * 0.3) continue;
      const bin = Math.round(u);
      if (v < (bins.get(bin) ?? Infinity)) bins.set(bin, v);
    }
    const profile = [...bins];
    const near = Math.max(1.3, depth * 0.011);
    let best = { a: 0, b: 0, votes: 0, value: 0 };
    for (let i = 0; i < profile.length; i += Math.max(1, Math.floor(profile.length / 40))) {
      for (let j = i + 1; j < profile.length; j += Math.max(1, Math.floor(profile.length / 40))) {
        const span = profile[j][0] - profile[i][0];
        if (Math.abs(span) < length * 0.3) continue;
        const slope = (profile[j][1] - profile[i][1]) / span, offset = profile[i][1] - slope * profile[i][0];
        if (Math.abs(slope) > 0.3) continue;
        const votes = profile.reduce((sum, [u, v]) => sum + (Math.abs(v - offset - slope * u) < near ? 1 : 0), 0);
        // Prefer a square corner unless the picture clearly shows a slant.
        const value = votes * (1 - Math.abs(slope) * 2.5);
        if (value > best.value) best = { a: offset, b: slope, votes, value };
      }
    }
    if (best.votes < profile.length * 0.4) best = { a: 0, b: 0, votes: 0, value: 0 };
    const at = (u: number) => ({ x: a.x + along.x * u + inward.x * (best.a + best.b * u), y: a.y + along.y * u + inward.y * (best.a + best.b * u) });
    return [at(0), at(length)];
  });
  const meet = ([a, b]: Point[], [c, d]: Point[]): Point | null => {
    const scale = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
    if (Math.abs(scale) < 1e-6) return null;
    const p = a.x * b.y - a.y * b.x, q = c.x * d.y - c.y * d.x;
    return { x: (p * (c.x - d.x) - (a.x - b.x) * q) / scale, y: (p * (c.y - d.y) - (a.y - b.y) * q) / scale };
  };
  const fitted = corners.map((corner, i) => meet(lines[(i + 3) % 4], lines[i]) ?? corner);
  const size = Math.max(distance(corners[0], corners[1]), distance(corners[1], corners[2]));
  return fitted.every((corner, i) => distance(corner, corners[i]) < size * 0.35) ? fitted : corners;
}

const OTHER_LABELS: Record<string, string> = { TX1: "D1", RX0: "D0", "3V3": "3.3V", REF: "AREF" };

/** Above zero when the board's printed words read upright in this pose, below zero when they're upside down. */
export function directionOf(pose: Pose, layout: PinLayout, lines: Line[]): number {
  const across = { x: pose[1].x - pose[0].x, y: pose[1].y - pose[0].y }, length = Math.hypot(across.x, across.y);
  const spots = new Map<string, { x: number; y: number }>();
  for (const pin of layout.pins) if (layout.pins.filter((other) => other.name === pin.name).length === 1) spots.set(printKey(pin.name), pin);
  for (const [label, name] of Object.entries(OTHER_LABELS)) {
    const pin = layout.pins.find((candidate) => candidate.name === name);
    if (pin) spots.set(printKey(label), pin);
  }
  const words = layout.words.map(printKey), downWords = (layout.downWords ?? []).map(printKey);
  const down = { x: pose[3].x - pose[0].x, y: pose[3].y - pose[0].y }, depth = Math.hypot(down.x, down.y);
  return lines.reduce((total, line) => {
    const key = printKey(line.text), middle = { x: (line.corners[0].x + line.corners[2].x) / 2, y: (line.corners[0].y + line.corners[2].y) / 2 };
    const place = placeOn(pose, middle);
    if (line.score < 0.5 || place.x < -0.1 || place.x > 1.1 || place.y < -0.1 || place.y > 1.1) return total;
    if (words.some((word) => key.includes(word))) {
      const run = { x: line.corners[1].x - line.corners[0].x, y: line.corners[1].y - line.corners[0].y };
      const same = (run.x * across.x + run.y * across.y) / (Math.hypot(run.x, run.y) * length);
      // Words that run up or down the board say nothing about its direction.
      if (Math.abs(same) > 0.8) return total + same * line.score;
    }
    if (downWords.some((word) => key.includes(word))) {
      const run = { x: line.corners[1].x - line.corners[0].x, y: line.corners[1].y - line.corners[0].y };
      const same = (run.x * down.x + run.y * down.y) / (Math.hypot(run.x, run.y) * depth);
      if (Math.abs(same) > 0.8) return total + same * line.score;
    }
    // Each pin label sits beside its pin, whatever direction the maker printed the name in.
    const pin = words.length ? undefined : spots.get(key);
    if (!pin) return total;
    const here = Math.hypot(place.x - pin.x, place.y - pin.y), turned = Math.hypot(place.x - (1 - pin.x), place.y - (1 - pin.y));
    return Math.min(here, turned) < 0.25 ? total + (turned - here) : total;
  }, 0);
}
