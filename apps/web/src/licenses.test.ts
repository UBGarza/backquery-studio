// @vitest-environment node
// (Reads files from disk; jsdom would give import.meta.url an http: address.)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (pathFromRepo: string) => readFileSync(new URL(`../../../${pathFromRepo}`, import.meta.url), "utf8");

// Settings › About links to these copies, served with the app (and inside the Docker image). They must stay
// identical to their sources: after a font update or a license change, copy the files again.
describe("license texts served with the app", () => {
  it.each([
    ["apps/web/public/licenses/backquery-studio-MIT.txt", "LICENSE"],
    ["apps/web/public/licenses/archivo-OFL.txt", "node_modules/@fontsource-variable/archivo/LICENSE"],
    ["apps/web/public/licenses/source-serif-4-OFL.txt", "node_modules/@fontsource-variable/source-serif-4/LICENSE"],
  ])("%s is a copy of %s", (copy, source) => {
    expect(read(copy)).toBe(read(source));
  });
});
