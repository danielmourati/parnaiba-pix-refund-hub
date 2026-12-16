import { describe, expect, it } from "vitest";
import { isTrustedRequestOrigin, SELF_HOSTED_ORIGIN } from "@/lib/request-origin";

describe("Trusted request origins", () => {
  const internal = "http://127.0.0.1:3000/_serverFn/access";

  it("accepts the public self-hosted address behind an internal proxy", () => {
    expect(isTrustedRequestOrigin("http://2.25.246.246", internal, SELF_HOSTED_ORIGIN)).toBe(true);
  });

  it("preserves same-origin requests in the preview and published app", () => {
    expect(isTrustedRequestOrigin("https://seduc-sedesc.lovable.app", "https://seduc-sedesc.lovable.app/_serverFn/access", SELF_HOSTED_ORIGIN)).toBe(true);
  });

  it("supports an explicitly configured replacement domain", () => {
    expect(isTrustedRequestOrigin("https://reembolso.example.org", internal, "https://reembolso.example.org")).toBe(true);
    expect(isTrustedRequestOrigin(SELF_HOSTED_ORIGIN, internal, "https://reembolso.example.org")).toBe(false);
  });

  it.each(["https://attacker.example", "http://2.25.246.246.attacker.example", "http://2.25.246.246:9999", "http://2.25.246.246/path", "http://user@2.25.246.246", "null", ""]) (
    "rejects untrusted or malformed origin %s", (origin) => {
      expect(isTrustedRequestOrigin(origin, internal, SELF_HOSTED_ORIGIN)).toBe(false);
    },
  );
});