import { type Controller, type Language, codeNames, pinInCode } from "./controllers";

const CALLS: Record<Language, string> = {
  Arduino: "pinMode|digitalWrite|digitalRead|analogWrite|analogRead|tone|noTone|pulseIn|touchRead|ledcAttach|ledcAttachPin",
  Python: "LED|PWMLED|Button|Buzzer|TonalBuzzer|MotionSensor|LightSensor|Servo|AngularServo|OutputDevice|DigitalOutputDevice|PWMOutputDevice|InputDevice|DigitalInputDevice|GPIO\\.setup|GPIO\\.output|GPIO\\.input",
  MicroPython: "Pin",
};

/** A light reading of a program: which pins it mentions and uses. It doesn't run or compile the code. */
export class Sketch {
  /** The code without comments or messages. */
  readonly text: string;
  private readonly words: Set<string>;
  private readonly loops: [number, number][];
  private readonly constants = new Map<string, string>();

  constructor(code: string, readonly language: Language) {
    this.text = clean(code, language);
    // Waiting times and serial speeds aren't pins.
    const timing = this.text.replace(/\b(?:delay\w*|sleep\w*|\w*Serial\w*\.begin|setTimeout|wait)\s*\([^()]*\)/g, " ");
    this.words = new Set(timing.match(/[A-Za-z_]\w*|0[xX][0-9A-Fa-f]+|\d+(?:\.\d+)?/g) ?? []);
    this.loops = [...this.text.matchAll(/for\s*\(\s*(?:\w+\s+)*\w+\s*=\s*(\d+)\s*;\s*\w+\s*(<=?)\s*(\d+)/g)]
      .map((match): [number, number] => [Number(match[1]), Number(match[3]) - (match[2] === "<" ? 1 : 0)])
      .filter(([low, high]) => low <= high && high < 60);
    for (const match of this.text.matchAll(/\b([A-Za-z_]\w*)\s*=\s*([A-Za-z]*\d+|LED_BUILTIN)\b/g)) this.constants.set(match[1], match[2]);
    for (const match of this.text.matchAll(/#define\s+(\w+)\s+(\w+)/g)) this.constants.set(match[1], match[2]);
  }

  get isEmpty() { return this.text.trim() === ""; }

  /** The code refers to this pin, directly or in a loop over several pins. */
  mentions(pin: string, board: Controller): boolean {
    const names = [...codeNames(board, pin)];
    if (names.some((name) => this.words.has(name))) return true;
    // MicroPython can also open an analog input by its channel.
    if (board.language === "MicroPython" && board.analog.includes(pin) && new RegExp(`\\bADC\\s*\\(\\s*${Number(pin.slice(2)) - 26}\\s*\\)`).test(this.text)) return true;
    return names.filter((name) => /^\d+$/.test(name)).some((name) => this.loops.some(([low, high]) => Number(name) >= low && Number(name) <= high));
  }

  mentionsAddress(address: string) { return [...this.words].some((word) => word.toLowerCase() === address.toLowerCase()); }

  /** Pins the code switches or reads, when they can be worked out for certain. */
  usedPins(board: Controller) { return this.pinsPassedTo(CALLS[this.language], board); }
  analogPins(board: Controller) { return this.pinsPassedTo(this.language === "Arduino" ? "analogRead|analogReadMilliVolts" : "ADC", board); }

  private pinsPassedTo(calls: string, board: Controller): Set<string> {
    const found = [...this.text.matchAll(new RegExp(`\\b(?:${calls})\\s*\\(\\s*(\\w+)\\s*[,)]`, "g"))].map((match) => pinInCode(board, this.constants.get(match[1]) ?? match[1]));
    return new Set(found.filter((pin) => pin !== undefined));
  }

  get usesWiFi() { return /\b(?:WiFi\w*|ESPAsync\w*|esp_now\w*|esp_wifi\w*|HTTPClient|Blynk\w*|network\.WLAN)\b/.test(this.text); }
  get usesSoftwareBus() { return /\b(?:SW_I2C|SoftwareWire|SoftWire|SW_SPI|SoftSPI|SoftI2C)\b/.test(this.text); }
  /** Sets its own I²C pins, as in `Wire.begin(17, 16)`. */
  get movesI2C() { return /\bWire\d?\.(?:begin|setPins)\s*\(\s*\w+\s*,|\bI2C\s*\([^)]*\bPin\b/.test(this.text); }
  get movesSPI() { return /\bSPI\.begin\s*\(\s*\w+\s*,|\bSPI\s*\([^)]*\bPin\b/.test(this.text); }
  /** Uses positions on the Raspberry Pi header instead of GPIO numbers. */
  get usesHeaderNumbers() { return /\bGPIO\.BOARD\b/.test(this.text); }
  get usesExtraSerialPort() { return /\bSerial[1-3]\b/.test(this.text); }
}

/** Drop comments and quoted text, but keep pin names in quotes, such as LED("GPIO17"). */
function clean(code: string, language: Language): string {
  const comment = language === "Arduino" ? String.raw`//[^\n]*|/\*[\s\S]*?\*/` : String.raw`#[^\n]*|"""[\s\S]*?"""|'''[\s\S]*?'''`;
  const quoted = String.raw`"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'`;
  return code.replace(new RegExp(`${comment}|${quoted}`, "g"), (match) => {
    const inside = match.replace(/^["']+|["']+$/g, "");
    return /^(?:GPIO|BCM|GP)\d+$/.test(inside) ? inside : " ";
  });
}
