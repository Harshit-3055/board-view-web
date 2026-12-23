"use client";

import { cx } from "@/lib/cx";
import { useCamera } from "@/lib/camera";
import { type Board, findBoard } from "@/lib/catalog";
import { layoutFor } from "@/lib/layouts";
import { type Reading, type ScanResult, isSure, readingsIn } from "@/lib/recognition";
import { LiveScan, type Still, openPhoto, prepareScanner, scanPhoto, toStill } from "@/lib/scan";
import { projectsUsing, useStore } from "@/lib/store";
import { OTHER, keepPhoto } from "@/lib/test-set";
import type { Backend } from "@/lib/vision/runtime";
import { ArrowRight, Camera, Check, Clock, FlaskConical, ImageUp, MapPin, Pause, Play, Plus, Smartphone, SwitchCamera, X, Zap, ZapOff } from "lucide-react";
import Link from "next/link";
import { type DragEvent, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BookmarkButton, OwnControl } from "../kit";
import { BoardRow } from "../catalog-page";
import { Button, IconButton, LinkButton, Panel, Sheet, Warning } from "../ui";
import { type Pinned, PinWindow } from "./pin-window";
import { CorrectionWindow, HistoryWindow, type Mistake, TestPhotosWindow } from "./windows";

const EXAMPLES = [
  { id: "uno", name: "Arduino Uno", credit: "oomlout, CC BY-SA 2.0", link: "https://commons.wikimedia.org/wiki/File:Arduino_Uno_006.jpg" },
  { id: "pico", name: "Pico WH", credit: "Spageektti, CC BY-SA 4.0", link: "https://commons.wikimedia.org/wiki/File:Raspberry_Pi_Pico_WH_up.jpg" },
  { id: "mega", name: "Arduino Mega", credit: "David Mellis, CC BY 2.0", link: "https://commons.wikimedia.org/wiki/File:Arduino_Mega.jpg" },
];
type Example = (typeof EXAMPLES)[number];
type Mode = { type: "start" } | { type: "live" } | { type: "paused"; still: Still } | { type: "photo"; still: Still | null; example?: Example };

