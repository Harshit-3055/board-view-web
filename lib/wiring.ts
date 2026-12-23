import { findBoard, pinKey, pinLabels, pinRole } from "./catalog";
import { type Controller, type ModuleRule, SUPPLIES, boardPin, findController, naturally, pinsOf, ruleFor } from "./controllers";
import { type Project, controllerPart, isLight, isMotor, partOf } from "./project";
import { groupBy } from "./group";
import { Sketch } from "./sketch";

export type Issue = {
  level: "stop" | "caution";
  text: string;
  /** Position in the wiring list, if one wire is to blame. */
  wire: number | null;
};
export type WiringResult = {
  /** False when there's no pin data for the controller. */
  isSupported: boolean;
  issues: Issue[];
};

/** A wire between the controller and another part. */
type Link = { index: number; ref: string; label: string; pin: string; boardPin: string };
type Report = (level: Issue["level"], text: string, wire?: number | null) => void;

const list = (type: "conjunction" | "disjunction") => (items: string[]) => new Intl.ListFormat("en", { type }).format(items);
export const either = list("disjunction");
export const both = list("conjunction");
const BUS_PINS = new Set(["SDA", "SCL", "SCK", "MOSI", "MISO"]);
const SERIAL_PINS = new Set(["TX", "RX", "TXD", "RXD"]);

/** Finds wiring mistakes that could damage a part or stop a project from working. */
export function checkWiring(project: Project): WiringResult {
  const board = findController(controllerPart(project)?.board);
  if (!board) return { isSupported: false, issues: [] };
  const sketch = new Sketch(project.code, board.language);
  const issues: Issue[] = [];
  const report: Report = (level, text, wire = null) => {
    if (!issues.some((issue) => issue.text === text)) issues.push({ level, text, wire });
  };

  const links = findLinks(project, board, report);
  checkSharedPins(project, links, board, report);
  for (const link of links) checkLink(project, link, links, board, report);
  checkConnections(project, report);
  checkLights(project, links, report);
  checkAddresses(project, links, sketch, report);
  checkBuses(project, links, board, sketch, report);
  checkCode(project, links, board, sketch, report);

  const servos = links.filter((link) => partOf(project, link.ref)?.board === "servo" && pinRole(link.pin) === "power" && link.boardPin in SUPPLIES);
  if (servos.length > 1) report("caution", "Power the servos from a separate 5 V supply. Together they can draw more than the board can give.");
  if (project.parts.some((part) => part.board === "relay")) report("caution", "Use the relay with low voltage only. Mains voltage can kill.");
  return { isSupported: true, issues: [...issues.filter((issue) => issue.level === "stop"), ...issues.filter((issue) => issue.level === "caution")] };
}

export const stopsOf = (result: WiringResult) => result.issues.filter((issue) => issue.level === "stop");

function findLinks(project: Project, board: Controller, report: Report): Link[] {
  const links: Link[] = [];
  project.wires.forEach((wire, index) => {
    const ends = [{ ref: wire.part, pin: wire.pin }, { ref: wire.to, pin: wire.toPin }];
    const lost = ends.find((end) => !partOf(project, end.ref));
    if (lost) {
      report("stop", `A wire goes to “${lost.ref}”, which isn't in the parts list.`, index);
      return;
    }
    // Check module pin names against the catalog.
    for (const end of ends) {
      if (end.ref === project.controller) continue;
      const part = partOf(project, end.ref);
      const board = findBoard(part?.board);
      const known = board && pinLabels(board);
      if (part && known?.size && pinRole(end.pin) === "signal" && !known.has(pinKey(end.pin))) {
        report("caution", `Look for the label on your ${part.name}. This app doesn't know a pin called ${end.pin}.`, index);
      }
    }
    const roles = ends.map((end) => pinRole(end.pin));
    if (roles.includes("power") && roles.includes("ground")) {
      report("stop", `${wire.pin} and ${wire.toPin} must not be joined. That would be a short circuit.`, index);
    }
    const own = ends.findIndex((end) => end.ref === project.controller);
    if (own < 0) return;
    const other = ends[1 - own];
    const pin = boardPin(board, ends[own].pin);
    if (!pin) report("stop", `The ${board.name} has no pin called ${ends[own].pin}.`, index);
    else links.push({ index, ref: other.ref, label: other.pin, pin: pinKey(other.pin), boardPin: pin });
  });
  return links;
}

