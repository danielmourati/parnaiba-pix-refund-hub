import { describe, expect, it } from "vitest";
import { describeAccessError } from "@/lib/access-error";
import { isTrustedRequestOrigin } from "@/lib/request-origin";

describe("Staff access check failure causes", () => {
  const page = "http://2.25.246.246:8080";

  it("names the address to configure when the origin is blocked", () => {
    const info = describeAccessError(
      new Error("ORIGEM_BLOQUEADA origem=http://2.25.246.246:8080"),
      page,
    );
    expect(info.kind).toBe("origin");
    expect(info.explanation).toContain("APP_PUBLIC_ORIGIN=http://2.25.246.246:8080");
  });

  it("recognises missing server settings, rejected sessions and network failures", () => {
    const config = describeAccessError(
      new Error(
        "Missing Supabase environment variable(s): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Connect",
      ),
      page,
    );
    expect(config.kind).toBe("server-config");
    expect(config.explanation).toContain("SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY");
    expect(describeAccessError(new Error("Unauthorized: Invalid token"), page).kind).toBe(
      "session",
    );
    expect(describeAccessError(new TypeError("Failed to fetch"), page).kind).toBe("network");
    expect(describeAccessError(new Error("<html>502 Bad Gateway</html>"), page).kind).toBe(
      "unknown",
    );
  });

  it("extracts messages from plain serialized error objects", () => {
    const info = describeAccessError(
      { message: "Missing Supabase environment variable(s): SUPABASE_SERVICE_ROLE_KEY" },
      page,
    );
    expect(info.kind).toBe("server-config");
    expect(info.explanation).toContain("SUPABASE_SERVICE_ROLE_KEY");
  });
});

describe("Configured public origins", () => {
  const internal = "http://127.0.0.1:3000/_serverFn/access";

  it("tolerates a trailing slash and spaces", () => {
    expect(isTrustedRequestOrigin("http://2.25.246.246", internal, " http://2.25.246.246/ ")).toBe(
      true,
    );
  });

  it("accepts each origin of a comma-separated list and nothing else", () => {
    const list = "http://2.25.246.246, https://reembolso.example.org";
    expect(isTrustedRequestOrigin("http://2.25.246.246", internal, list)).toBe(true);
    expect(isTrustedRequestOrigin("https://reembolso.example.org", internal, list)).toBe(true);
    expect(isTrustedRequestOrigin("https://attacker.example", internal, list)).toBe(false);
    expect(
      isTrustedRequestOrigin("http://2.25.246.246", internal, "http://2.25.246.246/admin"),
    ).toBe(false);
  });
});
