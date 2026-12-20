import { describe, expect, it } from "vitest";
import { hostnameOf } from "./host-check";

describe("hostnameOf", () => {
  it("drops the port", () => {
    expect(hostnameOf("localhost:3001")).toBe("localhost");
    expect(hostnameOf("127.0.0.1:3001")).toBe("127.0.0.1");
  });

  it("keeps an IPv6 address in brackets whole", () => {
    expect(hostnameOf("[::1]:3001")).toBe("[::1]");
    expect(hostnameOf("[::1]")).toBe("[::1]");
  });

  it("lowercases, since host names are case-insensitive", () => {
    expect(hostnameOf("LocalHost:3001")).toBe("localhost");
  });

  it("returns null for a missing or empty header", () => {
    expect(hostnameOf(undefined)).toBeNull();
    expect(hostnameOf("")).toBeNull();
  });
});
