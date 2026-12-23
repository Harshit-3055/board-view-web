"use client";

import { type Box, type Mark, type Reading, type ScanResult, NameTracker, PHOTO_SCORE, Stabilizer, merge, readPhoto, readingsIn } from "./recognition";
import { shapes, texts } from "./vision/client";
import type { Backend } from "./vision/runtime";

/** A square picture that has been scanned. */
export type Still = { canvas: HTMLCanvasElement; url: string };

const FRAME = 960;
const PHOTO = 2048;

export function newCanvas(side: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  return [canvas, context];
}

export async function toStill(canvas: HTMLCanvasElement): Promise<Still> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("The picture couldn't be kept.");
  return { canvas, url: URL.createObjectURL(blob) };
}

let backend: Promise<Backend | "ready"> | undefined;

/** Download and start the scanner. The browser keeps it for next time. */
export async function prepareScanner(): Promise<Backend> {
  backend ??= shapes.ask({ type: "prepare", what: "shapes" }).catch((error) => { backend = undefined; throw error; });
  const ready = await backend;
  // Printed names can follow a moment later.
  void texts.ask({ type: "prepare", what: "text" }).catch(() => {});
  return ready as Backend;
}

/** Fit a whole photo in a square. The margins use the same gray as the model's training images. */
export async function openPhoto(file: Blob): Promise<HTMLCanvasElement> {
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This browser can't open that photo. Save it as a JPEG or PNG and try again.");
  }
  const scale = Math.min(1, PHOTO / Math.max(picture.width, picture.height));
  const w = Math.round(picture.width * scale), h = Math.round(picture.height * scale), side = Math.max(w, h);
  const [canvas, context] = newCanvas(side);
  context.fillStyle = "rgb(114 114 114)";
  context.fillRect(0, 0, side, side);
  // Transparent cutouts would otherwise turn gray, which hides the board.
  context.fillStyle = "white";
  context.fillRect((side - w) / 2, (side - h) / 2, w, h);
  context.drawImage(picture, (side - w) / 2, (side - h) / 2, w, h);
  picture.close();
  return canvas;
}

/** Find every part in a photo. */
export async function scanPhoto(canvas: HTMLCanvasElement): Promise<ScanResult> {
  const copy = () => createImageBitmap(canvas);
  const [seen, marks] = await Promise.all([
    copy().then((picture) => shapes.ask({ type: "shapes", picture })),
    // Shapes are enough if the text reader can't start.
    copy().then((picture) => texts.ask({ type: "text", picture })).catch((): Mark[] => []),
  ]);
  let objects = seen;
  if (!objects.some((object) => object.score >= PHOTO_SCORE)) {
    // Small parts can be missed at full size, so look again at the middle.
    const closer = await copy().then((picture) => shapes.ask({ type: "shapes", picture, zoomed: true }));
    if (closer.some((object) => object.score >= PHOTO_SCORE)) objects = closer;
  }
  // Small print is easier to read up close, so look again at parts without a name.
  const unnamed = readingsIn(readPhoto(merge(objects, marks))).filter((reading) => reading.evidence === "shape").slice(0, 3);
  const closeUps = await Promise.all(unnamed.map(async ({ box }) => texts.ask({ type: "text", picture: await copy(), region: around(box), limit: 40 }).catch((): Mark[] => [])));
  return readPhoto(merge(objects, [...marks, ...closeUps.flat()]));
}

export async function findPins(canvas: HTMLCanvasElement, reading: Reading) {
  return texts.ask({ type: "pose", picture: await createImageBitmap(canvas), board: reading.board.id, box: reading.isLettering ? null : reading.box });
}

/** Looks at camera pictures one after another until it's stopped. */
export class LiveScan {
  private isOn = true;
  private isReading = false;
  private last?: { canvas: HTMLCanvasElement; result: ScanResult };
  private readonly filter: Stabilizer;
  private readonly names: NameTracker;
  private readonly frame = newCanvas(FRAME);
  zoom = 1;

  constructor(private readonly video: HTMLVideoElement, isFast: boolean, private readonly show: (result: ScanResult) => void, private readonly fail: (error: Error) => void) {
    // Without a graphics chip, pictures arrive about once a second, so two in a row are enough.
    this.filter = isFast ? new Stabilizer() : new Stabilizer(2, 3.5);
    this.names = new NameTracker(isFast ? 0.6 : 3.5);
    void this.run();
  }

  stop() { this.isOn = false; }

  /** The last picture and what was found in it. */
  async freeze(): Promise<{ still: Still; result: ScanResult } | null> {
    const last = this.last;
    this.stop();
    return last ? { still: await toStill(last.canvas), result: last.result } : null;
  }

  private async run() {
    let next = 0, failures = 0;
    while (this.isOn) {
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, next - performance.now())));
      await new Promise((resolve) => requestAnimationFrame(resolve));
      if (!this.isOn) return;
      next = performance.now() + 100;
      const { videoWidth: width, videoHeight: height } = this.video;
      if (!width || this.video.readyState < 2) continue;
      // The same centered square that's on screen.
      const side = Math.min(width, height) / this.zoom, [canvas, context] = this.frame;
      context.drawImage(this.video, (width - side) / 2, (height - side) / 2, side, side, 0, 0, FRAME, FRAME);
      try {
        const time = performance.now() / 1000;
        const objects = await shapes.ask({ type: "shapes", picture: await createImageBitmap(canvas) });
        if (!this.isOn) return;
        const result = this.filter.push(this.names.apply(objects, performance.now() / 1000), performance.now() / 1000);
        this.keep(canvas, result);
        this.show(result);
        void this.readNames(canvas, objects, time);
        failures = 0;
      } catch (error) {
        if (!this.isOn) return;
        // One dropped picture is fine. Several in a row mean the scanner has stopped.
        if (++failures >= 3) {
          this.stop();
          this.fail(error instanceof Error ? error : new Error("The scanner stopped."));
        }
      }
    }
  }

  private keep(canvas: HTMLCanvasElement, result: ScanResult) {
    const [copy, context] = this.last ? [this.last.canvas, this.last.canvas.getContext("2d")!] : newCanvas(FRAME);
    context.drawImage(canvas, 0, 0);
    this.last = { canvas: copy, result };
  }

  private async readNames(canvas: HTMLCanvasElement, objects: Reading[], time: number) {
    if (this.isReading || !this.names.wantsText(time, objects.length > 0)) return;
    this.isReading = true;
    try {
      // Look on the part in the middle, or everywhere when no part is found.
      const middle = objects.toSorted((a, b) => fromMiddle(a.box) - fromMiddle(b.box))[0];
      const marks = await texts.ask({ type: "text", picture: await createImageBitmap(canvas), region: middle && around(middle.box), limit: 14 });
      // Ignore text from a picture that's long gone.
      if (this.isOn && performance.now() / 1000 - time < 6) this.names.learn(merge(objects, marks), objects, performance.now() / 1000);
    } catch {
      // Shapes keep working without the text reader.
    } finally {
      this.isReading = false;
    }
  }
}

const fromMiddle = (box: Box) => Math.hypot(box.x + box.w / 2 - 0.5, box.y + box.h / 2 - 0.5);

function around(box: Box): Box {
  const x = Math.max(0, box.x - 0.02), y = Math.max(0, box.y - 0.02);
  return { x, y, w: Math.min(1, box.x + box.w + 0.02) - x, h: Math.min(1, box.y + box.h + 0.02) - y };
}
