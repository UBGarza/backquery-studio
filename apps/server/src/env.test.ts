import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { resolveTestDatabase } from "../test/test-target";
import { databaseNameOf, DEFAULT_LOG_DIR, ENV_FILE, loadEnv, REPO_ROOT } from "./env";

const url = "postgres://u:p@localhost:5433/db";

describe("loadEnv", () => {
  it("reads DATABASE_URL and defaults PORT to 3001, with no API key", () => {
    const env = loadEnv({ DATABASE_URL: url });
    expect(env).toMatchObject({ DATABASE_URL: url, PORT: 3001 });
    expect(env.OPENAI_API_KEY).toBeUndefined();
  });

  it("reads OPENAI_API_KEY when set", () => {
    expect(loadEnv({ DATABASE_URL: url, OPENAI_API_KEY: "sk-test" }).OPENAI_API_KEY).toBe("sk-test");
  });

  it("reads ANTHROPIC_API_KEY when set, and treats an empty one as unset", () => {
    expect(loadEnv({ DATABASE_URL: url, ANTHROPIC_API_KEY: "sk-ant-test" }).ANTHROPIC_API_KEY).toBe("sk-ant-test");
    expect(loadEnv({ DATABASE_URL: url, ANTHROPIC_API_KEY: " " }).ANTHROPIC_API_KEY).toBeUndefined();
  });

  it("treats an empty OPENAI_API_KEY as unset", () => {
    expect(loadEnv({ DATABASE_URL: url, OPENAI_API_KEY: "  " }).OPENAI_API_KEY).toBeUndefined();
  });

  it("converts PORT from a string to a number", () => {
    expect(loadEnv({ DATABASE_URL: url, PORT: "4000" }).PORT).toBe(4000);
  });


  it("defaults LOG_LEVEL to info and LOG_DIR to the repo's logs folder", () => {
    const env = loadEnv({ DATABASE_URL: url });
    expect(env.LOG_LEVEL).toBe("info");
    expect(env.LOG_DIR).toBe(DEFAULT_LOG_DIR);
    expect(DEFAULT_LOG_DIR).toBe(join(REPO_ROOT, "logs"));
  });

  it("rejects an unknown LOG_LEVEL", () => {
    expect(() => loadEnv({ DATABASE_URL: url, LOG_LEVEL: "loud" })).toThrow(/LOG_LEVEL/);
  });

  it("resolves a relative LOG_DIR against the repo root and keeps an absolute one", () => {
    expect(loadEnv({ DATABASE_URL: url, LOG_DIR: "var/logs" }).LOG_DIR).toBe(join(REPO_ROOT, "var", "logs"));
    const absolute = join(REPO_ROOT, "elsewhere");
    expect(isAbsolute(absolute)).toBe(true);
    expect(loadEnv({ DATABASE_URL: url, LOG_DIR: absolute }).LOG_DIR).toBe(absolute);
  });

  it("listens on this machine only by default", () => {
    expect(loadEnv({ DATABASE_URL: url }).HOST).toBe("127.0.0.1");
  });

  it("lets HOST opt in to other interfaces, e.g. 0.0.0.0 inside a container", () => {
    expect(loadEnv({ DATABASE_URL: url, HOST: "0.0.0.0" }).HOST).toBe("0.0.0.0");
  });

  it("has no extra allowed hosts by default", () => {
    expect(loadEnv({ DATABASE_URL: url }).ALLOWED_HOSTS).toEqual([]);
  });

  it("reads ALLOWED_HOSTS as a comma-separated, case-insensitive list", () => {
    const env = loadEnv({ DATABASE_URL: url, ALLOWED_HOSTS: " MyBox.local , 192.168.1.20,," });
    expect(env.ALLOWED_HOSTS).toEqual(["mybox.local", "192.168.1.20"]);
  });

  it("serves no web page by default (in development, Vite does)", () => {
    expect(loadEnv({ DATABASE_URL: url }).STATIC_DIR).toBeUndefined();
  });

  it("resolves STATIC_DIR against the repo root", () => {
    expect(loadEnv({ DATABASE_URL: url, STATIC_DIR: "apps/web/dist" }).STATIC_DIR).toBe(join(REPO_ROOT, "apps/web/dist"));
  });

  it("does not migrate on start unless MIGRATE_ON_START is true", () => {
    expect(loadEnv({ DATABASE_URL: url }).MIGRATE_ON_START).toBe(false);
    expect(loadEnv({ DATABASE_URL: url, MIGRATE_ON_START: "true" }).MIGRATE_ON_START).toBe(true);
    expect(loadEnv({ DATABASE_URL: url, MIGRATE_ON_START: "false" }).MIGRATE_ON_START).toBe(false);
  });

  it("rejects a MIGRATE_ON_START that isn't a yes/no value", () => {
    expect(() => loadEnv({ DATABASE_URL: url, MIGRATE_ON_START: "sometimes" })).toThrow(/MIGRATE_ON_START/);
  });
});

