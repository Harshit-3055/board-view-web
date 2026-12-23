"use client";

import { create } from "zustand";
import type { Diagnosis } from "./guidance";
import type { Project } from "./project";
import { useStore } from "./store";

export class AiError extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}

type Line = { type: "progress"; text: string } | { type: "done"; value: unknown } | { type: "error"; code: string; message: string };

/** Ask this site's server, which asks Gemini. The key never reaches the browser. */
async function call<Value>(path: string, body: object, signal: AbortSignal, progress?: (text: string) => void): Promise<Value> {
  const { isAdult, accessCode } = useStore.getState();
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", signal, body: JSON.stringify(body), headers: { "Content-Type": "application/json", "x-adult": isAdult ? "yes" : "no", "x-access-code": encodeURIComponent(accessCode) } });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new AiError("offline", "No connection. The built-in projects still work.");
  }
  if (!response.body) throw new AiError("offline", "No connection. The built-in projects still work.");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read().catch((error: unknown) => {
      if (signal.aborted) throw error;
      throw new AiError("offline", "The connection was lost. Try again.");
    });
    const lines = (rest + (value ?? "")).split("\n");
    rest = done ? "" : lines.pop()!;
    for (const line of lines.filter((text) => text.trim())) {
      let message: Line;
      try { message = JSON.parse(line) as Line; } catch { throw new AiError("unreadable", "Something went wrong. Try again."); }
      if (message.type === "progress") progress?.(message.text);
      if (message.type === "error") throw new AiError(message.code, message.message);
      if (message.type === "done") return message.value as Value;
    }
    if (done) throw new AiError("offline", "The connection was lost. Try again.");
  }
}

export const diagnose = (problem: string, project: Project, loose: number[], messages: string, signal: AbortSignal) =>
  call<Diagnosis>("/api/diagnose", { problem, project, loose, messages: messages.slice(-4000) }, signal);
export const askAboutPart = (question: string, id: string, signal: AbortSignal) => call<string>("/api/ask", { question, id }, signal);

type Planner = {
  /** What the AI is doing right now, or null when it's idle. */
  working: string | null;
  idea: string;
  problem: string | null;
  /** A finished plan that hasn't been opened yet. */
  finished: Project | null;
  needsCode: boolean;
  start: (idea: string, changing?: Project) => Promise<Project | null>;
  cancel: () => void;
  open: () => void;
  clearProblem: () => void;
};

let stop: AbortController | undefined;

/** Planning goes on while someone looks at other pages. */
export const usePlanner = create<Planner>()((set, get) => ({
  working: null, idea: "", problem: null, finished: null, needsCode: false,
  start: async (idea, changing) => {
    if (get().working) return null;
    stop = new AbortController();
    const { signal } = stop;
    set({ working: "Reading your idea", idea, problem: null, finished: null, needsCode: false });
    try {
      const project = await call<Project>("/api/plan", { idea, kit: useStore.getState().kit, project: changing ?? null }, signal, (working) => set({ working }));
      useStore.getState().saveProject(project);
      set({ working: null, finished: project });
      return project;
    } catch (error) {
      if (signal.aborted) set({ working: null });
      else set({ working: null, problem: error instanceof AiError ? error.message : "Something went wrong. Try again.", needsCode: error instanceof AiError && error.code === "access-code" });
      return null;
    }
  },
  cancel: () => { stop?.abort(); set({ working: null }); },
  open: () => set({ finished: null }),
  clearProblem: () => set({ problem: null, needsCode: false }),
}));
