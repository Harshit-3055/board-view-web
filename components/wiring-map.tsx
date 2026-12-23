"use client";

import { cx } from "@/lib/cx";
import { findBoard } from "@/lib/catalog";
import { type Part, type Project, controllerPart } from "@/lib/project";
import { wireColor } from "@/lib/wire-style";

type Props = { project: Project; focus?: string | null; onFocus?: (ref: string | null) => void; wrong?: Set<number>; className?: string };

/** A picture of the whole circuit with the controller in the middle. Tap a part to see only its wires. */
export function WiringMap(props: Props) {
  return (
    <div className={cx("mat print-plain overflow-hidden rounded-3xl border border-edge", props.className)}>
      <Drawing {...props} width={360} className="block w-full sm:hidden" />
      <Drawing {...props} width={500} className="hidden w-full sm:block" />
    </div>
  );
}

const ROW = 98;

function Drawing({ project, focus = null, onFocus, wrong, width, className }: Props & { width: number }) {
  const columns = columnsOf(project);
  const height = Math.max(212, Math.max(1, ...columns.map((column) => column.length)) * ROW + 26);
  const spots = new Map([[project.controller, { x: width / 2, y: height / 2 + 4 }]]);
  columns.forEach((parts, side) => parts.forEach((part, row) => {
    spots.set(part.ref, { x: side === 0 ? 54 : width - 54, y: (height - parts.length * ROW) / 2 + ROW * (row + 0.5) });
  }));
  const main = controllerPart(project);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} role="group" aria-label={`Wiring map of ${project.title}`} onClick={() => onFocus?.(null)}>
      {project.wires.map((wire, index) => {
        const path = wirePath(project, index, spots, width);
        if (!path) return null;
        const isLit = focus === null || focus === wire.part || focus === wire.to;
        const color = wireColor(project, index), isWrong = wrong?.has(index);
        return (
          <g key={index} opacity={isLit ? 1 : 0.13} className="transition-opacity">
            <path d={path.d} fill="none" stroke="#000" strokeOpacity="0.55" strokeWidth="5" strokeLinecap="round" />
            <path d={path.d} fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeDasharray={isWrong ? "7 6" : undefined} />
            {path.ends.map((end, i) => <circle key={i} cx={end.x} cy={end.y} r="3.2" fill={color} />)}
          </g>
        );
      })}
      {columns.flat().map((part) => (
        <Node key={part.ref} part={part} at={spots.get(part.ref)!} size={[74, 56]} state={focus === null ? "plain" : focus === part.ref ? "chosen" : "dim"}
          onClick={onFocus && (() => onFocus(focus === part.ref ? null : part.ref))} />
      ))}
      {main && <Node part={main} at={spots.get(main.ref)!} size={[106, 82]} state="plain" />}
    </svg>
  );
}

function Node({ part, at, size: [width, height], state, onClick }: { part: Part; at: { x: number; y: number }; size: [number, number]; state: "plain" | "chosen" | "dim"; onClick?: () => void }) {
  const lines = wrap(part.name, 15);
  const top = at.y - (height + 6 + lines.length * 12) / 2;
  const board = findBoard(part.board);
  return (
    <g opacity={state === "dim" ? 0.45 : 1} className={cx("transition-opacity", onClick && "cursor-pointer")} role={onClick ? "button" : "img"} tabIndex={onClick ? 0 : undefined} aria-pressed={onClick ? state === "chosen" : undefined}
      aria-label={onClick ? `${part.name}. Show only its wires` : part.name}
      onClick={onClick && ((event) => { event.stopPropagation(); onClick(); })}
      onKeyDown={onClick && ((event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onClick(); } })}>
      <rect x={at.x - width / 2} y={top} width={width} height={height} rx="12" fill="#1d2123" stroke={state === "chosen" ? "#6bf8ad" : "rgb(255 255 255 / 0.14)"} strokeWidth={state === "chosen" ? 2 : 1} />
      {board && <image href={`/art/${board.id}.svg`} x={at.x - width * 0.41} y={top + height * 0.09} width={width * 0.82} height={height * 0.82} style={part.board === "led" ? { filter: ledColor(part.name) } : undefined} />}
      <rect x={at.x - Math.max(...lines.map((line) => line.length)) * 2.9 - 7} y={top + height + 4} width={Math.max(...lines.map((line) => line.length)) * 5.8 + 14} height={lines.length * 12 + 5} rx="8" fill="#000" fillOpacity="0.62" />
      <text aria-hidden textAnchor="middle" fontSize="10.5" fontWeight="650" fill="#fff">{lines.map((line, i) => <tspan key={i} x={at.x} y={top + height + 15.5 + i * 12}>{`${line} `}</tspan>)}</text>
    </g>
  );
}