/** One signal per pin, except on shared buses. */
function checkSharedPins(project: Project, links: Link[], board: Controller, report: Report) {
  const pins = pinsOf(board);
  const bus = (link: Link) => {
    if (["SDA", "SCL"].includes(link.pin) && partOf(project, link.ref)?.board !== "rc522") return link.pin;
    return ["SCK", "MOSI", "MISO"].includes(link.pin) ? link.pin : null;
  };
  const byPin = groupBy(links.filter((link) => pins.has(link.boardPin)), (link) => link.boardPin);
  for (const [pin, users] of byPin) {
    const buses = new Set(users.map(bus));
    if (users.length > 1 && (buses.has(null) || buses.size > 1)) {
      report("stop", `Pin ${pin} is used ${users.length} times. Each signal needs its own pin.`, Math.max(...users.map((link) => link.index)));
    }
  }
}

function checkLink(project: Project, link: Link, links: Link[], board: Controller, report: Report) {
  const part = partOf(project, link.ref);
  if (!part) return;
  const rule = ruleFor(part.board);
  const volts = SUPPLIES[link.boardPin] as number | undefined;
  const isGround = link.boardPin === "GND";
  const role = pinRole(link.pin);

  if (isMotor(part) && !isGround) {
    if (volts !== undefined) report("caution", `The ${part.name} can draw more than the ${link.boardPin} pin can give. Use a separate supply and a driver board.`, link.index);
    else report("stop", `Connect the ${part.name} to a driver board, not to ${link.boardPin}. A pin can't supply enough current.`, link.index);
  }
  if (role === "power" && rule?.supply) {
    const [low, high] = rule.supply;
    if (volts !== undefined) {
      if (volts > high + 0.2) report("stop", `The ${part.name} can be damaged by ${link.boardPin}. It needs ${voltage(rule.supply)}.`, link.index);
      else if (volts < low - 0.2) report("stop", `${link.boardPin} is too low for the ${part.name}. It needs ${voltage(rule.supply)}.`, link.index);
      else if (volts > 3.6 && rule.caution) report("caution", `${part.name}: ${rule.caution}`, link.index);
    } else if (!isGround && !rule.pinPowered) {
      report("stop", `Power the ${part.name} from a supply pin, not from ${link.boardPin}.`, link.index);
    }
    return;
  }
  if (role !== "signal" || isGround || volts !== undefined) return;

  if (board.avoid[link.boardPin]) report("caution", `Try another pin instead of ${link.boardPin}, because ${board.avoid[link.boardPin]}.`, link.index);
  if (rule) checkSignal(part.name, part.board, link, links, rule, board, report);
  else if (board.analog.includes(link.boardPin) && !board.digital.includes(link.boardPin) && part.board !== null) {
    report("caution", `${link.boardPin} can only read analog signals.`, link.index);
  }
  if (board.logic > 4 && part.board === "bluetooth" && link.pin === "RXD") {
    report("caution", `RXD on the ${part.name} expects 3.3 V. Add a voltage divider on this wire.`, link.index);
  }
}

