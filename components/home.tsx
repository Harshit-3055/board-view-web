"use client";

import { cx } from "@/lib/cx";
import { findBoard } from "@/lib/catalog";
import { describePin, layoutFor } from "@/lib/layouts";
import { type Project, buildTime, builtInProjects } from "@/lib/project";
import { shortageOf } from "@/lib/store";
import { checkWiring } from "@/lib/wiring";
import { AlertOctagon, BadgeCheck, Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BoardArt } from "./art";
import { PinOverlay } from "./pin-overlay";
import { Panel } from "./ui";
import { WiringMap } from "./wiring-map";

const UNO = layoutFor("arduino-uno")!;
/** Found by the scanner in this photo. */
const UNO_POSE = [{ x: 0.1772, y: 0.0809 }, { x: 0.8887, y: 0.0809 }, { x: 0.8837, y: 0.913 }, { x: 0.1738, y: 0.913 }];
const TOUR = ["D13", "A0", "5V", "D9", "SDA", "3.3V", "D0"].map((name) => UNO.pins.findIndex((pin) => pin.name === name));

/** A real photo with every pin named. It points out a few pins until someone picks one. */
export function PinDemo() {
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    if (picked !== null || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setStep((old) => (old + 1) % TOUR.length), 2600);
    return () => clearInterval(timer);
  }, [picked]);
  const index = picked ?? TOUR[step], pin = UNO.pins[index];
  return (
    <figure className="overflow-hidden rounded-[2rem] border border-edge bg-panel">
      <svg viewBox="0 -28 1280 870" className="block w-full bg-[#bcbcbc]" role="img" aria-label="Photo of an Arduino Uno with a name beside every pin">
        <image href="/photos/uno.jpg" width="1280" height="842" style={{ filter: "brightness(0.74)" }} />
        <PinOverlay layout={UNO} pose={UNO_POSE} width={1280} height={842} selected={index} onSelect={(next) => setPicked(next === picked ? null : next)} />
      </svg>
      <figcaption className="flex min-h-24 items-start gap-4 px-6 py-4">
        <span className="w-16 shrink-0 font-mono text-2xl font-bold text-mint">{pin.name}</span>
        <span className="flex-1 text-soft">{describePin("arduino-uno", pin.name)}<span className="mt-1.5 block text-xs text-muted">Tap any pin. Photo: <a className="underline" target="_blank" rel="noreferrer" href="https://commons.wikimedia.org/wiki/File:Arduino_Uno_006.jpg">oomlout, CC BY-SA 2.0</a></span></span>
      </figcaption>
    </figure>
  );
}

const DRAWER = ["arduino-uno", "hc-sr04", "servo", "piezo-buzzer", "dht11", "ssd1306", "soil-moisture", "pico", "potentiometer", "rpi-4-b"];
const BASICS_KIT = { "jumper-wires": 1, breadboard: 1, led: 1, resistor: 1 };

/** Pick a few parts and see the projects change. */
export function DrawerDemo() {
  const [owned, setOwned] = useState(["arduino-uno", "hc-sr04", "servo"]);
  const kit = useMemo(() => ({ ...BASICS_KIT, ...Object.fromEntries(owned.map((id) => [id, 1])) }), [owned]);
  const rows = builtInProjects.map((project) => ({ project, missing: shortageOf(project, kit, project.parts.map((part) => `extra-${part.ref}`)) })).filter((row) => row.missing.count <= 1).toSorted((a, b) => a.missing.count - b.missing.count).slice(0, 6);
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr]">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(6.2rem,1fr))] content-start gap-3">
        {DRAWER.map((id) => {
          const board = findBoard(id)!, has = owned.includes(id);
          return (
            <button key={id} type="button" aria-pressed={has} onClick={() => setOwned(has ? owned.filter((other) => other !== id) : [...owned, id])} className={cx("mat relative flex flex-col items-center gap-2 rounded-2xl border px-2 pt-4 pb-3 text-center text-xs font-semibold transition", has ? "border-mint" : "border-edge opacity-55 hover:opacity-100")}>
              <span className="block h-14 w-full"><BoardArt board={board} /></span>{board.name}
              {has && <span className="absolute top-2 right-2 grid size-5 place-items-center rounded-full bg-mint text-ink"><Check size={13} strokeWidth={3} /></span>}
            </button>
          );
        })}
      </div>
      <ul className="space-y-2.5" aria-live="polite">
        {rows.map(({ project, missing }) => (
          <li key={project.id}>
            <Link href={`/build/${project.id}`} className="appear flex items-center gap-4 rounded-2xl border border-edge bg-panel p-4 transition hover:bg-raised">
              <span className="flex-1"><strong className="block">{project.title}</strong><span className="text-sm text-muted">{project.level}, {buildTime(project.minutes)}</span></span>
              <span className={cx("rounded-full px-3 py-1 text-xs font-bold", missing.count ? "bg-warn/15 text-warn" : "bg-mint text-ink")}>{missing.count ? `Needs ${findBoard(missing.parts[0].id)?.name}` : "Ready"}</span>
            </Link>
          </li>
        ))}
        {!rows.length && <li className="rounded-2xl border border-edge p-6 text-muted">Pick a board and a sensor to see projects.</li>}
      </ul>
    </div>
  );
}

const WEATHER = builtInProjects.find((project) => project.id === "room-weather")!;
const rewire = (change: (project: Project) => Partial<Project>): Project => ({ ...WEATHER, ...change(WEATHER) });
const CASES = [
  { name: "As designed", project: WEATHER },
  { name: "Screen on the wrong pin", project: rewire((project) => ({ wires: project.wires.map((wire) => (wire.pin === "SDA" ? { ...wire, toPin: "D7" } : wire)) })) },
  { name: "Ground wire forgotten", project: rewire((project) => ({ wires: project.wires.filter((wire) => !(wire.part === "sensor" && wire.pin === "GND")) })) },
  { name: "Code uses another pin", project: rewire((project) => ({ wires: project.wires.map((wire) => (wire.pin === "DATA" ? { ...wire, toPin: "D3" } : wire)) })) },
];

/** Make a mistake on purpose and see what the wiring checker says. */
export function MistakeDemo() {
  const [chosen, setChosen] = useState(1);
  const { project } = CASES[chosen];
  const { issues } = checkWiring(project);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.7fr] lg:gap-10">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1" role="group" aria-label="Pick a mistake">
        {CASES.map(({ name }, index) => <button key={name} type="button" aria-pressed={index === chosen} onClick={() => setChosen(index)} className={cx("min-h-12 rounded-2xl border px-5 text-left font-semibold transition", index === chosen ? "border-mint bg-mint/10" : "border-edge bg-panel hover:bg-raised")}>{name}</button>)}
      </div>
      <div className="space-y-4">
        <WiringMap project={project} wrong={new Set(issues.flatMap((issue) => issue.wire ?? []))} />
        <Panel className={cx("min-h-32 p-5", issues.length ? "border-power/40! bg-power/10!" : "border-mint/30! bg-mint/[0.07]!")} aria-live="polite">
          <p className={cx("flex items-center gap-2.5 font-display text-lg font-bold", issues.length ? "text-power" : "text-mint")}>{issues.length ? <AlertOctagon size={20} /> : <BadgeCheck size={20} />}{issues.length ? "Don't build this yet" : "No wiring problems found"}</p>
          {issues.map((issue) => <p key={issue.text} className="mt-2">{issue.text}</p>)}
        </Panel>
      </div>
    </div>
  );
}
