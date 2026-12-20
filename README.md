# Backquery Studio

Backquery Studio is a web app that uses an LLM to build a question from question-answer datasets for music genres. You provide the artist, the topic and the passage, and the app calls the LLM API to suggest a question that the passage might answer. To call the LLM API you provide either the OpenAI or Anthropic API key. The generated question is then saved to a collection that can be exported as a CSV. A batch mode option helps load passages from a CSV file, which can then be exported. A flashcard mode helps you review the collection.

<p align="center">
  <img src=".github/screenshots/studio.png" width="640" alt="Studio mode: the artist, topic and passage for a Bruce Springsteen tour, with the generated question “When and where did the Land of Hope and Dreams American Tour begin?” and the Regenerate and Save buttons below it.">
</p>

**Features**

- Generate a suggested question that the passage answers, with OpenAI or Anthropic models
- Edit, regenerate, or copy the question before saving it
- A saved collection in PostgreSQL, exportable as UTF-8 CSV or JSONL (JSON Lines)
- Provenance for every record: model, token counts, duration, the model's original wording, and whether it was edited
- Flashcard mode: review the saved collection one card at a time, read-only
- Batch mode: upload a spreadsheet (CSV) of artists, topics and passages, work through it row by row, and export it under the batch's name
- Choose the provider and model in the app; each provider remembers its last model
- Light, Dark, and Wyse terminal themes

## Quick start

The quickest way to run Backquery Studio is with Docker. You need:

