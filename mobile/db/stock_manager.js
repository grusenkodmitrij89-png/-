// Модуль управления складом, остатками и автозакупками (StockAgent)
// Работает в оффлайн-режиме и фиксирует изменения в очереди синхронизации

import { createOutboxItem } from "./sync_manager.js";

/**
 * Приходует позиции по накладной: увеличивает остаток и пересчитывает среднюю себестоимость
 */
export function applyDeliveryNoteToItem(item, { qty = 0, unitCost = 0, updatedAt = Date.now() }) {
  if (!item || !item.id) {
    throw new Error("Не передана карточка товара для оприходования.");
  }

  const incomingQty = Number(qty || 0);
  if (incomingQty <= 0) {
    throw new Error("Количество по накладной должно быть больше нуля.");
  }

  const currentQty = Number(item.stock_qty || 0);
  const currentCost = Number(item.cost_price || 0);
  const newCost = Number(unitCost || currentCost);

  const totalQtyAfter = currentQty + incomingQty;
  const weightedCost =
    totalQtyAfter > 0
      ? Math.round(((currentQty * currentCost + incomingQty * newCost) / totalQtyAfter) * 100) / 100
      : newCost;

  const updatedItem = {
    ...item,
    stock_qty: totalQtyAfter,
    cost_price: weightedCost,
    updated_at: updatedAt,
    sync_status: "pending"
  };

  const outboxItem = createOutboxItem({
    entityTable: "items",
    entityId: item.id,
    operation: "update",
    delta: {
      stock_qty_delta: incomingQty,
      cost_price: weightedCost,
      updated_at: updatedAt
    },
    createdAt: updatedAt
  });

  return {
    item: updatedItem,
    outboxItem
  };
}

/**
 * Списывает товар со склада при продаже или выдаче заказа
 */
export function deductStockForSale(item, { qty = 0, updatedAt = Date.now(), allowNegative = false }) {
  if (!item || !item.id) {
    throw new Error("Не передана карточка товара для списания.");
  }

  const soldQty = Number(qty || 0);
  if (soldQty <= 0) {
    throw new Error("Количество для списания должно быть больше нуля.");
  }

  const currentQty = Number(item.stock_qty || 0);
  const nextQty = currentQty - soldQty;

  if (!allowNegative && nextQty < 0) {
    throw new Error(`Недостаточно остатка на складе для позиции «${item.name}». Доступно: ${currentQty}`);
  }

  const updatedItem = {
    ...item,
    stock_qty: nextQty,
    updated_at: updatedAt,
    sync_status: "pending"
  };

  const outboxItem = createOutboxItem({
    entityTable: "items",
    entityId: item.id,
    operation: "update",
    delta: {
      stock_qty_delta: -soldQty,
      updated_at: updatedAt
    },
    createdAt: updatedAt
  });

  return {
    item: updatedItem,
    outboxItem
  };
}

/**
 * Находит товары, остаток которых упал ниже минимального порога для закупки
 */
export function findLowStockItems(items = []) {
  return (items || [])
    .filter((item) => !item.deleted_at && item.item_type === "product")
    .filter((item) => Number(item.stock_qty || 0) <= Number(item.min_stock_qty || 0))
    .map((item) => {
      const currentQty = Number(item.stock_qty || 0);
      const minQty = Number(item.min_stock_qty || 0);
      const recommendedOrderQty = Math.max(1, Math.ceil(minQty * 2 - currentQty));

      return {
        itemId: item.id,
        name: item.name,
        unit: item.unit || "шт",
        currentStock: currentQty,
        minStock: minQty,
        recommendedOrderQty,
        estimatedCost: Math.round(recommendedOrderQty * Number(item.cost_price || 0) * 100) / 100
      };
    });
}
