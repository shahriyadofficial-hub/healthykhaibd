import "server-only";
/**
 * Server-only Admin Kitchen Studio service (`T-33`) for `public-media` photo uploads
 * (magic-byte + EXIF strip) and kitchen menu item CRUD with immutable `admin_audit_logs`
 * and instant ISR cache revalidation.
 */
import { randomUUID } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";

import {
  DEFAULT_MAX_UPLOAD_BYTES,
  FileSecurityError,
  MEAL_IMAGE_MIME_TYPES,
  inspectAndSanitizeUpload,
} from "@/lib/file-security";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { PublicMenuItemDTO, Tables } from "@/lib/supabase/types";
import type {
  AdminCreateMenuItemInput,
  AdminUpdateMenuItemInput,
} from "@/modules/admin/schemas";
import {
  getOfflineAdminStore,
  type AdminServiceResult,
} from "@/modules/admin/service";
import {
  FALLBACK_SAMPLE_MENU_ITEMS,
  PUBLIC_MENU_ITEM_COLUMNS,
  toPublicMenuItemDTO,
} from "@/modules/kitchens/service";
import { PUBLIC_MEDIA_BUCKET } from "@/modules/reviews-wallet/review-service";

const globalForStudio = globalThis as typeof globalThis & {
  __hkOfflineStudioMenu?: Map<string, PublicMenuItemDTO[]>;
};

function hasAdminSupabaseEnv(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}

function isOfflineAllowed(): boolean {
  return !hasAdminSupabaseEnv() && process.env.VERCEL !== "1";
}

function getOfflineMenuMap(): Map<string, PublicMenuItemDTO[]> {
  if (!globalForStudio.__hkOfflineStudioMenu) {
    const map = new Map<string, PublicMenuItemDTO[]>();
    for (const item of FALLBACK_SAMPLE_MENU_ITEMS) {
      const list = map.get(item.kitchen_id) ?? [];
      list.push(toPublicMenuItemDTO(item));
      map.set(item.kitchen_id, list);
    }
    globalForStudio.__hkOfflineStudioMenu = map;
  }
  return globalForStudio.__hkOfflineStudioMenu;
}

export function resetOfflineStudioMenu(): void {
  delete globalForStudio.__hkOfflineStudioMenu;
}

function revalidateStudioCaches(kitchenSlug?: string | null): void {
  try {
    revalidateTag("kitchens", "max");
    revalidatePath("/");
    if (kitchenSlug) {
      revalidatePath(`/kitchen/${kitchenSlug}`);
    }
  } catch {
    // Non-fatal outside Next request cache context.
  }
}

export interface UploadedKitchenMediaDTO {
  readonly url: string;
  readonly storagePath: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
}

/**
 * Validates raw binary magic bytes (`JPEG/PNG/WebP` <= 3MB), strips JPEG `APP1` EXIF/GPS
 * metadata, uploads to `public-media/kitchens/<kitchenId>/<uuid>.<ext>`, and writes an audit log.
 */
