/**
 * Security & CRUD unit tests for `T-33` Admin Kitchen Studio (`/api/admin/media`,
 * `/api/admin/kitchens/[id]/menu`, and `/api/admin/kitchens/[id]/menu/[itemId]`).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicUserDTO } from "@/lib/supabase/types";

const SAMPLE_KITCHEN_ID = "00000000-0000-4000-8000-000000000001";

const adminUser: PublicUserDTO = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  display_name: "Founder Admin",
  area_slug: "dhanmondi",
  role: "admin",
};

const nonAdminUser: PublicUserDTO = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  display_name: "Regular Eater",
  area_slug: "mirpur-10",
  role: "user",
};

const getSessionUserMock = vi.fn<() => Promise<PublicUserDTO | null>>();

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  unstable_cache: <T extends (...args: unknown[]) => unknown>(fn: T): T => fn,
}));
vi.mock("@/modules/auth/session", () => ({
  getSessionUser: () => getSessionUserMock(),
  getOfflineAuthUserStore: () => ({
    usersById: new Map(),
    userIdByPhone: new Map(),
  }),
}));

import {
  DELETE as deleteMenuItemRoute,
  PATCH as patchMenuItemRoute,
} from "@/app/api/admin/kitchens/[id]/menu/[itemId]/route";
import {
  GET as getMenuRoute,
  POST as postMenuRoute,
} from "@/app/api/admin/kitchens/[id]/menu/route";
import { POST as postMediaRoute } from "@/app/api/admin/media/route";
import { getOfflineAdminStore, resetOfflineAdminStore } from "@/modules/admin/service";
import { resetOfflineStudioMenu } from "@/modules/admin/studio-service";

// Minimal valid 1x1 PNG binary
const VALID_1X1_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

describe("Admin Kitchen Studio API RBAC, Magic-Byte Guard & Menu CRUD", () => {
  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.VERCEL;
    resetOfflineAdminStore();
    resetOfflineStudioMenu();
  });

  it("enforces 401 for guests and 403 for non-admin accounts on media and menu endpoints", async () => {
    getSessionUserMock.mockResolvedValueOnce(null);
    const guestRes = await getMenuRoute(
      new Request(`http://localhost:3000/api/admin/kitchens/${SAMPLE_KITCHEN_ID}/menu`),
      { params: Promise.resolve({ id: SAMPLE_KITCHEN_ID }) }
    );
    expect(guestRes.status).toBe(401);

    getSessionUserMock.mockResolvedValueOnce(nonAdminUser);
    const nonAdminRes = await getMenuRoute(
      new Request(`http://localhost:3000/api/admin/kitchens/${SAMPLE_KITCHEN_ID}/menu`),
      { params: Promise.resolve({ id: SAMPLE_KITCHEN_ID }) }
    );
    expect(nonAdminRes.status).toBe(403);

    getSessionUserMock.mockResolvedValueOnce(nonAdminUser);
    const fd = new FormData();
    fd.append("kitchenId", SAMPLE_KITCHEN_ID);
    fd.append("file", new Blob([VALID_1X1_PNG], { type: "image/png" }), "dish.png");
    const nonAdminMedia = await postMediaRoute(
      new Request("http://localhost:3000/api/admin/media", { method: "POST", body: fd })
    );
    expect(nonAdminMedia.status).toBe(403);
  });

  it("rejects spoofed non-image magic bytes with 400 and accepts valid PNG media upload", async () => {
    getSessionUserMock.mockResolvedValue(adminUser);

    const bogusForm = new FormData();
    bogusForm.append("kitchenId", SAMPLE_KITCHEN_ID);
    bogusForm.append(
      "file",
      new Blob([new TextEncoder().encode("not-an-image-executable")], {
        type: "image/png",
      }),
      "fake.png"
    );
    const bogusRes = await postMediaRoute(
      new Request("http://localhost:3000/api/admin/media", {
        method: "POST",
        body: bogusForm,
      })
    );
    expect(bogusRes.status).toBe(400);

    const okForm = new FormData();
    okForm.append("kitchenId", SAMPLE_KITCHEN_ID);
    okForm.append(
      "file",
      new Blob([VALID_1X1_PNG], { type: "image/png" }),
      "real.png"
    );
    const okRes = await postMediaRoute(
      new Request("http://localhost:3000/api/admin/media", {
        method: "POST",
        body: okForm,
      })
    );
    expect(okRes.status).toBe(201);
    const okJson = (await okRes.json()) as { ok: boolean; data: { url: string } };
    expect(okJson.ok).toBe(true);
    expect(okJson.data.url).toContain("/storage/v1/object/public/public-media/kitchens/");
  });

  it("validates menu items with Zod and completes create -> list -> patch -> delete with audit logs", async () => {
    getSessionUserMock.mockResolvedValue(adminUser);

    // Reject external non-public-media image URL
    const badUrlRes = await postMenuRoute(
      new Request(`http://localhost:3000/api/admin/kitchens/${SAMPLE_KITCHEN_ID}/menu`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Rui Fish Bowl",
          category: "daily",
          priceBdt: 180,
          imageUrl: "https://evil.example.com/tracker.png",
        }),
      }),
      { params: Promise.resolve({ id: SAMPLE_KITCHEN_ID }) }
    );
    expect(badUrlRes.status).toBe(400);

    // Valid dish creation
    const createRes = await postMenuRoute(
      new Request(`http://localhost:3000/api/admin/kitchens/${SAMPLE_KITCHEN_ID}/menu`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Homemade Rui Fish Bowl",
          category: "daily",
          priceBdt: 185,
          caloriesEst: 460,
          proteinGEst: 32,
          imageUrl: "/images/food/rui-fish-curry.webp",
        }),
      }),
      { params: Promise.resolve({ id: SAMPLE_KITCHEN_ID }) }
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      data: { item: { id: string; price_bdt: number } };
    };
    const itemId = createdJson.data.item.id;
    expect(createdJson.data.item.price_bdt).toBe(185);

    // Patch price & availability
    const patchRes = await patchMenuItemRoute(
      new Request(
        `http://localhost:3000/api/admin/kitchens/${SAMPLE_KITCHEN_ID}/menu/${itemId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ priceBdt: 175, isAvailable: false }),
        }
      ),
      { params: Promise.resolve({ id: SAMPLE_KITCHEN_ID, itemId }) }
    );
    expect(patchRes.status).toBe(200);

    // Delete dish
    const delRes = await deleteMenuItemRoute(
      new Request(
        `http://localhost:3000/api/admin/kitchens/${SAMPLE_KITCHEN_ID}/menu/${itemId}`,
        { method: "DELETE" }
      ),
      { params: Promise.resolve({ id: SAMPLE_KITCHEN_ID, itemId }) }
    );
    expect(delRes.status).toBe(200);

    const store = getOfflineAdminStore();
    expect(store.auditLogs.some((l) => l.action === "menu_item_created")).toBe(true);
    expect(store.auditLogs.some((l) => l.action === "menu_item_updated")).toBe(true);
    expect(store.auditLogs.some((l) => l.action === "menu_item_deleted")).toBe(true);
  });
});
