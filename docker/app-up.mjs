// `npm run app:up`: build and start the Docker app, passing in the git commit so Settings › About can show it
// (the Docker build has no .git folder of its own). Same as:
//   docker compose --profile app up -d --build --wait
import { execFileSync, spawnSync } from "node:child_process";

let commit = "";
try {
  commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { stdio: ["ignore", "pipe", "ignore"] })
    .toString()
    .trim();
} catch {
  // Not a git checkout: the app shows the version without a commit.
}

const result = spawnSync("docker", ["compose", "--profile", "app", "up", "-d", "--build", "--wait"], {
  stdio: "inherit",
  env: { ...process.env, APP_COMMIT: commit },
});
process.exit(result.status ?? 1);
