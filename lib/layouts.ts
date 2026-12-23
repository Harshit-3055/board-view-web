import headersJson from "@/data/headers.json";
import layoutsJson from "@/data/layouts.json";
import rolesJson from "@/data/pin-roles.json";
import type { PinRole } from "./catalog";

export type LayoutPin = { name: string; x: number; y: number; label: "above" | "below" | "left" | "right"; kind: PinRole };

/** Where each pin sits on a real board, from 0 to 1, with the printed name reading upright. */
export type PinLayout = {
  /** The version these positions fit. */
  version: string;
  /** Board size in millimeters. */
  width: number;
  height: number;
  /** How far connectors stick out past the left, right, top and bottom edges, in millimeters. */
  overhang: [number, number, number, number];
  /** Printed words that read upright. When they vary between makers, pin labels are used instead. */
  words: string[];
  /** Printed words that run down the board instead, a quarter turn from its name. */
  downWords?: string[];
  /** The pins are in black sockets that stand above the board. */
  hasSockets?: boolean;
  pins: LayoutPin[];
};

export type HeaderMap = { title: string; orientation: string; source: string; note: string; rows: [string, number, string, number][] };

const layouts = layoutsJson as unknown as Record<string, PinLayout>;
const headers = headersJson as unknown as Record<string, HeaderMap>;
const roles = rolesJson as Record<string, Record<string, string>>;

/** The Pico's name is faint, so its other labels help to find its direction. */
const DOWN_WORDS: Record<string, string[]> = { pico: ["DEBUG", "PICOW", "FCC"] };

const WITH_SOCKETS = ["arduino-uno", "arduino-leonardo", "arduino-mega-2560"];

export const layoutFor = (id: string): PinLayout | undefined => layouts[id] && { ...layouts[id], downWords: DOWN_WORDS[id], hasSockets: WITH_SOCKETS.includes(id) };
export const headerFor = (id: string): HeaderMap | undefined => headers[id];
export const describePin = (id: string, pin: string) => roles[id]?.[pin] ?? "";
