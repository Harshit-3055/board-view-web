"use client";

import { createStore, del, entries, set } from "idb-keyval";
import { type Reading, isSure } from "./recognition";

/** For parts the catalog doesn't have. */
export const OTHER = "other";
/** A photo labeled with the part it really shows. The format matches the iPhone app's, so its accuracy tool reads both. */
export type LabeledPhoto = { id: string; date: string; truth: string; guess: string; score: number; wasSure: boolean; box: number[] };
/** Safari can't keep files in private windows, so the photo is stored as plain bytes. */
export type Kept = { label: LabeledPhoto; photo: ArrayBuffer };

const store = () => createStore("board-view-test-photos", "photos");

export async function keepPhoto(canvas: HTMLCanvasElement, reading: Reading, truth: string): Promise<void> {
  const photo = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!photo) throw new Error("The photo couldn't be saved.");
  const { x, y, w, h } = reading.box;
  const label: LabeledPhoto = {
    id: `${truth}-${crypto.randomUUID().slice(0, 8)}.jpg`, date: new Date().toISOString().replace(/\.\d+Z$/, "Z"), truth, guess: reading.board.id, score: reading.score, wasSure: isSure(reading),
    box: [x, y, w, h].map((value) => Math.round(value * 10_000) / 10_000),
  };
  await set(label.id, { label, photo: await photo.arrayBuffer() } satisfies Kept, store());
}

export const keptPhotos = async (): Promise<Kept[]> => (await entries<string, Kept>(store())).map(([, kept]) => kept).sort((a, b) => b.label.date.localeCompare(a.label.date));
export const deletePhoto = (id: string) => del(id, store());

/** The photos and their labels as a zip file. JPEGs don't shrink further, so nothing is compressed. */
export function exportPhotos(kept: Kept[]): Blob {
  const files = [
    { name: "Test photos/labels.json", data: new TextEncoder().encode(JSON.stringify(kept.map(({ label }) => label), null, 2)) },
    ...kept.map(({ label, photo }) => ({ name: `Test photos/${label.id}`, data: new Uint8Array(photo) })),
  ];
  const parts: Uint8Array<ArrayBuffer>[] = [], directory: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const { name, data } of files) {
    const title = new TextEncoder().encode(name), sum = crc32(data);
    const shared = [20, 0, 0, 0, 0x5921, sum & 0xffff, sum >>> 16, data.length & 0xffff, data.length >>> 16, data.length & 0xffff, data.length >>> 16, title.length, 0];
    parts.push(bytes([0x4b50, 0x0403, ...shared]), title, data);
    directory.push(bytes([0x4b50, 0x0201, 20, ...shared, 0, 0, 0, 0, 0, offset & 0xffff, offset >>> 16]), title);
    offset += 30 + title.length + data.length;
  }
  const size = directory.reduce((sum, part) => sum + part.length, 0);
  return new Blob([...parts, ...directory, bytes([0x4b50, 0x0605, 0, 0, files.length, files.length, size & 0xffff, size >>> 16, offset & 0xffff, offset >>> 16, 0])], { type: "application/zip" });
}

/** Zip files store numbers as pairs of bytes, the small one first. */
const bytes = (numbers: number[]) => new Uint8Array(numbers.flatMap((number) => [number & 0xff, (number >>> 8) & 0xff]));

export function crc32(data: Uint8Array): number {
  let sum = 0xffffffff;
  for (const byte of data) {
    sum ^= byte;
    for (let bit = 0; bit < 8; bit++) sum = (sum >>> 1) ^ (sum & 1 ? 0xedb88320 : 0);
  }
  return (sum ^ 0xffffffff) >>> 0;
}