function checkSignal(name: string, id: string | null, link: Link, links: Link[], rule: ModuleRule, board: Controller, report: Report) {
  const isOutput = rule.outputs.includes(link.pin);
  if (rule.analog.includes(link.pin) && !board.analog.includes(link.boardPin)) {
    report("stop", `${link.pin} on the ${name} needs an analog pin. ${link.boardPin} isn't one.`, link.index);
  }
  if (rule.pwm.includes(link.pin) && !board.pwm.includes(link.boardPin)) {
    report("caution", `${link.boardPin} can't control speed. Use a PWM pin for ${link.pin}.`, link.index);
  }
  if (!isOutput && id !== "keypad" && board.inputOnly.includes(link.boardPin)) {
    report("stop", `${link.boardPin} can only read signals, so it can't control the ${name}.`, link.index);
  }
  if (board.logic < 4 && isOutput && !rule.gentle) {
    const supply = links.find((other) => other.ref === link.ref && pinRole(other.pin) === "power")?.boardPin;
    if (supply === "5V" || supply === "VIN") {
      report("stop", `${link.pin} on the ${name} can send 5 V, but the ${board.name} accepts 3.3 V. Add a voltage divider or power the part from 3.3 V if it allows that.`, link.index);
    }
  }
}

/** Every module needs its signals, power and ground. */
function checkConnections(project: Project, report: Report) {
  for (const part of project.parts) {
    const rule = ruleFor(part.board);
    if (part.ref === project.controller || !rule) continue;
    const pins = project.wires.flatMap((wire) => [...(wire.part === part.ref ? [wire.pin] : []), ...(wire.to === part.ref ? [wire.toPin] : [])]);
    if (!pins.length) {
      report("stop", `The ${part.name} isn't connected to anything.`);
      continue;
    }
    const names = new Set(pins.map(pinKey));
    const board = findBoard(part.board);
    const known = board ? pinLabels(board) : new Map<string, string>();
    // With an unfamiliar label, the missing signal may be there under another name.
    if (![...names].some((name) => pinRole(name) === "signal" && !known.has(name))) {
      for (const group of rule.needs) {
        if (!group.some((pin) => names.has(pin))) report("stop", `Nothing is connected to ${either(group.map((pin) => known.get(pin) ?? pin))} on the ${part.name}, so it can't work.`);
      }
    }
    if (rule.hasGround && !pins.some((pin) => pinRole(pin) === "ground")) report("stop", `The ${part.name} has no ground connection.`);
    if ((rule.supply || part.board === "motor-driver") && !pins.some((pin) => pinRole(pin) === "power")) report("stop", `The ${part.name} has no power connection.`);
  }
}

/** An LED straight on a pin draws too much current. */
function checkLights(project: Project, links: Link[], report: Report) {
  for (const part of project.parts.filter(isLight)) {
    const neighbors = project.wires.flatMap((wire) => (wire.part === part.ref ? [wire.to] : wire.to === part.ref ? [wire.part] : []));
    // Another part in between may limit the current, so only report LEDs wired straight to the board.
    if (neighbors.some((ref) => ref !== project.controller)) continue;
    const link = links.find((candidate) => candidate.ref === part.ref && candidate.boardPin !== "GND");
    if (link) report("stop", `Put a resistor of about 220 Ω between the ${part.name} and ${link.boardPin}. Without it, the LED or the pin can burn out.`, link.index);
  }
}

/** Two parts on the same I²C bus need different addresses. */
function checkAddresses(project: Project, links: Link[], sketch: Sketch, report: Report) {
  if (project.parts.some((part) => /multiplexer|TCA9548/i.test(part.name))) return;
  const users = links.filter((link) => link.pin === "SDA").flatMap((link) => {
    const part = partOf(project, link.ref);
    const addresses = ruleFor(part?.board)?.addresses ?? [];
    return part && addresses.length ? [{ bus: link.boardPin, name: part.name, addresses }] : [];
  });
  for (const group of groupBy(users, (user) => `${user.bus} ${user.addresses[0]}`).values()) {
    if (group.length < 2) continue;
    const { addresses } = group[0];
    const names = both(group.map((user) => user.name));
    if (group.length > addresses.length) report("stop", `${names} can't share one I²C bus. They only have ${addresses.length} addresses between them.`);
    else if (addresses.slice(0, group.length).every((address) => sketch.mentionsAddress(address))) {
      report("caution", `Set the address on one of these to ${addresses[1]}: ${names}. They usually start at ${addresses[0]}.`);
    } else report("stop", `${names} both use the I²C address ${addresses[0]}. Set one to ${addresses[1]} on the part and in the code.`);
  }
}

