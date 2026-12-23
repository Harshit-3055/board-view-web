import { type Project, type Wire, describeWire, languageOf } from "./project";
import { Sketch } from "./sketch";
import { both, checkWiring, stopsOf } from "./wiring";

export type Check = { title: string; action: string; result: string };
export type Diagnosis = { summary: string; checks: Check[] };
/** One thing to do, ready to read aloud. The key matches the tick in the wiring or steps list. */
export type Instruction = { key: string; title: string; text: string };

export const stepInstructions = (project: Project): Instruction[] =>
  project.steps.map((text, index) => ({ key: `step-${index}`, title: `Step ${index + 1} of ${project.steps.length}`, text }));

export const wireInstructions = (project: Project): Instruction[] =>
  project.wires.map((wire, index) => ({ key: `wire-${index}`, title: `Wire ${index + 1} of ${project.wires.length}`, text: `Connect ${describeWire(project, wire)}.` }));

/** A file name the Arduino IDE and Thonny accept. */
export function codeFileName(project: Project): string {
  const words = project.title.normalize("NFD").replace(/\p{M}/gu, "").split(/[^A-Za-z0-9]+/).filter(Boolean).join("_").slice(0, 40);
  const name = !words ? "project" : /^\d/.test(words) ? `project_${words}` : words;
  return `${name}.${languageOf(project) === "Arduino" ? "ino" : "py"}`;
}

/** Checks that solve most problems, worked out in the browser from this project's wiring and code. */
export function commonChecks(project: Project, loose: Wire[]): Check[] {
  const checks: Check[] = stopsOf(checkWiring(project)).map((issue) => ({ title: "Fix the wiring", action: issue.text, result: "This has to be right before anything else can work." }));
  const language = languageOf(project);
  if (loose.length > 0 && loose.length < project.wires.length) {
    const names = loose.slice(0, 3).map((wire) => describeWire(project, wire)).join("; ");
    checks.push({
      title: loose.length === 1 ? "One wire isn't ticked" : `${loose.length} wires aren't ticked`,
      action: `Connect ${names}${loose.length > 3 ? `; and ${loose.length - 3} more` : ""}.`,
      result: "A single missing wire is the most common reason a project does nothing.",
    });
  }
  checks.push({
    title: "Push every wire in", action: "Unplug the power, then pull each wire gently. Check that GND on every part reaches GND on the board.",
    result: "Loose wires cause readings that jump around or stop.",
  });
  if (project.parts.some((part) => part.board === "led")) {
    checks.push({
      title: "Turn the LED round", action: "The longer leg goes toward the pin, through the resistor. Swap the legs if it stays dark.",
      result: "A reversed LED stays dark but isn't damaged by it.",
    });
  }
  if (language === "Arduino") {
    const speed = project.code.match(/Serial\.begin\s*\(\s*(\d+)/)?.[1];
    if (speed) {
      checks.push({
        title: "Read the messages", action: `Open the Serial Monitor in the Arduino IDE and set it to ${speed} baud.`,
        result: "The messages show whether the sensor answers. Strange symbols mean the speed is wrong.",
      });
    }
    checks.push({
      title: "Upload again",
      action: `Choose your board and port under Tools${project.libraries.length ? `, check that ${both(project.libraries)} is installed` : ""} and upload the code again.`,
      result: "The IDE says “Done uploading” when it works.",
    });
  } else if (language === "Python") {
    checks.push({
      title: "Read the error", action: "Run the program from the terminal and read the last line it prints.",
      result: "“No module named” means a library is missing. “Permission denied” or “busy” means another program is using the pin.",
    });
  } else {
    checks.push({
      title: "Read the error", action: "Run the code in Thonny and read the messages at the bottom.",
      result: "An OSError usually means the sensor doesn't answer, so check its wires.",
    });
  }
  if (new Sketch(project.code, language).usesWiFi) {
    checks.push({
      title: "Check the Wi-Fi", action: "Look for your network's name and password in the code. Most of these boards only join 2.4 GHz networks.",
      result: "The board prints an address once it's connected.",
    });
  }
  return checks;
}

const SOUNDS: [RegExp, string][] = [
  [/\bGND\b/g, "ground"], [/(\d+(?:\.\d+)?)\s*V\b/g, "$1 volts"], [/\bVCC\b/g, "V C C"], [/\bVIN\b/g, "V in"],
  [/\bGPIO\s*(\d+)/g, "G P I O $1"], [/\bGP(\d+)/g, "G P $1"], [/\b([DA])(\d+)\b/g, "$1 $2"], [/\bI²?2?C\b/g, "I 2 C"],
  [/\b(SDA|SCL|SCK|MOSI|MISO|RST|ENA|ENB|DO|AO|IN|OUT)(\d*)\b/g, "$1 $2"], [/(^|\s)\+(?=\s|$)/g, "$1plus"], [/(^|\s)[-−](?=\s|$)/g, "$1minus"],
  [/Ω/g, " ohm"], [/(\d)\s*cm\b/g, "$1 centimeters"], [/(\d)\s*mm\b/g, "$1 millimeters"], [/\s{2,}/g, " "],
  [/SDA/g, "S D A"], [/SCL/g, "S C L"], [/SCK/g, "S C K"], [/RST/g, "reset"], [/DO /g, "D O "], [/AO /g, "A O "], [/MOSI/g, "mosey"], [/MISO/g, "meeso"],
  [/ +([.,;])/g, "$1"],
];

/** Turns labels into words that sound right when read aloud. */
export const spoken = (text: string) => SOUNDS.reduce((words, [pattern, sound]) => words.replace(pattern, sound), text);
