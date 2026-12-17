/**
 * Pure deterministic Phase 2 calculator for Dhaka home-kitchen daily batch capacity,
 * delivery window scheduling ("when to deliver"), and ingredient bazar shopping deficits
 * ("what to buy" + estimated BDT budget).
 *
 * Implements Phase 2 Seller Inventory domain logic (locked behind `sellerInventory` flag in MVP)
 * per AGENTS.md (§1.3, §5) and supabase/migrations/005_upcoming_locked_phase2_features.sql.
 */
import type { BatchDeliverySlot, BatchPrepStatus } from "@/lib/supabase/types";

export interface InventoryBatchOrderBreakdown {
  readonly menuItemId: string;
  readonly servings: number;
}

export interface InventoryBatchInput {
  readonly id: string;
  readonly batchDate: string;
  readonly deliverySlot: BatchDeliverySlot;
  readonly deliveryWindowLabel: string;
  readonly maxBoxes: number;
  readonly ordersCount: number;
  readonly prepStatus: BatchPrepStatus;
  /**
   * Optional per-dish breakdown inside this batch. When omitted, the calculator
   * falls back to scaling unique ingredient recipes by `ordersCount` so both
   * single-menu and multi-menu batch inputs compute deterministically.
   */
  readonly menuOrders?: readonly InventoryBatchOrderBreakdown[];
}

export interface MenuIngredientRecipeInput {
  readonly menuItemId: string;
  readonly ingredientId: string;
  readonly qtyPerServing: number;
}

export interface IngredientStockInput {
  readonly ingredientId: string;
  readonly name: string;
  readonly unit: string;
  readonly stockQty: number;
  readonly reorderThreshold: number;
  readonly unitCostBdt: number;
}

export interface ComputeDailyInventoryPlanInput {
  readonly batches: readonly InventoryBatchInput[];
  readonly menuIngredients: readonly MenuIngredientRecipeInput[];
  readonly stock: readonly IngredientStockInput[];
}

export interface DeliveryWindowScheduleItem {
  readonly batchId: string;
  readonly batchDate: string;
  readonly deliverySlot: BatchDeliverySlot;
  readonly deliveryWindowLabel: string;
  readonly ordersCount: number;
  readonly maxBoxes: number;
  readonly remainingBoxes: number;
  readonly fillPercent: number;
  readonly prepStatus: BatchPrepStatus;
}

export interface BazarShoppingItem {
  readonly ingredientId: string;
  readonly name: string;
  readonly unit: string;
  readonly requiredQty: number;
  readonly currentStockQty: number;
  readonly toBuyQty: number;
  readonly projectedRemainingQty: number;
  readonly reorderThreshold: number;
  readonly needsReorder: boolean;
  readonly unitCostBdt: number;
  readonly estimatedCostBdt: number;
}

export interface DailyPrepReadiness {
  readonly totalBatches: number;
  readonly scheduledCount: number;
  readonly preppingCount: number;
  readonly dispatchedCount: number;
  readonly completedCount: number;
  readonly lowStockIngredientsCount: number;
  readonly isBazarRequired: boolean;
  readonly readinessLabel: string;
}

export interface DailyInventoryPlanResult {
  readonly totalOrdersCount: number;
  readonly totalCapacityBoxes: number;
  readonly remainingCapacityBoxes: number;
  readonly utilizationPercent: number;
  readonly deliverySchedule: readonly DeliveryWindowScheduleItem[];
  readonly shoppingList: readonly BazarShoppingItem[];
  readonly totalBazarBudgetBdt: number;
  readonly prepReadiness: DailyPrepReadiness;
}

const SLOT_SORT_ORDER: Readonly<Record<BatchDeliverySlot, number>> = {
  breakfast: 0,
  lunch: 1,
  dinner: 2,
};

