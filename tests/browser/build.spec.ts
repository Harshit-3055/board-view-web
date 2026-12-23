import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";
import { builtInProjects } from "@/lib/project";

/** Answer AI requests here, so tests never use the real Gemini. */
const fakeAi = (page: Page, lines: object[], check?: (body: Record<string, unknown>, headers: Record<string, string>) => void) =>
  page.route("**/api/**", async (route) => {
    check?.(route.request().postDataJSON() as Record<string, unknown>, route.request().headers());
    await route.fulfill({ contentType: "application/x-ndjson", body: lines.map((line) => JSON.stringify(line)).join("\n") });
  });
const night = builtInProjects.find((project) => project.id === "night-light")!;

test("parts decide which projects are ready", async ({ page }) => {
  await page.goto("/build");
  await page.getByRole("button", { name: "Pick from a list" }).click();
  for (const name of ["Arduino Uno", "Light sensor", "LED, not owned", "Resistor", "Breadboard", "Jumper wires"]) await page.getByRole("dialog").getByRole("button", { name: new RegExp(`^${name}`) }).first().click();
  await page.getByRole("button", { name: "Done" }).click();
  const ready = page.locator("section", { has: page.getByRole("heading", { name: "Ready to build" }) });
  await expect(ready.getByRole("link", { name: /Automatic night light/ })).toBeVisible();
  // Everything is still there after a reload.
  await page.reload();
  await expect(ready.getByRole("link", { name: /Automatic night light/ })).toBeVisible();
});

test("text typed before the page is ready isn't lost", async ({ page }) => {
  await page.route("**/_next/static/**/*.js*", async (route) => { await new Promise((ready) => setTimeout(ready, 800)); await route.continue(); });
  await page.goto("/build", { waitUntil: "commit" });
  await page.getByRole("textbox", { name: "Your idea" }).fill("a lamp");
  await expect(page.getByRole("button", { name: "Send" })).toBeEnabled({ timeout: 15_000 });
  await page.goto("/catalog", { waitUntil: "commit" });
  await page.getByRole("searchbox").fill("servo");
  await expect(page.getByRole("link", { name: /Arduino Uno/ })).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("link", { name: /Micro Servo|Servo motor/ }).first()).toBeVisible();
});

test("wires, steps and progress are remembered", async ({ page }) => {
  await page.goto("/build/night-light");
  await expect(page.getByText("No wiring problems found")).toBeVisible();
  const tab = page.getByRole("radio", { name: "Wiring" });
  if (await tab.isVisible()) await tab.click();
  await page.getByRole("button", { name: "AO to A0" }).click();
  await page.reload();
  if (await tab.isVisible()) await tab.click();
  await expect(page.getByRole("button", { name: "AO to A0" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Read to me" }).first().click();
  await expect(page.getByRole("dialog").getByText(/of 6/)).toBeVisible();
});

test("the first AI request asks for age, then opens the finished plan", async ({ page }) => {
  const plan = { ...night, id: "ai-1", title: "Desk lamp", idea: "a lamp" };
  await fakeAi(page, [{ type: "progress", text: "Checking every connection" }, { type: "done", value: plan }], (body, headers) => {
    expect(body.idea).toBe("a lamp");
    expect(headers["x-adult"]).toBe("yes");
  });
  await page.goto("/build");
  await page.getByRole("textbox", { name: "Your idea" }).fill("a lamp");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await page.getByLabel("I'm 18 or older").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Desk lamp", level: 1 })).toBeVisible();
  await expect(page.getByText("Planned by AI")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Desk lamp", level: 1 })).toBeVisible();
});

test("help starts with a wire that isn't ticked, then asks the AI", async ({ page }) => {
  await fakeAi(page, [{ type: "done", value: { summary: "The resistor is loose.", checks: [{ title: "Resistor", action: "Push it in.", result: "The LED lights up." }] } }]);
  await page.addInitScript(() => localStorage.setItem("board-view", JSON.stringify({ state: { isAdult: true, done: { "night-light": ["wire-0", "wire-1", "wire-2", "wire-3", "wire-4"] } }, version: 1 })));
  await page.goto("/build/night-light");
  await page.getByRole("button", { name: /Why isn't it working/ }).click();
  await expect(page.getByText("One wire isn't ticked")).toBeVisible();
  await page.getByRole("button", { name: "Nothing happens" }).click();
  await expect(page.getByText("The resistor is loose.")).toBeVisible();
});

test("a shared link opens the whole project @clipboard", async ({ page, context }) => {
  const plan = { ...night, id: "ai-2", title: "Shared lamp", idea: "a lamp" };
  await page.addInitScript((project) => { if (!localStorage.getItem("board-view")) localStorage.setItem("board-view", JSON.stringify({ state: { projects: [project] }, version: 1 })); }, plan);
  await page.goto("/build/my-project#ai-2");
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const other = await context.newPage();
  await other.goto(link);
  await expect(other.getByRole("heading", { name: "Shared lamp", level: 1 })).toBeVisible();
  await other.getByRole("button", { name: "Save to my projects" }).click();
  await expect(other).toHaveURL(/my-project#ai-/);
  await other.goto("/shared#broken");
  await expect(other.getByText("This link doesn't work")).toBeVisible();
});

test("ideas from a part's page wait in the idea box", async ({ page }) => {
  await page.goto("/catalog/soil-moisture");
  await page.getByRole("button", { name: /Show when a plant needs water/ }).click();
  await expect(page.getByRole("textbox", { name: "Your idea" })).toHaveValue("Show when a plant needs water, using the Soil moisture sensor");
});

test("the AI only answers this site, adults and sensible requests", async ({ request, baseURL }) => {
  const post = (path: string, headers: Record<string, string>, data: unknown) => request.post(path, { headers, data });
  expect((await post("/api/plan", { origin: "https://example.com", "x-adult": "yes" }, {})).status()).toBe(403);
  expect((await post("/api/plan", { origin: baseURL! }, {})).status()).toBe(403);
  expect((await post("/api/plan", { origin: baseURL!, "x-adult": "yes" }, { idea: "x" })).status()).toBe(400);
  expect((await post("/api/ask", { origin: baseURL!, "x-adult": "yes" }, { question: "What is it?", id: "../secret" })).status()).toBe(400);
  expect((await post("/api/ask", { origin: baseURL!, "x-adult": "yes" }, { question: "a".repeat(70_000), id: "led" })).status()).toBe(413);
});

for (const path of ["/", "/scan", "/build", "/build/line-follower", "/catalog", "/catalog/arduino-uno", "/about"]) {
  test(`${path} is accessible and fits the screen`, async ({ page }) => {
    await page.goto(path);
    await page.waitForTimeout(400);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((violation) => `${violation.id}: ${violation.nodes.slice(0, 3).map((node) => node.target).join(" | ")}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}
