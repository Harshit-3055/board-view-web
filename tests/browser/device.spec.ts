import { expect, test } from "@playwright/test";

test.describe("offline", () => {
  test.use({ serviceWorkers: "allow" });

  test("the site and the scanner work without a connection @camera", async ({ page, context }) => {
    test.setTimeout(150_000); // Three scans, and every page to store.
    await page.goto("/scan");
    await page.getByRole("button", { name: "Arduino Uno" }).click();
    await expect(page.getByRole("heading", { name: "Arduino Uno", level: 2 })).toBeVisible({ timeout: 45_000 });
    await page.evaluate(() => navigator.serviceWorker.ready);
    // The second visit goes through the offline worker, which keeps the scanner's files.
    await page.reload();
    await page.getByRole("button", { name: "Pico WH" }).click();
    await expect(page.getByRole("heading", { name: "Raspberry Pi Pico", level: 2 })).toBeVisible({ timeout: 45_000 });
    await expect.poll(() => page.evaluate(async () => Boolean(await (await caches.open("files-1")).match("/art/battery-pack.svg"))), { timeout: 30_000 }).toBe(true);
    await context.setOffline(true);
    await page.goto("/build/sonar-sweep");
    await expect(page.getByRole("heading", { name: "Sweeping radar" })).toBeVisible();
    await page.goto("/catalog/servo");
    await expect(page.getByRole("heading", { name: "Servo motor", level: 1 })).toBeVisible();
    await page.goto("/scan");
    await page.getByRole("button", { name: "Pico WH" }).click();
    await expect(page.getByRole("heading", { name: "Raspberry Pi Pico", level: 2 })).toBeVisible({ timeout: 45_000 });
    await context.setOffline(false);
  });
});

/** A pretend Pico that follows MicroPython's rules for receiving programs. */
function fakePico() {
  let mode = "program", text = "", files = 0, out: ReadableStreamDefaultController<Uint8Array>;
  const say = (words: string) => out.enqueue(new TextEncoder().encode(words));
  const port = {
    readable: null as ReadableStream | null, writable: null as WritableStream | null,
    open: async () => {
      port.readable = new ReadableStream({ start: (controller) => { out = controller; } });
      port.writable = new WritableStream({
        write: (bytes: Uint8Array) => {
          for (const letter of new TextDecoder().decode(bytes)) {
            if (letter === "\x03") { mode = "prompt"; text = ""; say("\r\nKeyboardInterrupt\r\n>>> "); }
            else if (letter === "\x01") { mode = "raw"; text = ""; say("raw REPL; CTRL-B to exit\r\n>"); }
            else if (letter === "\x04" && mode === "raw") {
              const isFile = text.includes("open('main.py'");
              if (isFile) files++;
              (window as unknown as { sent: string[] }).sent.push(text);
              text = "";
              say(isFile ? "OK\x04\x04>" : `OKWait for the light...\r\nfiles: ${files}\r\n`);
            } else text += letter;
          }
        },
      });
    },
    close: async () => {},
  };
  Object.assign(window, { sent: [] });
  Object.defineProperty(navigator, "serial", { value: { requestPort: async () => port, addEventListener: () => {} }, configurable: true });
}

test("a program runs on a Pico over USB @usb", async ({ page }) => {
  await page.addInitScript(fakePico);
  await page.goto("/build/pico-reaction-game");
  await page.getByRole("button", { name: "Connect a board" }).click();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByLabel("Messages from the board")).toContainText("Wait for the light...");
  await page.getByRole("button", { name: "Save on the board" }).click();
  await expect(page.getByLabel("Messages from the board")).toContainText("files: 1");
  const sent = await page.evaluate(() => (window as unknown as { sent: string[] }).sent);
  expect(sent[0]).toContain("button = Pin(14, Pin.IN, Pin.PULL_UP)");
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByRole("button", { name: "Connect a board" })).toBeVisible();
});