function roundQty(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function roundMoney(value: number): number {
  return Math.round(value);
}

/**
 * Computes a deterministic daily kitchen production, delivery schedule, and bazar shopping plan.
 *
 * Why pure & deterministic: keeping BOM multiplication and stock deficit calculations free of
 * side effects or wall-clock dependencies makes server previews, Vitest assertions, and
 * interactive UI simulations identical across devices.
 *
 * @param input - Daily delivery batches, menu recipe ingredient ratios, and current stock levels.
 * @returns Orders summary, chronological delivery windows, "what to buy" bazar list, and readiness.
 */
export function computeDailyInventoryPlan(
  input: ComputeDailyInventoryPlanInput
): DailyInventoryPlanResult {
  const safeBatches = input.batches.filter(
    (batch) => batch.maxBoxes > 0 && batch.ordersCount >= 0
  );

  // 1. Chronological delivery window breakdown ("when to deliver").
  const deliverySchedule: DeliveryWindowScheduleItem[] = [...safeBatches]
    .sort((a, b) => {
      const dateCmp = a.batchDate.localeCompare(b.batchDate);
      if (dateCmp !== 0) return dateCmp;
      return SLOT_SORT_ORDER[a.deliverySlot] - SLOT_SORT_ORDER[b.deliverySlot];
    })
    .map((batch) => {
      const ordersCount = Math.max(0, Math.round(batch.ordersCount));
      const maxBoxes = Math.max(1, Math.round(batch.maxBoxes));
      const remainingBoxes = Math.max(0, maxBoxes - ordersCount);
      const fillPercent = Math.min(100, Math.round((ordersCount / maxBoxes) * 100));

      return {
        batchId: batch.id,
        batchDate: batch.batchDate,
        deliverySlot: batch.deliverySlot,
        deliveryWindowLabel: batch.deliveryWindowLabel,
        ordersCount,
        maxBoxes,
        remainingBoxes,
        fillPercent,
        prepStatus: batch.prepStatus,
      };
    });

  const totalOrdersCount = deliverySchedule.reduce(
    (sum, item) => sum + item.ordersCount,
    0
  );
  const totalCapacityBoxes = deliverySchedule.reduce(
    (sum, item) => sum + item.maxBoxes,
    0
  );
  const remainingCapacityBoxes = Math.max(0, totalCapacityBoxes - totalOrdersCount);
  const utilizationPercent =
    totalCapacityBoxes > 0
      ? Math.min(100, Math.round((totalOrdersCount / totalCapacityBoxes) * 100))
      : 0;

  // 2. Index menu recipe BOM lines by `menuItemId`.
  const recipesByMenuItem = new Map<string, MenuIngredientRecipeInput[]>();
  for (const recipe of input.menuIngredients) {
    if (recipe.qtyPerServing <= 0) continue;
    const list = recipesByMenuItem.get(recipe.menuItemId) ?? [];
    list.push(recipe);
    recipesByMenuItem.set(recipe.menuItemId, list);
  }

  // Fallback per-ingredient serving quantity when a batch omits explicit `menuOrders` breakdown.
  const distinctMenuIds = Array.from(recipesByMenuItem.keys());
  const singleFallbackMenuId = distinctMenuIds.length === 1 ? distinctMenuIds[0] : null;

  const requiredQtyByIngredient = new Map<string, number>();

  for (const batch of safeBatches) {
    if (batch.menuOrders && batch.menuOrders.length > 0) {
      for (const order of batch.menuOrders) {
        if (order.servings <= 0) continue;
        const recipeLines = recipesByMenuItem.get(order.menuItemId) ?? [];
        for (const line of recipeLines) {
          const prev = requiredQtyByIngredient.get(line.ingredientId) ?? 0;
          requiredQtyByIngredient.set(
            line.ingredientId,
            prev + line.qtyPerServing * order.servings
          );
        }
      }
      continue;
    }

    if (singleFallbackMenuId && batch.ordersCount > 0) {
      const recipeLines = recipesByMenuItem.get(singleFallbackMenuId) ?? [];
      for (const line of recipeLines) {
        const prev = requiredQtyByIngredient.get(line.ingredientId) ?? 0;
        requiredQtyByIngredient.set(
          line.ingredientId,
          prev + line.qtyPerServing * batch.ordersCount
        );
      }
    } else if (batch.ordersCount > 0 && distinctMenuIds.length > 1) {
      // Average across listed menu recipes when a caller passes aggregate orders without per-item counts.
      const sharePerMenu = batch.ordersCount / distinctMenuIds.length;
      for (const menuId of distinctMenuIds) {
        const recipeLines = recipesByMenuItem.get(menuId) ?? [];
        for (const line of recipeLines) {
          const prev = requiredQtyByIngredient.get(line.ingredientId) ?? 0;
          requiredQtyByIngredient.set(
            line.ingredientId,
            prev + line.qtyPerServing * sharePerMenu
          );
        }
      }
    }
  }

  // 3. Compute exact "what to buy" ingredient deficits & bazar budget.
  const shoppingList: BazarShoppingItem[] = input.stock
    .map((item) => {
      const requiredQty = roundQty(requiredQtyByIngredient.get(item.ingredientId) ?? 0);
      const currentStockQty = roundQty(Math.max(0, item.stockQty));
      const toBuyQty = roundQty(Math.max(0, requiredQty - currentStockQty));
      const projectedRemainingQty = roundQty(
        Math.max(0, currentStockQty + toBuyQty - requiredQty)
      );
      const postPrepStock = currentStockQty - requiredQty;
      const needsReorder = toBuyQty > 0 || postPrepStock <= item.reorderThreshold;
      const estimatedCostBdt = roundMoney(toBuyQty * Math.max(0, item.unitCostBdt));

      return {
        ingredientId: item.ingredientId,
        name: item.name,
        unit: item.unit,
        requiredQty,
        currentStockQty,
        toBuyQty,
        projectedRemainingQty,
        reorderThreshold: roundQty(Math.max(0, item.reorderThreshold)),
        needsReorder,
        unitCostBdt: Math.max(0, item.unitCostBdt),
        estimatedCostBdt,
      };
    })
    .sort((a, b) => {
      if (a.toBuyQty > 0 !== b.toBuyQty > 0) {
        return a.toBuyQty > 0 ? -1 : 1;
      }
      if (a.needsReorder !== b.needsReorder) {
        return a.needsReorder ? -1 : 1;
      }
      return b.estimatedCostBdt - a.estimatedCostBdt;
    });

  const totalBazarBudgetBdt = shoppingList.reduce(
    (sum, item) => sum + item.estimatedCostBdt,
    0
  );

  // 4. Prep readiness rollup.
  let scheduledCount = 0;
  let preppingCount = 0;
  let dispatchedCount = 0;
  let completedCount = 0;
  for (const batch of deliverySchedule) {
    if (batch.prepStatus === "scheduled") scheduledCount += 1;
    else if (batch.prepStatus === "prepping") preppingCount += 1;
    else if (batch.prepStatus === "dispatched") dispatchedCount += 1;
    else if (batch.prepStatus === "completed") completedCount += 1;
  }

  const lowStockIngredientsCount = shoppingList.filter(
    (item) => item.needsReorder
  ).length;
  const itemsToBuyCount = shoppingList.filter((item) => item.toBuyQty > 0).length;
  const isBazarRequired = itemsToBuyCount > 0;

  let readinessLabel = "All ingredients stocked for today's batches";
  if (deliverySchedule.length === 0) {
    readinessLabel = "No delivery batches scheduled yet";
  } else if (isBazarRequired) {
    readinessLabel = `Bazar needed for ${itemsToBuyCount} ingredient${itemsToBuyCount === 1 ? "" : "s"} before prep`;
  } else if (preppingCount > 0) {
    readinessLabel = `${preppingCount} batch${preppingCount === 1 ? "" : "es"} actively prepping`;
  }

  return {
    totalOrdersCount,
    totalCapacityBoxes,
    remainingCapacityBoxes,
    utilizationPercent,
    deliverySchedule,
    shoppingList,
    totalBazarBudgetBdt,
    prepReadiness: {
      totalBatches: deliverySchedule.length,
      scheduledCount,
      preppingCount,
      dispatchedCount,
      completedCount,
      lowStockIngredientsCount,
      isBazarRequired,
      readinessLabel,
    },
  };
}
