/**
 * Mobile-friendly (`390px`) Admin Kitchen Studio (`T-33`) rendered inside `/admin`.
 * Lets DB-verified admins pick any partner kitchen, compress & upload its hero photo
 * to `public-media`, add new dishes, upload dish photos, edit inline price/kcal/protein,
 * and toggle live menu availability.
 */
"use client";

import {
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import { compressImageForUpload } from "@/lib/image-compress";
import type { PublicMenuItemDTO } from "@/lib/supabase/types";
import type { AdminKitchenItem } from "@/modules/admin/service";
import {
  MENU_ITEM_CATEGORY_VALUES,
  type MenuItemCategoryValue,
} from "@/modules/kitchens/schemas";

export interface KitchenStudioProps {
  readonly kitchens: readonly AdminKitchenItem[];
  readonly onHeroUpdated: (kitchenId: string, heroImageUrl: string) => void;
  readonly onSuccess: (msg: string) => void;
  readonly onError: (msg: string) => void;
}

export function KitchenStudio({
  kitchens,
  onHeroUpdated,
  onSuccess,
  onError,
}: KitchenStudioProps) {
  const [selectedKitchenId, setSelectedKitchenId] = useState<string>(
    () => kitchens[0]?.id ?? ""
  );
  const [menuItems, setMenuItems] = useState<PublicMenuItemDTO[]>([]);
  const [loadingMenu, setLoadingMenu] = useState(false);
  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);
  const [savingItemId, setSavingItemId] = useState<string | null>(null);

  // Add new dish state
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newCategory, setNewCategory] = useState<MenuItemCategoryValue>("daily");
  const [newPrice, setNewPrice] = useState("165");
  const [newKcal, setNewKcal] = useState("520");
  const [newProtein, setNewProtein] = useState("36");
  const [newImageUrl, setNewImageUrl] = useState<string>("");
  const [addingDish, setAddingDish] = useState(false);

  const selectedKitchen = kitchens.find((k) => k.id === selectedKitchenId) ?? null;

  useEffect(() => {
    if (!selectedKitchenId) return;
    let active = true;

    const fetchMenu = async () => {
      setLoadingMenu(true);
      try {
        const res = await fetch(
          `/api/admin/kitchens/${encodeURIComponent(selectedKitchenId)}/menu`,
          { cache: "no-store" }
        );
        const json = (await res.json()) as {
          ok?: boolean;
          data?: { items?: PublicMenuItemDTO[] };
          error?: { message?: string };
        };
        if (!active) return;
        if (res.ok && json.ok && json.data?.items) {
          setMenuItems(json.data.items);
        } else {
          onError(json.error?.message ?? "Could not load kitchen menu.");
        }
      } catch {
        if (active) onError("Network error while loading menu.");
      } finally {
        if (active) setLoadingMenu(false);
      }
    };

    void fetchMenu();
    return () => {
      active = false;
    };
  }, [onError, selectedKitchenId]);

  const uploadMediaFile = useCallback(
    async (file: File): Promise<string | null> => {
      if (!selectedKitchenId) return null;
      const compressed = await compressImageForUpload(file, {
        maxDimension: 1200,
        targetBytes: 420 * 1024,
        maxBytes: 2.8 * 1024 * 1024,
      });

      const fd = new FormData();
      fd.append("kitchenId", selectedKitchenId);
      fd.append("file", compressed.file);

      const res = await fetch("/api/admin/media", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as {
        ok?: boolean;
        data?: { url?: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data?.url) {
        throw new Error(json.error?.message ?? "Photo upload failed.");
      }
      return json.data.url;
    },
    [selectedKitchenId]
  );

  const handleHeroFileChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file || !selectedKitchen) return;

      setUploadingTarget("hero");
      try {
        const uploadedUrl = await uploadMediaFile(file);
        if (!uploadedUrl) return;

        const patchRes = await fetch(
          `/api/admin/kitchens/${encodeURIComponent(selectedKitchen.id)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ heroImageUrl: uploadedUrl }),
          }
        );
        if (!patchRes.ok) {
          throw new Error("Uploaded photo, but could not save hero URL.");
        }
        onHeroUpdated(selectedKitchen.id, uploadedUrl);
        onSuccess("Kitchen hero cover updated live.");
      } catch (err) {
        onError(err instanceof Error ? err.message : "Hero upload failed.");
      } finally {
        setUploadingTarget(null);
      }
    },
    [onError, onHeroUpdated, onSuccess, selectedKitchen, uploadMediaFile]
  );

  const handleAddDishSubmit = useCallback(
    async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (!selectedKitchenId || addingDish) return;

      setAddingDish(true);
      try {
        const res = await fetch(
          `/api/admin/kitchens/${encodeURIComponent(selectedKitchenId)}/menu`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: newName,
              description: newDesc.trim() || null,
              category: newCategory,
              priceBdt: Number(newPrice),
              caloriesEst: newKcal ? Number(newKcal) : null,
              proteinGEst: newProtein ? Number(newProtein) : null,
              imageUrl: newImageUrl || null,
              isAvailable: true,
            }),
          }
        );
        const json = (await res.json()) as {
          ok?: boolean;
          data?: { item?: PublicMenuItemDTO };
          error?: { message?: string };
        };
        if (!res.ok || !json.ok || !json.data?.item) {
          onError(json.error?.message ?? "Could not create dish.");
          return;
        }
        setMenuItems((prev) => [...prev, json.data!.item!]);
        setNewName("");
        setNewDesc("");
        setNewImageUrl("");
        onSuccess("New dish published to Khawa & kitchen menu.");
      } catch {
        onError("Network error while creating dish.");
      } finally {
        setAddingDish(false);
      }
    },
    [
      addingDish,
      newCategory,
      newDesc,
      newImageUrl,
      newKcal,
      newName,
      newPrice,
      newProtein,
      onError,
      onSuccess,
      selectedKitchenId,
    ]
  );

  const handleSaveItem = useCallback(
    async (item: PublicMenuItemDTO) => {
      if (!selectedKitchenId) return;
      setSavingItemId(item.id);
      try {
        const res = await fetch(
          `/api/admin/kitchens/${encodeURIComponent(selectedKitchenId)}/menu/${encodeURIComponent(item.id)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: item.name,
              description: item.description,
              category: item.category,
              priceBdt: item.price_bdt,
              caloriesEst: item.calories_est,
              proteinGEst: item.protein_g_est,
              imageUrl: item.image_url,
              isAvailable: item.is_available,
            }),
          }
        );
        const json = (await res.json()) as {
          ok?: boolean;
          data?: { item?: PublicMenuItemDTO };
          error?: { message?: string };
        };
        if (!res.ok || !json.ok || !json.data?.item) {
          onError(json.error?.message ?? "Could not update dish.");
          return;
        }
        setMenuItems((prev) =>
          prev.map((m) => (m.id === item.id ? json.data!.item! : m))
        );
        onSuccess(`Saved ${item.name}.`);
      } catch {
        onError("Network error while saving dish.");
      } finally {
        setSavingItemId(null);
      }
    },
    [onError, onSuccess, selectedKitchenId]
  );

  const handleUploadDishPhoto = useCallback(
    async (item: PublicMenuItemDTO, e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;

      setUploadingTarget(item.id);
      try {
        const url = await uploadMediaFile(file);
        if (!url) return;
        const nextItem = { ...item, image_url: url };
        await handleSaveItem(nextItem);
      } catch (err) {
        onError(err instanceof Error ? err.message : "Dish photo upload failed.");
      } finally {
        setUploadingTarget(null);
      }
    },
    [handleSaveItem, onError, uploadMediaFile]
  );

  const handleDeleteItem = useCallback(
    async (itemId: string) => {
      if (!selectedKitchenId) return;
      setSavingItemId(itemId);
      try {
        const res = await fetch(
          `/api/admin/kitchens/${encodeURIComponent(selectedKitchenId)}/menu/${encodeURIComponent(itemId)}`,
          { method: "DELETE" }
        );
        if (!res.ok) {
          onError("Could not delete dish.");
          return;
        }
        setMenuItems((prev) => prev.filter((m) => m.id !== itemId));
        onSuccess("Dish removed.");
      } catch {
        onError("Network error while deleting dish.");
      } finally {
        setSavingItemId(null);
      }
    },
    [onError, onSuccess, selectedKitchenId]
  );

  if (kitchens.length === 0) {
    return (
      <div className="rounded-[22px] border border-ink/10 bg-surface p-6 text-sm text-ink-secondary">
        Create a kitchen in the Kitchens tab first to open Kitchen Studio.
      </div>
    );
  }

  return (
    <section aria-label="Kitchen Studio" className="space-y-5">
      {/* 1. Kitchen Selector + Hero Cover Uploader */}
      <div className="rounded-[24px] border border-ink/10 bg-surface p-4 sm:p-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-center">
          <div className="md:col-span-6">
            <label
              htmlFor="studio-kitchen-select"
              className="block text-xs font-bold text-ink-secondary"
            >
              Select Partner Kitchen
            </label>
            <select
              id="studio-kitchen-select"
              data-testid="studio-kitchen-select"
              value={selectedKitchenId}
              onChange={(e) => setSelectedKitchenId(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-2xl border border-ink/15 bg-canvas px-3.5 text-base font-bold text-ink"
            >
              {kitchens.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name} ({k.isActive ? "Live" : "Draft"})
                </option>
              ))}
            </select>
          </div>

          {selectedKitchen ? (
            <div className="flex items-center gap-3 md:col-span-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={selectedKitchen.heroImageUrl}
                alt={selectedKitchen.name}
                width={80}
                height={60}
                className="h-16 w-20 shrink-0 rounded-2xl border border-ink/10 bg-subtle object-cover"
              />
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-emerald-brand px-4 py-2 text-xs font-bold text-surface hover:bg-emerald-deep">
                {uploadingTarget === "hero" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Camera className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Upload Hero Photo</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploadingTarget !== null}
                  onChange={(e) => void handleHeroFileChange(e)}
                  className="sr-only"
                />
              </label>
            </div>
          ) : null}
        </div>
      </div>

      {/* 2. Quick Add Dish Form */}
      <form
        onSubmit={handleAddDishSubmit}
        className="space-y-3 rounded-[24px] border border-ink/10 bg-surface p-4 sm:p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-ink">
            Add Menu Dish
          </h2>
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full border border-ink/15 bg-canvas px-3.5 py-1.5 text-xs font-bold text-ink hover:bg-subtle">
            {uploadingTarget === "new" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
            )}
            <span>{newImageUrl ? "Photo Ready ✓" : "Attach Dish Photo"}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploadingTarget !== null}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                setUploadingTarget("new");
                try {
                  const url = await uploadMediaFile(f);
                  if (url) setNewImageUrl(url);
                } catch (err) {
                  onError(err instanceof Error ? err.message : "Upload failed.");
                } finally {
                  setUploadingTarget(null);
                }
              }}
              className="sr-only"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <label htmlFor="studio-new-name" className="block text-xs font-bold text-ink-secondary">
              Dish Name
            </label>
            <input
              id="studio-new-name"
              required
              minLength={2}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Grilled Chicken & Red Rice…"
              className="mt-1 min-h-[44px] w-full rounded-2xl border border-ink/15 bg-canvas px-3.5 text-base font-medium text-ink"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="studio-new-cat" className="block text-xs font-bold text-ink-secondary">
              Category
            </label>
            <select
              id="studio-new-cat"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as MenuItemCategoryValue)}
              className="mt-1 min-h-[44px] w-full rounded-2xl border border-ink/15 bg-canvas px-3 text-base font-semibold text-ink"
            >
              {MENU_ITEM_CATEGORY_VALUES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:col-span-4">
            <div>
              <label htmlFor="studio-new-price" className="block text-xs font-bold text-ink-secondary">
                ৳ Price
              </label>
              <input
                id="studio-new-price"
                type="number"
                min={30}
                required
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-ink/15 bg-canvas px-2.5 text-base font-semibold text-ink"
              />
            </div>
            <div>
              <label htmlFor="studio-new-kcal" className="block text-xs font-bold text-ink-secondary">
                kcal
              </label>
              <input
                id="studio-new-kcal"
                type="number"
                value={newKcal}
                onChange={(e) => setNewKcal(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-ink/15 bg-canvas px-2.5 text-base font-semibold text-ink"
              />
            </div>
            <div>
              <label htmlFor="studio-new-prot" className="block text-xs font-bold text-ink-secondary">
                Prot (g)
              </label>
              <input
                id="studio-new-prot"
                type="number"
                value={newProtein}
                onChange={(e) => setNewProtein(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-2xl border border-ink/15 bg-canvas px-2.5 text-base font-semibold text-ink"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Short ingredients / portion note (optional)…"
            className="min-h-[44px] flex-1 rounded-2xl border border-ink/15 bg-canvas px-3.5 text-base text-ink"
          />
          <button
            type="submit"
            disabled={addingDish}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-emerald-brand px-5 py-2.5 text-sm font-bold text-surface hover:bg-emerald-deep disabled:opacity-60"
          >
            {addingDish ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Publish Dish</span>
          </button>
        </div>
      </form>

      {/* 3. Editable Menu Item Cards */}
      <div className="space-y-3">
        <h3 className="font-display text-base font-bold text-ink">
          Menu Items ({menuItems.length})
        </h3>

        {loadingMenu ? (
          <div className="flex items-center gap-2 rounded-[20px] border border-ink/10 bg-surface p-6 text-sm text-ink-secondary">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Loading menu…</span>
          </div>
        ) : menuItems.length === 0 ? (
          <div className="rounded-[20px] border border-ink/10 bg-surface p-6 text-sm text-ink-secondary">
            No dishes listed for this kitchen yet. Add one above.
          </div>
        ) : (
          menuItems.map((item) => (
            <article
              key={item.id}
              className="rounded-[22px] border border-ink/10 bg-surface p-4"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.image_url || "/images/food/grilled-chicken-red-rice.webp"}
                    alt={item.name}
                    width={64}
                    height={64}
                    className="h-16 w-16 shrink-0 rounded-2xl border border-ink/10 bg-subtle object-cover"
                  />
                  <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-full border border-ink/15 bg-canvas px-3 py-1.5 text-xs font-bold text-ink">
                    {uploadingTarget === item.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Camera className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                    )}
                    <span>Photo</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={uploadingTarget !== null}
                      onChange={(e) => void handleUploadDishPhoto(item, e)}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-5">
                  <input
                    type="text"
                    aria-label="Dish name"
                    value={item.name}
                    onChange={(e) =>
                      setMenuItems((prev) =>
                        prev.map((m) =>
                          m.id === item.id ? { ...m, name: e.target.value } : m
                        )
                      )
                    }
                    className="col-span-2 min-h-[44px] rounded-xl border border-ink/15 bg-canvas px-3 text-base font-bold text-ink"
                  />
                  <input
                    type="number"
                    aria-label="Price in BDT"
                    value={item.price_bdt}
                    onChange={(e) =>
                      setMenuItems((prev) =>
                        prev.map((m) =>
                          m.id === item.id
                            ? { ...m, price_bdt: Number(e.target.value) || 0 }
                            : m
                        )
                      )
                    }
                    className="min-h-[44px] rounded-xl border border-ink/15 bg-canvas px-2.5 text-base font-semibold text-ink"
                  />
                  <input
                    type="number"
                    aria-label="Calories kcal"
                    placeholder="kcal"
                    value={item.calories_est ?? ""}
                    onChange={(e) =>
                      setMenuItems((prev) =>
                        prev.map((m) =>
                          m.id === item.id
                            ? {
                                ...m,
                                calories_est: e.target.value
                                  ? Number(e.target.value)
                                  : null,
                              }
                            : m
                        )
                      )
                    }
                    className="min-h-[44px] rounded-xl border border-ink/15 bg-canvas px-2.5 text-base font-semibold text-ink"
                  />
                  <input
                    type="number"
                    aria-label="Protein grams"
                    placeholder="Prot g"
                    value={item.protein_g_est ?? ""}
                    onChange={(e) =>
                      setMenuItems((prev) =>
                        prev.map((m) =>
                          m.id === item.id
                            ? {
                                ...m,
                                protein_g_est: e.target.value
                                  ? Number(e.target.value)
                                  : null,
                              }
                            : m
                        )
                      )
                    }
                    className="min-h-[44px] rounded-xl border border-ink/15 bg-canvas px-2.5 text-base font-semibold text-ink"
                  />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const toggled = { ...item, is_available: !item.is_available };
                    void handleSaveItem(toggled);
                  }}
                  className={`min-h-[44px] rounded-full border px-3.5 text-xs font-bold ${
                    item.is_available
                      ? "border-emerald-brand/30 bg-mint-soft text-emerald-badge"
                      : "border-ink/15 bg-subtle text-ink-secondary"
                  }`}
                >
                  {item.is_available ? "Available · Live" : "Sold Out / Hidden"}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingItemId === item.id}
                    onClick={() => void handleSaveItem(item)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-emerald-brand px-4 text-xs font-bold text-surface hover:bg-emerald-deep disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingItemId === item.id}
                    aria-label={`Delete ${item.name}`}
                    onClick={() => void handleDeleteItem(item.id)}
                    className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-ink/10 text-ink-secondary hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
}
