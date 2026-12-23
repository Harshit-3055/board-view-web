"use client";

import { cx } from "@/lib/cx";
import { findBoard } from "@/lib/catalog";
import { type Project, buildTime } from "@/lib/project";
import { progressOf, shortageOf, useDone, useStore } from "@/lib/store";
import { Check, Hammer } from "lucide-react";
import Link from "next/link";
import { PartTile } from "./art";

export const projectHref = (project: Project) => (project.idea === null ? `/build/${project.id}` : `/build/my-project#${project.id}`);

export function ProjectCard({ project }: { project: Project }) {
  const kit = useStore((state) => state.kit);
  const done = useDone(project.id);
  const hasKit = Object.keys(kit).length > 0;
  const missing = shortageOf(project, kit, done);
  const progress = progressOf(project, done);
  const boards = [...new Set(project.parts.map((part) => part.board))].flatMap((id) => findBoard(id) ?? []);
  const name = findBoard(missing.parts[0]?.id)?.name ?? missing.extras[0]?.name;
  return (
    <Link href={projectHref(project)} className="group flex h-full flex-col gap-3.5 rounded-card border border-edge bg-panel p-4 transition hover:border-white/25 hover:bg-raised">
      <span className="flex items-start">
        {boards.slice(0, 4).map((board, i) => <PartTile key={board.id} board={board} owned={!hasKit || !missing.parts.some((need) => need.id === board.id)} className={cx("h-14 w-16", i > 0 && "-ml-2.5")} />)}
        {progress > 0 && (
          <span className="ml-auto grid size-10 place-items-center rounded-full" style={{ background: `conic-gradient(var(--color-mint) ${progress * 360}deg, rgb(255 255 255 / 0.12) 0)` }} aria-label={`${Math.round(progress * 100)} percent built`}>
            <span className="grid size-8 place-items-center rounded-full bg-panel text-mint">{progress >= 1 ? <Check size={16} /> : <Hammer size={15} />}</span>
          </span>
        )}
      </span>
      <span className="space-y-1">
        <span className="block font-display text-lg leading-snug font-bold">{project.title}</span>
        <span className="line-clamp-2 text-sm text-muted">{project.summary}</span>
      </span>
      <span className="mt-auto flex flex-wrap items-center gap-x-2.5 gap-y-2 text-xs font-medium text-muted">
        {hasKit && <span className={cx("max-w-[14rem] truncate rounded-full px-2.5 py-1 font-bold", missing.count ? "bg-warn/15 text-warn" : "bg-mint text-ink")}>{missing.count === 0 ? "Ready to build" : missing.count === 1 ? `Needs ${name}` : `Needs ${missing.count} parts`}</span>}
        {project.level}, {buildTime(project.minutes)}
      </span>
    </Link>
  );
}
