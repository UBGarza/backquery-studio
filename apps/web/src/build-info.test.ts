// @vitest-environment node
// (Reads package.json from disk; jsdom would give import.meta.url an http: address.)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { APP_COMMIT, APP_VERSION, versionLabel } from "./build-info";

const rootPackage = z
  .object({ version: z.string() })
  .parse(JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")));

describe("build info", () => {
  it("is the version in the root package.json", () => {
    expect(APP_VERSION).toBe(rootPackage.version);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("knows the commit when built from a git checkout", () => {
    expect(APP_COMMIT).toMatch(/^([0-9a-f]{7,}|)$/);
  });

  it("labels the version, with the commit when there is one", () => {
    expect(versionLabel("1.0.0", "7fde3d9")).toBe("Version 1.0.0 (7fde3d9)");
    expect(versionLabel("1.0.0", "")).toBe("Version 1.0.0");
  });
});
