import { describe, expect, test } from "vitest";
import { findBoard, readBadge, resolveLabel } from "@/lib/catalog";
import { layoutFor } from "@/lib/layouts";
import { smallestRectangle } from "@/lib/geometry";
import { type Box, type Mark, type Reading, NameTracker, Stabilizer, isSure, merge, readPhoto } from "@/lib/recognition";
import { builtInProjects } from "@/lib/project";
import { readShared, shareLink } from "@/lib/share";
import { crc32, exportPhotos } from "@/lib/test-set";
import { boxPose, directionOf, findPose, halfTurn, placeOn, pointOn } from "@/lib/vision/pose";
import { alignToSockets } from "@/lib/vision/sockets";
import { marksIn } from "@/lib/vision/text";

const here: Box = { x: 0.1, y: 0.2, w: 0.3, h: 0.2 }, there: Box = { x: 0.6, y: 0.7, w: 0.3, h: 0.2 };
const shape = (label: string, score = 0.88, box = here): Reading => ({ board: resolveLabel(label)!, label, score, box, evidence: "shape" });
const mark = (text: string, standsAlone = true, box: Box = { x: 0.2, y: 0.26, w: 0.1, h: 0.05 }): Mark => ({ board: readBadge(text)!, text, score: 1, box, standsAlone });
const ids = (readings: Reading[]) => readings.map((reading) => reading.board.id);
const uno = shape("Arduino-Uno"), esp = shape("ESP32", 0.81);

describe("camera pictures", () => {
  test("a part is named after three pictures in a row", () => {
    const filter = new Stabilizer();
    expect(filter.push([], 0).type).toBe("searching");
    expect(filter.push([shape("ESP32", 0.4)], 0.2).type).toBe("uncertain");
    expect([0.3, 0.5, 0.7].map((time) => filter.push([uno], time).type)).toEqual(["confirming", "confirming", "match"]);
    expect(filter.push([uno, esp], 0.8).type, "a close rival").toBe("uncertain");
    expect(filter.push([uno, shape("Arduino-Uno", 0.88, there)], 0.9).type, "two objects").toBe("uncertain");
    expect(filter.push([uno], 1).type).toBe("confirming");
    expect(filter.push([uno], 3).type, "too long ago").toBe("confirming");
  });
  test("slow phones need two pictures and more patience", () => {
    const filter = new Stabilizer(2, 3.5);
    expect([0, 2.5].map((time) => filter.push([uno], time).type)).toEqual(["confirming", "match"]);
  });
  test("a printed name stays with its part", () => {
    const names = new NameTracker(), nano = shape("Arduino-Nano");
    names.learn(merge([nano], [mark("ESP32-WROOM-32")]), [nano], 0.5);
    const moved = shape("Arduino-Nano", 0.8, { ...here, x: 0.13 });
    expect(ids(names.apply([moved], 0.8))).toEqual(["esp32"]);
    expect(ids(names.apply([shape("Arduino-Nano", 0.8, there)], 0.9))).toEqual(["arduino-nano"]);
    expect(ids(names.apply([moved], 2))).toEqual(["arduino-nano"]);
  });
});

describe("photos", () => {
  test("list every separate part", () => {
    expect(readPhoto([]).type).toBe("searching");
    expect(readPhoto([shape("ESP32", 0.3)]).type).toBe("uncertain");
    expect(readPhoto([shape("ESP32", 0.6, there), uno])).toMatchObject({ type: "several", readings: [{ board: { id: "arduino-uno" } }, { board: { id: "esp32" } }] });
    const disputed = readPhoto([esp, uno]);
    expect(disputed.type === "match" && isSure(disputed.reading)).toBe(false);
  });
  test("printed names settle look-alikes", () => {
    expect(ids(merge([shape("Arduino-Leonardo")], [mark("OO MEGA", false)]))).toEqual(["arduino-mega-2560"]);
    expect(ids(merge([shape("Wemos")], [mark("ESP8266MOD")])), "a module doesn't rename its board").toEqual(["wemos"]);
    expect(ids(merge([shape("Arduino-Nano")], [mark("L298N"), mark("HC-05")])), "conflicting names").toEqual(["arduino-nano"]);
    expect(ids(merge([shape("ESP32")], [mark("UNO", true, { x: 0.2, y: 0.26, w: 0.02, h: 0.006 })])), "a tiny pin label").toEqual(["esp32"]);
    expect(merge([], [mark("RFID-RC522")])[0]).toMatchObject({ board: { id: "rc522" }, isLettering: true });
    expect(merge([], [mark("DUE", false)])).toEqual([]);
  });
  test("the Arduino logo doesn't hide the name", () => {
    const line = (text: string) => ({ text, score: 0.77, corners: boxPose(here) });
    expect(marksIn([line("OOUNO"), line("COMMUNICATION"), line("GND")]).map(({ board }) => board.id)).toEqual(["arduino-uno"]);
  });
});

