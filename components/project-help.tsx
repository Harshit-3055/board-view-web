"use client";

import { cx } from "@/lib/cx";
import { AiError, diagnose } from "@/lib/ai";
import { type Check, type Diagnosis, commonChecks } from "@/lib/guidance";
import { type Project, languageOf } from "@/lib/project";
import { useDone } from "@/lib/store";
import { useUsb } from "@/lib/usb";
import type { Simulation } from "@/lib/wokwi";
import { CheckCircle2, Circle, Copy, CopyCheck, ExternalLink } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AskBox, Working, useAiGate } from "./ai";
import { Button, OutLink, Panel, Sheet, Warning } from "./ui";

/** Finds out why a finished project doesn't work. The first checks are worked out here, and Gemini can look further. */
export function Trouble({ project, open, onClose }: { project: Project; open: boolean; onClose: () => void }) {
  const done = useDone(project.id);
  const log = useUsb((state) => state.log);
  const { ask, gate } = useAiGate();
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Diagnosis | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const loose = project.wires.flatMap((_, index) => (done.includes(`wire-${index}`) ? [] : [index]));

  const send = (text: string) => ask(async () => {
    const own = new AbortController();
    stop.current = own;
    setAsked(text);
    setProblem(null);
    try {
      const result = await diagnose(text, project, loose, log, own.signal);
      setAnswer(result);
      setQuestion("");
    } catch (error) {
      if (own.signal.aborted) return;
      setProblem(error instanceof AiError ? error.message : "Something went wrong. Try again.");
      if (error instanceof AiError && error.code === "access-code") ask(() => send(text), true);
    } finally {
      if (stop.current === own) setAsked(null);
    }
  });

  return (
    <Sheet open={open} onClose={onClose} title="Why isn't it working?">
      <div className="space-y-8">
        <section className="space-y-3.5">
          <h3 className="text-xl">What happens?</h3>
          {asked !== null ? <Working text="Looking through your wiring and code" onCancel={() => { stop.current?.abort(); setAsked(null); }} /> : (
            <>
              <AskBox value={question} onChange={setQuestion} onSend={send} label="What happens?" placeholder="The motor hums but doesn't turn" />
              <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
                {["Nothing happens", "The readings are wrong", "It works, then stops", "The code won't upload"].map((text) => <Button key={text} size="sm" onClick={() => send(text)}>{text}</Button>)}
              </div>
              {problem && <Warning>{problem}</Warning>}
              <p className="text-xs text-muted">Your words, this project{log ? ", the board's last messages" : ""} and its code are sent to Google Gemini.</p>
            </>
          )}
        </section>
        {answer && <Checks title="What Gemini suggests" note={answer.summary} checks={answer.checks} after="AI can be wrong. Unplug the power before you move any wire." />}
        <Checks title={answer ? "Also worth checking" : "Try these first"} note="Worked out in your browser from your wiring and code." checks={commonChecks(project, loose.map((index) => project.wires[index]))} />
      </div>
      {gate}
    </Sheet>
  );
}

function Checks({ title, note, checks, after }: { title: string; note: string; checks: Check[]; after?: string }) {
  const [tried, setTried] = useState<Set<string>>(new Set());
  return (
    <section className="appear space-y-3.5">
      <div className="space-y-1"><h3 className="text-xl">{title}</h3><p className="text-sm text-muted">{note}</p></div>
      <ul className="space-y-3">
        {checks.map((check) => {
          const isTried = tried.has(check.action);
          return (
            <li key={check.action}>
              <button type="button" aria-pressed={isTried} onClick={() => setTried((old) => new Set(isTried ? [...old].filter((action) => action !== check.action) : [...old, check.action]))} className={cx("flex w-full gap-3.5 rounded-2xl border border-edge bg-panel p-4 text-left transition", isTried && "opacity-55")}>
                {isTried ? <CheckCircle2 className="shrink-0 text-mint" size={22} /> : <Circle className="shrink-0 text-muted" size={22} />}
                <span className="space-y-1.5"><strong className="block">{check.title}</strong><span className="block text-[0.95rem] text-soft">{check.action}</span><span className="block text-sm text-muted">{check.result}</span></span>
              </button>
            </li>
          );
        })}
      </ul>
      {after && <p className="text-sm text-muted">{after}</p>}
    </section>
  );
}

export function CopyButton({ text, label, look, size }: { text: string; label: string; look?: "primary" | "quiet" | "outline"; size?: "sm" | "md" }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return <Button look={look} size={size} onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}>{copied ? <CopyCheck size={17} /> : <Copy size={17} />}<span aria-live="polite">{copied ? "Copied" : label}</span></Button>;
}

/** Moves a project into the Wokwi simulator, for trying it before buying any parts. */
export function Simulator({ project, simulation, open, onClose }: { project: Project; simulation: Simulation; open: boolean; onClose: () => void }) {
  const file = languageOf(project) === "Arduino" ? "sketch.ino" : "main.py";
  return (
    <Sheet open={open} onClose={onClose} title="Try it in a simulator">
      <div className="space-y-6">
        <p className="text-soft">Wokwi is a free simulator that runs in your browser. Keep this page open beside it and paste the files across.</p>
        <ol className="space-y-6">
          <Step number={1} title="Open a new project"><OutLink look="primary" href={simulation.page}>Open Wokwi<ExternalLink size={16} /></OutLink></Step>
          <Step number={2} title="Replace everything in diagram.json"><CopyButton text={simulation.diagram} label="Copy diagram.json" /></Step>
          <Step number={3} title={`Replace everything in ${file}`}><CopyButton text={simulation.code} label={`Copy ${file}`} /></Step>
          {simulation.libraries && <Step number={4} title="Add these in the Library Manager tab"><p className="font-mono text-sm whitespace-pre-line text-soft">{simulation.libraries}</p></Step>}
        </ol>
        {simulation.notes.length > 0 && <Panel className="space-y-2 p-4"><h3>What&apos;s different</h3>{simulation.notes.map((note) => <p key={note} className="text-sm text-soft">{note}</p>)}</Panel>}
        <p className="text-sm text-muted">A simulator can&apos;t show loose wires, weak batteries or a sensor that needs adjusting.</p>
      </div>
    </Sheet>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-bold">{number}</span>
      <div className="space-y-2.5 pt-1"><h3 className="text-base">{title}</h3>{children}</div>
    </li>
  );
}
