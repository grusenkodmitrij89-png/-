// Логика экранов «Склад», «Операции» и «Агенты»
// Собирает данные из модулей базы и агентов для отображения в интерфейсе

import { findLowStockItems } from "../db/stock_manager.js";
import { buildDeliveryRouteSheet } from "../db/orders_manager.js";
import { evaluateShiftTasks } from "../db/tasks_manager.js";

const SIX_AGENTS_LIST = [
  { id: "StockAgent", title: "Склад и закупки", focus: "Накладные, остатки, автозакупки" },
  { id: "FinanceAgent", title: "Деньги и учет", focus: "Прибыль, долги, кассовый разрыв" },
  { id: "SalesAgent", title: "Клиенты и заявки", focus: "Заказы, записи, повторные продажи" },
  { id: "OpsAgent", title: "Задачи и смены", focus: "Поручения, сроки, закрытие смены" },
  { id: "RouteAgent", title: "Логистика и маршруты", focus: "Районы, порядок объезда, оплата у двери" },
  { id: "TaxAgent", title: "Налоги и декларация", focus: "Учет квартала и декларация по запросу" }
];

/**
 * Собирает данные для экрана «Склад»
 */
export function buildStockScreenState(items = []) {
  const activeItems = (items || []).filter((item) => !item.deleted_at);
  const lowStock = findLowStockItems(activeItems);

  return {
    screenTitle: "Склад и каталог",
    totalItemsCount: activeItems.length,
    lowStockCount: lowStock.length,
    lowStockSuggestions: lowStock,
    items: activeItems
  };
}

/**
 * Собирает данные для экрана «Операции» (заказы, записи, доставки и задачи)
 */
export function buildOperationsScreenState({ orders = [], tasks = [], nowMs = Date.now() }) {
  const activeOrders = (orders || []).filter((o) => !o.deleted_at);
  const routeSheet = buildDeliveryRouteSheet(activeOrders);
  const shiftTasks = evaluateShiftTasks(tasks, nowMs);

  return {
    screenTitle: "Операции",
    ordersCount: activeOrders.length,
    orders: activeOrders,
    deliveryRoute: routeSheet,
    tasksSummary: shiftTasks.summary,
    tasks: shiftTasks.tasks
  };
}

/**
 * Собирает данные для экрана «Агенты» (все 6 агентов и очередь предложений)
 */
export function buildAgentsScreenState(proposals = []) {
  const list = proposals || [];
  const pending = list.filter((p) => p.status === "pending");
  const executed = list.filter((p) => p.status === "executed");

  const agentsWithCounts = SIX_AGENTS_LIST.map((agent) => ({
    ...agent,
    pendingCount: pending.filter((p) => p.agent_name === agent.id).length,
    executedCount: executed.filter((p) => p.agent_name === agent.id).length
  }));

  return {
    screenTitle: "ИИ-агенты",
    agents: agentsWithCounts,
    pendingProposals: pending,
    historyCount: list.length
  };
}
