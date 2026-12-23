"use client";

import { useEarlyText } from "@/lib/early-text";
import { cx } from "@/lib/cx";
import { type Board, PACKS, boards, kindTitle, kinds, matchesQuery } from "@/lib/catalog";
import { useStore } from "@/lib/store";
import { Bookmark, Check, Minus, Plus, Search } from "lucide-react";
import { useState } from "react";
import { BoardArt } from "./art";
import { Button, IconButton, Sheet } from "./ui";

/** "I have this", which turns into a counter once the part is owned. */
export function OwnControl({ board }: { board: Pick<Board, "id" | "name"> }) {
  const count = useStore((state) => state.kit[board.id] ?? 0);
  const setPart = useStore((state) => state.setPart);
  if (count === 0) return <Button look="outline" onClick={() => setPart(board.id, 1)} aria-label={`I have this. Add ${board.name} to My Parts`}><Plus size={17} />I have this</Button>;
  // The number doesn't matter for things sold in packs.
  if (PACKS.has(board.id)) return <Button look="primary" onClick={() => setPart(board.id, 0)} aria-label={`Remove ${board.name} from My Parts`}><Check size={17} />In My Parts</Button>;
  const step = "grid size-11 place-items-center rounded-full hover:bg-ink/10";
  return (
    <div className="inline-flex items-center rounded-full bg-mint text-[0.95rem] font-semibold text-ink">
      <button type="button" className={step} onClick={() => setPart(board.id, count - 1)} aria-label={`Remove one ${board.name}`}><Minus size={17} /></button>
      <span className="tabular-nums" aria-live="polite">{count} in My Parts</span>
      <button type="button" className={step} onClick={() => setPart(board.id, count + 1)} aria-label={`Add another ${board.name}`}><Plus size={17} /></button>
    </div>
  );
}

export function BookmarkButton({ board, className }: { board: Pick<Board, "id" | "name">; className?: string }) {
  const saved = useStore((state) => state.bookmarks.includes(board.id));
  const toggle = useStore((state) => state.toggleBookmark);
  return (
    <IconButton label={saved ? `Remove ${board.name} from Saved` : `Save ${board.name}`} aria-pressed={saved} on={saved} className={className} onClick={() => toggle(board.id)}>
      <Bookmark size={19} fill={saved ? "currentColor" : "none"} />
    </IconButton>
  );
}

export function SearchBox({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const box = useEarlyText<HTMLInputElement>(value, onChange);
  return (
    <label className="flex min-h-12 items-center gap-3 rounded-2xl border border-edge bg-panel px-4 focus-within:border-mint/60">
      <Search size={19} className="shrink-0 text-muted" />
      <input ref={box} type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={label} aria-label={label} autoComplete="off" autoCapitalize="off" spellCheck={false} className="w-full bg-transparent py-3 text-base outline-none placeholder:text-muted" />
    </label>
  );
}

/** Tap parts to put them on the workbench. */
export function PartPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const groups = kinds.map((kind) => ({ kind, items: boards.filter((board) => board.kind === kind && (!query || matchesQuery(board, query))) })).filter((group) => group.items.length);
  return (
    <Sheet open={open} onClose={onClose} title="Add parts" wide actions={<Button look="primary" size="sm" onClick={onClose}>Done</Button>}>
      <div className="space-y-5">
        <SearchBox value={query} onChange={setQuery} label="Find a part" />
        <p className="text-sm text-muted">Tap a part to add it. Tap again if you have more than one.</p>
        {groups.length === 0 && <p className="py-10 text-center text-muted">No parts match “{query}”.</p>}
        {groups.map(({ kind, items }) => (
          <section key={kind}>
            <h3 className="mb-3 text-lg">{kindTitle(kind)}</h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(6.6rem,1fr))] gap-3">{items.map((board) => <PickTile key={board.id} board={board} />)}</div>
          </section>
        ))}
      </div>
    </Sheet>
  );
}

function PickTile({ board }: { board: Board }) {
  const count = useStore((state) => state.kit[board.id] ?? 0);
  const setPart = useStore((state) => state.setPart);
  const isPack = PACKS.has(board.id);
  return (
    <div className="relative">
      <button type="button" onClick={() => setPart(board.id, isPack && count ? 0 : count + 1)} aria-label={`${board.name}, ${isPack ? (count ? "owned" : "not owned") : `${count} owned`}`}
        className={cx("mat flex h-full w-full flex-col items-center gap-2 rounded-2xl border px-2 pt-4 pb-3 transition active:scale-[0.97]", count ? "border-mint ring-1 ring-mint" : "border-edge hover:border-white/25")}>
        <span className="block h-16 w-full px-2"><BoardArt board={board} /></span>
        <span className="line-clamp-2 grid min-h-[2.1rem] place-items-center text-center text-xs leading-tight font-semibold">{board.name}</span>
      </button>
      {count > 0 && <span className="pointer-events-none absolute top-1.5 right-1.5 rounded-full bg-mint px-2 py-0.5 text-xs font-bold text-ink tabular-nums">{isPack ? <Check size={14} /> : `×${count}`}</span>}
      {count > 0 && !isPack && (
        <button type="button" aria-label={`Remove one ${board.name}`} onClick={() => setPart(board.id, count - 1)} className="absolute top-0 left-0 grid size-10 place-items-center"><span className="grid size-6 place-items-center rounded-full bg-black/70"><Minus size={14} /></span></button>
      )}
    </div>
  );
}
