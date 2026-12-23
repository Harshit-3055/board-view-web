"use client";

import { cx } from "@/lib/cx";
import { type HeaderMap, describePin, layoutFor } from "@/lib/layouts";
import { useState } from "react";
import { type PinFilter, PinOverlay } from "./pin-overlay";
import { Panel, Segments } from "./ui";

const FILTERS = ["All", "Power", "Ground", "Signals"] as const;

/** The board to scale, with a name beside every pin. */
export function PinDiagram({ id, name }: { id: string; name: string }) {
  const layout = layoutFor(id)!;
  const [filter, setFilter] = useState<PinFilter>("All");
  const [selected, setSelected] = useState<number | null>(null);
  const width = 1000, margin = 120, board = width - margin * 2, tall = (board * layout.height) / layout.width, height = tall + margin * 2;
  /** The distance between neighboring pins. */
  const unit = (2.54 * board) / layout.width;
  const pose = [[margin, margin], [width - margin, margin], [width - margin, height - margin], [margin, height - margin]].map(([x, y]) => ({ x: x / width, y: y / height }));
  const pin = selected === null ? null : layout.pins[selected];
  return (
    <div className="space-y-4">
      <Segments label="Highlight pins" value={filter} options={FILTERS} onChange={(next) => { setFilter(next); setSelected(null); }} />
      <div tabIndex={0} role="group" aria-label="Pin diagram. Scroll sideways to see all of it" className="mat overflow-x-auto rounded-3xl border border-edge">
        <svg viewBox={`0 0 ${width} ${height}`} className="block w-full min-w-[34rem]" role="img" aria-label={`Pin positions on the ${name}`}>
          <rect x={margin} y={margin} width={board} height={tall} rx="16" fill="#0a5b67" stroke="rgb(255 255 255 / 0.25)" strokeWidth="2" />
          {layout.overhang[0] > 3 && <rect x={margin - (layout.overhang[0] * board) / layout.width} y={margin + tall * 0.2} width={(17 * board) / layout.width} height={(12 * board) / layout.width} rx="5" fill="#c4c9cc" />}
          {layout.pins.map((item, index) => <rect key={index} x={margin + item.x * board - unit * 0.52} y={margin + item.y * tall - unit * 0.52} width={unit * 1.04} height={unit * 1.04} fill="#121517" />)}
          <text x={width / 2} y={height / 2 + 14} textAnchor="middle" fontSize="40" fontWeight="800" fill="#fff" fillOpacity="0.85" fontFamily="var(--font-display-face)">{name}</text>
          <PinOverlay layout={layout} pose={pose} width={width} height={height} filter={filter} selected={selected} onSelect={(index) => setSelected(index === selected ? null : index)} />
        </svg>
      </div>
      <Panel className="min-h-20 p-4">{pin ? <><p className="font-mono text-lg font-bold text-mint">{pin.name}</p><p className="text-soft">{describePin(id, pin.name)}</p></> : <p className="text-muted">Tap a pin to see what it does. Positions fit the {layout.version}.</p>}</Panel>
    </div>
  );
}

/** Pin names in the order they sit on the header. */
export function HeaderTable({ map }: { map: HeaderMap }) {
  const [filter, setFilter] = useState<PinFilter>("All");
  const cell = (name: string, number: number, isLeft: boolean) => {
    const kind = name.startsWith("5V") || name === "3.3V" || name === "VSYS" ? "Power" : name === "GND" ? "Ground" : "Signals";
    return (
      <span className={cx("flex items-center gap-2.5 transition-opacity", isLeft ? "flex-row-reverse text-right" : "", filter !== "All" && filter !== kind && "opacity-25")}>
        <span className={cx("grid size-7 shrink-0 place-items-center rounded-full font-mono text-xs font-bold text-black", kind === "Power" ? "bg-warn" : kind === "Ground" ? "bg-ground" : "bg-mint")}>{number}</span>
        <span className="font-mono text-[0.82rem] font-medium">{name}</span>
      </span>
    );
  };
  return (
    <div className="space-y-4">
      <Segments label="Highlight pins" value={filter} options={FILTERS} onChange={setFilter} />
      <p className="text-sm text-muted">{map.orientation}</p>
      <Panel className="space-y-1.5 px-3 py-4">{map.rows.map(([left, a, right, b]) => <div key={`${a}-${b}`} className="grid grid-cols-2 gap-2.5">{cell(left, a, true)}{cell(right, b, false)}</div>)}</Panel>
      <p className="text-sm text-muted">{map.note} <a href={map.source} target="_blank" rel="noreferrer" className="text-mint underline underline-offset-4">Manufacturer reference</a></p>
    </div>
  );
}