export function ScanPage() {
  const camera = useCamera();
  const live = useRef<LiveScan | null>(null);
  const [mode, setMode] = useState<Mode>({ type: "start" });
  const [scanner, setScanner] = useState<Backend | "loading" | "failed">("loading");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [corrected, setCorrected] = useState<{ wrong: string; right: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pinned, setPinned] = useState<Pinned | null>(null);
  const [mistake, setMistake] = useState<Mistake | null>(null);
  const [shown, setShown] = useState<"history" | "tests" | "phone" | null>(null);
  const [zoom, setZoom] = useState(1);
  const [isOver, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const job = useRef(0);
  const addScan = useStore((state) => state.addScan);
  const readings = result ? readingsIn(result) : [];
  const { start: startCamera, stop: stopCamera, state: cameraState, video } = camera;

  const prepare = useCallback(() => {
    prepareScanner().then(setScanner, (error: unknown) => {
      setScanner("failed");
      setProblem(error instanceof Error ? error.message : "The scanner couldn't start.");
    });
  }, []);
  useEffect(prepare, [prepare]);

  // Remember what was found, by name only.
  const names = readings.map((reading) => `${reading.board.id}:${isSure(reading) ? 1 : 0}`).join();
  const isExample = mode.type === "photo" && mode.example !== undefined;
  useEffect(() => {
    if (!isExample) for (const name of names.split(",").filter(Boolean).reverse()) addScan(name.split(":")[0], name.endsWith("1"));
  }, [names, isExample, addScan]);

  // Look at the camera's pictures while it's on and the scanner is ready.
  useEffect(() => {
    if (mode.type !== "live" || cameraState !== "on" || scanner === "loading" || scanner === "failed" || !video.current) return;
    const scan = new LiveScan(video.current, scanner === "webgpu", setResult, (error) => { setProblem(error.message); setMode({ type: "start" }); stopCamera(); });
    live.current = scan;
    return () => { scan.stop(); live.current = null; };
  }, [mode.type, cameraState, scanner, video, stopCamera]);
  useEffect(() => { if (live.current) live.current.zoom = zoom; }, [zoom, mode.type, cameraState, scanner]);

  // A page in the background doesn't need the camera.
  useEffect(() => {
    const hide = () => { if (document.hidden && mode.type === "live") { live.current?.stop(); stopCamera(); setMode({ type: "start" }); setResult(null); } };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [mode.type, stopCamera]);
  useEffect(() => () => { setMode((old) => (old.type === "live" ? { type: "start" } : old)); setResult((old) => (live.current ? null : old)); }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const clear = () => { setResult(null); setProblem(null); setCorrected(null); setNotice(null); };
  const goLive = (device?: string) => { job.current++; clear(); setMode({ type: "live" }); void startCamera(device); };

  const scanFile = async (photo: Blob, example?: Example) => {
    const own = ++job.current;
    stopCamera();
    clear();
    setMode({ type: "photo", still: null, example });
    try {
      const canvas = await openPhoto(photo), still = await toStill(canvas);
      if (own !== job.current) return;
      setMode({ type: "photo", still, example });
      const found = await scanPhoto(canvas);
      if (own === job.current) setResult(found);
    } catch (error) {
      if (own === job.current) setProblem(error instanceof Error ? error.message : "The photo couldn't be scanned.");
    }
  };
  const tryExample = async (example: Example) => {
    try {
      const response = await fetch(`/photos/${example.id}.jpg`);
      if (response.ok) await scanFile(await response.blob(), example);
    } catch { setProblem("The example couldn't be downloaded. Check your connection."); }
  };

  useEffect(() => {
    const paste = (event: ClipboardEvent) => { const photo = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith("image/")); if (photo) void scanFile(photo); };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  });

  /** Freeze the camera, then do something with the picture and the part in it. */
  const freeze = async (part: Reading): Promise<{ still: Still; reading: Reading } | null> => {
    if (mode.type === "paused" || (mode.type === "photo" && mode.still)) return { still: mode.still!, reading: part };
    const frozen = await live.current?.freeze();
    if (!frozen) return null;
    stopCamera();
    // The last picture can be newer than the result on screen, so use the part's place in that picture.
    const same = readingsIn(frozen.result).find((reading) => reading.board.id === part.board.id);
    setResult(same ? frozen.result : { type: "match", reading: part });
    setMode({ type: "paused", still: frozen.still });
    return { still: frozen.still, reading: same ?? part };
  };
  const pause = async () => { if (readings[0]) await freeze(readings[0]); };
  const showPins = async (part: Reading, board: Board) => { const frozen = await freeze(part); if (frozen) setPinned({ ...frozen, board }); };
  const keep = async (still: Still, reading: Reading, truth: string) => {
    try { await keepPhoto(still.canvas, reading, truth); setNotice("Kept in your test photos."); } catch { setNotice("The photo couldn't be saved."); }
  };
  const confirm = async (part: Reading) => {
    const wasLive = mode.type === "live", frozen = await freeze(part);
    if (!frozen) return;
    await keep(frozen.still, frozen.reading, part.board.id);
    if (wasLive) goLive();
  };
  const reject = async (part: Reading) => { const frozen = await freeze(part); if (frozen) setMistake(frozen); };

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const photo = [...event.dataTransfer.files].find((item) => item.type.startsWith("image/"));
    if (photo) void scanFile(photo);
  };
  const still = mode.type === "paused" || mode.type === "photo" ? mode.still : null;
  const isWorking = mode.type === "photo" && !result && !problem;
  const right = corrected && readings[0]?.board.id === corrected.wrong ? corrected.right : null;

  return (
    <div className="mx-auto max-w-6xl px-5 pt-6 lg:pt-10">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl sm:text-4xl">Scan a part</h1>
        <div className="flex gap-2">
          <PhoneButton onClick={() => setShown("phone")} />
          <IconButton label="Test photos" onClick={() => setShown("tests")}><FlaskConical size={19} /></IconButton>
          <IconButton label="Recent scans" onClick={() => setShown("history")}><Clock size={19} /></IconButton>
        </div>
      </div>
      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,35rem)_1fr] lg:gap-10">
        <div>
          <div onDragOver={(event) => { event.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
            className={cx("mat relative mx-auto aspect-square w-full max-w-[min(35rem,62dvh)] overflow-hidden rounded-[1.75rem] border lg:max-w-none", isOver ? "border-mint" : "border-edge")}>
            <video ref={video} playsInline muted autoPlay aria-label="Camera picture" className={cx("absolute inset-0 h-full w-full object-cover", (mode.type !== "live" || cameraState !== "on") && "hidden")} style={{ transform: `scale(${zoom})` }} />
            {/* eslint-disable-next-line @next/next/no-img-element -- a picture made in the browser */}
            {still && <img src={still.url} alt="The picture being scanned" className="absolute inset-0 h-full w-full object-cover" />}
            {mode.type !== "start" && readings.map((reading, i) => <Target key={i} reading={reading} />)}
            {mode.type === "live" && cameraState === "on" && !readings.length && <Corners className="absolute inset-[12%] text-white/80" />}
            <Status mode={mode} result={result} scanner={scanner} cameraState={cameraState} />
            {mode.type === "start" && <StartScreen onCamera={() => goLive()} onPhoto={() => file.current?.click()} />}
            {mode.type === "live" && cameraState !== "on" && <CameraProblem state={cameraState} onRetry={() => goLive()} onPhoto={() => file.current?.click()} />}
            {isWorking && <div className="absolute inset-0 grid place-items-center bg-black/35"><p role="status" className="animate-pulse rounded-full bg-black/70 px-5 py-3 font-semibold">{scanner === "loading" ? "Downloading the scanner…" : "Looking for parts…"}</p></div>}
            {mode.type === "live" && cameraState === "on" && (
              <>
                {camera.light !== "none" && <IconButton label={camera.light === "on" ? "Turn off the light" : "Turn on the light"} on={camera.light === "on"} className="absolute top-3 right-3 bg-black/60!" onClick={() => void camera.toggleLight()}>{camera.light === "on" ? <Zap size={19} /> : <ZapOff size={19} />}</IconButton>}
                <button type="button" aria-label={`Zoom, ${zoom} times`} onClick={() => setZoom(zoom >= 3 ? 1 : zoom + 1)} className={cx("absolute right-3 bottom-3 size-11 rounded-full border border-edge bg-black/60 text-sm font-bold", zoom > 1 && "text-mint")}>{zoom}×</button>
                {camera.cameras.length > 1 && <IconButton label="Use another camera" className="absolute bottom-3 left-3 bg-black/60!" onClick={() => { const now = (video.current?.srcObject as MediaStream | null)?.getVideoTracks()[0]?.getSettings().deviceId; const at = camera.cameras.findIndex((device) => device.deviceId === now); void startCamera(camera.cameras[(at + 1) % camera.cameras.length].deviceId); }}><SwitchCamera size={19} /></IconButton>}
              </>
            )}
          </div>
          <div className={cx("mt-4 flex min-h-11 flex-wrap justify-center gap-2.5", mode.type === "start" && "hidden")}>
            {mode.type === "live" && readings.length > 0 && <Button onClick={() => void pause()}><Pause size={17} />Pause</Button>}
            {mode.type === "paused" && <Button look="primary" onClick={() => goLive()}><Play size={17} />Keep scanning</Button>}
            {mode.type === "photo" && <Button onClick={() => goLive()}><Camera size={17} />Camera</Button>}
            {mode.type !== "start" && <Button onClick={() => file.current?.click()}><ImageUp size={17} />{mode.type === "photo" ? "New photo" : "Photo"}</Button>}
          </div>
          {mode.type === "photo" && mode.example && <p className="mt-2 text-center text-xs text-muted">Photo: <a href={mode.example.link} target="_blank" rel="noreferrer" className="underline">{mode.example.credit}</a></p>}
          <input ref={file} type="file" accept="image/*" hidden onChange={(event) => { const photo = event.target.files?.[0]; if (photo) void scanFile(photo); event.target.value = ""; }} />
        </div>
        <div className="min-w-0 space-y-4" aria-live="polite">
          {problem && <div className="space-y-3"><Warning>{problem}</Warning>{scanner === "failed" && <Button onClick={() => { setProblem(null); setScanner("loading"); prepare(); }}>Try again</Button>}</div>}
          {readings.length === 1 && right !== OTHER && <ResultCard reading={readings[0]} board={(right && findBoard(right)) || readings[0].board} isCorrected={right !== null} notice={notice} onPins={showPins} onYes={confirm} onNo={reject} />}
          {readings.length === 1 && right === OTHER && <Panel className="space-y-2 p-6"><h2 className="text-2xl">Not in the catalog</h2><p className="text-soft">Thanks. The photo is kept with your test photos, so a better scanner can be checked against it.</p></Panel>}
          {readings.length > 1 && <PartsCard readings={readings} notice={notice} onPins={showPins} onYes={confirm} onNo={reject} />}
          {!readings.length && !problem && <Hint mode={mode} result={result} cameraState={cameraState} scanner={scanner} />}
          {(mode.type === "start" || (mode.type === "photo" && mode.example)) && (
            <div className="space-y-3 pt-3">
              <h2 className="text-lg">No part nearby? Try an example</h2>
              <ul className="grid grid-cols-3 gap-3">{EXAMPLES.map((example) => <li key={example.id}><button type="button" onClick={() => void tryExample(example)} className="w-full space-y-2 text-left text-sm font-semibold">
                {/* eslint-disable-next-line @next/next/no-img-element -- already small */}
                <img src={`/photos/${example.id}.jpg`} alt="" loading="lazy" className="aspect-square w-full rounded-2xl border border-edge object-cover transition hover:brightness-110" />{example.name}</button></li>)}</ul>
            </div>
          )}
        </div>
      </div>
      <PinWindow subject={pinned} onClose={() => setPinned(null)} />
      <CorrectionWindow mistake={mistake} onClose={() => setMistake(null)} onChoose={(truth) => { if (mistake) { void keep(mistake.still, mistake.reading, truth); setCorrected({ wrong: mistake.reading.board.id, right: truth }); } setMistake(null); }} />
      <HistoryWindow open={shown === "history"} onClose={() => setShown(null)} />
      <TestPhotosWindow open={shown === "tests"} onClose={() => setShown(null)} />
      <PhoneWindow open={shown === "phone"} onClose={() => setShown(null)} />
    </div>
  );
}

function StartScreen({ onCamera, onPhoto }: { onCamera: () => void; onPhoto: () => void }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 p-6 text-center">
      <Corners className="absolute inset-[9%] text-white/25" />
      <p className="max-w-[16rem] font-display text-xl font-bold">Put one part on a plain background</p>
      <div className="flex flex-wrap justify-center gap-2.5"><Button look="primary" size="lg" onClick={onCamera}><Camera size={20} />Start camera</Button><Button size="lg" onClick={onPhoto}><ImageUp size={20} />Use a photo</Button></div>
      <p className="hidden text-sm text-muted sm:block">You can also drop or paste a picture here.</p>
    </div>
  );
}

