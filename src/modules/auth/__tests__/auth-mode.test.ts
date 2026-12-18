import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getAuthMode } from "@/modules/auth/service";

describe("getAuthMode", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.AUTH_MODE;
    delete process.env.VERCEL_ENV;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("defaults to whatsapp_inbound so sessions prove phone ownership", () => {
    expect(getAuthMode()).toBe("whatsapp_inbound");
  });

  it("allows instant_soft_verify only outside Vercel production", () => {
    process.env.AUTH_MODE = "instant_soft_verify";
    expect(getAuthMode()).toBe("instant_soft_verify");
    process.env.VERCEL_ENV = "production";
    expect(getAuthMode()).toBe("whatsapp_inbound");
  });
});
