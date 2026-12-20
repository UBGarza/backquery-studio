import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { REPO_ROOT } from "./env";
import { oldSettingsFileWarning, startupWarnings } from "./startup";

const keys = { OPENAI_API_KEY: "set", ANTHROPIC_API_KEY: undefined };

describe("startupWarnings", () => {
  it("has nothing to say for a local server with a key", () => {
    expect(startupWarnings({ HOST: "127.0.0.1", ...keys })).toEqual([]);
  });

  it("one provider's key is enough", () => {
    expect(startupWarnings({ HOST: "127.0.0.1", OPENAI_API_KEY: undefined, ANTHROPIC_API_KEY: "set" })).toEqual([]);
  });

  it("warns when listening beyond this machine", () => {
    expect(startupWarnings({ HOST: "0.0.0.0", ...keys })).toEqual([expect.stringContaining("listening on 0.0.0.0")]);
  });

  it("warns when there is no key for any provider", () => {
    expect(startupWarnings({ HOST: "localhost", OPENAI_API_KEY: undefined, ANTHROPIC_API_KEY: undefined })).toEqual([
      expect.stringContaining("No API key"),
    ]);
  });
});

describe("oldSettingsFileWarning", () => {
  it("says nothing when there is no apps/server/.env", () => {
    expect(oldSettingsFileWarning(() => false)).toBeUndefined();
  });

  it("explains that apps/server/.env is no longer read, and what to do", () => {
    const seen: string[] = [];
    const warning = oldSettingsFileWarning((path) => {
      seen.push(path);
      return true;
    });
    expect(seen).toEqual([join(REPO_ROOT, "apps", "server", ".env")]);
    expect(warning).toMatch(/apps\/server\/\.env is no longer read/);
    expect(warning).toMatch(/\.env in the project folder/);
  });
});
