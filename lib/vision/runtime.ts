import type * as Ort from "onnxruntime-web";
import versions from "@/data/runtime.json";

export type Backend = "webgpu" | "wasm";
type Runtime = { ort: typeof Ort; backend: Backend };

let loaded: Promise<Runtime> | undefined;

/** ONNX Runtime with the graphics chip when the browser allows it, and the processor otherwise. */
export function runtime(): Promise<Runtime> {
  loaded ??= load();
  return loaded;
}

async function load(): Promise<Runtime> {
  const backend: Backend = (await hasGraphics()) ? "webgpu" : "wasm";
  const ort = (backend === "webgpu" ? await import("onnxruntime-web/webgpu") : await import("onnxruntime-web/wasm")) as typeof Ort;
  ort.env.wasm.wasmPaths = `/ort/${versions.runtime}/`;
  // Several threads need a cross-origin isolated page. See next.config.ts.
  ort.env.wasm.numThreads = globalThis.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  ort.env.logLevel = "error";
  return { ort, backend };
}

async function hasGraphics(): Promise<boolean> {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return Boolean(await gpu?.requestAdapter());
  } catch {
    return false;
  }
}

/** Open a model, falling back to the processor if the graphics chip can't run it. */
export async function openModel(url: string, prefer?: Backend): Promise<{ session: Ort.InferenceSession; backend: Backend; ort: typeof Ort }> {
  const { ort, backend } = await runtime();
  // The version is part of the address, so browsers can keep each file for good.
  const response = await fetch(`${url}?v=${versions.models}`);
  if (!response.ok) throw new Error("The scanner couldn't be downloaded. Check your connection and try again.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  for (const provider of (prefer ?? backend) === "webgpu" && backend === "webgpu" ? (["webgpu", "wasm"] as const) : (["wasm"] as const)) {
    try {
      return { session: await ort.InferenceSession.create(bytes, { executionProviders: [provider], logSeverityLevel: 3 }), backend: provider, ort };
    } catch (error) {
      if (provider === "wasm") throw error;
    }
  }
  throw new Error("This browser can't run the scanner.");
}