/** The LED drawing is red. Turn it to the color in the part's name. */
function ledColor(name: string): string | undefined {
  const turn = Object.entries({ green: 125, yellow: 48, blue: 222, orange: 22 }).find(([color]) => name.toLowerCase().includes(color))?.[1];
  return turn === undefined ? undefined : `hue-rotate(${turn}deg) brightness(1.15)`;
}

function wrap(name: string, length: number): string[] {
  const lines = [""];
  for (const word of name.split(" ")) {
    const last = lines.length - 1;
    if (lines[last] && `${lines[last]} ${word}`.length > length) lines.push(word);
    else lines[last] = `${lines[last]} ${word}`.trim();
  }
  return lines.length > 2 ? [lines[0], `${lines[1].slice(0, length - 1)}…`] : lines;
}

/** Parts on each side of the controller. Parts wired to each other stay together, so no wire passes behind the controller and looks connected to it. */
function columnsOf(project: Project): [Part[], Part[]] {
  const links = project.wires.filter((wire) => wire.part !== project.controller && wire.to !== project.controller);
  let left = project.parts.filter((part) => part.ref !== project.controller && project.wires.some((wire) => wire.part === part.ref || wire.to === part.ref));
  const groups: Part[][] = [];
  while (left.length) {
    const refs = new Set([left[0].ref]);
    for (let size = 0; size !== refs.size;) {
      size = refs.size;
      for (const wire of links) if (refs.has(wire.part) || refs.has(wire.to)) refs.add(wire.part).add(wire.to);
    }
    const group = left.filter((part) => refs.has(part.ref));
    left = left.filter((part) => !refs.has(part.ref));
    // Put the busiest part second, between the parts that connect to it.
    if (group.length > 2) {
      const partners = (part: Part) => links.filter((wire) => wire.part === part.ref || wire.to === part.ref).length;
      const hub = group.reduce((best, part) => (partners(part) > partners(best) ? part : best));
      group.splice(group.indexOf(hub), 1);
      group.splice(1, 0, hub);
    }
    groups.push(group);
  }
  const sides: [Part[], Part[]] = [[], []];
  for (const group of groups.toSorted((a, b) => b.length - a.length)) sides[sides[0].length <= sides[1].length ? 0 : 1].push(...group);
  return sides;
}

function wirePath(project: Project, index: number, spots: Map<string, { x: number; y: number }>, width: number) {
  const wire = project.wires[index], a = spots.get(wire.part), b = spots.get(wire.to);
  if (!a || !b) return null;
  const siblings = project.wires.flatMap((other, i) => (other.part === wire.part && other.to === wire.to ? [i] : []));
  const place = siblings.indexOf(index) - (siblings.length - 1) / 2;
  if (Math.abs(a.x - b.x) < 20) {
    // Two parts in the same column: bow toward the middle, and further out when skipping a row.
    const side = a.x < width / 2 ? 1 : -1, bow = side * (Math.abs(a.y - b.y) > ROW * 1.5 ? 42 : 24) + place * 5;
    const start = { x: a.x + side * 38, y: a.y - 9 + place * 5 }, end = { x: b.x + side * 38, y: b.y - 9 + place * 5 };
    return { d: `M${start.x} ${start.y}C${start.x + bow} ${start.y} ${end.x + bow} ${end.y} ${end.x} ${end.y}`, ends: [start, end] };
  }
  const direction = a.x < b.x ? 1 : -1, isBoard = wire.to === project.controller;
  // Spread the wires along the controller's edge so they can be told apart.
  const spread = isBoard ? (index / Math.max(1, project.wires.length - 1) - 0.5) * 64 : place * 5;
  const start = { x: a.x + direction * 38, y: a.y - 9 + place * 6 }, end = { x: b.x - direction * (isBoard ? 54 : 38), y: b.y - 9 + spread };
  const bend = Math.abs(end.x - start.x) * 0.55;
  return { d: `M${start.x} ${start.y}C${start.x + direction * bend} ${start.y} ${end.x - direction * bend} ${end.y} ${end.x} ${end.y}`, ends: [start, end] };
}
