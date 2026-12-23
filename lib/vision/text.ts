import type * as Ort from "onnxruntime-web";
import characters from "@/data/characters.json";
import { readBadge, readMark, printKey } from "../catalog";
import { type Point, bounds, distance, smallestRectangle } from "../geometry";
import type { Box, Mark } from "../recognition";
import { openModel } from "./runtime";

/** A line of text and where it lies, from 0 to 1. Corners follow the reading direction, starting at the top left. */
export type Line = { text: string; score: number; corners: Point[] };

const LONG_SIDE = 960;
const HEIGHT = 48;
const MAX_WIDTH = 480;

/** Reads text in a picture at any angle, with PaddleOCR's small models. */
export class TextReader {
  private constructor(private readonly ort: typeof Ort, private readonly finder: Ort.InferenceSession, private readonly reader: Ort.InferenceSession) {}

  static async open(): Promise<TextReader> {
    // These small models change size with every picture, which the processor handles better than the graphics chip.
    const [finder, reader] = await Promise.all([openModel("/models/text-finder.onnx", "wasm"), openModel("/models/text-reader.onnx", "wasm")]);
    return new TextReader(finder.ort, finder.session, reader.session);
  }

  /** Read one region of a picture. The largest lines come first when there are more than `limit`. */
  async read(picture: CanvasImageSource, size: { width: number; height: number }, region: Box = { x: 0, y: 0, w: 1, h: 1 }, limit = 60): Promise<Line[]> {
    const area = { x: region.x * size.width, y: region.y * size.height, w: region.w * size.width, h: region.h * size.height };
    const places = (await this.locate(picture, area)).sort((a, b) => distance(b[0], b[3]) * distance(b[0], b[1]) - distance(a[0], a[3]) * distance(a[0], a[1])).slice(0, limit);
    const lines: Line[] = [];
    // Similar lengths go together, so short lines aren't padded much.
    const queue = places.map((corners) => ({ corners, width: lineWidth(corners) })).sort((a, b) => a.width - b.width);
    for (let start = 0; start < queue.length; start += 6) {
      const batch = queue.slice(start, start + 6);
      // Text can be upside down, so read each line both ways and keep the better one.
      const both = [...batch.map(({ corners }) => corners), ...batch.map(({ corners }) => [corners[2], corners[3], corners[0], corners[1]])];
      const texts = await this.recognize(picture, both, batch[batch.length - 1].width);
      batch.forEach(({ corners }, i) => {
        const upright = texts[i], flipped = texts[i + batch.length];
        const [answer, order] = upright.score >= flipped.score ? [upright, corners] : [flipped, both[i + batch.length]];
        if (answer.text) lines.push({ ...answer, corners: order.map(({ x, y }) => ({ x: x / size.width, y: y / size.height })) });
      });
    }
    return lines;
  }

  /** Rectangles around lines of text, in picture pixels. */
  private async locate(picture: CanvasImageSource, area: Box): Promise<Point[][]> {
    const scale = Math.min(LONG_SIDE / Math.max(area.w, area.h), 3);
    const width = Math.max(32, Math.round((area.w * scale) / 32) * 32), height = Math.max(32, Math.round((area.h * scale) / 32) * 32);
    const context = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })!;
    context.imageSmoothingQuality = "high";
    context.drawImage(picture, area.x, area.y, area.w, area.h, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    const plane = width * height, input = new Float32Array(plane * 3);
    const mean = [0.485, 0.456, 0.406], spread = [0.229, 0.224, 0.225];
    // The model was trained on blue, green, red.
    for (let channel = 0; channel < 3; channel++) {
      for (let i = 0; i < plane; i++) input[channel * plane + i] = (data[i * 4 + 2 - channel] / 255 - mean[channel]) / spread[channel];
    }
    const output = await this.finder.run({ [this.finder.inputNames[0]]: new this.ort.Tensor("float32", input, [1, 3, height, width]) });
    const heat = output[this.finder.outputNames[0]].data as Float32Array;
    return blobs(heat, width, height).flatMap(({ edge, score, count }) => {
      if (score < 0.55 || count < 24) return [];
      const corners = smallestRectangle(edge);
      if (!corners) return [];
      const w = distance(corners[0], corners[1]), h = distance(corners[0], corners[3]);
      if (Math.min(w, h) < 3) return [];
      // The heat map covers the middle of the letters, so grow each rectangle to the full line.
      const grow = ((w * h) / (2 * (w + h))) * 1.6;
      const grown = grownBy(corners, grow).map(({ x, y }) => ({ x: area.x + (x / width) * area.w, y: area.y + (y / height) * area.h }));
      // Start with the long side as the reading direction.
      return [w >= h * 0.9 ? grown : [grown[3], grown[0], grown[1], grown[2]]];
    });
  }

  private async recognize(picture: CanvasImageSource, places: Point[][], width: number): Promise<{ text: string; score: number }[]> {
    const canvas = new OffscreenCanvas(width, HEIGHT);
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.imageSmoothingQuality = "high";
    const plane = width * HEIGHT, input = new Float32Array(places.length * 3 * plane);
    places.forEach(([a, b, , d], index) => {
      const across = distance(a, b), down = distance(a, d), own = Math.min(width, lineWidth([a, b, b, d]));
      const angle = Math.atan2(b.y - a.y, b.x - a.x), sx = own / across, sy = HEIGHT / down;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.fillStyle = "#808080";
      context.fillRect(0, 0, width, HEIGHT);
      context.beginPath();
      context.rect(0, 0, own, HEIGHT);
      context.save();
      context.clip();
      // Turn and stretch the picture so that this line lies flat.
      context.setTransform(Math.cos(angle) * sx, -Math.sin(angle) * sy, Math.sin(angle) * sx, Math.cos(angle) * sy,
        -(a.x * Math.cos(angle) + a.y * Math.sin(angle)) * sx, (a.x * Math.sin(angle) - a.y * Math.cos(angle)) * sy);
      context.drawImage(picture, 0, 0);
      context.restore();
      const { data } = context.getImageData(0, 0, width, HEIGHT);
      for (let channel = 0; channel < 3; channel++) {
        const start = (index * 3 + channel) * plane;
        for (let i = 0; i < plane; i++) input[start + i] = data[i * 4 + 2 - channel] / 127.5 - 1;
      }
    });
    const output = await this.reader.run({ [this.reader.inputNames[0]]: new this.ort.Tensor("float32", input, [places.length, 3, HEIGHT, width]) });
    const { data, dims } = output[this.reader.outputNames[0]];
    return places.map((_, index) => spell(data as Float32Array, index * dims[1] * dims[2], dims[1], dims[2]));
  }
}

