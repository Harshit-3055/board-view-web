"use client";

import { type Instruction, spoken } from "@/lib/guidance";
import type { Project } from "@/lib/project";
import { useDone, useStore } from "@/lib/store";
import { ArrowRight, ChevronLeft, CircleCheckBig, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button, IconButton, Sheet } from "./ui";

function say(text: string) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const words = new SpeechSynthesisUtterance(spoken(text));
  words.lang = "en-US";
  words.rate = 0.95;
  speechSynthesis.speak(words);
}

/** One instruction at a time in large type, read aloud, for when both hands are busy. */
export function ReadAloud({ project, instructions, open, onClose }: { project: Project; instructions: Instruction[]; open: boolean; onClose: () => void }) {
  return <Sheet open={open} onClose={onClose} title={project.title}>{open && <Reader project={project} instructions={instructions} onClose={onClose} />}</Sheet>;
}

function Reader({ project, instructions, onClose }: { project: Project; instructions: Instruction[]; onClose: () => void }) {
  const done = useDone(project.id);
  const setDone = useStore((state) => state.setDone);
  // Carry on from the first thing that isn't ticked yet.
  const [index, setIndex] = useState(() => Math.max(0, instructions.findIndex((item) => !done.includes(item.key))));
  const [isMuted, setMuted] = useState(false);
  const current = instructions[index];

  useEffect(() => {
    if (!isMuted) say(current?.text ?? "That's everything. Check the wiring once more before you connect power.");
    return () => window.speechSynthesis?.cancel();
  }, [current, isMuted]);

  useEffect(() => {
    // Keep the screen on while someone builds.
    let lock: WakeLockSentinel | undefined;
    navigator.wakeLock?.request("screen").then((sentinel) => { lock = sentinel; }).catch(() => {});
    return () => { void lock?.release(); };
  }, []);

  const next = useCallback(() => {
    if (current) setDone(project.id, current.key);
    setIndex((i) => Math.min(i + 1, instructions.length));
  }, [current, instructions.length, project.id, setDone]);
  const back = () => setIndex((i) => Math.max(0, i - 1));

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") next();
      if (event.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [next]);

  if (!current) {
    return (
      <div className="flex min-h-[50dvh] flex-col items-center justify-center gap-5 text-center">
        <CircleCheckBig size={56} className="text-mint" />
        <h3 className="text-3xl">That&apos;s everything</h3>
        <p className="text-lg text-muted">Check the wiring once more before you connect power.</p>
        <div className="flex gap-3"><Button onClick={back}><ChevronLeft size={18} />Back</Button><Button look="primary" onClick={onClose}>Done</Button></div>
      </div>
    );
  }
  return (
    <div className="flex min-h-[60dvh] flex-col gap-4">
      <progress value={index} max={instructions.length} className="h-1.5 w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-mint [&::-webkit-progress-bar]:bg-white/12 [&::-webkit-progress-value]:bg-mint" aria-label="Progress" />
      <button type="button" onClick={next} className="flex flex-1 flex-col items-start gap-4 rounded-3xl border border-edge bg-panel p-6 text-left" aria-label={`${current.text} Tap when it's done`}>
        <span className="font-semibold text-mint">{current.title}</span>
        <span className="font-display text-[clamp(1.6rem,6.5vw,2.6rem)] leading-tight font-bold tracking-tight">{current.text}</span>
      </button>
      <div className="flex gap-3">
        <Button size="lg" className="flex-1" onClick={back} disabled={index === 0}><ChevronLeft size={19} />Back</Button>
        <Button size="lg" className="flex-1" onClick={() => say(current.text)}><Volume2 size={19} />Repeat</Button>
        <IconButton label={isMuted ? "Turn the voice on" : "Turn the voice off"} className="size-13!" onClick={() => setMuted(!isMuted)}>{isMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}</IconButton>
      </div>
      <Button look="primary" size="lg" onClick={next}>Done, next<ArrowRight size={19} /></Button>
    </div>
  );
}