/** I²C and SPI only work on certain pins unless the code moves them. */
function checkBuses(project: Project, links: Link[], board: Controller, sketch: Sketch, report: Report) {
  const expectedPins: Record<string, string> = { SDA: board.sda, SCL: board.scl, SCK: board.sck, MOSI: board.mosi, MISO: board.miso };
  for (const link of links) {
    if (link.boardPin === "GND" || link.boardPin in SUPPLIES) continue;
    const part = partOf(project, link.ref);
    const rule = ruleFor(part?.board);
    if (!part || !rule) continue;
    const isWire = ["SDA", "SCL"].includes(link.pin) && rule.needs.some((group) => group.includes("SCL"));
    // With a chip select wire, these pins carry SPI instead.
    if (isWire && links.some((other) => other.ref === link.ref && other.pin === "CS")) continue;
    if (!isWire && !["SCK", "MOSI", "MISO"].includes(link.pin)) continue;
    const expected = expectedPins[link.pin];
    if (link.boardPin === expected) continue;
    const isMoved = (board.movesBuses && (isWire ? sketch.movesI2C : sketch.movesSPI)) || sketch.usesSoftwareBus;
    if (isMoved && sketch.mentions(link.boardPin, board)) continue;
    report("stop", expected === "ICSP" ? `${link.label} on the ${part.name} has to go to the 6-pin ICSP header on the ${board.name}.`
      : `${link.label} on the ${part.name} has to go to ${expected} on the ${board.name}, not ${link.boardPin}.`, link.index);
  }
}

/** The program has to use the pins in the wiring list. */
function checkCode(project: Project, links: Link[], board: Controller, sketch: Sketch, report: Report) {
  if (sketch.isEmpty || sketch.usesHeaderNumbers) return;
  const pins = pinsOf(board);
  const analog = sketch.analogPins(board);
  const busPins = [board.sda, board.scl, board.sck, board.mosi, board.miso];
  for (const link of links) {
    const part = partOf(project, link.ref);
    if (!part || !pins.has(link.boardPin)) continue;
    const rule = ruleFor(part.board);
    if (sketch.usesWiFi && board.analogWithoutWiFi.includes(link.boardPin) && (rule?.analog.includes(link.pin) || analog.has(link.boardPin))) {
      const others = board.analog.filter((pin) => !board.analogWithoutWiFi.includes(pin)).sort(naturally);
      report("stop", `${link.boardPin} can't read analog signals while Wi-Fi is on. Use ${either(others)}.`, link.index);
    }
    // Libraries use the bus and serial pins without naming them.
    const isBus = BUS_PINS.has(link.pin) && busPins.includes(link.boardPin);
    const isSerial = SERIAL_PINS.has(link.pin) && (sketch.usesExtraSerialPort || link.boardPin in board.avoid);
    if (isBus || isSerial || sketch.mentions(link.boardPin, board)) continue;
    const isEssential = pinRole(link.pin) === "power" || !rule || rule.needs.some((group) => group.includes(link.pin));
    report(isEssential ? "stop" : "caution", `The code doesn't use ${link.boardPin}, where ${link.label} on the ${part.name} is connected.`, link.index);
  }
  const wired = new Set(links.map((link) => link.boardPin));
  for (const pin of [...sketch.usedPins(board)].filter((used) => !wired.has(used) && used !== board.light).sort()) {
    report("caution", `The code uses ${pin}, but nothing in the wiring list is connected to it.`);
  }
}

function voltage([low, high]: [number, number]): string {
  if (low === 3 && high === 3.6) return "3.3 V";
  if (low === 5 && high === 5.5) return "5 V";
  return `${low} to ${high} V`;
}
