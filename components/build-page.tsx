"use client";

import { usePlanner } from "@/lib/ai";
import { BASICS, PACKS, findBoard } from "@/lib/catalog";
import { type Project, builtInProjects, matchesIdea } from "@/lib/project";
import { shortageOf, useStore } from "@/lib/store";
import { Dices, Plus, ScanLine, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { AskBox, Working, useAiGate } from "./ai";
import { BoardArt, PartTile } from "./art";
import { PartPicker } from "./kit";
import { ProjectCard, projectHref } from "./project-card";
import { Button, LinkButton, Warning } from "./ui";

/** An idea picked on a part's page, waiting for the idea box. */
export const useDraft = create<{ draft: string; set: (draft: string) => void }>()((set) => ({ draft: "", set: (draft) => set({ draft }) }));

export function BuildPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-12 px-5 pt-8 lg:pt-12">
      <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr] lg:items-stretch">
        <Ideas />
        <Workbench />
      </div>
      <Projects />
    </div>
  );
}

function Ideas() {
  const router = useRouter();
  const { working, idea, problem, needsCode, finished, start, cancel, open } = usePlanner();
  const { ask, gate } = useAiGate();
  const { draft, set: setDraft } = useDraft();
  const kit = useStore((state) => state.kit);
  const matches = draft.length > 2 ? builtInProjects.filter((project) => matchesIdea(project, draft)).slice(0, 2) : [];
  const send = (text: string) => ask(async () => { if (await start(text)) setDraft(""); }, needsCode);
  useEffect(() => {
    // Open a finished plan as soon as this page is showing.
    if (!finished) return;
    open();
    router.push(projectHref(finished));
  }, [finished, open, router]);
  const surprise = () => {
    if (Object.keys(kit).length) return send("Surprise me with a fun project I can build from the parts I own");
    router.push(projectHref(builtInProjects[Math.floor(Math.random() * builtInProjects.length)]));
  };
  return (
    <section className="flex flex-col gap-5 rounded-3xl border border-mint/25 bg-linear-to-br from-mint/[0.17] via-panel to-panel p-6 sm:p-8">
      <h1 className="text-3xl sm:text-4xl">What do you want to build?</h1>
      {working ? <><p className="text-muted">“{idea}”</p><Working text={working} onCancel={cancel} /></> : (
        <>
          <AskBox value={draft} onChange={setDraft} onSend={send} label="Your idea" placeholder="A robot that follows a line" />
          {matches.map((project) => (
            <Link key={project.id} href={projectHref(project)} className="appear flex items-center gap-3 rounded-2xl bg-white/[0.06] px-4 py-3 transition hover:bg-white/[0.1]">
              <Zap size={19} className="shrink-0 text-mint" /><span><strong className="block">{project.title}</strong><span className="text-sm text-muted">Already here, and works offline</span></span>
            </Link>
          ))}
          {problem && <Warning>{problem}</Warning>}
          <div className="flex flex-wrap gap-2">
            <Button look="outline" size="sm" onClick={surprise}><Dices size={17} />Surprise me</Button>
            {["Smart doorbell", "Water my plants", "Room temperature on my phone", "Obstacle-avoiding robot"].map((text) => <Button key={text} size="sm" onClick={() => send(text)}>{text}</Button>)}
          </div>
          <p className="mt-auto text-sm text-muted">Gemini plans it, then Board View checks every wire. Leave out personal details.</p>
        </>
      )}
      {gate}
    </section>
  );
}

function Workbench() {
  const { kit, kitOrder, setPart } = useStore();
  const [picking, setPicking] = useState(false);
  const owned = kitOrder.flatMap((id) => findBoard(id) ?? []);
  const basics = BASICS.filter((id) => !kit[id]).flatMap((id) => findBoard(id) ?? []);
  return (
    <section id="parts" className="flex min-w-0 flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-2xl">My Parts</h2>
        <Button look="outline" size="sm" onClick={() => setPicking(true)}><Plus size={17} />Add parts</Button>
      </div>
      <div className="mat flex min-h-56 flex-1 flex-col rounded-3xl border border-edge p-5">
        {owned.length === 0 ? (
          <div className="m-auto flex max-w-xs flex-col items-center gap-4 py-4 text-center">
            <span className="flex">{["arduino-uno", "hc-sr04", "servo"].map((id, i) => <PartTile key={id} board={findBoard(id)} owned={false} className={["h-16 w-20 -rotate-6", "-mx-2 h-16 w-20", "h-16 w-20 rotate-6"][i]} />)}</span>
            <p className="font-semibold">Add the parts you own to see what you can build with them.</p>
            <div className="flex flex-wrap justify-center gap-2.5"><LinkButton href="/scan" look="primary" size="sm"><ScanLine size={17} />Scan parts</LinkButton><Button size="sm" onClick={() => setPicking(true)}>Pick from a list</Button></div>
          </div>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(6.4rem,1fr))] gap-x-3 gap-y-5">
            {owned.map((board) => (
              <li key={board.id} className="relative">
                <Link href={`/catalog/${board.id}`} className="flex flex-col items-center gap-2 text-center text-xs font-semibold">
                  <span className="block h-17 w-full"><BoardArt board={board} /></span>{board.name}
                </Link>
                {kit[board.id] > 1 && !PACKS.has(board.id) && <span className="absolute -top-1 right-1 rounded-full bg-mint px-2 py-0.5 text-xs font-bold text-ink">×{kit[board.id]}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {owned.length > 0 && basics.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">Do you have these too?{basics.map((board) => <Button key={board.id} size="sm" onClick={() => setPart(board.id, 1)}><Plus size={15} />{PACKS.has(board.id) && !board.name.endsWith("s") ? `${board.name}s` : board.name}</Button>)}</div>
      )}
      <PartPicker open={picking} onClose={() => setPicking(false)} />
    </section>
  );
}

function Projects() {
  const { kit, projects, done } = useStore();
  const hasKit = Object.keys(kit).length > 0;
  const rows = useMemo(() => {
    const all = builtInProjects.map((project) => ({ project, count: shortageOf(project, kit, done[project.id]).count }));
    return hasKit ? all.toSorted((a, b) => a.count - b.count) : all;
  }, [kit, done, hasKit]);
  const pick = (test: (count: number) => boolean) => rows.filter((row) => test(row.count)).map((row) => row.project);
  const ready = hasKit ? pick((count) => count === 0) : [], close = hasKit ? pick((count) => count === 1) : [];
  return (
    <div className="space-y-12">
      <Group title="Your projects" projects={projects} />
      <Group title="Ready to build" projects={ready} />
      <Group title="One part away" projects={close} />
      <Group title={ready.length || close.length ? "More ideas" : "Projects to try"} projects={hasKit ? pick((count) => count > 1) : builtInProjects} />
    </div>
  );
}

function Group({ title, projects }: { title: string; projects: Project[] }) {
  if (!projects.length) return null;
  return (
    <section className="space-y-5">
      <h2 className="text-2xl">{title}</h2>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{projects.map((project) => <li key={project.id}><ProjectCard project={project} /></li>)}</ul>
    </section>
  );
}
