"use client";

import { type Board, boards, findBoard, matchesQuery } from "@/lib/catalog";
import type { Reading } from "@/lib/recognition";
import type { Still } from "@/lib/scan";
import { useStore } from "@/lib/store";
import { type Kept, OTHER, deletePhoto, exportPhotos, keptPhotos } from "@/lib/test-set";
import { CheckCircle2, CircleHelp, Clock, Download, FlaskConical, Trash2, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { BoardArt } from "../art";
import { BoardRow } from "../catalog-page";
import { SearchBox } from "../kit";
import { Button, Empty, IconButton, Panel, Sheet } from "../ui";

const ago = (time: number) => {
  const minutes = Math.round((time - Date.now()) / 60_000), relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (minutes > -1) return "just now";
  if (minutes > -60) return relative.format(minutes, "minute");
  return minutes > -1440 ? relative.format(Math.round(minutes / 60), "hour") : relative.format(Math.round(minutes / 1440), "day");
};

export function HistoryWindow({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { scans, clearScans } = useStore();
  const rows = scans.flatMap((scan) => { const board = findBoard(scan.id); return board ? [{ ...scan, board }] : []; });
  return (
    <Sheet open={open} onClose={onClose} title="Recent scans" actions={rows.length > 0 && <Button size="sm" onClick={clearScans}>Clear</Button>}>
      {rows.length ? <ul className="space-y-4">{rows.map(({ board, time, isSure }) => <li key={board.id} className="flex"><BoardRow board={board} note={`${ago(time)}${isSure ? "" : ", possible match"}`} /></li>)}</ul>
        : <Empty icon={<Clock size={34} />} title="No recent scans">Parts you scan are listed here. Only their names are kept, never pictures.</Empty>}
    </Sheet>
  );
}

export type Mistake = { still: Still; reading: Reading };

/** Pick the part it really is. */
export function CorrectionWindow({ mistake, onClose, onChoose }: { mistake: Mistake | null; onClose: () => void; onChoose: (truth: string) => void }) {
  const [query, setQuery] = useState("");
  const kind = mistake?.reading.board.kind;
  // The same kind of part first, because look-alikes are the usual mistake.
  const rows = boards.filter((board) => board.id !== mistake?.reading.board.id && (!query || matchesQuery(board, query))).toSorted((a, b) => Number(b.kind === kind) - Number(a.kind === kind));
  const choose = (truth: string) => { onChoose(truth); setQuery(""); };
  return (
    <Sheet open={mistake !== null} onClose={onClose} title="What is it really?">
      {mistake && (
        <div className="space-y-5">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- a picture made in the browser */}
            <img src={mistake.still.url} alt="" className="size-20 rounded-2xl object-cover" />
            <p className="text-sm text-muted">It said {mistake.reading.board.name}. Your answer and this photo stay in this browser, where they show how often the scanner is right.</p>
          </div>
          <SearchBox value={query} onChange={setQuery} label="Find the right part" />
          <ul className="divide-y divide-edge">
            <li><Choice name="Something else" note="It isn't in this list, or it isn't a part" onClick={() => choose(OTHER)} /></li>
            {rows.map((board) => <li key={board.id}><Choice board={board} name={board.name} note={board.kind} onClick={() => choose(board.id)} /></li>)}
          </ul>
        </div>
      )}
    </Sheet>
  );
}

function Choice({ board, name, note, onClick }: { board?: Board; name: string; note: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-4 py-3 text-left hover:text-mint">
      <span className="mat grid h-14 w-18 shrink-0 place-items-center overflow-hidden rounded-xl border border-edge p-1.5">{board ? <span className="block h-10 w-14"><BoardArt board={board} /></span> : <CircleHelp className="text-mint" />}</span>
      <span><strong className="block">{name}</strong><span className="text-sm text-muted">{note}</span></span>
    </button>
  );
}

/** How often the scanner was right on photos someone labeled, and a way to save them. */
export function TestPhotosWindow({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [kept, setKept] = useState<Kept[] | null>(null);
  useEffect(() => { if (open) void keptPhotos().then(setKept, () => setKept([])); }, [open]);
  const labels = kept?.map(({ label }) => label) ?? [], right = labels.filter((label) => label.truth === label.guess).length;
  const name = (id: string) => (id === OTHER ? "Not in the catalog" : findBoard(id)?.name ?? id);
  const remove = async (id: string) => { await deletePhoto(id); setKept(await keptPhotos()); };
  const save = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(exportPhotos(kept!));
    link.download = "Board View test photos.zip";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  };
  return (
    <Sheet open={open} onClose={onClose} title="Test photos">
      {kept && (labels.length === 0 ? <Empty icon={<FlaskConical size={34} />} title="No test photos yet">Scan a part and answer “Is this right?”. The photo is kept in this browser with the right name.</Empty> : (
        <div className="space-y-6">
          <div className="grid grid-cols-3 gap-3">
            {[[`${Math.round((right / labels.length) * 100)}%`, "right"], [String(labels.length), labels.length === 1 ? "photo" : "photos"], [String(labels.filter((label) => label.wasSure && label.truth !== label.guess).length), "wrong but “Identified”"]].map(([value, title]) => <Panel key={title} className="p-4"><p className="font-display text-3xl font-bold text-mint tabular-nums">{value}</p><p className="text-sm text-muted">{title}</p></Panel>)}
          </div>
          <p className="text-sm text-muted">For a fair score, answer for every part you scan, right or wrong. The iPhone app&apos;s accuracy tool can read this file too.</p>
          <Button look="primary" onClick={save}><Download size={17} />Save the photos</Button>
          <ul className="divide-y divide-edge">
            {labels.map((label) => (
              <li key={label.id} className="flex items-center gap-3 py-2.5">
                {label.truth === label.guess ? <CheckCircle2 size={20} className="shrink-0 text-mint" /> : <XCircle size={20} className="shrink-0 text-warn" />}
                <span className="flex-1"><strong className="block">{name(label.truth)}</strong>{label.truth !== label.guess && <span className="text-sm text-muted">Taken for {name(label.guess)}</span>}</span>
                <IconButton label="Delete this photo" className="border-transparent! bg-transparent!" onClick={() => void remove(label.id)}><Trash2 size={18} /></IconButton>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Sheet>
  );
}
