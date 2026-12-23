"use client";

import { useEffect, useSyncExternalStore } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { type Need, type Part, type Project, builtInProjects, extrasOf, missingParts, usesBoard } from "./project";

export type Scan = { id: string; time: number; isSure: boolean };

type Saved = {
  /** Number owned by catalog identifier. */
  kit: Record<string, number>;
  /** The same parts, newest first. */
  kitOrder: string[];
  bookmarks: string[];
  scans: Scan[];
  /** Projects written by the AI or opened from a link. */
  projects: Project[];
  /** Finished steps, connected wires and extras people have, by project. */
  done: Record<string, string[]>;
  /** Confirmed being 18 or older, which Google requires for Gemini. */
  isAdult: boolean;
  accessCode: string;
};
type Actions = {
  setPart: (id: string, count: number) => void;
  toggleBookmark: (id: string) => void;
  addScan: (id: string, isSure: boolean) => void;
  clearScans: () => void;
  saveProject: (project: Project) => void;
  deleteProject: (id: string) => void;
  toggleDone: (project: string, key: string) => void;
  setDone: (project: string, key: string) => void;
  startAgain: (project: string) => void;
  confirmAdult: () => void;
  setAccessCode: (code: string) => void;
};

const LIMIT = 99;

export const useStore = create<Saved & Actions>()(
  persist(
    (set) => ({
      kit: {}, kitOrder: [], bookmarks: [], scans: [], projects: [], done: {}, isAdult: false, accessCode: "",
      setPart: (id, count) => set((state) => {
        const kit = { ...state.kit };
        if (count > 0) kit[id] = Math.min(count, LIMIT);
        else delete kit[id];
        const order = state.kitOrder.filter((other) => other in kit);
        return { kit, kitOrder: count > 0 && !order.includes(id) ? [id, ...order] : order };
      }),
      toggleBookmark: (id) => set((state) => ({ bookmarks: state.bookmarks.includes(id) ? state.bookmarks.filter((other) => other !== id) : [id, ...state.bookmarks] })),
      addScan: (id, isSure) => set((state) => ({ scans: [{ id, isSure, time: Date.now() }, ...state.scans.filter((scan) => scan.id !== id)].slice(0, 50) })),
      clearScans: () => set({ scans: [] }),
      saveProject: (project) => set((state) => ({ projects: [project, ...state.projects.filter((other) => other.id !== project.id)] })),
      deleteProject: (id) => set((state) => ({ projects: state.projects.filter((project) => project.id !== id), done: Object.fromEntries(Object.entries(state.done).filter(([key]) => key !== id)) })),
      toggleDone: (project, key) => set((state) => {
        const keys = state.done[project] ?? [];
        return { done: { ...state.done, [project]: keys.includes(key) ? keys.filter((other) => other !== key) : [...keys, key] } };
      }),
      setDone: (project, key) => set((state) => ({ done: { ...state.done, [project]: [...new Set([...(state.done[project] ?? []), key])] } })),
      // Keep what someone already has.
      startAgain: (project) => set((state) => ({ done: { ...state.done, [project]: (state.done[project] ?? []).filter((key) => key.startsWith("extra-")) } })),
      confirmAdult: () => set({ isAdult: true }),
      setAccessCode: (accessCode) => set({ accessCode }),
    }),
    // Pages are drawn on the server first, so saved data is read after they appear.
    { name: "board-view", version: 1, skipHydration: true },
  ),
);

/** Read saved data once, and keep several open tabs in step. */
export function useSavedData() {
  useEffect(() => {
    void useStore.persist.rehydrate();
    const update = (event: StorageEvent) => { if (event.key === "board-view") void useStore.persist.rehydrate(); };
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, []);
}

/** Whether saved data has been read, so an empty list means there's nothing saved. */
export const useIsLoaded = () => useSyncExternalStore((update) => useStore.persist.onFinishHydration(update), () => useStore.persist.hasHydrated(), () => false);

/** What someone still needs before they can build a project. */
export type Shortage = { parts: Need[]; extras: Part[]; count: number };

const NOTHING: string[] = [];
export const useDone = (id: string) => useStore((state) => state.done[id] ?? NOTHING);

export function shortageOf(project: Project, kit: Record<string, number>, done: string[] = NOTHING): Shortage {
  const parts = missingParts(project, kit);
  const extras = extrasOf(project).filter((part) => !done.includes(`extra-${part.ref}`));
  return { parts, extras, count: parts.reduce((sum, need) => sum + need.count, 0) + extras.length };
}

export const progressOf = (project: Project, done: string[] = NOTHING) =>
  project.steps.length ? done.filter((key) => key.startsWith("step-")).length / project.steps.length : 0;

export const projectsUsing = (id: string, saved: Project[]) => [...saved, ...builtInProjects].filter((project) => usesBoard(project, id));
