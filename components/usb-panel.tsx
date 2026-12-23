"use client";

import { type Project, languageOf } from "@/lib/project";
import { usbSupport, useUsb } from "@/lib/usb";
import { Play, Square, Usb } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button, Panel, Warning } from "./ui";

const never = () => () => {};

/** Live messages from a board on a USB cable, and a way to run Pico programs without installing anything. */
export function UsbPanel({ project }: { project: Project }) {
  const isSupported = useSyncExternalStore(never, () => usbSupport() !== undefined, () => false);
  const { state, log, problem, connect, disconnect, send, run, stopProgram, clear } = useUsb();
  const [line, setLine] = useState("");
  const [speed, setSpeed] = useState(() => Number(project.code.match(/Serial\.begin\s*\(\s*(\d+)/)?.[1]) || 115200);
  const output = useRef<HTMLPreElement>(null);
  const isPico = languageOf(project) === "MicroPython";

  useEffect(() => {
    // Follow new messages, unless someone scrolled up to read.
    const box = output.current;
    if (box && box.scrollHeight - box.scrollTop - box.clientHeight < 120) box.scrollTop = box.scrollHeight;
  }, [log]);

  if (languageOf(project) === "Python") return null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(line);
    setLine("");
  };
  return (
    <Panel className="no-print space-y-4 p-5">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2.5 text-xl"><Usb size={20} className="text-mint" />{isPico ? "Run it on your Pico" : "Messages from your board"}</h2>
        <p className="text-sm text-muted">
          {!isSupported ? "Open this page in Chrome, Edge or Firefox on a computer to connect a board over USB."
            : isPico ? "Plug the Pico in with a USB cable. It needs MicroPython on it, which you only install once."
              : "Upload the code with the Arduino IDE, close its Serial Monitor, then connect here to see what the board says."}
        </p>
      </div>
      {isSupported && (
        <>
          <div className="flex flex-wrap items-center gap-2.5">
            {state === "off" || state === "opening" ? (
              <Button look="outline" disabled={state === "opening"} onClick={() => void connect(speed)}>Connect a board</Button>
            ) : (
              <>
                {isPico && <Button look="primary" disabled={state === "running"} onClick={() => void run(project.code, false)}><Play size={17} />{state === "running" ? "Sending…" : "Run"}</Button>}
                {isPico && <Button disabled={state === "running"} onClick={() => void run(project.code, true)}>Save on the board</Button>}
                {isPico && <Button onClick={() => void stopProgram()}><Square size={15} />Stop</Button>}
                <Button onClick={() => void disconnect()}>Disconnect</Button>
              </>
            )}
            {!isPico && state === "off" && (
              <label className="flex items-center gap-2 text-sm text-muted">Speed
                <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))} className="min-h-10 rounded-full border border-edge bg-raised px-3 text-white">
                  {[...new Set([speed, 9600, 57600, 115200])].sort((a, b) => a - b).map((value) => <option key={value} value={value}>{value} baud</option>)}
                </select>
              </label>
            )}
          </div>
          {problem && <Warning>{problem}</Warning>}
          {(state !== "off" || log) && (
            <div className="space-y-2.5">
              <pre ref={output} tabIndex={0} aria-label="Messages from the board" className="h-64 overflow-auto rounded-2xl bg-black/50 p-4 font-mono text-sm leading-relaxed whitespace-pre-wrap">{log || <span className="text-muted">Waiting for messages. Press the reset button on the board if nothing appears.</span>}</pre>
              <form onSubmit={submit} className="flex gap-2">
                <input value={line} onChange={(event) => setLine(event.target.value)} disabled={state !== "on"} aria-label="Send text to the board" placeholder="Send text to the board" className="min-h-11 min-w-0 flex-1 rounded-full border border-edge bg-raised px-4 font-mono text-sm outline-none focus:border-mint/60" />
                <Button type="submit" disabled={state !== "on" || !line}>Send</Button>
                <Button onClick={clear}>Clear</Button>
              </form>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
