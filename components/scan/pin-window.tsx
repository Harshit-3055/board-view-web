"use client";

import { cx } from "@/lib/cx";
import type { Board } from "@/lib/catalog";
import { describePin, layoutFor } from "@/lib/layouts";
import type { Reading } from "@/lib/recognition";
import { type Still, findPins } from "@/lib/scan";
import { type FoundPose, type Pose, boxPose, halfTurn } from "@/lib/vision/pose";
import { Check, Crop, List, RefreshCw, TriangleAlert } from "lucide-react";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { type PinFilter, PinOverlay } from "../pin-overlay";
import { Button, Segments, Sheet } from "../ui";

export type Pinned = { still: Still; board: Board; reading: Reading };

/** The frozen picture with a name beside every pin. */
export function PinWindow({ subject, onClose }: { subject: Pinned | null; onClose: () => void }) {
  return <Sheet open={subject !== null} onClose={onClose} title={subject ? `Pins of your ${subject.board.name}` : "Pins"} wide>{subject && <Pins key={subject.still.url} subject={subject} />}</Sheet>;
}

type View = { zoom: number; x: number; y: number };

function Pins({ subject: { still, board, reading } }: { subject: Pinned }) {
  const layout = layoutFor(board.id)!;
  const [found, setFound] = useState<FoundPose | null>(null);
  const [filter, setFilter] = useState<PinFilter>("All");
  const [selected, setSelected] = useState<number | null>(null);
  const [isFitting, setFitting] = useState(false);
  const [showsList, setShowsList] = useState(false);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const frame = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const moved = useRef(false);

  useEffect(() => {
    let isCurrent = true;
    findPins(still.canvas, { ...reading, board })
      .catch((): FoundPose => ({ corners: boxPose(reading.isLettering ? { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } : reading.box), isCertain: false }))
      .then((pose) => { if (isCurrent) setFound(pose); });
    return () => { isCurrent = false; };
  }, [still, board, reading]);

  const change = (corners: Pose) => setFound({ corners, isCertain: true });
  const limit = ({ zoom, x, y }: View): View => {
    const z = Math.min(6, Math.max(1, zoom)), room = ((frame.current?.clientWidth ?? 0) * (z - 1)) / 2;
    return { zoom: z, x: Math.min(room, Math.max(-room, x)), y: Math.min(room, Math.max(-room, y)) };
  };
  const down = (event: PointerEvent) => {
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    moved.current = false;
  };
  const move = (event: PointerEvent) => {
    const before = pointers.current.get(event.pointerId);
    if (!before || isFitting) return;
    const now = { x: event.clientX, y: event.clientY }, others = [...pointers.current].filter(([id]) => id !== event.pointerId).map(([, point]) => point);
    if (Math.hypot(now.x - before.x, now.y - before.y) > 2) moved.current = true;
    if (others.length) {
      const scale = Math.hypot(now.x - others[0].x, now.y - others[0].y) / Math.max(1, Math.hypot(before.x - others[0].x, before.y - others[0].y));
      setView((old) => limit({ ...old, zoom: old.zoom * scale }));
    } else if (view.zoom > 1) setView((old) => limit({ ...old, x: old.x + now.x - before.x, y: old.y + now.y - before.y }));
    pointers.current.set(event.pointerId, now);
  };
  const up = (event: PointerEvent) => pointers.current.delete(event.pointerId);
  useEffect(() => {
    // The page would scroll too if React listened for the wheel.
    const box = frame.current;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setView((old) => limit({ ...old, zoom: old.zoom * Math.exp(-event.deltaY * 0.01) }));
    };
    box?.addEventListener("wheel", wheel, { passive: false });
    return () => box?.removeEventListener("wheel", wheel);
  }, []);

  const pin = selected === null ? null : layout.pins[selected];
  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr] lg:items-start">
      <div ref={frame} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} className={cx("relative aspect-square touch-none overflow-hidden rounded-3xl border border-edge bg-black select-none", view.zoom > 1 && "cursor-grab")}>
        <div className="absolute inset-0" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture made in the browser */}
          <img src={still.url} alt={`Your ${board.name}`} draggable={false} className={cx("h-full w-full transition", found && "brightness-[0.72]")} />
          {found && (
            <svg viewBox="0 0 1000 1000" className="appear absolute inset-0 h-full w-full" role="img" aria-label="Pin names over the picture">
              {isFitting && <polygon points={found.corners.map(({ x, y }) => `${x * 1000},${y * 1000}`).join(" ")} fill="none" stroke="#6bf8ad" strokeWidth="3" strokeDasharray="14 9" />}
              <PinOverlay layout={layout} pose={found.corners} width={1000} height={1000} filter={filter} selected={selected} onSelect={isFitting ? undefined : (index) => { if (!moved.current) setSelected(index === selected ? null : index); }} />
            </svg>
          )}
          {found && isFitting && found.corners.map((corner, index) => <Handle key={index} number={index + 1} corner={corner} frame={frame} onMove={(point) => change(found.corners.map((old, i) => (i === index ? point : old)))} />)}
        </div>
        {!found && <div className="absolute inset-0 grid place-items-center bg-black/45"><p role="status" className="animate-pulse rounded-full bg-black/70 px-5 py-3 font-semibold">Finding the pins…</p></div>}
      </div>
      <div className="space-y-4">
        <Segments label="Highlight pins" value={filter} options={["All", "Power", "Ground", "Signals"]} onChange={(next) => { setFilter(next); setSelected(null); }} />
        <div className="min-h-28 rounded-2xl border border-edge bg-panel p-4" aria-live="polite">
          {isFitting ? <><strong>Drag the corners to the board&apos;s edges</strong><p className="mt-1 text-sm text-muted">Leave out connectors that stick out. Corner 1 is the top left when the board&apos;s name reads upright.</p></>
            : pin ? <><p className="font-mono text-2xl font-bold text-mint">{pin.name}</p><p className="mt-1 text-soft">{describePin(board.id, pin.name)}</p></>
              : found && !found.isCertain ? <><strong className="flex items-center gap-2 text-warn"><TriangleAlert size={18} />Check that the names line up</strong><p className="mt-1 text-sm text-soft">{found.isCut && "Part of the board is outside the picture, so scan it again from a little further away. "}If the board is upside down, press Flip. If the names are off, press Fit corners. A picture from straight above works best.</p></>
                : <><strong>Tap a pin to see what it does</strong><p className="mt-1 text-sm text-muted">Pinch to zoom, or hold Ctrl and scroll.</p></>}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button disabled={!found} onClick={() => found && change(halfTurn(found.corners))}><RefreshCw size={16} />Flip</Button>
          <Button disabled={!found} look={isFitting ? "primary" : "quiet"} onClick={() => { setFitting(!isFitting); setSelected(null); setView({ zoom: 1, x: 0, y: 0 }); }}>{isFitting ? <Check size={16} /> : <Crop size={16} />}{isFitting ? "Done" : "Fit corners"}</Button>
          <Button onClick={() => setShowsList(!showsList)} aria-expanded={showsList}><List size={16} />List</Button>
        </div>
        {showsList && <ul className="max-h-72 divide-y divide-edge overflow-y-auto rounded-2xl border border-edge px-4">{layout.pins.map((item, index) => <li key={index} className="py-2.5"><strong className="font-mono text-mint">{item.name}</strong><span className="block text-sm text-muted">{describePin(board.id, item.name)}</span></li>)}</ul>}
        <p className="text-sm text-muted">Positions fit the {layout.version}. Other versions can differ, so compare each name with the print on your board.</p>
      </div>
    </div>
  );
}

function Handle({ number, corner, frame, onMove }: { number: number; corner: { x: number; y: number }; frame: { current: HTMLDivElement | null }; onMove: (point: { x: number; y: number }) => void }) {
  const drag = (event: PointerEvent) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = frame.current!.getBoundingClientRect(), inside = (value: number) => Math.min(1, Math.max(0, value));
    onMove({ x: inside((event.clientX - box.left) / box.width), y: inside((event.clientY - box.top) / box.height) });
  };
  const nudge = (x: number, y: number) => onMove({ x: corner.x + x * 0.005, y: corner.y + y * 0.005 });
  return (
    <button type="button" aria-label={`Corner ${number}. Move with the arrow keys`} style={{ left: `${corner.x * 100}%`, top: `${corner.y * 100}%` }} className="absolute grid size-14 -translate-1/2 touch-none cursor-move place-items-center"
      onPointerDown={(event) => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={drag}
      onKeyDown={(event) => { const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[event.key]; if (step) { event.preventDefault(); nudge(...step); } }}>
      <span className="grid size-8 place-items-center rounded-full border-2 border-white bg-mint/40 text-sm font-bold">{number}</span>
    </button>
  );
}
