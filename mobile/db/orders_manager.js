// Модуль управления заказами, записями на услуги и маршрутами доставки (SalesAgent и RouteAgent)
// Работает в оффлайн-режиме и фиксирует изменения в очереди синхронизации

import { createOutboxItem } from "./sync_manager.js";

const VALID_ORDER_TYPES = ["sale", "purchase", "service_booking", "delivery"];
const VALID_ORDER_STATUSES = [
  "draft",
  "confirmed",
  "in_progress",
  "in_delivery",
  "completed",
  "cancelled"
];

/**
 * Создает заказ, продажу, запись на услугу или доставку и ставит изменение в оффлайн-очередь
 */
export function createBusinessOrder({
  id,
  counterpartyId = null,
  orderType = "sale",
  status = "confirmed",
  items = [],
  paidAmount = 0,
  scheduledAt = null,
  deliveryAddress = null,
  deliveryZone = null,
  hasDocProof = false,
  createdAt = Date.now()
}) {
  if (!VALID_ORDER_TYPES.includes(orderType)) {
    throw new Error(`Недопустимый тип заказа: ${orderType}`);
  }
  if (!VALID_ORDER_STATUSES.includes(status)) {
    throw new Error(`Недопустимый статус заказа: ${status}`);
  }

  const normalizedItems = (items || []).map((line, index) => {
    const qty = Number(line.qty || 0);
    const unitPrice = Number(line.unitPrice ?? line.unit_price ?? 0);
    const unitCost = Number(line.unitCost ?? line.unit_cost ?? 0);

    return {
      id: line.id || `ord_item_${createdAt}_${index}`,
      item_id: line.itemId ?? line.item_id ?? null,
      title_snapshot: line.titleSnapshot ?? line.title_snapshot ?? line.name ?? "Позиция",
      qty,
      unit_price: unitPrice,
      unit_cost: unitCost,
      line_total: Math.round(qty * unitPrice * 100) / 100
    };
  });

  const calculatedTotal =
    Math.round(normalizedItems.reduce((sum, line) => sum + line.line_total, 0) * 100) / 100;

  const order = {
    id: id || `ord_${createdAt}_${Math.random().toString(36).slice(2, 7)}`,
    counterparty_id: counterpartyId,
    order_type: orderType,
    status,
    total_amount: calculatedTotal,
    paid_amount: Math.round(Number(paidAmount || 0) * 100) / 100,
    scheduled_at: scheduledAt,
    delivery_address: deliveryAddress,
    delivery_zone: deliveryZone,
    route_order: null,
    has_doc_proof: hasDocProof ? 1 : 0,
    updated_at: createdAt,
    deleted_at: null,
    sync_status: "pending"
  };

  const outboxItem = createOutboxItem({
    entityTable: "orders",
    entityId: order.id,
    operation: "insert",
    delta: {
      order,
      items: normalizedItems
    },
    createdAt
  });

  return {
    order,
    items: normalizedItems,
    outboxItem
  };
}

/**
 * Обновляет статус заказа, сумму оплаты или позицию в маршруте доставки
 */
export function updateOrderState(
  order,
  { status, paidAmountDelta = 0, routeOrder = null, updatedAt = Date.now() }
) {
  if (!order || !order.id) {
    throw new Error("Не передана карточка заказа для обновления.");
  }

  const nextStatus = status || order.status;
  if (!VALID_ORDER_STATUSES.includes(nextStatus)) {
    throw new Error(`Недопустимый статус заказа: ${nextStatus}`);
  }

  const nextPaidAmount =
    Math.round((Number(order.paid_amount || 0) + Number(paidAmountDelta || 0)) * 100) / 100;

  const nextRouteOrder = routeOrder !== null ? Number(routeOrder) : order.route_order;

  const updatedOrder = {
    ...order,
    status: nextStatus,
    paid_amount: nextPaidAmount,
    route_order: nextRouteOrder,
    updated_at: updatedAt,
    sync_status: "pending"
  };

  const outboxItem = createOutboxItem({
    entityTable: "orders",
    entityId: order.id,
    operation: "update",
    delta: {
      status: nextStatus,
      paid_amount: nextPaidAmount,
      route_order: nextRouteOrder,
      updated_at: updatedAt
    },
    createdAt: updatedAt
  });

  return {
    order: updatedOrder,
    outboxItem
  };
}

/**
 * Группирует активные доставки по районам и задает порядок точек объезда
 */
export function buildDeliveryRouteSheet(orders = []) {
  const deliveries = (orders || []).filter(
    (o) =>
      !o.deleted_at &&
      o.order_type === "delivery" &&
      ["confirmed", "in_progress", "in_delivery"].includes(o.status)
  );

