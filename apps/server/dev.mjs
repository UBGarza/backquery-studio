// Development server: runs src/index.ts (TypeScript, through tsx) and restarts it when the server code,
// the shared package, or the settings file (.env in the repo root) changes, so an edited setting is picked up.
//
// Why not `tsx watch`? Its watcher ignores dotfiles such as .env, even with --include. Node's own watch
// mode (--watch-path) doesn't, but it fails to start if a watched file is missing (a fresh clone has no
// .env yet), so .env is watched only when it exists. Create it later? Restart once by hand.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const watched = [join(here, "src"), join(repo, "packages", "shared", "src")];
if (existsSync(join(repo, ".env"))) watched.push(join(repo, ".env"));

const args = [...watched.map((path) => `--watch-path=${path}`), "--watch-preserve-output", "--import", "tsx", "src/index.ts"];
const child = spawn(process.execPath, args, { cwd: here, stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 0));
