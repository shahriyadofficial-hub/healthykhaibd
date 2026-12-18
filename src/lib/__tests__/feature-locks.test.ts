import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { GET as walletGet } from "@/app/api/wallet/route";
import { POST as redeemPost } from "@/app/api/wallet/redeem/route";
import { POST as dietGeneratePost } from "@/app/api/diet/generate/route";
import { POST as dietUploadPost } from "@/app/api/diet/upload/route";

describe("launch locks (wallet rewards and diet plan)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.HK_PHASE2_STAGING_FLAGS;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("returns 423 FEATURE_LOCKED_UPCOMING for wallet routes", async () => {
    const get = await walletGet(new Request("http://localhost/api/wallet"));
    expect(get.status).toBe(423);
    const post = await redeemPost(
      new Request("http://localhost/api/wallet/redeem", { method: "POST", body: "{}" })
    );
    expect(post.status).toBe(423);
    expect((await post.json()).error).toBe("FEATURE_LOCKED_UPCOMING");
  });

  it("returns 423 FEATURE_LOCKED_UPCOMING for diet routes", async () => {
    const gen = await dietGeneratePost(
      new Request("http://localhost/api/diet/generate", { method: "POST", body: "{}" })
    );
    expect(gen.status).toBe(423);
    const up = await dietUploadPost(
      new Request("http://localhost/api/diet/upload", { method: "POST", body: "{}" })
    );
    expect(up.status).toBe(423);
  });
});
