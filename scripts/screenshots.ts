/**
 * `npm run screenshots`: retake the README screenshots in .github/screenshots/.
 *
 * Runs the real app against the TEST database (never your records), with sample data, in Chrome (or Edge).
 * Nothing reaches OpenAI or Anthropic: the server gets placeholder keys, and the browser answers
 * /api/generate itself with a fixed question. The test database is cleared first, as the tests do.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "dotenv";
import pg from "pg";
import { chromium, type Browser, type Page } from "playwright-core";
import type { GenerateResponse, SaveItemRequest } from "@backquery/shared";
import { databaseNameOf, ENV_FILE, loadEnv, REPO_ROOT } from "../apps/server/src/env";
import { resolveTestDatabase } from "../apps/server/test/test-target";

const OUT_DIR = join(REPO_ROOT, ".github", "screenshots");
const PORT = Number(process.env.SCREENSHOT_PORT ?? 3013);
const BASE = `http://127.0.0.1:${PORT}`;
const VIEWPORT = { width: 1280, height: 860 };
/** The app's theme in every screenshot: dark by default, or SCREENSHOT_THEME=light / wyse. */
const THEME = process.env.SCREENSHOT_THEME ?? "dark";
if (!["light", "dark", "wyse"].includes(THEME)) {
  console.error("screenshots: SCREENSHOT_THEME must be light, dark or wyse");
  process.exit(1);
}
/** Shown in Settings › About instead of your own test database's name. */
const SHOWN_DATABASE = "backquery_db";

// ---- Sample data ----

const DETAILS: GenerateResponse["details"] = {
  provider: "anthropic",
  model: "claude-opus-5-5",
  durationMs: 1840,
  inputTokens: 912,
  outputTokens: 24,
  reasoningTokens: 0,
  cachedTokens: 768,
  finishReason: "stop",
};

function record(artist: string, topic: string, passage: string, query: string): SaveItemRequest {
  const { finishReason: _finish, cachedTokens: _cached, ...generation } = DETAILS;
  return { artist, topic, passage, query, generation: { ...generation, generatedQuery: query } };
}

/** Saved oldest first, so the collection (newest first) lists them in reverse. */
const COLLECTION: SaveItemRequest[] = [
  record(
    "Taylor Swift",
    "The Eras Tour",
    "The Eras Tour, the sixth concert tour by Taylor Swift, began on March 17, 2023, in Glendale, Arizona.",
    "Where did Taylor Swift's Eras Tour begin?",
  ),
  record(
    "Bad Bunny",
    "Un Verano Sin Ti",
    "Un Verano Sin Ti, Bad Bunny's fourth solo studio album, was released on May 6, 2022, by Rimas Entertainment.",
    "Which label released Bad Bunny's Un Verano Sin Ti?",
  ),
  record(
    "Karol G",
    "Mañana Será Bonito",
    "Karol G lanzó su cuarto álbum de estudio, Mañana Será Bonito, el 24 de febrero de 2023.",
    "¿Cuándo lanzó Karol G su álbum Mañana Será Bonito?",
  ),
  record(
    "Rosalía",
    "Motomami",
    "Motomami, the third studio album by Spanish singer Rosalía, was released on March 18, 2022, through Columbia Records.",
    "When was Rosalía's album Motomami released?",
  ),
];

/** Typed into the Studio form; the same passage as the app's own example. */
const STUDIO_INPUT = {
  artist: "Bruce Springsteen",
  topic: "Tour 2026",
  passage:
    "The Land of Hope and Dreams American Tour was a 20-show North American tour featuring Bruce Springsteen, the E Street Band, and guest musician Tom Morello. It began on March 31, 2026, in Minneapolis, Minnesota.",
};

const BATCH = {
  name: "Latin music passages",
  rows: [
    {
      artist: "Shakira",
      topic: "Las Mujeres Ya No Lloran",
      passage: "Shakira lanzó su duodécimo álbum de estudio, Las Mujeres Ya No Lloran, el 22 de marzo de 2024.",
      passageId: "latin-001",
    },
    {
      artist: "Juanes",
      topic: "La camisa negra",
      passage: "«La camisa negra» es una canción de Juanes incluida en Mi sangre, su tercer álbum de estudio, publicado en 2004.",
      passageId: "latin-002",
    },
    {
      artist: "J Balvin",
      topic: "Gira",
      passage:
        "La gira norteamericana «Back to the Rayo 2025» de J Balvin recorrerá 27 ciudades de Estados Unidos y Canadá. Comenzará el 20 de marzo en el State Farm Arena de Atlanta e incluirá una presentación el 16 de mayo en el Climate Pledge Arena de Seattle.",
      passageId: "latin-003",
    },
  ],
};
const BATCH_SAVED_FIRST_ROW = "¿Cuándo lanzó Shakira el álbum Las Mujeres Ya No Lloran?";