export async function uploadAdminKitchenMedia(
  adminId: string,
  kitchenId: string,
  file: Blob | Uint8Array
): Promise<AdminServiceResult<UploadedKitchenMediaDTO>> {
  let validated;
  try {
    validated = await inspectAndSanitizeUpload({
      file,
      allowedMimeTypes: MEAL_IMAGE_MIME_TYPES,
      maxBytes: DEFAULT_MAX_UPLOAD_BYTES,
      stripExif: true,
      fieldLabel: "Kitchen photo",
    });
  } catch (err) {
    if (err instanceof FileSecurityError) {
      return {
        ok: false,
        status: 400,
        error: { code: err.code, message: err.message },
      };
    }
    return {
      ok: false,
      status: 400,
      error: { code: "INVALID_FILE", message: "Could not read image upload." },
    };
  }

  const storagePath = `kitchens/${kitchenId}/${randomUUID()}.${validated.extension}`;
  const nowIso = new Date().toISOString();

  if (isOfflineAllowed()) {
    const adminStore = getOfflineAdminStore();
    const url = `https://offline-preview.supabase.co/storage/v1/object/public/${PUBLIC_MEDIA_BUCKET}/${storagePath}`;
    adminStore.auditLogs.push({
      id: randomUUID(),
      admin_id: adminId,
      action: "kitchen_media_uploaded",
      target_type: "kitchen",
      target_id: kitchenId,
      metadata: {
        storage_path: storagePath,
        mime_type: validated.mimeType,
        size_bytes: validated.sizeBytes,
      },
      created_at: nowIso,
    });
    return {
      ok: true,
      data: {
        url,
        storagePath,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
      },
    };
  }

  if (!hasAdminSupabaseEnv()) {
    return {
      ok: false,
      status: 503,
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "Supabase service credentials are not configured.",
      },
    };
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { error: uploadError } = await supabase.storage
      .from(PUBLIC_MEDIA_BUCKET)
      .upload(storagePath, validated.buffer, {
        contentType: validated.mimeType,
        upsert: false,
      });

    if (uploadError) {
      return {
        ok: false,
        status: 500,
        error: {
          code: "STORAGE_UPLOAD_FAILED",
          message: "Could not upload image to public-media storage.",
        },
      };
    }

    const { data: pub } = supabase.storage
      .from(PUBLIC_MEDIA_BUCKET)
      .getPublicUrl(storagePath);

    await supabase.from("admin_audit_logs").insert({
      admin_id: adminId,
      action: "kitchen_media_uploaded",
      target_type: "kitchen",
      target_id: kitchenId,
      metadata: {
        storage_path: storagePath,
        mime_type: validated.mimeType,
        size_bytes: validated.sizeBytes,
      },
    });

    return {
      ok: true,
      data: {
        url: pub.publicUrl,
        storagePath,
        mimeType: validated.mimeType,
        sizeBytes: validated.sizeBytes,
      },
    };
  } catch {
    return {
      ok: false,
      status: 500,
      error: {
        code: "STORAGE_UPLOAD_FAILED",
        message: "Unexpected storage failure while uploading kitchen media.",
      },
    };
  }
}

export async function listAdminKitchenMenu(
  kitchenId: string
): Promise<AdminServiceResult<PublicMenuItemDTO[]>> {
  if (isOfflineAllowed()) {
    const map = getOfflineMenuMap();
    return { ok: true, data: [...(map.get(kitchenId) ?? [])] };
  }
  if (!hasAdminSupabaseEnv()) {
    return {
      ok: false,
      status: 503,
      error: { code: "SERVICE_UNAVAILABLE", message: "Database credentials missing." },
    };
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("menu_items")
      .select(PUBLIC_MENU_ITEM_COLUMNS)
      .eq("kitchen_id", kitchenId)
      .order("price_bdt", { ascending: true });

    if (error) {
      return {
        ok: false,
        status: 500,
        error: { code: "DATABASE_ERROR", message: "Could not load kitchen menu." },
      };
    }

    return {
      ok: true,
      data: ((data ?? []) as PublicMenuItemDTO[]).map(toPublicMenuItemDTO),
    };
  } catch {
    return {
      ok: false,
      status: 500,
      error: { code: "DATABASE_ERROR", message: "Could not load kitchen menu." },
    };
  }
}