function CameraProblem({ state, onRetry, onPhoto }: { state: string; onRetry: () => void; onPhoto: () => void }) {
  const [title, text] = state === "denied" ? ["Camera access is off", "Allow the camera in your browser's settings for this site, then try again."]
    : state === "missing" ? ["No camera found", "Use a photo, or open this page on your phone."]
      : state === "busy" ? ["The camera is in use", "Another app or tab may be using it. Close it, then try again."] : ["Starting the camera", ""];
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-night/70 p-8 text-center">
      <p className={cx("font-display text-xl font-bold", state === "starting" && "animate-pulse")}>{title}</p>
      {text && <p className="max-w-xs text-soft">{text}</p>}
      {text && <div className="flex gap-2.5"><Button look="primary" onClick={onRetry}>Try again</Button><Button onClick={onPhoto}>Use a photo</Button></div>}
    </div>
  );
}

function Status({ mode, result, scanner, cameraState }: { mode: Mode; result: ScanResult | null; scanner: string; cameraState: string }) {
  if (mode.type === "start" || (mode.type === "live" && cameraState !== "on")) return null;
  const match = result?.type === "match" ? result.reading : null;
  const text = mode.type === "paused" ? "Paused" : mode.type === "photo" ? "Photo" : scanner === "loading" ? "Getting ready" : match ? (isSure(match) ? "Identified" : "Possible match") : result?.type === "confirming" ? "Hold steady" : "Scanning";
  return <p className="absolute top-3.5 left-3.5 flex items-center gap-2 rounded-full border border-edge bg-black/70 px-3.5 py-2 text-xs font-semibold"><span className={cx("size-1.5 rounded-full", mode.type === "paused" ? "bg-warn" : "bg-mint")} />{text}{match?.evidence === "shape" && <span className="text-mint tabular-nums">{Math.round(match.score * 100)}%</span>}</p>;
}