describe("database settings", () => {
  const fields = { DB_NAME: "records", DB_USER: "writer", DB_PASSWORD: "p@ss:/#", DB_HOST: "db", DB_PORT: "5432" };

  it.each(Object.keys(fields))("requires %s without a URL", (key) => {
    for (const value of [undefined, "", "  "]) {
      expect(() => loadEnv({ ...fields, [key]: value })).toThrow(key);
    }
  });

  it("encodes credentials and rejects admin access", () => {
    expect(loadEnv(fields).DATABASE_URL).toBe("postgres://writer:p%40ss%3A%2F%23@db:5432/records");
    expect(() => loadEnv({ ...fields, DB_USER: "postgres" })).toThrow("DB_USER");
  });

  it("rejects incomplete or ambiguous application URLs", () => {
    for (const value of ["oops", "postgres://db/", url + "?database=other"]) {
      expect(() => loadEnv({ DATABASE_URL: value })).toThrow("DATABASE_URL");
    }
  });

  it("requires explicit test opt-in and rejects unsafe targets", () => {
    const env = loadEnv(fields);
    expect(() => resolveTestDatabase(env)).toThrow("TEST_DB_NAME");
    expect(() => resolveTestDatabase({ ...env, TEST_DB_NAME: "records" })).toThrow();
    for (const target of [env.DATABASE_URL, "postgres://alias/records", "postgres://db/other_test",
      "postgres://db/records_test?database=records", "postgres://db/records_test?dbname=records"]) {
      expect(() => resolveTestDatabase({ ...env, TEST_DATABASE_URL: target })).toThrow();
    }
    expect(resolveTestDatabase({ ...env, TEST_DB_NAME: "records_test" })).toBe(env.DATABASE_URL + "_test");
    const external = "postgres://other:5432/records_test";
    expect(resolveTestDatabase({ ...env, TEST_DATABASE_URL: external })).toBe(external);
  });

  it.each(["BackqueryDB", "backquery-db", "1data", "has space", "a".repeat(59)])(
    "rejects DB_NAME %j with a message that says what's allowed",
    (name) => {
      expect(() => loadEnv({ DB_NAME: name })).toThrow(/DB_NAME: .*lower-case letters, digits and _/);
    },
  );

  it("rejects a DB_USER that isn't a plain lower-case name", () => {
    expect(() => loadEnv({ DB_USER: "User1" })).toThrow(/DB_USER: .*lower-case letters, digits and _/);
    expect(loadEnv({ ...fields, DB_USER: "user1_backquery" }).DATABASE_URL).toContain("//user1_backquery:");
  });

  it("rejects a DB_PORT that isn't a port number", () => {
    expect(() => loadEnv({ DB_PORT: "five" })).toThrow(/DB_PORT/);
  });

  it("names the settings file in its error message", () => {
    expect(() => loadEnv({ DB_PORT: "five" })).toThrow(/check \.env in the project folder/);
    expect(ENV_FILE).toBe(join(REPO_ROOT, ".env"));
  });
});

describe("databaseNameOf", () => {
  it("reads the database name from a connection URL", () => {
    expect(databaseNameOf(url)).toBe("db");
  });

  it("ignores options after the name and decodes escaped characters", () => {
    expect(databaseNameOf("postgres://u:p@db:5432/my%20db?sslmode=require")).toBe("my db");
  });

  it("says unknown rather than failing on a URL it can't read", () => {
    expect(databaseNameOf("not a url")).toBe("unknown");
    expect(databaseNameOf("postgres://u:p@db:5432/")).toBe("unknown");
  });

});

it("requires Compose database inputs without fallbacks", () => {
  const compose = readFileSync(join(REPO_ROOT, "docker-compose.yml"), "utf8");
  for (const key of ["DB_USER", "DB_PASSWORD", "DB_NAME", "DB_PORT"]) {
    expect(compose).toContain("$" + "{" + key + ":?");
    expect(compose).not.toContain("$" + "{" + key + ":-");
  }
});
