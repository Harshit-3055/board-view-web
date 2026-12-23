"use client";

import { AiError, askAboutPart } from "@/lib/ai";
import type { Board } from "@/lib/catalog";
import { findController } from "@/lib/controllers";
import { projectsUsing, shortageOf, useStore } from "@/lib/store";
import { ArrowUpRight, Lightbulb } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AskBox, useAiGate } from "./ai";
import { useDraft } from "./build-page";
import { ProjectCard } from "./project-card";
import { Button, Panel, Warning } from "./ui";

/** Built-in and saved projects with this part, closest to ready first. */
export function UsedIn({ id }: { id: string }) {
  const { projects, kit, done } = useStore();
  const [showsAll, setShowsAll] = useState(false);
  const rows = useMemo(() => projectsUsing(id, projects).toSorted((a, b) => shortageOf(a, kit, done[a.id]).count - shortageOf(b, kit, done[b.id]).count), [id, projects, kit, done]);
  if (!rows.length) return null;
  return (
    <section className="space-y-4">
      <h2 className="text-2xl">Used in {rows.length} {rows.length === 1 ? "project" : "projects"}</h2>
      <ul className="grid gap-4 sm:grid-cols-2">{rows.slice(0, showsAll ? undefined : 4).map((project) => <li key={project.id}><ProjectCard project={project} /></li>)}</ul>
      {rows.length > 4 && !showsAll && <Button onClick={() => setShowsAll(true)}>Show all {rows.length}</Button>}
    </section>
  );
}

/** Ideas from the catalog go to the idea box, so nothing is sent until someone presses send. */
export function IdeaList({ board }: { board: Pick<Board, "name" | "projects"> }) {
  const router = useRouter();
  const setDraft = useDraft((state) => state.set);
  const pick = (idea: string) => {
    const text = idea.replace(/\.$/, "");
    setDraft(text.toLowerCase().includes(board.name.toLowerCase()) ? text : `${text}, using the ${board.name}`);
    router.push("/build");
  };
  return (
    <section className="space-y-4">
      <h2 className="text-2xl">Project ideas</h2>
      <ul className="space-y-2.5">
        {board.projects.map((idea) => (
          <li key={idea}><button type="button" onClick={() => pick(idea)} className="flex w-full items-center gap-4 rounded-2xl border border-edge bg-panel p-4 text-left transition hover:bg-raised"><Lightbulb size={19} className="shrink-0 text-mint" /><span className="flex-1">{idea}</span><ArrowUpRight size={18} className="shrink-0 text-muted" /></button></li>
        ))}
      </ul>
    </section>
  );
}

/** Questions about a part, answered by Gemini from the facts on its page. */
export function Questions({ board }: { board: Pick<Board, "id" | "name" | "pins"> }) {
  const { ask, gate } = useAiGate();
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const suggestions = findController(board.id) ? ["Which pins read analog sensors?", "Is 5 V safe on its pins?", "Which pins should I avoid?"] : board.pins ? ["How do I connect it?", "Which voltage does it need?"] : ["What is it for?", "How do I choose one?"];
  const send = (text: string) => ask(async () => {
    stop.current?.abort();
    const own = new AbortController();
    stop.current = own;
    setAsked(text);
    setAnswer(null);
    setProblem(null);
    setQuestion("");
    try {
      setAnswer(await askAboutPart(text, board.id, own.signal));
    } catch (error) {
      if (own.signal.aborted) return;
      setAsked("");
      setQuestion(text);
      setProblem(error instanceof AiError ? error.message : "Something went wrong. Try again.");
      if (error instanceof AiError && error.code === "access-code") ask(() => send(text), true);
    }
  });
  return (
    <section className="space-y-4">
      <h2 className="text-2xl">Ask about it</h2>
      <AskBox value={question} onChange={setQuestion} onSend={send} label={`Ask about the ${board.name}`} placeholder="Can it run from 3.3 V?" />
      {!asked && <div className="flex flex-wrap gap-2">{suggestions.map((text) => <Button key={text} size="sm" onClick={() => send(text)}>{text}</Button>)}</div>}
      {asked && <Panel className="appear space-y-2 p-5" aria-live="polite"><p className="text-sm font-semibold text-muted">{asked}</p>{answer === null ? <p className="animate-pulse text-muted">Reading the facts on this page…</p> : <p className="leading-relaxed">{answer}</p>}</Panel>}
      {problem && <Warning>{problem}</Warning>}
      <p className="text-sm text-muted">Gemini answers from the facts on this page. It can be wrong, so check voltages and pins before you connect anything.</p>
      {gate}
    </section>
  );
}