/** What the fake /api/generate answers, by artist. */
const GENERATED: Record<string, string> = {
  "Bruce Springsteen": "When and where did the Land of Hope and Dreams American Tour begin?",
  Juanes: "¿En qué álbum de Juanes aparece la canción «La camisa negra»?",
};

// ---- Helpers ----

function fail(message: string): never {
  console.error(`screenshots: ${message}`);
  process.exit(1);
}

async function api(path: string, method: string, body: unknown): Promise<unknown> {
  const res = await fetch(BASE + path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) fail(`${method} ${path} answered ${res.status}: ${await res.text()}`);
  return res.status === 204 ? undefined : res.json();
}

async function waitForServer(server: ChildProcess): Promise<void> {
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) fail("the server stopped while starting; see the messages above");
    try {
      if ((await fetch(`${BASE}/api/settings`)).ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  fail("the server didn't start within a minute");
}

/** Empty the test database, after checking we're connected to exactly that database. */
async function clearTestDatabase(url: string): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ name: string }>("SELECT current_database() AS name");
    if (rows[0]?.name !== databaseNameOf(url)) fail("connected to an unexpected database; nothing was changed");
    await client.query("TRUNCATE batches, batch_rows, qa_items, app_settings RESTART IDENTITY CASCADE");
  } finally {
    await client.end();
  }
}

async function launchBrowser(): Promise<Browser> {
  for (const channel of ["chrome", "msedge"]) {
    try {
      return await chromium.launch({ channel });
    } catch {
      // try the next installed browser
    }
  }
  return fail("couldn't start Chrome or Edge; install one of them");
}

async function newPage(browser: Browser, mode: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 2,
    colorScheme: THEME === "light" ? "light" : "dark",
    reducedMotion: "reduce",
  });
  await context.addInitScript(
    ({ m, t }) => {
      localStorage.setItem("backquery.theme", t);
      localStorage.setItem("backquery.mode", m);
    },
    { m: mode, t: THEME },
  );
  const page = await context.newPage();
  // The model call never leaves the browser.
  await page.route("**/api/generate", async (route) => {
    const body: unknown = route.request().postDataJSON();
    const artist = typeof body === "object" && body !== null && "artist" in body ? String(body.artist) : "";
    const answer: GenerateResponse = { query: GENERATED[artist] ?? "Which question does this passage answer?", details: DETAILS };
    await new Promise((r) => setTimeout(r, 200));
    await route.fulfill({ json: answer });
  });
  // Settings › About names a generic database, not yours.
  await page.route("**/api/settings", async (route) => {
    const response = await route.fetch();
    const json: unknown = await response.json();
    await route.fulfill({ response, json: typeof json === "object" && json !== null ? { ...json, database: SHOWN_DATABASE } : json });
  });
  return page;
}

/** Close the sidebar (open by default on a wide window) once the page has settled, and check it stayed closed. */
async function closeSettings(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  const gear = page.getByRole("button", { name: "Settings", exact: true });
  const sidebar = page.locator("#settings-sidebar");
  for (let attempt = 0; attempt < 3; attempt++) {
    if ((await gear.getAttribute("aria-expanded")) === "true") await gear.click();
    try {
      await sidebar.waitFor({ state: "hidden", timeout: 2000 });
      await page.waitForTimeout(300);
      if ((await gear.getAttribute("aria-expanded")) === "false") return;
    } catch {
      // still open: try again
    }
  }
  fail("couldn't close the Settings sidebar");
}

/** Space kept around the cropped area, in CSS pixels. */
const MARGIN = 32;

async function box(page: Page, selector: string) {
  const found = await page.locator(selector).first().boundingBox();
  return found ?? fail(`nothing on the page matches ${selector}`);
}

/**
 * Save the page's content column, from the top of the page down to the bottom of `lastSelector`,
 * leaving out the empty space either side.
 */
async function shoot(page: Page, name: string, lastSelector: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await page.evaluate(() => window.scrollTo(0, 0));
  const title = await box(page, "main h1");
  const last = await box(page, lastSelector);
  const width = 760 + 2 * MARGIN;
  await page.screenshot({
    path: join(OUT_DIR, `${name}.png`),
    fullPage: true,
    clip: { x: title.x - MARGIN, y: 0, width, height: last.y + last.height + MARGIN },
  });
  console.log(`screenshots: wrote .github/screenshots/${name}.png`);
}

