import { BoardArt } from "@/components/art";
import { BoardRow } from "@/components/catalog-page";
import { BookmarkButton, OwnControl } from "@/components/kit";
import { IdeaList, Questions, UsedIn } from "@/components/part-extras";
import { HeaderTable, PinDiagram } from "@/components/pin-diagram";
import { OutLink, Panel } from "@/components/ui";
import { boards, findBoard, isScannable } from "@/lib/catalog";
import { headerFor, layoutFor } from "@/lib/layouts";
import { BookOpen, ChevronLeft, ExternalLink, FileText, ScanLine } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

type Props = { params: Promise<{ id: string }> };

// Every page is built ahead of time, so there's nothing to wait for and no placeholder to show.
export const instant = false;
export const generateStaticParams = () => boards.map(({ id }) => ({ id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const board = findBoard((await params).id);
  return board ? { title: `${board.name}: pins, specs and projects`, description: board.overview, openGraph: { title: board.name, description: board.overview } } : {};
}

export default async function Page({ params }: Props) {
  const board = findBoard((await params).id);
  if (!board) notFound();
  const { id, name, projects, pins } = board;
  const header = headerFor(id), layout = layoutFor(id);
  const isScanned = isScannable(board);
  return (
    <article className="mx-auto max-w-6xl px-5 pt-5 lg:pt-8">
      <Link href="/catalog" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-muted hover:text-white"><ChevronLeft size={18} />Catalog</Link>
      <header className="mt-2 grid gap-8 lg:grid-cols-[1fr_1.15fr] lg:items-center">
        <div className="mat h-64 rounded-3xl border border-edge p-8 sm:h-80"><BoardArt board={board} eager /></div>
        <div className="space-y-5">
          <div className="space-y-2"><h1 className="text-4xl sm:text-5xl">{name}</h1><p className="text-muted">{board.kind} by {board.maker === "Various" ? "various makers" : board.maker}</p></div>
          <p className="text-lg text-soft">{board.overview}</p>
          <div className="flex items-center gap-3"><OwnControl board={{ id, name }} /><BookmarkButton board={{ id, name }} /></div>
          <p className="border-l-2 border-mint pl-4 text-soft"><strong className="block text-white">Check the markings</strong>{board.check}</p>
        </div>
      </header>
      <div className="mt-12 grid gap-12 lg:grid-cols-[1.35fr_1fr] lg:gap-14">
        <div className="min-w-0 space-y-12">
          {(header || layout) && (
            <section className="space-y-4">
              <h2 className="text-2xl">Pinout</h2>
              {header ? <HeaderTable map={header} /> : <PinDiagram id={id} name={name} />}
              {board.pinout && <OutLink href={`/pinouts/${board.pinout}-full-pinout.pdf`}><FileText size={17} />Official pinout (PDF)</OutLink>}
            </section>
          )}
          {!header && !layout && board.pinout && <section className="space-y-4"><h2 className="text-2xl">Pinout</h2><OutLink href={`/pinouts/${board.pinout}-full-pinout.pdf`}><FileText size={17} />Official pinout (PDF)</OutLink></section>}
          {pins && (
            <section className="space-y-4">
              <h2 className="text-2xl">Connections</h2>
              <Panel><dl className="divide-y divide-edge px-5">{pins.map((pin) => <div key={pin.name} className="grid grid-cols-[8.5rem_1fr] gap-4 py-3.5"><dt className="font-mono text-sm font-semibold text-mint">{pin.name}</dt><dd className="text-[0.95rem]">{pin.role}</dd></div>)}</dl></Panel>
              <p className="text-sm text-muted">The pin order varies between makers. Follow the labels on your part, not the order of this list.</p>
            </section>
          )}
          <UsedIn id={id} />
          <Questions board={{ id, name, pins }} />
          <IdeaList board={{ name, projects }} />
        </div>
        <aside className="min-w-0 space-y-12">
          <section className="space-y-4">
            <h2 className="text-2xl">Specifications</h2>
            <Panel><dl className="divide-y divide-edge px-5 text-[0.95rem]">{[{ name: "Reference model", value: board.reference }, ...board.specs, ...(board.interfaces.length ? [{ name: "Interfaces", value: board.interfaces.join(", ") }] : [])].map((spec) => <div key={spec.name} className="flex justify-between gap-6 py-3.5"><dt className="text-muted">{spec.name}</dt><dd className="text-right font-medium">{spec.value}</dd></div>)}</dl></Panel>
            <p className="flex items-center gap-2 text-sm text-muted">{isScanned ? <ScanLine size={16} /> : <BookOpen size={16} />}{isScanned ? "The scanner recognizes this part" : "The scanner only knows this part by its printed name, if it has one"}</p>
          </section>
          {board.related.length > 0 && <section className="space-y-3"><h2 className="text-2xl">Works with</h2><ul className="space-y-3">{board.related.flatMap((other) => findBoard(other) ?? []).map((other) => <li key={other.id} className="flex"><BoardRow board={other} /></li>)}</ul><p className="text-sm text-muted">Check voltages and module versions before you connect them.</p></section>}
          {(board.link || board.datasheet) && <section className="space-y-4"><h2 className="text-2xl">References</h2><div className="flex flex-wrap gap-2.5">{board.link && <OutLink href={board.link}>Documentation<ExternalLink size={15} /></OutLink>}{board.datasheet && <OutLink href={board.datasheet}>Datasheet<ExternalLink size={15} /></OutLink>}</div></section>}
        </aside>
      </div>
    </article>
  );
}
