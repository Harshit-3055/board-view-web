"use client";

import { cx } from "@/lib/cx";
import { usePlanner } from "@/lib/ai";
import { findBoard } from "@/lib/catalog";
import { groupBy } from "@/lib/group";
import { codeFileName, stepInstructions, wireInstructions } from "@/lib/guidance";
import { type Project, buildTime, extrasOf, languageOf, partOf } from "@/lib/project";
import { shareLink } from "@/lib/share";
import { progressOf, shortageOf, useDone, useStore } from "@/lib/store";
import { wireColor } from "@/lib/wire-style";
import { checkWiring, either } from "@/lib/wiring";
import { simulate } from "@/lib/wokwi";
import { AlertOctagon, AlertTriangle, BadgeCheck, CheckCircle2, ChevronRight, Circle, CircleHelp, Download, PartyPopper, Play, Printer, ShoppingCart, Stethoscope, Trash2, Upload, Volume2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useMemo, useState } from "react";
import { AskBox, Working, useAiGate } from "./ai";
import { PartTile } from "./art";
import { projectHref } from "./project-card";
import { CopyButton, Simulator, Trouble } from "./project-help";
import { ReadAloud } from "./read-aloud";
import { Button, IconButton, Panel, Segments, Sheet, Warning } from "./ui";
import { UsbPanel } from "./usb-panel";
import { WiringMap } from "./wiring-map";

const PAGES = ["Parts", "Wiring", "Steps", "Code"] as const;
type Page = (typeof PAGES)[number];

/** One project: a map of the circuit, then its parts, wiring, steps and code. Large screens show everything side by side. */
export function ProjectView({ project, isShared }: { project: Project; isShared?: boolean }) {
  const [page, setPage] = useState<Page>("Parts");
  const [focus, setFocus] = useState<string | null>(null);
  const [reading, setReading] = useState<"wires" | "steps" | null>(null);
  const [isStuck, setStuck] = useState(false);
  const result = useMemo(() => checkWiring(project), [project]);
  const wrong = useMemo(() => new Set(result.issues.flatMap((issue) => (issue.level === "stop" && issue.wire !== null ? [issue.wire] : []))), [result]);
  const show = (name: Page) => (page === name ? "" : "hidden lg:block print:block");

  return (
    <article className="mx-auto max-w-6xl px-5 pt-8 lg:pt-12">
      <header className="flex flex-wrap items-start justify-between gap-5">
        <div className="max-w-2xl space-y-3">
          <h1 className="text-4xl sm:text-5xl">{project.title}</h1>
          <p className="text-lg text-soft">{project.summary}</p>
          <p className="text-sm font-medium text-muted">{project.level}. Takes about {buildTime(project.minutes)}. Written in {languageOf(project) === "Arduino" ? "Arduino C++" : languageOf(project)}.</p>
        </div>
        <Tools project={project} isShared={isShared} />
      </header>
      <div className="mt-8 grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-8">
        <div className="min-w-0 space-y-6">
          <WiringMap project={project} focus={focus} onFocus={setFocus} wrong={wrong} />
          <Safety project={project} result={result} />
          <div className="no-print lg:hidden"><Segments label="Section" value={page} options={PAGES} onChange={setPage} /></div>
          <div className={show("Parts")}><Parts project={project} /></div>
          <div className={show("Wiring")}><Wires project={project} focus={focus} onFocus={setFocus} wrong={wrong} onRead={() => setReading("wires")} /></div>
        </div>
        <div className="min-w-0 space-y-6">
          <div className={show("Steps")}><Steps project={project} onRead={() => setReading("steps")} /></div>
          <div className={cx("space-y-6", show("Code"))}><Code project={project} /><UsbPanel project={project} /></div>
          <button type="button" onClick={() => setStuck(true)} className="no-print flex w-full items-center gap-4 rounded-card border border-edge bg-panel p-5 text-left transition hover:bg-raised">
            <Stethoscope className="shrink-0 text-mint" />
            <span className="flex-1"><strong className="block font-display text-lg">Why isn&apos;t it working?</strong><span className="text-sm text-muted">Find a loose wire, a wrong setting or a mistake in the code</span></span>
            <ChevronRight className="shrink-0 text-muted" size={20} />
          </button>
          {!isShared && <Change project={project} />}
        </div>
      </div>
      <ReadAloud project={project} instructions={reading === "wires" ? wireInstructions(project) : stepInstructions(project)} open={reading !== null} onClose={() => setReading(null)} />
      <Trouble project={project} open={isStuck} onClose={() => setStuck(false)} />
    </article>
  );
}

