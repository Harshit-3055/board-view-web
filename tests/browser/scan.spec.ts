import { expect, test } from "@playwright/test";

test("a photo is recognized on the device", async ({ page }) => {
  const uploads: string[] = [];
  page.on("request", (request) => { if (request.method() !== "GET") uploads.push(request.url()); });
  await page.goto("/scan");
  await page.getByRole("button", { name: "Arduino Uno" }).click();
  await expect(page.getByRole("heading", { name: "Arduino Uno", level: 2 })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText("Name read from the part")).toBeVisible();
  expect(uploads).toEqual([]);
});

test("pins are named over the board", async ({ page }) => {
  await page.goto("/scan");
  await page.getByRole("button", { name: "Pico WH" }).click();
  await expect(page.getByRole("heading", { name: "Raspberry Pi Pico", level: 2 })).toBeVisible({ timeout: 45_000 });
  await page.getByRole("button", { name: "Pin names" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Tap a pin to see what it does")).toBeVisible({ timeout: 30_000 });
  await dialog.getByText("GP26", { exact: true }).click();
  await expect(dialog.getByText("analog input", { exact: false })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("a wrong answer can be corrected and is kept as a test photo", async ({ page }) => {
  await page.goto("/scan");
  await page.getByRole("button", { name: "Arduino Mega" }).click();
  await expect(page.getByRole("heading", { name: "Arduino Mega 2560", level: 2 })).toBeVisible({ timeout: 45_000 });
  await page.getByRole("button", { name: "No", exact: true }).click();
  await page.getByRole("searchbox", { name: "Find the right part" }).fill("due");
  await page.getByRole("button", { name: /Arduino Due/ }).click();
  await expect(page.getByRole("heading", { name: "Arduino Due", level: 2 })).toBeVisible();
  await expect(page.getByText("Corrected by you")).toBeVisible();
  await page.getByRole("button", { name: "Test photos" }).click();
  await expect(page.getByText("Taken for Arduino Mega 2560")).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save the photos" }).click()]);
  expect(file.suggestedFilename()).toBe("Board View test photos.zip");
});

test("the camera names a part and freezes for its pins @camera", async ({ page }) => {
  await page.goto("/scan");
  await page.getByRole("button", { name: "Start camera" }).click();
  await expect(page.getByRole("heading", { name: "Arduino Uno", level: 2 })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText("Identified")).toBeVisible();
  await page.getByRole("button", { name: "Pin names" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Tap a pin to see what it does")).toBeVisible({ timeout: 30_000 });
  // Holes measured by hand in this picture. They're 0.03 apart, so a name half of that away would point at the wrong one.
  const picture = (await dialog.getByRole("img", { name: "Pin names over the picture" }).boundingBox())!;
  for (const [name, x, y] of [["D13", 0.477, 0.212], ["D0", 0.886, 0.208], ["IOREF", 0.493, 0.782], ["A5", 0.883, 0.781]] as const) {
    const pin = (await dialog.locator("svg g", { hasText: new RegExp(`^${name}$`) }).last().locator("circle").boundingBox())!;
    const off = Math.hypot((pin.x + pin.width / 2 - picture.x) / picture.width - x, (pin.y + pin.height / 2 - picture.y) / picture.height - y);
    expect(off, `${name} is off by ${(off / 0.03).toFixed(2)} pins`).toBeLessThan(0.012);
  }
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Keep scanning" }).click();
  await expect(page.getByText("Identified")).toBeVisible({ timeout: 20_000 });
  // Leaving the page turns the camera off.
  await page.getByRole("link", { name: "Catalog", exact: true }).first().click();
  await page.goBack();
  await expect(page.getByRole("button", { name: "Start camera" })).toBeVisible();
});

test("a file that isn't a picture gets a clear message", async ({ page }) => {
  await page.goto("/scan");
  await page.locator("input[type=file]").setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a picture") });
  await expect(page.getByText("can't open that photo")).toBeVisible();
});
