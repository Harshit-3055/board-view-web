import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { boards, pinRole, singlePinName } from "@/lib/catalog";
import { findController } from "@/lib/controllers";
import { plan, safeJson } from "@/lib/server/gemini";
import { checkWiring, stopsOf } from "@/lib/wiring";
import { simulate } from "@/lib/wokwi";

const part = (ref: string, catalog_id: string, name = ref) => ({ ref, catalog_id, name, quantity: 1, note: "" });
const wire = (from: string, pin: string, to: string, to_pin: string) => ({ part: from, pin, to, to_pin });
const answer = {
  can_build: true, reason: "", title: "Waving servo", summary: "It waves.", level: "Beginner", minutes: 20, controller: "uno", parts: [part("uno", "arduino-uno"), part("servo", "servo")],
  wires: [wire("servo", "Brown or black", "uno", "GND"), wire("servo", "Red", "uno", "5V"), wire("servo", "Orange, yellow or white", "uno", "D9")],
  steps: ["Connect the servo."], libraries: ["Servo"], code: "#include <Servo.h>\nServo s;\nvoid setup() { s.attach(9); }\nvoid loop() { s.write(90); }",
};
const reply = (text: string, status = "completed") => () => Response.json({ status, steps: [{ type: "model_output", content: [{ text }] }] });
const good = reply(JSON.stringify(answer)), busy = () => new Response("", { status: 503 });
/** Gemini gives these answers in order. */
function gemini(...answers: (() => Response)[]) {
  const fake = vi.fn(async () => (answers.shift() ?? busy)());
  vi.stubGlobal("fetch", fake);
  return fake;
}
const ask = () => plan("a waving servo", {}, null, () => {}, new AbortController().signal);

beforeEach(() => { vi.stubEnv("GEMINI_API_KEY", "test"); vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

test("a servo's combined wire names are understood everywhere", async () => {
  const fake = gemini(good), project = await ask();
  expect(project.wires.map((each) => each.pin)).toEqual(["Brown", "Red", "Orange"]);
  expect(stopsOf(checkWiring(project))).toEqual([]);
  expect(JSON.stringify(simulate(project))).toContain("servo");
  expect(fake, "nothing to repair").toHaveBeenCalledTimes(1);
});

test("power and ground pins with two names keep their safety checks", async () => {
  for (const board of boards.filter(({ id }) => !findController(id))) for (const pin of board.pins ?? []) {
    if (!pin.name.includes(" or ")) continue;
    if (pin.role === "Ground") expect(pinRole(singlePinName(board.id, pin.name)), `${board.id} ${pin.name}`).toBe("ground");
    if (/^(Motor p|P)ower/.test(pin.role)) expect(pinRole(singlePinName(board.id, pin.name)), `${board.id} ${pin.name}`).toBe("power");
  }
});

test("an answer that can't be used is asked for again", async () => {
  const fake = gemini(reply("Sorry, here is your robot"), good);
  expect((await ask()).title).toBe("Waving servo");
  expect(fake).toHaveBeenCalledTimes(2);
  expect(console.warn).toHaveBeenCalledOnce();
  gemini(reply("", "incomplete"), () => new Response("{}", { status: 400 }), reply(JSON.stringify({ ...answer, wires: [] })), good);
  expect((await ask()).title).toBe("Waving servo");
  const never = gemini(...Array.from({ length: 9 }, () => reply("no")));
  await expect(ask()).rejects.toMatchObject({ code: "unreadable" });
  expect(never).toHaveBeenCalledTimes(6);
});

test("busy spells are waited out, but not for long", async () => {
  vi.useFakeTimers();
  gemini(...Array.from({ length: 7 }, () => busy), good);
  const waited = ask();
  await vi.advanceTimersByTimeAsync(17_000);
  expect((await waited).title).toBe("Waving servo");
  const never = gemini(), failed = expect(ask()).rejects.toMatchObject({ code: "busy" });
  await vi.advanceTimersByTimeAsync(17_000);
  await failed;
  expect(never).toHaveBeenCalledTimes(9);
  vi.useRealTimers();
});

test("harmless mistakes don't waste a plan", async () => {
  gemini(reply("```json\n" + JSON.stringify({ ...answer, controller: "arduino-uno", summary: "x".repeat(900), minutes: "20", reason: null, wires: answer.wires.map((each) => ({ ...each, to_pin: `${each.to_pin}\u0000` })) }) + "\n```"));
  const project = await ask();
  expect(project).toMatchObject({ controller: "uno", minutes: 20, wires: [{ toPin: "GND" }, { toPin: "5V" }, { toPin: "D9" }] });
  expect(project.code).toBe(answer.code);
  expect(safeJson('{\n "code": "a\u0000\n\tb \\"c\\"" }')).toEqual({ code: 'a\n\tb "c"' });
});

test("a refusal is shown once, without trying again", async () => {
  const fake = gemini(reply(JSON.stringify({ can_build: false, reason: "That isn't electronics." })));
  await expect(ask()).rejects.toMatchObject({ code: "declined", message: "That isn't electronics." });
  expect(fake).toHaveBeenCalledTimes(1);
});
