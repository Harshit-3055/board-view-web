import { pinKey, pinRole } from "./catalog";
import { boardPin, findController } from "./controllers";
import { type Part, type Project, controllerPart } from "./project";
import { Sketch } from "./sketch";
import { both } from "./wiring";

/** A project turned into files for the free Wokwi simulator. Part types and pin names follow docs.wokwi.com. */
export type Simulation = {
  /** The new project page that matches the board. */
  page: string;
  diagram: string;
  code: string;
  /** Libraries to add, one per line, or empty. */
  libraries: string;
  /** Differences from the real project. */
  notes: string[];
};

type Stand = { type: string; attrs?: Record<string, string>; pins: Record<string, string>; note?: string };
type Host = { type: string; page: string; pin: (pin: string) => string | undefined };

const arduino = (type: string, page: string): Host => ({
  type, page,
  pin: (pin) => (pin === "GND" ? "GND.1" : pin === "ICSP" ? undefined : pin.startsWith("D") ? pin.slice(1) : pin),
});
const ESP32_PINS: Record<string, string> = { GND: "GND.1", "3.3V": "3V3", "5V": "5V", VIN: "5V", GPIO36: "VP", GPIO39: "VN" };
const PICO_PINS: Record<string, string> = { GND: "GND.1", "3.3V": "3V3", "5V": "VBUS", VIN: "VSYS" };

/** Boards the simulator has, and how it spells their pins. */
const HOSTS: Record<string, Host> = {
  "arduino-uno": arduino("wokwi-arduino-uno", "arduino-uno"),
  "arduino-nano": arduino("wokwi-arduino-nano", "arduino-nano"),
  "arduino-mega-2560": arduino("wokwi-arduino-mega", "arduino-mega"),
  esp32: { type: "board-esp32-devkit-c-v4", page: "esp32", pin: (pin) => ESP32_PINS[pin] ?? pin.slice(4) },
  pico: { type: "wokwi-pi-pico", page: "micropython-pi-pico", pin: (pin) => PICO_PINS[pin] ?? pin },
};

const supply = { VCC: "VCC", GND: "GND" };
/** A knob for sensors that send a level, and a switch for sensors that send on or off. */
const knob = (pin: string): Stand => ({
  type: "wokwi-potentiometer", attrs: { value: "512" }, pins: { VCC: "VCC", "+": "VCC", GND: "GND", "-": "GND", [pin]: "SIG" }, note: "a knob stands in for this sensor.",
});
const toggle = (...pins: string[]): Stand => ({
  type: "wokwi-slide-switch", pins: { VCC: "3", "+": "3", GND: "1", "-": "1", ...Object.fromEntries(pins.map((pin) => [pin, "2"])) }, note: "a switch stands in for this sensor.",
});
const same = (...pins: string[]) => Object.fromEntries(pins.map((pin) => [pin, pin]));

const STANDS: Record<string, Stand> = {
  "hc-sr04": { type: "wokwi-hc-sr04", attrs: { distance: "50" }, pins: { ...supply, ...same("TRIG", "ECHO") } },
  dht11: { type: "wokwi-dht22", pins: { ...supply, DATA: "SDA" }, note: "the simulator uses a DHT22, so the copied code does too." },
  ssd1306: { type: "board-ssd1306", pins: { ...supply, ...same("SDA", "SCL") } },
  mpu6050: { type: "wokwi-mpu6050", pins: { ...supply, ...same("SDA", "SCL", "AD0", "INT") } },
  lcd: { type: "wokwi-lcd1602", attrs: { pins: "i2c" }, pins: { ...supply, VDD: "VCC", VSS: "GND", ...same("SDA", "SCL") } },
  servo: { type: "wokwi-servo", pins: { RED: "V+", BROWN: "GND", BLACK: "GND", ORANGE: "PWM", YELLOW: "PWM", WHITE: "PWM" } },
  pir: { type: "wokwi-pir-motion-sensor", pins: { ...supply, OUT: "OUT" } },
  ldr: { type: "wokwi-photoresistor-sensor", pins: { ...supply, ...same("AO", "DO") } },
  "gas-sensor": { type: "wokwi-gas-sensor", pins: { ...supply, AO: "AOUT", DO: "DOUT" } },
  "piezo-buzzer": { type: "wokwi-buzzer", pins: { "+": "2", S: "2", "-": "1", GND: "1" } },
  joystick: { type: "wokwi-analog-joystick", pins: { "+5V": "VCC", ...supply, VRX: "HORZ", VRY: "VERT", SW: "SEL" } },
  keypad: { type: "wokwi-membrane-keypad", pins: { 1: "R1", 2: "R2", 3: "R3", 4: "R4", 5: "C1", 6: "C2", 7: "C3", 8: "C4" } },
  "rotary-encoder": { type: "wokwi-ky-040", pins: { ...same("CLK", "DT", "SW"), "+": "VCC", ...supply } },
  relay: { type: "wokwi-relay-module", pins: { ...supply, ...same("IN", "COM", "NO", "NC") } },
  rc522: { type: "board-mfrc522", pins: same("3.3V", "GND", "SDA", "SCK", "MOSI", "MISO", "RST", "IRQ") },
  "push-button": { type: "wokwi-pushbutton", pins: { LEG1: "1.l", LEG2: "2.r" } },
  potentiometer: { type: "wokwi-potentiometer", attrs: { value: "512" }, pins: { ...supply, WIPER: "SIG" } },
  "soil-moisture": knob("AO"), "rain-sensor": knob("AO"), "water-sensor": knob("S"),
  "sound-sensor": toggle("OUT", "DO"), "ir-sensor": toggle("OUT"), tcrt5000: toggle("DO"), "touch-sensor": toggle("SIG", "I/O"),
  "reed-switch": toggle("DO", "S"), "hall-sensor": toggle("DO", "S"),
};

