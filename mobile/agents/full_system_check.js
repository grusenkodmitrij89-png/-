// Расширенная автопроверка всех модулей данных, экранов, синхронизации, резервных копий и 6 ИИ-агентов

import assert from "node:assert/strict";
import { applyDeliveryNoteToItem, deductStockForSale, findLowStockItems } from "../db/stock_manager.js";
import { recordFinancialTransaction, updateCounterpartyBalance, evaluateCashflowAndDebts } from "../db/finance_manager.js";
import { createBusinessOrder, updateOrderState, buildDeliveryRouteSheet } from "../db/orders_manager.js";
import { createBusinessTask, setTaskStatus, evaluateShiftTasks } from "../db/tasks_manager.js";
import { createCounterparty, findCounterparties } from "../db/counterparties_manager.js";
import { createOutboxItem } from "../db/sync_manager.js";
import { selectPrunableDeletedRecords, buildLocalBackupSnapshot, validateBackupSnapshot } from "../db/archive_manager.js";
import { flushOfflineOutbox } from "../../backend/sync_client.js";
import { applyInboundSyncChanges } from "../../backend/inbound_sync.js";
import { runFullSyncCycle } from "../../backend/full_sync_cycle.js";
import { parseBusinessCommand } from "./command_parser.js";
import { approveAgentProposal, rejectAgentProposal } from "./proposal_executor.js";
import { buildAgentProposal, AGENT_NAMES } from "./agent_router.js";
import { validateQuarterTransactions } from "../tax_engine/tax_validator.js";
import { buildFinanceAndTaxScreenState } from "../screens/finance_tax_screen.js";
import { buildStockScreenState, buildOperationsScreenState, buildAgentsScreenState } from "../screens/operations_stock_agents_screen.js";
import { getBusinessModeConfig, BUSINESS_MODES } from "../screens/business_modes.js";
import { buildExecutiveSummary } from "../screens/executive_summary.js";

// 1. Склад: приемка, списание и поиск позиций на закупку
const baseItem = {
  id: "item_1",
  name: "Кофе зерновой 1 кг",
  item_type: "product",
  stock_qty: 2,
  min_stock_qty: 5,
  cost_price: 500,
  sale_price: 900
};
const afterReceipt = applyDeliveryNoteToItem(baseItem, { qty: 10, unitCost: 700 });
assert.equal(afterReceipt.item.stock_qty, 12);
assert.equal(afterReceipt.item.cost_price, 666.67);

const afterSale = deductStockForSale(afterReceipt.item, { qty: 9 });
assert.equal(afterSale.item.stock_qty, 3);
const lowStock = findLowStockItems([afterSale.item]);
assert.equal(lowStock.length, 1);

// 2. Клиенты и финансы: долги, транзакции и кассовый разрыв
const cpRes = createCounterparty({ id: "cp_1", name: "Иван Петров", balance: 4000, lastContactAt: 1000 });
assert.equal(findCounterparties([cpRes.counterparty], "Иван").length, 1);
const cpUpdated = updateCounterpartyBalance(cpRes.counterparty, { amountDelta: -4000 });
assert.equal(cpUpdated.counterparty.balance, 0);

const txIncome = recordFinancialTransaction({
  id: "tx_100",
  direction: "income",
  category: "sales",
  amount: 50000,
  isTaxable: true,
  hasProofDoc: true,
  occurredAt: new Date(Date.UTC(2026, 9, 10)).getTime()
});
const txExpense = recordFinancialTransaction({
  id: "tx_101",
  direction: "expense",
  category: "rent",
  amount: 15000,
  isTaxable: true,
  hasProofDoc: true,
  occurredAt: new Date(Date.UTC(2026, 9, 15)).getTime()
});
const cashState = evaluateCashflowAndDebts({
  transactions: [txIncome.transaction, txExpense.transaction],
  counterparties: [cpUpdated.counterparty],
  upcomingExpenses: 10000,
  safetyBuffer: 20000
});
assert.equal(cashState.currentCash, 35000);
assert.equal(cashState.cashGapRisk, false);

// 3. Проверка налоговых операций за квартал
const validation = validateQuarterTransactions([txIncome.transaction, txExpense.transaction], 2026, 4);
assert.equal(validation.canBuildDraft, true);
assert.equal(validation.errorCount, 0);

// 4. Заказы, доставки и задачи смены
const orderRes
