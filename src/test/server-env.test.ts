import { describe, expect, it } from "vitest";
import { fillPublicBackendEnv } from "@/lib/server-env";

describe("Public backend settings at runtime", () => {
  const built = {
    VITE_SUPABASE_URL: "https://backend.example",
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
    VITE_SUPABASE_SERVICE_ROLE_KEY: "never",
  };

  it("uses the compiled values when the server environment lacks them", () => {
    const env: Record<string, string | undefined> = { SUPABASE_URL: " " };
    expect(fillPublicBackendEnv(env, built)).toEqual(["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"]);
    expect(env["SUPABASE_URL"]).toBe("https://backend.example");
    expect(env["SUPABASE_PUBLISHABLE_KEY"]).toBe("sb_publishable_x");
  });

  it("keeps values set on the server and never fills the secret key", () => {
    const env: Record<string, string | undefined> = { SUPABASE_URL: "https://runtime.example" };
    fillPublicBackendEnv(env, built);
    expect(env["SUPABASE_URL"]).toBe("https://runtime.example");
    expect(env["SUPABASE_SERVICE_ROLE_KEY"]).toBeUndefined();
  });
});