const lineWidth = (corners: Point[]) => Math.max(48, Math.min(MAX_WIDTH, Math.ceil(((distance(corners[0], corners[1]) / distance(corners[0], corners[3])) * HEIGHT) / 16) * 16));

function grownBy(corners: Point[], amount: number): Point[] {
  const unit = (from: Point, to: Point) => ({ x: (to.x - from.x) / distance(from, to), y: (to.y - from.y) / distance(from, to) });
  const across = unit(corners[0], corners[1]), down = unit(corners[0], corners[3]);
  return corners.map((corner, i) => {
    const u = i === 0 || i === 3 ? -amount : amount, v = i < 2 ? -amount : amount;
    return { x: corner.x + across.x * u + down.x * v, y: corner.y + across.y * u + down.y * v };
  });
}

/** Connected areas of a heat map above 0.3, with the outer points of each row. */
function blobs(heat: Float32Array, width: number, height: number) {
  const seen = new Uint8Array(heat.length), found: { edge: Point[]; score: number; count: number }[] = [], stack: number[] = [];
  for (let start = 0; start < heat.length; start++) {
    if (seen[start] || heat[start] <= 0.3) continue;
    const rows = new Map<number, [number, number]>();
    let sum = 0, count = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const at = stack.pop()!, x = at % width, y = (at - x) / width, row = rows.get(y);
      sum += heat[at];
      count++;
      if (!row) rows.set(y, [x, x]);
      else if (x < row[0]) row[0] = x;
      else if (x > row[1]) row[1] = x;
      for (const next of [x > 0 ? at - 1 : -1, x < width - 1 ? at + 1 : -1, y > 0 ? at - width : -1, y < height - 1 ? at + width : -1]) {
        if (next >= 0 && !seen[next] && heat[next] > 0.3) {
          seen[next] = 1;
          stack.push(next);
        }
      }
    }
    const edge = [...rows].flatMap(([y, [left, right]]) => [{ x: left, y }, { x: right + 1, y }, { x: left, y: y + 1 }, { x: right + 1, y: y + 1 }]);
    found.push({ edge, score: sum / count, count });
  }
  return found;
}

/** Turn the reader's scores into text. Position 0 means "no letter", and repeats count once. */
function spell(data: Float32Array, start: number, steps: number, classes: number): { text: string; score: number } {
  let text = "", total = 0, letters = 0, last = 0;
  for (let step = 0; step < steps; step++) {
    let best = 0, score = -Infinity;
    for (let c = 0, at = start + step * classes; c < classes; c++) if (data[at + c] > score) [best, score] = [c, data[at + c]];
    if (best !== 0 && best !== last) {
      text += characters[best - 1] ?? " ";
      total += score;
      letters++;
    }
    last = best;
  }
  return { text: text.trim(), score: letters ? total / letters : 0 };
}

/** Catalog names among the lines. */
export function marksIn(lines: Line[]): Mark[] {
  return lines.flatMap((line) => {
    if (line.score < 0.5) return [];
    // The infinity logo beside Arduino names reads as "OO" and sticks to the name.
    const text = readBadge(line.text) ? line.text : line.text.replace(/^[O0CQX8∞]{1,3}(?=[A-Z]{3})/i, "");
    const board = readBadge(text);
    if (!board) return [];
    return [{ board, text, score: line.score, box: bounds(line.corners), standsAlone: line.score >= 0.7 && Boolean(readMark(text)) && printKey(text).length > 3 }];
  });
}