function Tools({ project, isShared }: { project: Project; isShared?: boolean }) {
  const router = useRouter();
  const deleteProject = useStore((state) => state.deleteProject);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState("");
  const share = async () => {
    const url = project.idea === null ? `${location.origin}/build/${project.id}` : await shareLink(project, location.origin);
    if (navigator.share && matchMedia("(pointer: coarse)").matches) return void navigator.share({ title: project.title, url }).catch(() => {});
    await navigator.clipboard.writeText(url);
    setNotice("Link copied");
    setTimeout(() => setNotice(""), 2500);
  };
  return (
    <div className="no-print flex items-center gap-2.5">
      {!isShared && <Button onClick={() => void share()}><Upload size={17} />{notice || "Share"}</Button>}
      <IconButton label="Print" className="hidden sm:grid" onClick={() => window.print()}><Printer size={18} /></IconButton>
      {project.idea !== null && !isShared && <IconButton label="Delete project" onClick={() => setConfirming(true)}><Trash2 size={18} /></IconButton>}
      <Sheet open={confirming} onClose={() => setConfirming(false)} title="Delete this project?">
        <p className="text-soft">“{project.title}” and its progress will be removed from this browser.</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button onClick={() => setConfirming(false)}>Keep it</Button>
          <Button className="border-power/40! bg-power/15! text-power!" onClick={() => { deleteProject(project.id); router.push("/build"); }}>Delete</Button>
        </div>
      </Sheet>
    </div>
  );
}

function Safety({ project, result }: { project: Project; result: ReturnType<typeof checkWiring> }) {
  const stops = result.issues.some((issue) => issue.level === "stop");
  const [Icon, title, look] = !result.isSupported ? [CircleHelp, "Wiring not checked", "border-warn/30 bg-warn/[0.08] text-warn"] as const
    : stops ? [AlertOctagon, "Don't build this yet", "border-power/35 bg-power/10 text-power"] as const
      : result.issues.length ? [AlertTriangle, "Check before you connect power", "border-warn/30 bg-warn/[0.08] text-warn"] as const
        : [BadgeCheck, "No wiring problems found", "border-mint/25 bg-mint/[0.07] text-mint"] as const;
  return (
    <section aria-label="Wiring check" className={cx("print-plain space-y-3 rounded-card border p-5", look)}>
      <h2 className="flex items-center gap-2.5 text-lg"><Icon size={21} />{title}</h2>
      {!result.isSupported && <p className="text-sm text-soft">Board View can&apos;t check wiring for this controller. Compare every pin with its documentation.</p>}
      {result.issues.length > 0 && <ul className="space-y-2 text-[0.95rem] text-white">{result.issues.map((issue) => <li key={issue.text} className="flex gap-3"><span aria-hidden className={cx("mt-2 size-1.5 shrink-0 rounded-full", issue.level === "stop" ? "bg-power" : "bg-warn")} />{issue.text}</li>)}</ul>}
      {project.idea !== null && <p className="text-sm text-muted">Planned by AI, which can make mistakes. Compare each pin with the labels on your parts.</p>}
    </section>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Panel className="print-plain space-y-4 p-5 print:break-inside-avoid">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3"><h2 className="text-xl">{title}</h2>{action}</div>
      {children}
    </Panel>
  );
}

function Tick({ on }: { on: boolean }) {
  return on ? <CheckCircle2 size={22} className="shrink-0 text-mint" /> : <Circle size={22} className="shrink-0 text-muted" />;
}