function Corners({ className }: { className?: string }) {
  return <span aria-hidden className={cx("pointer-events-none", className)}>{["top-0 left-0 border-t-3 border-l-3 rounded-tl-2xl", "top-0 right-0 border-t-3 border-r-3 rounded-tr-2xl", "bottom-0 left-0 border-b-3 border-l-3 rounded-bl-2xl", "right-0 bottom-0 border-r-3 border-b-3 rounded-br-2xl"].map((side) => <span key={side} className={cx("absolute size-[min(2.2rem,38%)] border-current", side)} />)}</span>;
}

const Target = ({ reading: { box } }: { reading: Reading }) => (
  <span aria-hidden className="absolute rounded-2xl ring-1 ring-mint/40 transition-all duration-150" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}><Corners className="absolute inset-0 text-mint" /></span>
);

function Hint({ mode, result, cameraState, scanner }: { mode: Mode; result: ScanResult | null; cameraState: string; scanner: string }) {
  const [title, text] = mode.type === "start" ? ["Find out what a part is", "Board View recognizes 61 kinds of boards, sensors and modules, and reads the name printed on them. Your camera picture never leaves this device."]
    : mode.type === "live" && cameraState !== "on" ? ["Waiting for the camera", "Your browser may ask for permission."]
      : scanner === "loading" ? ["Getting the scanner ready", "It's downloaded once, about 13 MB, and then kept on this device."]
        : mode.type === "photo" && !result ? ["Reading the photo", "This happens on your device."]
          : result?.type === "confirming" ? ["Hold steady", "Checking for the same answer in a few pictures."]
            : mode.type === "photo" ? ["No clear match", "Try a closer, sharper photo that shows the printed name."]
              : result?.type === "uncertain" ? ["Not sure yet", "Move closer, keep one part in the middle and show its printed name if it has one."] : ["Center one part", "Fit the whole board or module in the frame. Its printed name helps the most."];
  return <Panel className="space-y-2 p-6"><h2 className="text-2xl">{title}</h2><p className="text-soft">{text}</p></Panel>;
}

