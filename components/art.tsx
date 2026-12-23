import { cx } from "@/lib/cx";
import sizes from "@/data/art-sizes.json";
import type { Board } from "@/lib/catalog";
import { Package } from "lucide-react";

/** The same drawing as in the iPhone app. */
export function BoardArt({ board, className, eager }: { board: Pick<Board, "id" | "name">; className?: string; eager?: boolean }) {
  const [width, height] = (sizes as unknown as Record<string, [number, number]>)[board.id] ?? [360, 300];
  // eslint-disable-next-line @next/next/no-img-element -- these are small vector drawings, so there's nothing to resize.
  return <img src={`/art/${board.id}.svg`} alt="" width={width} height={height} loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} className={cx("h-full w-full object-contain drop-shadow-[0_5px_7px_rgb(0_0_0/0.45)]", className)} />;
}

/** Artwork on a small piece of bench. Parts you don't have yet look like an empty outline. */
export function PartTile({ board, owned = true, className }: { board?: Pick<Board, "id" | "name">; owned?: boolean; className?: string }) {
  return (
    <span className={cx("mat relative block shrink-0 overflow-hidden rounded-xl border", owned ? "border-edge" : "border-dashed border-warn/75", className)}>
      <span className={cx("absolute inset-[10%] block", !owned && "opacity-40 grayscale")}>{board ? <BoardArt board={board} /> : <Package className="h-full w-full p-1 text-muted" />}</span>
    </span>
  );
}

/** The app's mark: a chip inside a viewfinder. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="-50 -50 100 100" className={className} aria-hidden fill="none">
      {[0, 90, 180, 270].map((turn) => (
        <g key={turn} transform={`rotate(${turn})`}>
          <path d="M-42-24V-31Q-42-42-31-42H-24" stroke="currentColor" strokeWidth="8" strokeLinecap="round" />
          <path d="M-13-28h6v12h-6zM-3-28h6v12h-6zM7-28h6v12h-6z" fill="currentColor" />
        </g>
      ))}
      <path fillRule="evenodd" fill="currentColor" d="M-15.75-21h31.5q5.25 0 5.25 5.25v31.5q0 5.25-5.25 5.25h-31.5q-5.25 0-5.25-5.25v-31.5q0-5.25 5.25-5.25zM-7.5-10q-2.5 0-2.5 2.5v15q0 2.5 2.5 2.5h15q2.5 0 2.5-2.5v-15q0-2.5-2.5-2.5z" />
    </svg>
  );
}