export async function createAdminKitchenMenuItem(
  adminId: string,
  kitchenId: string,
  input: AdminCreateMenuItemInput
): Promise<AdminServiceResult<PublicMenuItemDTO>> {
  const nowIso = new Date().toISOString();

  if (isOfflineAllowed()) {
    const adminStore = getOfflineAdminStore();
    const kitchen = adminStore.kitchens.find((k) => k.id === kitchenId);
    if (!kitchen) {
      return {
        ok: false,
        status: 404,
        error: { code: "KITCHEN_NOT_FOUND", message: "Kitchen not found." },
      };
    }

    const created: PublicMenuItemDTO = {
      id: randomUUID(),
      kitchen_id: kitchenId,
      name: input.name,
      description: input.description ?? null,
      category: input.category,
      price_bdt: input.priceBdt,
      calories_est: input.caloriesEst ?? null,
      protein_g_est: input.proteinGEst ?? null,
      image_url: input.imageUrl ?? null,
      is_available: input.isAvailable,
    };

    const map = getOfflineMenuMap();
    const list = map.get(kitchenId) ?? [];
    list.push(created);
    map.set(kitchenId, list);

    adminStore.auditLogs.push({
      id: randomUUID(),
      admin_id: adminId,
      action: "menu_item_created",
      target_type: "menu_item",
      target_id: created.id,
      metadata: { kitchen_id: kitchenId, name: created.name, price_bdt: created.price_bdt },
      created_at: nowIso,
    });

    revalidateStudioCaches(kitchen.slug);
    return { ok: true, data: created };
  }

  if (!hasAdminSupabaseEnv()) {
    return {
      ok: false,
      status: 503,
      error: { code: "SERVICE_UNAVAILABLE", message: "Database credentials missing." },
    };
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: kitchenRow } = await supabase
      .from("kitchens")
      .select("id, slug")
      .eq("id", kitchenId)
      .maybeSingle();

    if (!kitchenRow) {
      return {
        ok: false,
        status: 404,
        error: { code: "KITCHEN_NOT_FOUND", message: "Kitchen not found." },
      };
    }

    const { data: inserted, error } = await supabase
      .from("menu_items")
      .insert({
        kitchen_id: kitchenId,
        name: input.name,
        description: input.description ?? null,
        category: input.category,
        price_bdt: input.priceBdt,
        calories_est: input.caloriesEst ?? null,
        protein_g_est: input.proteinGEst ?? null,
        image_url: input.imageUrl ?? null,
        is_available: input.isAvailable,
      })
      .select(PUBLIC_MENU_ITEM_COLUMNS)
      .single();

    if (error || !inserted) {
      return {
        ok: false,
        status: 500,
        error: { code: "DATABASE_ERROR", message: "Could not create menu item." },
      };
    }

    await supabase.from("admin_audit_logs").insert({
      admin_id: adminId,
      action: "menu_item_created",
      target_type: "menu_item",
      target_id: (inserted as Tables<"menu_items">).id,
      metadata: { kitchen_id: kitchenId, name: input.name, price_bdt: input.priceBdt },
    });

    revalidateStudioCaches(kitchenRow.slug);
    return { ok: true, data: toPublicMenuItemDTO(inserted as PublicMenuItemDTO) };
  } catch {
    return {
      ok: false,
      status: 500,
      error: { code: "DATABASE_ERROR", message: "Could not create menu item." },
    };
  }
}

export async function updateAdminKitchenMenuItem(
  adminId: string,
  kitchenId: string,
  itemId: string,
  input: AdminUpdateMenuItemInput
): Promise<AdminServiceResult<PublicMenuItemDTO>> {
  const nowIso = new Date().toISOString();

  if (isOfflineAllowed()) {
    const adminStore = getOfflineAdminStore();
    const kitchen = adminStore.kitchens.find((k) => k.id === kitchenId);
    const map = getOfflineMenuMap();
    const list = map.get(kitchenId) ?? [];
    const idx = list.findIndex((m) => m.id === itemId);
    if (idx < 0) {
      return {
        ok: false,
        status: 404,
        error: { code: "MENU_ITEM_NOT_FOUND", message: "Menu item not found." },
      };
    }

    const current = list[idx]!;
    const updated: PublicMenuItemDTO = {
      ...current,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.priceBdt !== undefined ? { price_bdt: input.priceBdt } : {}),
      ...(input.caloriesEst !== undefined ? { calories_est: input.caloriesEst } : {}),
      ...(input.proteinGEst !== undefined ? { protein_g_est: input.proteinGEst } : {}),
      ...(input.imageUrl !== undefined ? { image_url: input.imageUrl } : {}),
      ...(input.isAvailable !== undefined ? { is_available: input.isAvailable } : {}),
    };

    list[idx] = updated;
    map.set(kitchenId, list);

    adminStore.auditLogs.push({
      id: randomUUID(),
      admin_id: adminId,
      action: "menu_item_updated",
      target_type: "menu_item",
      target_id: itemId,
      metadata: { kitchen_id: kitchenId, name: updated.name },
      created_at: nowIso,
    });

    revalidateStudioCaches(kitchen?.slug);
    return { ok: true, data: updated };
  }

  if (!hasAdminSupabaseEnv()) {
    return {
      ok: false,
      status: 503,
      error: { code: "SERVICE_UNAVAILABLE", message: "Database credentials missing." },
    };
  }

  try {
    const supabase = createSupabaseAdminClient();
    const patch: Tables<"menu_items">["Update"] & Record<string, unknown> = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.description !== undefined) patch.description = input.description;
    if (input.category !== undefined) patch.category = input.category;
    if (input.priceBdt !== undefined) patch.price_bdt = input.priceBdt;
    if (input.caloriesEst !== undefined) patch.calories_est = input.caloriesEst;
    if (input.proteinGEst !== undefined) patch.protein_g_est = input.proteinGEst;
    if (input.imageUrl !== undefined) patch.image_url = input.imageUrl;
    if (input.isAvailable !== undefined) patch.is_available = input.isAvailable;

    const { data: updated, error } = await supabase
      .from("menu_items")
      .update(patch)
      .eq("id", itemId)
      .eq("kitchen_id", kitchenId)
      .select(PUBLIC_MENU_ITEM_COLUMNS)
      .maybeSingle();

    if (error || !updated) {
      return {
        ok: false,
        status: 404,
        error: { code: "MENU_ITEM_NOT_FOUND", message: "Menu item not found." },
      };
    }

    const { data: kitchenRow } = await supabase
      .from("kitchens")
      .select("slug")
      .eq("id", kitchenId)
      .maybeSingle();

    await supabase.from("admin_audit_logs").insert({
      admin_id: adminId,
      action: "menu_item_updated",
      target_type: "menu_item",
      target_id: itemId,
      metadata: { kitchen_id: kitchenId },
    });

    revalidateStudioCaches(kitchenRow?.slug);
    return { ok: true, data: toPublicMenuItemDTO(updated as PublicMenuItemDTO) };
  } catch {
    return {
      ok: false,
      status: 500,
      error: { code: "DATABASE_ERROR", message: "Could not update menu item." },
    };
  }
}