type CardActions = { notice: string | null; onPins: (reading: Reading, board: Board) => void; onYes: (reading: Reading) => void; onNo: (reading: Reading) => void };

/** Say what a result is based on, so a guess never looks like a fact. */
const evidence = (reading: Reading) => (reading.evidence === "print" ? "Name read from the part" : isSure(reading) ? "Matched by appearance" : "Possible match. Check the printed name.");

function ResultCard({ reading, board, isCorrected, notice, onPins, onYes, onNo }: { reading: Reading; board: Board; isCorrected: boolean } & CardActions) {
  const projects = useStore((state) => state.projects);
  const uses = projectsUsing(board.id, projects).length;
  return (
    <Panel className="space-y-5 p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1.5"><p className="text-sm font-semibold text-muted">{board.kind}</p><h2 className="text-3xl">{board.name}</h2><p className={cx("text-sm", isSure(reading) || isCorrected ? "text-muted" : "text-warn")}>{isCorrected ? "Corrected by you" : evidence(reading)}</p></div>
        <BookmarkButton board={board} />
      </div>
      <p className="text-soft">{board.overview}</p>
      <div className="flex flex-wrap gap-2.5"><OwnControl board={board} />{layoutFor(board.id) && <Button onClick={() => onPins(reading, board)}><MapPin size={17} />Pin names</Button>}</div>
      <LinkButton look="primary" size="lg" className="w-full" href={`/catalog/${board.id}`}>View details<ArrowRight size={19} /></LinkButton>
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3 border-t border-edge pt-4 text-sm text-muted">
        {notice ? <p role="status">{notice}</p> : isCorrected ? <p>Thanks for the correction.</p> : <><p>Is this right?</p><div className="flex gap-2"><Button size="sm" onClick={() => onYes(reading)}><Check size={16} />Yes</Button><Button size="sm" onClick={() => onNo(reading)}><X size={16} />No</Button></div></>}
      </div>
      {uses > 0 && <p className="text-sm text-muted">Used in {uses} {uses === 1 ? "project" : "projects"}. <Link href="/build" className="font-semibold text-mint">See what you can build</Link></p>}
    </Panel>
  );
}

