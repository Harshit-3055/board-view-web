"use client";

import type { Answers, Request } from "./worker";

type Waiting = { resolve: (answer: never) => void; reject: (error: Error) => void };

/** A background worker that answers one question at a time. */
class Assistant {
  private worker?: Worker;
  private readonly waiting = new Map<number, Waiting>();
  private count = 0;

  ask<R extends Request>(request: R): Promise<Answers[R["type"]]> {
    this.worker ??= this.start();
    const id = ++this.count;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.worker!.postMessage({ id, request }, "picture" in request ? [request.picture] : []);
    });
  }

  private start(): Worker {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<{ id: number; answer?: never; error?: string }>) => {
      const waiting = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if (data.error !== undefined) waiting?.reject(new Error(data.error));
      else waiting?.resolve(data.answer as never);
    };
    worker.onerror = () => {
      for (const { reject } of this.waiting.values()) reject(new Error("The scanner couldn't start in this browser."));
      this.waiting.clear();
      this.worker = undefined;
    };
    return worker;
  }
}

/** Reading text is slow, so it has its own worker and never holds up the camera. */
export const shapes = new Assistant();
export const texts = new Assistant();