export async function deleteAdminKitchenMenuItem(
  adminId: string,
  kitchenId: string,
  itemId: string
): Promise<AdminServiceResult<{ deletedId: string }>> {
  const nowIso = new Date().toISOString();

  if (isOfflineAllowed()) {
    const adminStore = getOfflineAdminStore();
    const kitchen = adminStore.kitchens.find((k) => k.id === kitchenId);
    const map = getOfflineMenuMap();
    const list = map.get(kitchenId) ?? [];
    const idx = list.findIndex((m) => m.id === itemId);
    if (idx < 0) {
      return {
        ok: false,
        status: 404,
        error: { code: "MENU_ITEM_NOT_FOUND", message: "Menu item not found." },
      };
    }
    list.splice(idx, 1);
    map.set(kitchenId, list);

    adminStore.auditLogs.push({
      id: randomUUID(),
      admin_id: adminId,
      action: "menu_item_deleted",
      target_type: "menu_item",
      target_id: itemId,
      metadata: { kitchen_id: kitchenId },
      created_at: nowIso,
    });

    revalidateStudioCaches(kitchen?.slug);
    return { ok: true, data: { deletedId: itemId } };
  }

  if (!hasAdminSupabaseEnv()) {
    return {
      ok: false,
      status: 503,
      error: { code: "SERVICE_UNAVAILABLE", message: "Database credentials missing." },
    };
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: deleted, error } = await supabase
      .from("menu_items")
      .delete()
      .eq("id", itemId)
      .eq("kitchen_id", kitchenId)
      .select("id")
      .maybeSingle();

    if (error || !deleted) {
      return {
        ok: false,
        status: 404,
        error: { code: "MENU_ITEM_NOT_FOUND", message: "Menu item not found." },
      };
    }

    const { data: kitchenRow } = await supabase
      .from("kitchens")
      .select("slug")
      .eq("id", kitchenId)
      .maybeSingle();

    await supabase.from("admin_audit_logs").insert({
      admin_id: adminId,
      action: "menu_item_deleted",
      target_type: "menu_item",
      target_id: itemId,
      metadata: { kitchen_id: kitchenId },
    });

    revalidateStudioCaches(kitchenRow?.slug);
    return { ok: true, data: { deletedId: itemId } };
  } catch {
    return {
      ok: false,
      status: 500,
      error: { code: "DATABASE_ERROR", message: "Could not delete menu item." },
    };
  }
}
