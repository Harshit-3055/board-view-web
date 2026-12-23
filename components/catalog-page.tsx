"use client";

import { cx } from "@/lib/cx";
import { type Board, PACKS, boards, findBoard, kindTitle, kinds, matchesQuery } from "@/lib/catalog";
import { useStore } from "@/lib/store";
import { Bookmark, SearchX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BoardArt } from "./art";
import { BookmarkButton, SearchBox } from "./kit";
import { Button, Empty, LinkButton } from "./ui";

export function CatalogPage() {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<string | null>(null);
  const rows = boards.filter((board) => (!kind || board.kind === kind) && (!query || matchesQuery(board, query)));
  return (
    <div className="mx-auto max-w-6xl px-5 pt-8 lg:pt-12">
      <h1 className="text-4xl sm:text-5xl">Catalog</h1>
      <div className="mt-6 space-y-4">
        <SearchBox value={query} onChange={setQuery} label="Name, processor or printed code" />
        <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 lg:flex-wrap" role="group" aria-label="Kind of part">
          {[null, ...kinds].map((option) => <button key={option ?? "all"} type="button" aria-pressed={kind === option} onClick={() => setKind(option)} className={cx("min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition", kind === option ? "border-mint bg-mint text-ink" : "border-edge bg-panel hover:border-white/30")}>{option ? kindTitle(option) : "All"}</button>)}
        </div>
      </div>
      <p className="mt-7 mb-3 text-sm text-muted" role="status">{rows.length} {rows.length === 1 ? "part" : "parts"}</p>
      {rows.length ? <Rows boards={rows} /> : <Empty icon={<SearchX size={34} />} title="No matches" action={<Button onClick={() => { setQuery(""); setKind(null); }}>Clear search and filters</Button>}>Try a board name, a processor or a model number.</Empty>}
    </div>
  );
}

export function SavedPage() {
  const saved = useStore((state) => state.bookmarks).flatMap((id) => findBoard(id) ?? []);
  return (
    <div className="mx-auto max-w-6xl px-5 pt-8 lg:pt-12">
      <h1 className="text-4xl sm:text-5xl">Saved</h1>
      <div className="mt-8">{saved.length ? <Rows boards={saved} /> : <Empty icon={<Bookmark size={34} />} title="No saved parts" action={<LinkButton href="/catalog" look="primary">Browse the catalog</LinkButton>}>Tap the bookmark on a part to keep it here.</Empty>}</div>
    </div>
  );
}

function Rows({ boards: rows }: { boards: Board[] }) {
  return <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">{rows.map((board) => <li key={board.id} className="flex items-center gap-2 border-b border-edge py-3"><BoardRow board={board} /><BookmarkButton board={board} className="border-transparent! bg-transparent!" /></li>)}</ul>;
}

export function BoardRow({ board, note }: { board: Board; note?: string }) {
  const count = useStore((state) => state.kit[board.id] ?? 0);
  return (
    <Link href={`/catalog/${board.id}`} className="group flex min-w-0 flex-1 items-center gap-4">
      <span className="mat block h-18 w-22 shrink-0 overflow-hidden rounded-2xl border border-edge p-2 transition group-hover:border-white/30"><BoardArt board={board} className="-rotate-6 transition-transform group-hover:rotate-0" /></span>
      <span className="min-w-0">
        <strong className="block leading-snug">{board.name}</strong>
        <span className="text-sm text-muted">{note ?? board.kind}</span>
        {count > 0 && <span className="block text-xs font-semibold text-mint">{PACKS.has(board.id) ? "In My Parts" : `${count} in My Parts`}</span>}
      </span>
    </Link>
  );
}