function PartsCard({ readings, notice, onPins, onYes, onNo }: { readings: Reading[] } & CardActions) {
  const { kit, setPart } = useStore();
  const addAll = () => { for (const id of new Set(readings.map((reading) => reading.board.id))) if (!kit[id]) setPart(id, readings.filter((reading) => reading.board.id === id).length); };
  return (
    <Panel className="space-y-4 p-6">
      <h2 className="text-2xl">{readings.length} parts found</h2>
      <ul className="divide-y divide-edge">
        {readings.map((reading, i) => (
          <li key={i} className="space-y-3 py-4">
            <div className="flex items-center gap-2"><BoardRow board={reading.board} note={evidence(reading)} /><BookmarkButton board={reading.board} className="border-transparent! bg-transparent!" /></div>
            <div className="flex flex-wrap gap-2">{layoutFor(reading.board.id) && <Button size="sm" onClick={() => onPins(reading, reading.board)}><MapPin size={15} />Pin names</Button>}<Button size="sm" onClick={() => onYes(reading)}><Check size={15} />Right</Button><Button size="sm" onClick={() => onNo(reading)}><X size={15} />Wrong</Button></div>
          </li>
        ))}
      </ul>
      {notice && <p role="status" className="text-sm text-muted">{notice}</p>}
      {readings.some((reading) => !kit[reading.board.id]) ? <Button look="primary" size="lg" className="w-full" onClick={addAll}><Plus size={19} />I have all of these</Button> : <p className="flex items-center gap-2 font-semibold text-mint"><Check size={19} />All in My Parts</p>}
    </Panel>
  );
}

const isComputer = () => matchMedia("(pointer: fine) and (min-width: 1024px)").matches;

function PhoneButton({ onClick }: { onClick: () => void }) {
  const show = useSyncExternalStore(() => () => {}, isComputer, () => false);
  return show ? <Button size="sm" className="min-h-11!" onClick={onClick}><Smartphone size={17} />Use your phone</Button> : null;
}

/** Phones have better cameras than most computers. */
function PhoneWindow({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [code, setCode] = useState("");
  useEffect(() => { if (open) void import("uqr").then(({ renderSVG }) => setCode(renderSVG(`${location.origin}/scan`, { border: 2 }))); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title="Scan with your phone">
      <div className="flex flex-col items-center gap-5 text-center">
        <p className="max-w-sm text-soft">Phones focus better on small parts. Point your phone&apos;s camera at this code to open Board View there.</p>
        <div className="w-60 overflow-hidden rounded-2xl bg-white" dangerouslySetInnerHTML={{ __html: code }} />
        <p className="text-sm text-muted">My Parts are kept separately on each device.</p>
      </div>
    </Sheet>
  );
}
