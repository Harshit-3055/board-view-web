"use client";

import { cx } from "@/lib/cx";
import type { LayoutPin, PinLayout } from "@/lib/layouts";
import { type Pose, pointOn } from "@/lib/vision/pose";
import type { PinRole } from "@/lib/catalog";

const COLORS: Record<PinRole, string> = { power: "#ff6d63", ground: "#d3d7d9", signal: "#6bf8ad" };
export type PinFilter = "All" | "Power" | "Ground" | "Signals";
export const isShown = (pin: LayoutPin, filter: PinFilter) => filter === "All" || filter === { power: "Power", ground: "Ground", signal: "Signals" }[pin.kind];

/** Browsers disagree about the last digits of an angle, which would make the page differ from the one the server sent. */
const round = (value: number) => Math.round(value * 100) / 100;

type Props = {
  layout: PinLayout;
  /** The board's corners, from 0 to 1 of the picture's width and height. */
  pose: Pose;
  width: number;
  height: number;
  filter?: PinFilter;
  selected?: number | null;
  onSelect?: (index: number) => void;
};

/** A name beside every pin, turned with the board. Goes inside an SVG with the given size. */
export function PinOverlay({ layout, pose, width, height, filter = "All", selected = null, onSelect }: Props) {
  const place = (x: number, y: number) => {
    const point = pointOn(pose, x, y);
    return { x: point.x * width, y: point.y * height };
  };
  const a = place(0, 0), b = place(1, 0);
  const pitch = (Math.hypot(b.x - a.x, b.y - a.y) * 2.54) / layout.width;
  // Names fill the space between neighboring pins without touching.
  const size = round(Math.min(width * 0.03, Math.max(width * 0.011, pitch * 0.74)));
  const order = layout.pins.map((_, index) => index).sort((p, q) => Number(p === selected) - Number(q === selected));
  return (
    <g>
      {order.map((index) => {
        const pin = layout.pins[index], spot = place(pin.x, pin.y), isPicked = index === selected;
        const next = pin.label === "above" ? place(pin.x, pin.y - 0.01) : pin.label === "below" ? place(pin.x, pin.y + 0.01) : pin.label === "left" ? place(pin.x - 0.01, pin.y) : place(pin.x + 0.01, pin.y);
        let angle = round((Math.atan2(next.y - spot.y, next.x - spot.x) * 180) / Math.PI);
        const isBackward = Math.abs(angle) > 90.5;
        if (isBackward) angle = round(angle + 180);
        const font = isPicked ? size * 1.45 : size, dot = isPicked ? size * 0.52 : size * 0.3, long = pin.name.length * font * 0.62 + font * 0.5;
        const start = isBackward ? -long - dot - font * 0.25 : dot + font * 0.25;
        const color = COLORS[pin.kind];
        return (
          <g key={index} opacity={isPicked ? 1 : !isShown(pin, filter) ? 0.12 : selected === null ? 1 : 0.82} className={cx("transition-opacity", onSelect && "cursor-pointer")} transform={`translate(${spot.x} ${spot.y}) rotate(${angle})`} onClick={onSelect && (() => onSelect(index))}>
            <rect x={start} y={-font * 0.62} width={long} height={font * 1.24} rx={font * 0.28} fill={isPicked ? "#6bf8ad" : "#050708"} fillOpacity={isPicked ? 1 : 0.78} />
            <text x={start + long / 2} y={font * 0.35} textAnchor="middle" fontSize={font} fontWeight="700" fontFamily="var(--font-code), monospace" fill={isPicked ? "#051711" : color}>{pin.name}</text>
            <circle r={dot} fill={color} stroke="#050708" strokeWidth={size * 0.08} />
          </g>
        );
      })}
    </g>
  );
}