describe("pins over a board", () => {
  const tilted = [{ x: 0.3, y: 0.2 }, { x: 0.7, y: 0.2 }, { x: 0.9, y: 0.8 }, { x: 0.1, y: 0.8 }], layout = layoutFor("arduino-uno")!;
  test("positions follow the perspective, both ways", () => {
    const point = pointOn(tilted, 0.25, 0.7), back = placeOn(tilted, point);
    expect(back.x).toBeCloseTo(0.25, 5);
    expect(back.y).toBeCloseTo(0.7, 5);
    expect(pointOn(tilted, 0.5, 0.5).y).toBeLessThan(0.5);
  });
  test("names move onto raised sockets, and stay put without them", () => {
    // Sockets drawn 3% further apart than the board, and moved a little.
    const pose = boxPose({ x: 0.1, y: 0.1, w: 0.8, h: 0.62 }), seen = (pin: { x: number; y: number }) => pointOn(pose, 0.5 + (pin.x - 0.5) * 1.03 + 0.012, 0.5 + (pin.y - 0.5) * 1.03 - 0.01);
    const holes = layout.pins.map(seen), pitch = (0.8 / layout.width) * 2.54;
    const drawing = (x: number, y: number) => {
      const near = Math.min(...holes.map((hole) => Math.max(Math.abs(hole.x - x), Math.abs(hole.y - y))));
      return near < pitch * 0.15 ? 10 : near < pitch * 0.5 ? 45 : 110;
    };
    const worst = (corners: typeof pose) => Math.max(...layout.pins.map((pin, i) => { const at = pointOn(corners, pin.x, pin.y); return Math.hypot(at.x - holes[i].x, at.y - holes[i].y) / pitch; }));
    expect(worst(pose)).toBeGreaterThan(0.6);
    expect(worst(alignToSockets(pose, layout, drawing))).toBeLessThan(0.25);
    expect(alignToSockets(pose, layout, () => 40)).toEqual(pose);
  });
  test("words show which way round it is", () => {
    const pose = boxPose({ x: 0.1, y: 0.1, w: 0.8, h: 0.6 }), word = { text: "DIGITAL", score: 0.9, corners: boxPose({ x: 0.4, y: 0.3, w: 0.2, h: 0.03 }) };
    expect(directionOf(pose, layout, [word])).toBeGreaterThan(0.8);
    expect(directionOf(halfTurn(pose), layout, [word])).toBeLessThan(-0.8);
  });
  test("a rotated outline", () => {
    const corners = smallestRectangle([{ x: 0.5, y: 0.1 }, { x: 0.9, y: 0.5 }, { x: 0.5, y: 0.9 }, { x: 0.1, y: 0.5 }])!;
    expect(Math.hypot(corners[0].x - corners[1].x, corners[0].y - corners[1].y)).toBeCloseTo(0.5657, 2);
  });
  test("every board with positions is in the catalog", () => {
    for (const id of ["arduino-uno", "arduino-nano", "arduino-mega-2560", "esp32", "pico", "rpi-4-b", "rpi-zero"]) expect(findBoard(id) && layoutFor(id)?.pins.every((pin) => pin.x >= 0 && pin.x <= 1 && pin.y >= 0 && pin.y <= 1)).toBe(true);
    expect(typeof findPose).toBe("function");
  });
});

test("a shared project survives its link, and damaged links are refused", async () => {
  const project = { ...builtInProjects[0], idea: "a robot 🤖" }, link = await shareLink(project, "https://example.com");
  expect(await readShared(link.split("#")[1])).toEqual(project);
  expect(await readShared(link.split("#")[1].slice(0, -20))).toBeNull();
  expect(await readShared("")).toBeNull();
});

test("test photos are saved as a zip file", async () => {
  expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  const label = { id: "servo-1.jpg", date: "2026-12-23T10:00:00Z", truth: "servo", guess: "servo", score: 0.9, wasSure: true, box: [0, 0, 1, 1] };
  const zip = Buffer.from(await exportPhotos([{ label, photo: new Uint8Array([1, 2, 3]).buffer }]).arrayBuffer());
  expect(zip.subarray(0, 4).toString("latin1")).toBe("PK\x03\x04");
  expect(zip.includes("Test photos/servo-1.jpg")).toBe(true);
});