function Parts({ project }: { project: Project }) {
  const { kit, setPart, toggleDone } = useStore();
  const done = useDone(project.id);
  const missing = shortageOf(project, kit, done);
  const extras = extrasOf(project);
  // Three LEDs of different colors are still three of the same thing to find.
  const groups = [...groupBy(project.parts.filter((part) => part.board !== null), (part) => part.board!)];
  return (
    <Section title="Parts">
      <ul className="space-y-3">
        {groups.map(([id, parts]) => {
          const board = findBoard(id), need = missing.parts.find((item) => item.id === id), count = parts.reduce((sum, part) => sum + part.quantity, 0);
          const name = parts.length === 1 ? parts[0].name : (board?.name ?? parts[0].name), note = parts.length === 1 ? parts[0].note : parts.map((part) => part.name).join(", ");
          return (
            <li key={id} className="flex items-center gap-3.5">
              <Link href={board ? `/catalog/${board.id}` : "#"} className="flex min-w-0 flex-1 items-center gap-3.5">
                <PartTile board={board} owned={!need} className="h-15 w-18" />
                <span className="min-w-0">
                  <strong className="block">{name}{count > 1 && ` ×${count}`}</strong>
                  {note && <span className="block text-sm text-muted">{note}</span>}
                  <span className={cx("flex items-center gap-1.5 text-sm", need ? "text-warn" : "text-mint")}>{need ? <><ShoppingCart size={14} />You need {need.count}</> : <><CheckCircle2 size={14} />You have this</>}</span>
                </span>
              </Link>
              {need && <Button look="outline" size="sm" className="no-print" onClick={() => setPart(need.id, (kit[need.id] ?? 0) + need.count)} aria-label={`Got it. Add ${name} to My Parts`}>Got it</Button>}
            </li>
          );
        })}
      </ul>
      {extras.length > 0 && (
        <div className="space-y-1 border-t border-edge pt-4">
          <h3>You also need</h3>
          {extras.map((part) => {
            const key = `extra-${part.ref}`, has = done.includes(key);
            return (
              <button key={part.ref} type="button" aria-pressed={has} onClick={() => toggleDone(project.id, key)} className="flex w-full items-start gap-3 py-2 text-left">
                <Tick on={has} /><span>{part.name}{part.quantity > 1 && ` ×${part.quantity}`}{part.note && <span className="block text-sm text-muted">{part.note}</span>}</span>
              </button>
            );
          })}
        </div>
      )}
      {project.alternatives && project.alternatives.length > 0 && (
        <p className="text-sm text-muted">{project.alternatives.includes("rpi-5") ? "Works with any Raspberry Pi that has the 40-pin header." : `Also works with ${either(project.alternatives.flatMap((id) => findBoard(id)?.name ?? []))}.`}</p>
      )}
    </Section>
  );
}

function Wires({ project, focus, onFocus, wrong, onRead }: { project: Project; focus: string | null; onFocus: (ref: string | null) => void; wrong: Set<number>; onRead: () => void }) {
  const done = useDone(project.id);
  const toggleDone = useStore((state) => state.toggleDone);
  const refs = [...new Set(project.wires.map((wire) => wire.part))];
  return (
    <Section title="Wiring" action={<Button size="sm" className="no-print" onClick={onRead}><Volume2 size={16} />Read to me</Button>}>
      <p className="flex min-h-6 items-center justify-between gap-3 text-sm text-muted">{focus ? `Wires for ${partOf(project, focus)?.name}` : "Tick each wire once it's connected."}{focus && <button type="button" className="font-semibold text-mint" onClick={() => onFocus(null)}>Show all</button>}</p>
      {refs.map((ref) => {
        const wires = project.wires.flatMap((wire, index) => (wire.part === ref && (!focus || wire.part === focus || wire.to === focus) ? [{ wire, index }] : []));
        if (!wires.length) return null;
        return (
          <div key={ref} className="space-y-1">
            <h3 className="pt-1 text-base">{partOf(project, ref)?.name ?? ref}</h3>
            {wires.map(({ wire, index }) => {
              const key = `wire-${index}`, isDone = done.includes(key), color = wireColor(project, index);
              const end = wire.to === project.controller ? wire.toPin : `${wire.toPin} · ${partOf(project, wire.to)?.name ?? wire.to}`;
              return (
                <button key={key} type="button" aria-pressed={isDone} onClick={() => toggleDone(project.id, key)} className={cx("flex min-h-12 w-full items-center gap-3 text-left transition-opacity", isDone && "opacity-50")}>
                  <Tick on={isDone} />
                  <Pin name={wire.pin} color={color} /><span className="sr-only"> to </span>
                  <span aria-hidden className="print-ink relative h-[3px] min-w-5 flex-1 rounded-full before:absolute before:-top-0.5 before:-left-px before:size-[7px] before:rounded-full before:bg-inherit after:absolute after:-top-0.5 after:-right-px after:size-[7px] after:rounded-full after:bg-inherit" style={{ background: color }} />
                  <Pin name={end} color={color} />
                  {wrong.has(index) && <><span className="sr-only">, has a problem</span><AlertOctagon size={19} className="shrink-0 text-power" /></>}
                </button>
              );
            })}
          </div>
        );
      })}
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted"><span><i className="print-ink mr-1.5 inline-block size-2 rounded-full bg-power" />Power</span><span><i className="print-ink mr-1.5 inline-block size-2 rounded-full bg-ground" />Ground</span><span>Other colors are signals</span></p>
    </Section>
  );
}

const Pin = ({ name, color }: { name: string; color: string }) => (
  <span className="max-w-[45%] rounded-lg border px-2.5 py-1.5 font-mono text-[0.82rem] leading-tight font-semibold" style={{ borderColor: `${color}80`, background: `${color}26` }}>{name}</span>
);

