import data from "@/data/controllers.json";
import rulesJson from "@/data/rules.json";

export type Language = "Arduino" | "Python" | "MicroPython";

/** What each pin on a supported controller can do. Pins use one spelling, such as "D7" or "GPIO21". */
export type Controller = {
  name: string;
  /** Voltage of a high signal. Boards at 3.3 V can be damaged by 5 V on a pin. */
  logic: number;
  digital: string[];
  analog: string[];
  pwm: string[];
  inputOnly: string[];
  /** Pins to avoid, with the reason. */
  avoid: Record<string, string>;
  sda: string;
  scl: string;
  sck: string;
  mosi: string;
  miso: string;
  language: Language;
  /** The code can move I²C and SPI to other pins. */
  movesBuses: boolean;
  /** Analog pins that stop working while Wi-Fi is on. */
  analogWithoutWiFi: string[];
  light: string;
  hasVIN: boolean;
  prefix: string;
  extra: Record<string, string>;
  codeAliases: Record<string, string[]>;
};

export const controllerIds = data.ids;
export const raspberryPis = data.raspberryPis;
const controllers = data.boards as unknown as Record<string, Controller>;
export const findController = (id: string | null | undefined): Controller | undefined => (id ? controllers[id] : undefined);

/** Supply pins and the voltage they provide. VIN depends on how the board is powered. */
export const SUPPLIES: Record<string, number> = { "5V": 5, "3.3V": 3.3, VIN: 5 };

export const pinsOf = (board: Controller) => new Set([...board.digital, ...board.analog]);
export const naturally = new Intl.Collator("en", { numeric: true }).compare;

/** One spelling for each pin, or undefined if the board has no such pin. */
export function boardPin(board: Controller, raw: string): string | undefined {
  let key = raw.toUpperCase().replace(/[\s~]/g, "");
  if (key.startsWith("GND") || key === "G") return "GND";
  if (["5V", "+5V", "VU", "VBUS"].includes(key)) return "5V";
  if (["3.3V", "3V3", "3V", "+3.3V"].includes(key)) return "3.3V";
  if (key === "VIN") return board.hasVIN ? "VIN" : undefined;
  if (key === "SDA") return board.sda;
  if (key === "SCL") return board.scl;
  if (key.startsWith("ICSP")) return board.sck === "ICSP" ? "ICSP" : undefined;
  if (key === "SCK") return board.sck;
  if (key === "MOSI") return board.mosi;
  if (key === "MISO") return board.miso;
  if (Object.hasOwn(board.extra, key)) return board.extra[key];
  // "Pin 11" on a Raspberry Pi usually means a position on the header, which isn't GPIO 11.
  if (board.language === "Python" && key.startsWith("PIN")) return undefined;
  const start = ["GPIO", "PIN", "IO", "BCM"].find((word) => key.startsWith(word));
  if (start) key = key.slice(start.length);
  if (board.prefix === "GPIO" && /^[DG]/.test(key)) key = key.slice(1);
  if (/^[+-]?\d+$/.test(key)) key = `${board.prefix}${parseInt(key, 10)}`;
  return board.digital.includes(key) || board.analog.includes(key) ? key : undefined;
}

/** Every way the code might write this pin. */
export function codeNames(board: Controller, pin: string): Set<string> {
  const names = new Set([pin]);
  const number = pin.replace(/^\D*/, "");
  const aliases = board.codeAliases[pin];
  // A bare number means a GPIO on ESP8266 boards, not the "D" number printed on them.
  if (!pin.startsWith("A") && !(board.prefix === "D" && aliases)) names.add(number);
  if (board.prefix === "GPIO") names.add(`GPIO_NUM_${number}`).add(`BCM${number}`);
  if (pin === board.light) names.add("LED_BUILTIN");
  aliases?.forEach((alias) => names.add(alias));
  return names;
}

/** The pin a word in the code refers to, such as "7", "A0" or "GPIO17". */
export const pinInCode = (board: Controller, word: string) => [...pinsOf(board)].find((pin) => codeNames(board, pin).has(word));

/** Electrical limits of catalog modules, used to check wiring before anyone builds it. */
export type ModuleRule = {
  /** Supply voltages the common version accepts, or null if a board pin doesn't power it. */
  supply: [number, number] | null;
  outputs: string[];
  analog: string[];
  pwm: string[];
  /** Outputs stay at about 3.3 V even when the module runs from 5 V. */
  gentle: boolean;
  caution: string | null;
  pinPowered: boolean;
  /** Signals it can't work without. One pin from each group is enough. */
  needs: string[][];
  addresses: string[];
  hasGround: boolean;
};

const rules = rulesJson as unknown as Record<string, ModuleRule>;
export const ruleFor = (id: string | null | undefined): ModuleRule | undefined => (id ? rules[id] : undefined);
