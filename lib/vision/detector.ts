import type * as Ort from "onnxruntime-web";
import { modelLabels, resolveLabel } from "../catalog";
import { type Box, type Reading, overlap } from "../recognition";
import { type Backend, openModel } from "./runtime";

const SIZE = 640;
const MINIMUM_SCORE = 0.25;
const SAME_PART = 0.5;

/** Finds parts by their shape. */
export class Detector {
  private constructor(private readonly ort: typeof Ort, private readonly session: Ort.InferenceSession, readonly backend: Backend) {}

  static async open(prefer?: Backend): Promise<Detector> {
    const { ort, session, backend } = await openModel("/models/detector.onnx", prefer);
    const detector = new Detector(ort, session, backend);
    // The first run prepares the model. A graphics chip that returns nonsense is no use, so check that too.
    const probe = await detector.run(new Float32Array(3 * SIZE * SIZE).fill(0.45));
    if (backend === "webgpu" && !probe.every(Number.isFinite)) return Detector.open("wasm");
    return detector;
  }

  /** Detect parts in one region of a square picture, and return their boxes relative to the whole picture. */
  async find(picture: CanvasImageSource, side: number, region: Box = { x: 0, y: 0, w: 1, h: 1 }): Promise<Reading[]> {
    const canvas = new OffscreenCanvas(SIZE, SIZE);
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.imageSmoothingQuality = "high";
    context.drawImage(picture, region.x * side, region.y * side, region.w * side, region.h * side, 0, 0, SIZE, SIZE);
    const { data } = context.getImageData(0, 0, SIZE, SIZE);
    const input = new Float32Array(3 * SIZE * SIZE);
    for (let i = 0, plane = SIZE * SIZE; i < plane; i++) {
      input[i] = data[i * 4] / 255;
      input[i + plane] = data[i * 4 + 1] / 255;
      input[i + plane * 2] = data[i * 4 + 2] / 255;
    }
    return decode(await this.run(input)).map((reading) => ({
      ...reading, box: { x: region.x + reading.box.x * region.w, y: region.y + reading.box.y * region.h, w: reading.box.w * region.w, h: reading.box.h * region.h },
    }));
  }

  private async run(input: Float32Array): Promise<Float32Array> {
    const output = await this.session.run({ [this.session.inputNames[0]]: new this.ort.Tensor("float32", input, [1, 3, SIZE, SIZE]) });
    return output[this.session.outputNames[0]].data as Float32Array;
  }
}

/** The model gives 8,400 candidates: a center, a size and one score for each class. */
function decode(output: Float32Array): Reading[] {
  const count = output.length / (4 + modelLabels.length);
  const found: (Reading & { kind: number })[] = [];
  for (let i = 0; i < count; i++) {
    let kind = 0, score = 0, second = 0;
    for (let c = 0; c < modelLabels.length; c++) {
      const value = output[(4 + c) * count + i];
      if (value > score) [kind, second, score] = [c, score, value];
      else if (value > second) second = value;
    }
    if (score < MINIMUM_SCORE) continue;
    const board = resolveLabel(modelLabels[kind]);
    if (!board) continue;
    const [x, y, w, h] = [0, 1, 2, 3].map((row) => output[row * count + i] / SIZE);
    const left = Math.max(0, x - w / 2), top = Math.max(0, y - h / 2);
    const box = { x: left, y: top, w: Math.min(1, x + w / 2) - left, h: Math.min(1, y + h / 2) - top };
    found.push({ board, label: modelLabels[kind], score, box, evidence: "shape", contested: second > score * 0.7, kind });
  }
  // Keep the strongest of several boxes around the same part.
  found.sort((a, b) => b.score - a.score);
  const kept: typeof found = [];
  for (const candidate of found) if (!kept.some((other) => other.kind === candidate.kind && overlap(other.box, candidate.box) > SAME_PART)) kept.push(candidate);
  return kept.map(({ board, label, score, box, evidence, contested }) => ({ board, label, score, box, evidence, contested }));
}