// ---- Main ----

const settings = existsSync(ENV_FILE) ? parse(readFileSync(ENV_FILE)) : {};
const testUrl = resolveTestDatabase(loadEnv({ ...settings, ...process.env }));
console.log(`screenshots: using the test database "${databaseNameOf(testUrl)}"`);

console.log("screenshots: building the web app…");
const build = spawnSync("npm", ["run", "build", "-w", "@backquery/web"], { cwd: REPO_ROOT, stdio: "ignore", shell: true });
if (build.status !== 0) fail("the web build failed; run `npm run build -w @backquery/web` to see why");

const logDir = mkdtempSync(join(tmpdir(), "backquery-screenshots-"));
const server = spawn(process.execPath, ["--import", "tsx", "apps/server/src/index.ts"], {
  cwd: REPO_ROOT,
  stdio: ["ignore", "ignore", "inherit"],
  env: {
    ...process.env,
    DATABASE_URL: testUrl,
    HOST: "127.0.0.1",
    PORT: String(PORT),
    STATIC_DIR: "apps/web/dist",
    MIGRATE_ON_START: "true",
    LOG_DIR: logDir,
    LOG_LEVEL: "warn",
    // Placeholders, so your real keys are never loaded; generation is answered in the browser anyway.
    OPENAI_API_KEY: "placeholder-for-screenshots",
    ANTHROPIC_API_KEY: "placeholder-for-screenshots",
  },
});

let browser: Browser | undefined;
try {
  await waitForServer(server);
  await clearTestDatabase(testUrl);

  await api("/api/settings", "PUT", { provider: "anthropic" });
  for (const item of COLLECTION) await api("/api/items", "POST", item);
  const batch = await api("/api/batches", "POST", BATCH);
  const batchId = typeof batch === "object" && batch !== null && "id" in batch ? Number(batch.id) : NaN;
  const first = BATCH.rows[0];
  if (first === undefined) fail("the sample batch has no rows");
  await api(`/api/batches/${batchId}/rows/1/item`, "PUT", {
    artist: first.artist,
    topic: first.topic,
    passage: first.passage,
    query: BATCH_SAVED_FIRST_ROW,
    generation: record(first.artist, first.topic, first.passage, BATCH_SAVED_FIRST_ROW).generation,
  });

  mkdirSync(OUT_DIR, { recursive: true });
  browser = await launchBrowser();

  // Studio: the form, a generated question, and the collection below.
  let page = await newPage(browser, "studio");
  await page.goto(BASE);
  await closeSettings(page);
  await page.getByLabel("Artist").fill(STUDIO_INPUT.artist);
  await page.getByLabel("Topic").fill(STUDIO_INPUT.topic);
  await page.getByLabel("Passage").fill(STUDIO_INPUT.passage);
  await page.getByRole("button", { name: "Generate" }).click();
  await page.getByLabel("Generated query").waitFor();
  await page.getByRole("heading", { name: /Saved collection/ }).waitFor();
  await shoot(page, "studio", "section.result");

  // Settings: the sidebar beside the Studio page. Taller window, so the whole sidebar fits without scrolling.
  await page.setViewportSize({ width: VIEWPORT.width, height: 1200 });
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("region", { name: "About" }).getByText(SHOWN_DATABASE).waitFor();
  const sidebar = await box(page, "#settings-sidebar");
  const about = await box(page, "#settings-sidebar .about");
  await page.screenshot({
    path: join(OUT_DIR, "settings.png"),
    clip: { x: sidebar.x, y: sidebar.y, width: sidebar.width, height: about.y + about.height + MARGIN - sidebar.y },
  });
  console.log("screenshots: wrote .github/screenshots/settings.png");
  await page.context().close();

  // Flashcards: one saved record at a time.
  page = await newPage(browser, "flashcards");
  await page.goto(BASE);
  await closeSettings(page);
  await page.locator(".flashcard").waitFor();
  await shoot(page, "flashcards", ".flashcard");
  await page.context().close();

  // Batch: working through an uploaded CSV, on the first row not yet saved.
  page = await newPage(browser, "batch");
  await page.goto(BASE);
  await closeSettings(page);
  await page.getByRole("button", { name: `Open ${BATCH.name}` }).click();
  await page.getByRole("button", { name: "Generate" }).click();
  await page.getByLabel("Generated query").waitFor();
  await shoot(page, "batch", "section.result");
  await page.context().close();
} finally {
  await browser?.close();
  server.kill();
  rmSync(logDir, { recursive: true, force: true });
}
console.log("screenshots: done");
