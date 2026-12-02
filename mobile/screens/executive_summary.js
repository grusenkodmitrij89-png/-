// Единая управленческая сводка по бизнесу и 6 ИИ-агентам
// Собирает ключевые показатели для быстрого обзора в оффлайн-режиме

import { buildPulseScreenState } from "./app_state_demo.js";
import { buildStockScreenState, buildOperationsScreenState, buildAgentsScreenState } from "./operations_stock_agents_screen.js";
import { evaluateCashflowAndDebts } from "../db/finance_manager.js";
import { auditQuarterReadiness } from "../tax_engine/tax_calculator.js";

/**
 * Формирует единую управленческую сводку и текстовый отчет для владельца бизнеса
 */
export function buildExecutiveSummary({
  modeConfig,
  transactions = [],
  counterparties = [],
  items = [],
  orders = [],
  tasks = [],
  proposals = [],
  outbox = [],
  upcomingExpenses = 0,
  safetyBuffer = 0,
  year = 2026,
  quarter = 4,
  nowMs = Date.now()
}) {
  const pulse = buildPulseScreenState({ transactions, proposals, outbox });
  const cashflow = evaluateCashflowAndDebts({
    transactions,
    counterparties,
    upcomingExpenses,
    safetyBuffer
  });
  const stock = buildStockScreenState(items);
  const operations = buildOperationsScreenState({ orders, tasks, nowMs });
  const agents = buildAgentsScreenState(proposals);
  const taxAudit = auditQuarterReadiness(transactions, year, quarter);

  const reportLines = [
    `СВОДКА ПО БИЗНЕСУ (${modeConfig?.title || "Универсальный режим"})`,
    `Период квартальной проверки: ${year} Q${quarter}`,
    ``,
    `Деньги:`,
    `- Выручка: ${pulse.metrics.revenue} ₽ | Расходы: ${pulse.metrics.expenses} ₽`,
    `- Остаток средств: ${cashflow.currentCash} ₽ | Очередь оффлайн-синхронизации: ${pulse.offlineQueueCount}`,
    cashflow.cashGapRisk ? `- РИСК КАССОВОГО РАЗРЫВА: ${cashflow.warningMessage}` : `- Риска кассового разрыва не выявлено.`,
    ``,
    `Склад и операции:`,
    `- Позиций в каталоге: ${stock.totalItemsCount} | Требуют закупки: ${stock.lowStockCount}`,
    `- Активных заказов: ${operations.ordersCount} | Точек доставки в маршруте: ${operations.deliveryRoute.totalStops}`,
    `- Задач открыто: ${operations.tasksSummary.openCount} | Просрочено: ${operations.tasksSummary.overdueCount} | Выполнено: ${operations.tasksSummary.doneCount}`,
    ``,
    `6 ИИ-агентов и налоги:`,
    `- Предложений на согласовании: ${pulse.pendingAgentProposalsCount}`,
    `- Готовность квартальной декларации: ${taxAudit.isReadyForDraft ? "да" : "требует проверки"} (замечаний: ${taxAudit.warnings.length})`
  ];

  return {
    mode: modeConfig?.id || "universal",
    pulse,
    cashflow,
    stock,
    operations,
    agents,
    taxAudit,
    readableReport: reportLines.join("\n")
  };
}
