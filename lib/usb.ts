"use client";

import { create } from "zustand";

type Port = { open(options: { baudRate: number }): Promise<void>; close(): Promise<void>; readable: ReadableStream<Uint8Array> | null; writable: WritableStream<Uint8Array> | null };
type Serial = { requestPort(): Promise<Port>; addEventListener(type: "disconnect", listener: (event: Event) => void): void };

export const usbSupport = () => (navigator as Navigator & { serial?: Serial }).serial;

type Board = {
  state: "off" | "opening" | "on" | "running";
  log: string;
  problem: string | null;
  connect: (speed: number) => Promise<void>;
  disconnect: () => Promise<void>;
  send: (text: string) => Promise<void>;
  /** Run a MicroPython program on a Pico. With `keep`, it also starts by itself after a restart. */
  run: (code: string, keep: boolean) => Promise<void>;
  stopProgram: () => Promise<void>;
  clear: () => void;
};

const LIMIT = 40_000;
let port: Port | undefined;
let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
let raw = "";
/** While a program is being sent, the board's replies to it stay out of the log. */
let isQuiet = false;

const wait = (time: number) => new Promise((resolve) => setTimeout(resolve, time));

async function write(data: string | Uint8Array<ArrayBuffer>) {
  const writer = port?.writable?.getWriter();
  if (!writer) throw new Error("Connect the board first.");
  try { await writer.write(typeof data === "string" ? new TextEncoder().encode(data) : data); } finally { writer.releaseLock(); }
}

/** Wait until the board has sent some text, and return everything before it. */
async function expect(text: string, time = 4000): Promise<string> {
  const end = Date.now() + time;
  while (!raw.includes(text)) {
    if (Date.now() > end) throw new Error("The board didn't answer. Check that MicroPython is installed on it, then unplug it and try again.");
    await wait(20);
  }
  const at = raw.indexOf(text), before = raw.slice(0, at);
  raw = raw.slice(at + text.length);
  return before;
}

/** Send a program in small pieces, because the Pico's buffer is small. */
async function sendProgram(code: string) {
  const bytes = new TextEncoder().encode(code.replaceAll("\r\n", "\n"));
  for (let i = 0; i < bytes.length; i += 200) {
    await write(bytes.slice(i, i + 200));
    await wait(12);
  }
  await write("\x04");
}

/** Messages from a board plugged in over USB, in browsers that support it. */
export const useUsb = create<Board>()((set, get) => {
  const show = (text: string) => set((state) => ({ log: (state.log + text).slice(-LIMIT) }));
  const fail = (error: unknown, fallback: string) => set({ problem: error instanceof Error && error.message && !(error instanceof DOMException) ? error.message : fallback });

  const listen = async (own: Port) => {
    const decoder = new TextDecoder();
    while (own.readable) {
      reader = own.readable.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return;
          const text = decoder.decode(value, { stream: true });
          if (isQuiet) raw += text;
          else show(text.replaceAll("\r\n", "\n").replaceAll("\x04", ""));
        }
      } catch {
        // The cable was pulled, or the board sent something unreadable. Carry on if the port is still there.
        if (!own.readable) return;
      } finally { reader.releaseLock(); }
    }
  };

  const enterRaw = async () => {
    isQuiet = true;
    raw = "";
    // Stop the program, then ask for the mode in which MicroPython accepts whole programs.
    await write("\r\x03\x03");
    await wait(150);
    raw = "";
    await write("\r\x01");
    await expect("raw REPL; CTRL-B to exit\r\n>");
  };

  return {
    state: "off", log: "", problem: null,
    connect: async (speed) => {
      const serial = usbSupport();
      if (!serial || get().state !== "off") return;
      set({ problem: null });
      try {
        const chosen = await serial.requestPort();
        set({ state: "opening" });
        await chosen.open({ baudRate: speed });
        port = chosen;
        isQuiet = false;
        set({ state: "on" });
        void listen(chosen).finally(() => { if (port === chosen) { port = undefined; set({ state: "off" }); } });
      } catch (error) {
        set({ state: "off" });
        // Closing the browser's list of boards isn't a problem.
        if (!(error instanceof DOMException && error.name === "NotFoundError")) fail(null, "The board couldn't be opened. Close the Arduino IDE or Thonny if it's connected there, then try again.");
      }
    },
    disconnect: async () => {
      const own = port;
      port = undefined;
      set({ state: "off" });
      await reader?.cancel().catch(() => {});
      await wait(30);
      await own?.close().catch(() => {});
    },
    send: async (text) => { try { await write(`${text}\r\n`); show(`> ${text}\n`); } catch (error) { fail(error, "The message couldn't be sent."); } },
    run: async (code, keep) => {
      set({ problem: null, state: "running" });
      try {
        await enterRaw();
        if (keep) {
          await sendProgram(`f = open('main.py', 'w')\nf.write(${JSON.stringify(code)})\nf.close()\n`);
          await expect("OK");
          const error = (await expect("\x04>", 8000)).replaceAll("\x04", "").trim();
          if (error) throw new Error("The program couldn't be saved on the board.");
        }
        await sendProgram(code);
        await expect("OK");
        set({ log: "" });
        show(keep ? "Saved as main.py. It starts by itself when the board gets power.\n\n" : "");
        // Everything from here on is the program's own output.
        show(raw.replaceAll("\r\n", "\n").replaceAll("\x04", ""));
        isQuiet = false;
        set({ state: "on" });
      } catch (error) {
        isQuiet = false;
        set({ state: port ? "on" : "off" });
        fail(error, "The program couldn't be sent.");
      }
    },
    stopProgram: async () => { try { await write("\r\x03\x03\x02"); } catch (error) { fail(error, "The program couldn't be stopped."); } },
    clear: () => set({ log: "" }),
  };
});