- [Docker](https://www.docker.com/)
- An API key for at least one provider: [OpenAI](https://platform.openai.com/api-keys) or [Anthropic](https://platform.claude.com)

**1. Get the code**

```bash
git clone https://github.com/UBGarza/backquery-studio.git
cd backquery-studio
```

**2. Customize the sample env settings file**

All of the app's settings live in one file, `.env`, in the project folder. Create it from the sample:

```bash
cp .env.example .env
```

If `.env` already exists, skip this command, because it would overwrite your file and your keys.

Open `.env` and paste your API key after `OPENAI_API_KEY=` or `ANTHROPIC_API_KEY=`. At least one key is required. With both, you can switch between the providers in the app.

Set `DB_NAME`, `DB_USER` (a non-admin role), and a unique, randomly generated `DB_PASSWORD`. Set `TEST_DB_NAME` to your `DB_NAME` with `_test` added; the tests use only that database. Keep the supplied `DB_HOST` and `DB_PORT` for local Docker unless you need a different address or port. For an existing installation, preserve your database name and user to keep accessing your data.

**3. Start the app**

```bash
docker compose --profile app up -d --build --wait
```

**4. Open http://localhost:8080**

The first start builds the image, which takes about 30 seconds, and creates the database, its user, and its tables automatically.

To stop the app, run `docker compose --profile app rm --stop --force app`. The database keeps running and your records are kept. If you have Node.js installed, `npm run app:up` and `npm run app:down` do the same.

To run from source instead, for example to change the code, see [Development](#development).

## Usage

**Studio mode** (the screenshot at the top of this page) is where you create records one at a time:

1. Enter an **Artist**, a **Topic**, and a **Passage**, then click **Generate**. This sends one request to the selected provider. Not sure what to enter? Click **See examples** under the title for two worked examples, one in Spanish and one in English; **Back to the form** (or the browser's Back button) returns to the form with anything you typed still there.
2. Review the question. Edit it, click **Regenerate** for a new one, or use the copy icon to copy it to the clipboard. The line under the question shows the model, the response time, and the tokens used.
3. Click **Save** to add the record to the **Saved collection**. To start the next record from scratch, click **Clear form** (next to **Generate**): it empties the inputs and removes the generated question and any messages. Saved records aren't affected.
4. Click **Export CSV** to download the collection. Each row includes the record, the model that wrote the question, its token counts and duration, the model's original wording, whether you edited it, and the batch it was saved from (if any). The last two columns, `passage_id` and `source_url`, come from the batch row a record was saved from and stay with the record, even if the batch is deleted; they're empty for records saved in Studio mode.

   **Export JSONL** downloads the same records as JSON Lines (`backquery-<date>.jsonl`), the format most ML tools load directly: one JSON object per line, with the same fields as the CSV, in the same order. Numbers stay numbers, empty values are `null`, and `edited` is `true` or `false`.

**Flashcard mode.** To review your collection instead of adding to it, choose **Flashcard mode** in Settings. The page then shows one saved record at a time, read-only: the artist, topic, query, and passage, with the model info saved with it at the bottom (provider, model, response time, tokens, and whether the query was edited, with the model's original wording if it was). Use the **←** and **→** buttons, or the arrow keys, to move between records; they wrap around at the ends. The copy icon next to the query copies it to the clipboard. Choose **Studio mode** to go back. The app remembers the mode you chose last.

<p align="center">
  <img src=".github/screenshots/flashcards.png" width="560" alt="Flashcard mode: card 1 of 5, a Spanish question about Shakira's album Las Mujeres Ya No Lloran, its passage, the batch it was saved from, and the model info.">
</p>

**Batch mode.** To work from a spreadsheet instead of typing each record, choose **Batch mode** in Settings.

1. **Save the spreadsheet as CSV.** Its first row must name the columns `artist`, `topic` and `passage`, in any order. Two more columns are optional: `passage_id`, an ID to trace each row back to your dataset (any format: a number, a code, a GUID), and `source_url`, where the passage came from (a URL or any text). The app keeps them with each row and includes them in the export, but they can't be edited in the app (and aren't shown or sent to the model). Other columns are ignored. Save the file as UTF-8 so international characters such as ñ and é keep their correct encoding. If you're using Excel to export the CSV, use **File › Save As › CSV UTF-8 (Comma delimited)**. Excel's plain "CSV (Comma delimited)" format changes letters such as ñ and á, so the app refuses those files and says how to re-save them.
2. **Create the batch.** Under **New batch**, choose the file. The app checks it and shows how many rows it found and the first few rows. Blank rows are left out. A row with an empty field is listed by its spreadsheet row number ("Row 14: topic is empty."), and the batch can't be created until you fix it in the spreadsheet and choose the file again. The batch name starts as the file name; change it if you like. Each name can be used once. A batch holds up to 2,000 rows.
3. **Work through it.** Click **Open** next to the batch. The form shows the first unfinished row with its artist, topic and passage filled in. Click **Generate**, review the question, and click **Save**. The app then moves on to the next unfinished row (untick **After saving, go to the next unfinished row** to stay on the row instead). Use **←** and **→** to move between rows, or **Next unfinished** to skip rows that are done. Changes you didn't save are dropped when you move to another row; **Reset row** puts back the row's own values.

   <p align="center">
     <img src=".github/screenshots/batch.png" width="520" alt="Batch mode: row 2 of 3 in the batch “Latin music passages”, with Juanes's artist, topic and passage filled in from the CSV, a generated Spanish question, and the Export CSV and Export JSONL buttons at the top.">
   </p>

4. **Export it.** Click **Export CSV** or **Export JSONL**, next to the batch in the list or at the top of an open batch. The file is named after the batch (for example `Lote 1.csv` or `Lote 1.jsonl`) and has every row in the spreadsheet's order, with the same columns as the collection export. Rows you haven't saved yet have their artist, topic, passage, `passage_id` and `source_url`, and an empty query (`null` in JSONL).

What you save from a batch is an ordinary record: it appears in the Saved collection and in Flashcard mode, marked with the batch's name. Saving a row again updates its record rather than adding another. If you edit a row's artist, topic or passage before saving, the record (and the export) gets your edit; the batch keeps the values from the file. **Delete** removes a batch but keeps the records saved from it. Those records lose their batch name, in the app and in the export's `batch` column, but keep their `passage_id` and `source_url`. Once deleted, the batch's name can be used again.

<img src=".github/screenshots/settings.png" width="220" align="right" alt="The settings sidebar: Mode, Theme, Provider (Anthropic selected), a confirmation that the API key was loaded from ANTHROPIC_API_KEY, the Model list, and About.">

**Settings.** The **⚙** button in the top-right corner opens the settings sidebar. There you can:

- Choose the mode: **Studio mode** (create records), **Flashcard mode** (review them), or **Batch mode** (create records from a spreadsheet).
- Choose a theme: **Light**, **Dark**, or **Wyse terminal**.
- Choose the provider: OpenAI or Anthropic. A provider without an API key is marked "(no key)".
- Choose the model from the list. Your choice is saved immediately. For a model that isn't listed, choose **Other model…**, enter its name, and click **Save model**.
- See **About** at the bottom: the app's version (with the git commit it was built from, when known), the database in use (`DB_NAME` in `.env`), what leaves your computer (only the three fields, when you click Generate), and the licenses.

Switching provider restores the model you last used with it. The first time, it uses the provider's default: `gpt-5.6-luna` for OpenAI, `claude-opus-5-5` for Anthropic.

<br clear="right">

## Configuration

All settings live in `.env` in the project folder, which git ignores. Create it with `cp .env.example .env`; [`.env.example`](.env.example) explains every setting. The API server, the web dev server, the tests, and Docker (`docker-compose.yml`) all read this one file, so you never edit any other file to change a setting. Database credentials have no defaults. Missing or blank required fields stop startup.

| Variable | Default | Description |
|---|---|---|
| `OPENAI_API_KEY` | none | OpenAI API key. Required to use OpenAI. |
| `ANTHROPIC_API_KEY` | none | Anthropic API key. Required to use Anthropic. |
| `DB_NAME` | Required | The database for your records. Tests use a separate one, `DB_NAME` with `_test` added. |
| `DB_USER` | Required | The user the app logs in to the database as. |
| `DB_PASSWORD` | Required | That user's password. Any characters work; wrap it in single quotes if it contains `$` or `#`. |
| `DB_HOST` | Required for local Node | PostgreSQL hostname or IP address. |
| `DB_PORT` | Required | The port PostgreSQL is reachable on from this machine. |
| `TEST_DB_NAME` | Required for `npm test` | Your `DB_NAME` with `_test` added, for example `my_records_test`. Tests refuse any other name, so they can never touch your records. |
| `PORT` | `3001` | `npm run dev`: the API server's port. |
| `APP_PORT` | `8080` | `npm run app:up`: the port you open in your browser. |
| `HOST` | `127.0.0.1` | Interface the API listens on. `127.0.0.1` means this machine only. |
| `ALLOWED_HOSTS` | none | Extra host names the API accepts, comma-separated. |
| `LOG_DIR` | `logs/` | `npm run dev`: where `server.log` is written. |
| `LOG_LEVEL` | `info` | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, or `silent`. |

`DB_NAME` and `DB_USER` use lower-case letters, digits, and `_`, so they mean the same thing everywhere PostgreSQL sees them. Use up to 58 characters and start with a letter or underscore. Standalone Node processes can use a complete PostgreSQL `DATABASE_URL` instead of the five fields. Compose uses the individual settings and connects internally to its database service.

Before running tests, explicitly set `TEST_DB_NAME` to your database name followed by `_test`, or supply `TEST_DATABASE_URL` with that same database name. The test suite migrates and truncates tables. Reserve this database exclusively for tests.

API keys are read only from `.env`. They are never stored in the database, sent to the browser, written to the log, or copied into the Docker image.

The server logs each model request, without the API key or the passage text, to `logs/server.log`. In Docker, the log is inside the container at `/app/logs/server.log`; `docker compose --profile app logs app` shows the console output.

## Development

### Requirements

- [Node.js](https://nodejs.org/) 22 or newer
- [Docker](https://www.docker.com/), for PostgreSQL
- An API key for OpenAI or Anthropic

### Run from source

```bash
npm install
cp .env.example .env     # first time only; then fill in the database settings and API keys
npm run db:up            # start PostgreSQL in Docker, and create the database and user from .env
npm run db:migrate       # create the tables
npm run dev              # start the API and the web app
```

Skip the `cp` step if `.env` already exists; copying again replaces the file and your keys.

Open the web URL the terminal prints, usually http://localhost:5173.

While `npm run dev` is running, the API server restarts when you change its code, the shared package, or `.env`. A new API key is therefore picked up when you save the file. If `.env` didn't exist when you started `npm run dev`, restart it once.

The Docker app and `npm run dev` use the same database, so you can switch between them.

### Commands

| Command | Description |
|---|---|
| `npm run dev` | Run the API server (`PORT`, default 3001) and the web app (port 5173, or the next free port) |
| `npm test` | Run all tests against the separate test database (`DB_NAME` with `_test` added) |
| `npm run test:watch` | Re-run tests on every change |
| `npm run test:coverage` | Run tests with a coverage report in `coverage/` |
| `npm run typecheck` | Type-check every package |
| `npm run db:up` | Start PostgreSQL, and create or update the database and user to match `.env` |
| `npm run db:migrate` | Apply database migrations |
| `npm run db:studio` | Browse the database in Drizzle Studio |
| `npm run app:up` | Build and run the app in Docker on http://localhost:8080 |
| `npm run app:down` | Stop the Docker app (the database keeps running) |
| `npm run screenshots` | Retake the screenshots in this README (see below) |

### Project structure

```
packages/shared/   Zod schemas and derived types, shared by the server and the web app
apps/server/       Express API, Drizzle ORM (PostgreSQL), OpenAI and Anthropic clients, pino logging
apps/web/          Vite + React UI
docker/            PostgreSQL start script (creates the database and user from .env)
```

### Screenshots

The images in this README live in `.github/screenshots/`. After a change to the UI, run `npm run screenshots` to retake all four. The script builds the web app, starts the server on port 3013 (or `SCREENSHOT_PORT`), fills the **test** database with sample records and a sample batch, and captures each mode in Chrome (or Edge, if Chrome isn't installed), in the **Dark** theme (set `SCREENSHOT_THEME=light` or `wyse` for another). It never touches your own records, and it calls no model: the server gets placeholder API keys and the browser answers **Generate** itself with a fixed question, so it costs nothing. It needs the database running (`npm run db:up`) and `TEST_DB_NAME` set, like `npm test`. Like the tests, it empties the test database first.

### Continuous integration

Every push to `main` and every pull request runs `.github/workflows/ci.yml` on GitHub's servers: install, type-check, build, and all tests, against a throwaway PostgreSQL 16 that's deleted afterwards. It needs no secrets or API keys: the tests never call OpenAI or Anthropic, and the runner generates temporary credentials. Results appear in the repository's **Actions** tab and as a check on each pull request.

### The prompt: written for music

Every question comes from one prompt, in `apps/server/src/llm/prompt.ts` (`SYSTEM_PROMPT`). It's the same for OpenAI and Anthropic, and it's designed for passages about music: an **artist** (a musician or band), a **topic** (an album, song, tour, or part of their career), and a **passage** about them. The model is told to:

- write one natural question that someone interested in that artist and topic might ask, answerable from the passage alone;
- ask about exactly one fact, the most important or distinctive one, never two questions joined together;
- write in the passage's language, even when the artist or topic is in another language;
- never mention "the passage" or "the text", and output only the question on one line.

The user message is always `Artist: …`, `Topic: …`, `Passage: …`. Before it's sent, any trailing parenthetical is removed from the artist: `J Balvin (cantante)` is sent as `J Balvin`, so the model doesn't copy Wikipedia-style labels into the question. Only brackets at the end are removed (`(hed) p.e.` is sent as it is), and only in what the model sees: the saved record and the exports keep the artist exactly as entered. `cleanQuery` then strips labels and quotes from the reply and keeps the first line.

The music focus goes beyond the prompt: the **Artist** and **Topic** fields are built into the form, the database (`qa_items`, `batch_rows`), the CSV import and export columns, and the examples page. Other domains can work if they fit the same shape: a novelist and a book, say. For anything that doesn't, such as product manuals or legal text, the questions will be framed around an "artist" that isn't there.

If you change the prompt, keep in mind:

- **Records don't store which prompt produced them.** The export records the model, tokens, and the original wording, but not the prompt. Questions generated before and after a change look the same in the dataset, so finish a dataset with one prompt, or note when you changed it.
- **The output rules matter.** The app expects one question on one line; `cleanQuery` takes the first line only.
- **Tests check the prompt's rules** (`prompt.test.ts`); update them with it.

### Contributing

1. Create a feature branch from `main`.
2. Write tests alongside your change.
3. Before opening a pull request, make sure `npm test` and `npm run typecheck` pass.

To report a security problem, see [SECURITY.md](SECURITY.md); please don't open a public issue for it.

## Database

PostgreSQL runs in Docker. The database, its user, and its password come from `DB_NAME`, `DB_USER`, and `DB_PASSWORD` in `.env`. Use a unique random password. If upgrading from the previous defaults, rotate the password and run `npm run db:up` before starting the app.

### Changing the database name, user, or password

1. Change `DB_NAME`, `DB_USER`, or `DB_PASSWORD` in `.env`, and save it. If you change `DB_NAME`, change `TEST_DB_NAME` to match (the new name with `_test` added); otherwise `npm test` stops with a message saying so.
2. Run `npm run db:up`.
3. Run `npm run db:migrate`, which creates the tables if the database is new. (The Docker app does this itself when it starts.)

That's all, whether it's your first setup or you've used the app for months. Each time PostgreSQL starts, it creates the user and the databases if they're missing, and sets the user's password to the one in `.env`. Docker Compose restarts PostgreSQL by itself whenever these values change, which is why `npm run db:up` is enough.

What happens to your records:

- **New `DB_NAME`:** you get a new, empty database (and test database). The old one is kept: set `DB_NAME` back to see it again. Settings such as the chosen model are stored per database, so they start at their defaults.
- **New `DB_USER`:** the user is created and becomes the owner of the database named by `DB_NAME`, including its records.
- **New `DB_PASSWORD`:** the password is updated in place.

Nothing is ever deleted by these steps. To list your databases, run `docker compose exec db psql -U postgres -l`. To delete everything and start over, run `docker compose down -v`; this deletes **every saved record**.

If a name isn't allowed (they use lower-case letters, digits, and `_`), `npm run db:up` stops with a message saying which setting to fix.

Before deploying anywhere else, use a strong password and supply it through your platform's secret management, never in a committed file.

## License

Backquery Studio is released under the [MIT License](LICENSE). Its fonts, Archivo and Source Serif 4, are under the SIL Open Font License 1.1; copies of all three licenses are served with the app from `apps/web/public/licenses/` (Settings › About links to them).

### Version

The version lives in one place: `"version"` in the root `package.json` (now `1.0.0`). Change it there for a release; Settings › About shows it after the next build (`npm run app:up`, or restart `npm run dev`).
