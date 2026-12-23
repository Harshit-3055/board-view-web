import { layoutFor } from "../layouts";
import type { Box, Mark, Reading } from "../recognition";
import { Detector } from "./detector";
import { type FoundPose, findPose } from "./pose";
import type { Backend } from "./runtime";
import { TextReader, marksIn } from "./text";

/** What the page can ask for. Pictures are square and handed over, so they can't be used again afterwards. */
export type Request =
  | { type: "prepare"; what: "shapes" | "text" }
  | { type: "shapes"; picture: ImageBitmap; zoomed?: boolean }
  | { type: "text"; picture: ImageBitmap; region?: Box; limit?: number }
  | { type: "pose"; picture: ImageBitmap; board: string; box: Box | null };
export type Answers = {
  prepare: Backend | "ready";
  shapes: Reading[];
  text: Mark[];
  pose: FoundPose;
};

let detector: Promise<Detector> | undefined;
let reader: Promise<TextReader> | undefined;

/** Load once, and try again after a failed download. */
const shapes = () => (detector ??= Detector.open().catch((error) => { detector = undefined; throw error; }));
const text = () => (reader ??= TextReader.open().catch((error) => { reader = undefined; throw error; }));

async function answer(request: Request): Promise<Answers[Request["type"]]> {
  switch (request.type) {
    case "prepare":
      if (request.what === "shapes") return (await shapes()).backend;
      await text();
      return "ready";
    case "shapes":
      return (await shapes()).find(request.picture, request.picture.width, request.zoomed ? { x: 0.14, y: 0.14, w: 0.72, h: 0.72 } : undefined);
    case "text": {
      const { picture } = request;
      return marksIn(await (await text()).read(picture, picture, request.region, request.limit));
    }
    case "pose": {
      const { picture, box } = request, layout = layoutFor(request.board)!;
      const region = box ? grow(box, 0.04) : undefined;
      return findPose(layout, picture, picture.width, box, await (await text()).read(picture, picture, region, 70));
    }
  }
}

function grow(box: Box, by: number): Box {
  const x = Math.max(0, box.x - box.w * by), y = Math.max(0, box.y - box.h * by);
  return { x, y, w: Math.min(1, box.x + box.w * (1 + by)) - x, h: Math.min(1, box.y + box.h * (1 + by)) - y };
}

// One request at a time, in order, because a model handles one picture at a time.
let queue: Promise<unknown> = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<{ id: number; request: Request }>) => {
  queue = queue.then(async () => {
    try {
      self.postMessage({ id: data.id, answer: await answer(data.request) });
    } catch (error) {
      self.postMessage({ id: data.id, error: error instanceof Error ? error.message : "The scanner stopped." });
    } finally {
      if ("picture" in data.request) data.request.picture.close();
    }
  });
};