function Steps({ project, onRead }: { project: Project; onRead: () => void }) {
  const done = useDone(project.id);
  const { toggleDone, startAgain } = useStore();
  const progress = progressOf(project, done);
  return (
    <Section title="Steps" action={<Button size="sm" className="no-print" onClick={onRead}><Volume2 size={16} />Read to me</Button>}>
      <div className="no-print flex items-center gap-3 text-xs font-bold text-muted tabular-nums"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/12"><span className="block h-full rounded-full bg-mint transition-[width]" style={{ width: `${progress * 100}%` }} /></span>{Math.round(progress * 100)}%</div>
      <ol className="space-y-1">
        {project.steps.map((step, index) => {
          const key = `step-${index}`, isDone = done.includes(key);
          return (
            <li key={key}>
              <button type="button" aria-pressed={isDone} onClick={() => toggleDone(project.id, key)} className="flex w-full gap-4 py-2 text-left">
                <span className={cx("grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold transition", isDone ? "bg-mint text-ink" : "bg-white/10")}>{isDone ? "✓" : index + 1}</span>
                <span className={cx("pt-1 leading-relaxed", isDone && "text-muted")}>{step}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {progress >= 1 && <div className="appear no-print flex items-center justify-between gap-3 rounded-2xl bg-mint/10 p-4 text-mint"><strong className="flex items-center gap-2.5 font-display text-lg"><PartyPopper size={21} />You built it!</strong><Button size="sm" onClick={() => startAgain(project.id)}>Start again</Button></div>}
    </Section>
  );
}

function Code({ project }: { project: Project }) {
  const [isSimulating, setSimulating] = useState(false);
  const simulation = useMemo(() => simulate(project), [project]);
  const language = languageOf(project);
  const download = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([project.code], { type: "text/plain" }));
    link.download = codeFileName(project);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  const hint = project.idea !== null ? "AI wrote this code and nobody has tested it. Read it before you run it."
    : language === "Arduino" ? "Upload it from the Arduino IDE." : language === "Python" ? "Save it on the Raspberry Pi and run it with python3." : "Run it below, or from the Thonny editor.";
  return (
    <Section title="Code">
      {project.libraries.length > 0 && <p className="text-sm">Install first: <strong>{project.libraries.join(", ")}</strong></p>}
      <div className="no-print flex flex-wrap gap-2.5">
        <CopyButton text={project.code} label="Copy" />
        <Button onClick={download}><Download size={17} />{codeFileName(project).endsWith("ino") ? "Download .ino" : "Download .py"}</Button>
        {simulation && <Button onClick={() => setSimulating(true)}><Play size={17} />Simulate</Button>}
      </div>
      <pre tabIndex={0} aria-label="Program" className="max-h-[34rem] overflow-auto rounded-2xl bg-black/50 p-4 font-mono text-[0.82rem] leading-relaxed print:max-h-none print:whitespace-pre-wrap"><code>{highlight(project.code, language === "Arduino" ? "//" : "#")}</code></pre>
      <p className="text-sm text-muted">{hint}</p>
      {simulation && <Simulator project={project} simulation={simulation} open={isSimulating} onClose={() => setSimulating(false)} />}
    </Section>
  );
}

/** Color the comments and imports so the instructions stand out. */
function highlight(code: string, marker: string): ReactNode {
  return code.split("\n").map((line, i) => {
    const at = line.indexOf(marker), isComment = at >= 0 && line[at - 1] !== ":" && (line.slice(0, at).match(/"/g)?.length ?? 0) % 2 === 0;
    const plain = isComment ? line.slice(0, at) : line;
    return <span key={i}><span className={/^(#include|#define|import |from )/.test(plain) ? "text-[#c791ff]" : undefined}>{plain}</span>{isComment && <span className="text-[#76b894]">{line.slice(at)}</span>}{"\n"}</span>;
  });
}

function Change({ project }: { project: Project }) {
  const router = useRouter();
  const { working, problem, needsCode, start, cancel, open } = usePlanner();
  const { ask, gate } = useAiGate();
  const [text, setText] = useState("");
  const send = (wish: string) => ask(async () => {
    const plan = await start(wish, project);
    if (!plan) return;
    setText("");
    open();
    router.push(projectHref(plan));
  }, needsCode);
  return (
    <section className="no-print space-y-3.5 pt-2">
      <h2 className="text-xl">Change it with AI</h2>
      {working ? <Working text={working} onCancel={cancel} /> : (
        <>
          <AskBox value={text} onChange={setText} onSend={send} label="Describe a change" placeholder="Describe a change" />
          <div className="flex flex-wrap gap-2">{["Use only my parts", "Make it simpler", "Use an ESP32", "Add a display"].map((wish) => <Button key={wish} size="sm" onClick={() => send(wish)}>{wish}</Button>)}</div>
          {problem && <Warning>{problem}</Warning>}
        </>
      )}
      {gate}
    </section>
  );
}