function standFor(part: Part): Stand | undefined {
  if (part.board === "led") {
    const color = ["red", "green", "blue", "yellow", "white", "orange"].find((name) => part.name.toLowerCase().includes(name)) ?? "red";
    return { type: "wokwi-led", attrs: { color }, pins: { LONGLEG: "A", ANODE: "A", "+": "A", A: "A", SHORTLEG: "C", CATHODE: "C", "-": "C", K: "C" } };
  }
  if (part.board === "resistor") {
    return { type: "wokwi-resistor", attrs: { value: ohms(part.name) }, pins: { EITHEREND: "1", END1: "1", OTHEREND: "2", END2: "2" } };
  }
  return part.board ? STANDS[part.board] : undefined;
}

/** The value in a name such as "4.7 kΩ resistor", in ohms. */
export function ohms(name: string): string {
  const match = name.match(/(\d+(?:\.\d+)?)\s*([kKM]?)/);
  if (!match) return "220";
  return String(Math.trunc(Number(match[1]) * (match[2] === "M" ? 1_000_000 : match[2] ? 1000 : 1)));
}

export function simulate(project: Project): Simulation | null {
  const id = controllerPart(project)?.board;
  const board = findController(id);
  const host = id ? HOSTS[id] : undefined;
  if (!board || !host) return null;
  const parts: object[] = [{ id: "board", type: host.type, left: 0, top: 0, attrs: {} }];
  const placed = new Map<string, { name: string; stand?: Stand }>([[project.controller, { name: "board" }]]);
  const notes: string[] = [];
  const left: string[] = [];
  for (const part of project.parts) {
    if (part.ref === project.controller) continue;
    const stand = standFor(part);
    if (!stand) {
      // Wires and breadboards aren't needed in a simulator.
      const isWired = project.wires.some((wire) => wire.part === part.ref || wire.to === part.ref);
      if (isWired && part.board !== "breadboard" && part.board !== "jumper-wires") left.push(part.name);
      continue;
    }
    const index = parts.length - 1;
    const name = `part${parts.length}`;
    parts.push({ id: name, type: stand.type, left: 380 + (index % 2) * 220, top: Math.floor(index / 2) * 170 - 60, attrs: stand.attrs ?? {} });
    placed.set(part.ref, { name, stand });
    if (stand.note) notes.push(`${part.name}: ${stand.note}`);
  }
  if (parts.length < 2) return null;

  const end = (ref: string, pin: string) => {
    const spot = placed.get(ref);
    if (!spot) return undefined;
    const own = spot.stand ? spot.stand.pins[pinKey(pin)] : host.pin(boardPin(board, pin) ?? "ICSP");
    return own === undefined ? undefined : `${spot.name}:${own}`;
  };
  let signals = 0;
  const connections = project.wires.flatMap((wire) => {
    const from = end(wire.part, wire.pin);
    const to = end(wire.to, wire.toPin);
    if (!from || !to) return [];
    const roles = [pinRole(wire.pin), pinRole(wire.toPin)];
    const color = roles.includes("ground") ? "black" : roles.includes("power") ? "red" : ["gold", "blue", "green", "purple", "orange"][signals++ % 5];
    return [[from, to, color, []]];
  });

  // Wokwi has the DHT22 only. It works the same way but sends its readings in another format.
  const code = project.parts.some((part) => part.board === "dht11") ? project.code.replace(/\bDHT11\b/g, "DHT22") : project.code;
  if (new Sketch(project.code, board.language).usesWiFi) {
    notes.push("Wi-Fi: use the network name Wokwi-GUEST with an empty password. Opening the board's own web page needs Wokwi's Private Gateway.");
  }
  if (left.length) notes.push(`Not in the simulator: ${both(left)}.`);
  return {
    page: `https://wokwi.com/projects/new/${host.page}`,
    diagram: JSON.stringify({ version: 1, author: "Board View", editor: "wokwi", parts, connections }, null, 2),
    code,
    // The Library Manager's names don't include "by Adafruit".
    libraries: board.language === "Arduino" ? project.libraries.map((name) => name.replace(/\s+by\s+.*$/, "")).join("\n") : "",
    notes,
  };
}
