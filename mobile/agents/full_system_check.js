// Расширенная автопроверка всех модулей данных, экранов, синхронизации, резервных копий и 6 ИИ-агентов

import assert from "node:assert/strict";
import { applyDeliveryNoteToItem, deductStockForSale, findLowStockItems } from "../db/stock_manager.js";
import { recordFinancialTransaction, updateCounterpartyBalance, evaluateCashflowAndDebts } from "../db/finance_manager.js";
import { createBusinessOrder, updateOrderState, buildDeliveryRouteSheet } from "../db/orders_manager.js";
import { createBusinessTask, setTaskStatus, evaluateShiftTasks } from "../db/tasks_manager.js";
import { createCounterparty, findCounterparties } from "../db/counterparties_manager.js";
import { createOutboxItem } from "../db/sync_manager.js";
import { selectPrunableDeletedRecords, buildLocalBackupSnapshot, validateBackupSnapshot } from "../db/archive_manager.js";
import { restoreFromBackupSnapshot } from "../db/restore_manager.js";
import { flushOfflineOutbox } from "../../backend/sync_client.js";
import { applyInboundSyncChanges } from "../../backend/inbound_sync.js";
import { runFullSyncCycle } from "../../backend/full_sync_cycle.js";
import { runSyncForUi } from "../../backend/sync_runner.js";
import { parseBusinessCommand } from "./command_parser.js";
import { approveAgentProposal, rejectAgentProposal } from "./proposal_executor.js";
import { buildAgentProposal, AGENT_NAMES } from "./agent_router.js";
import { executeAgentProposalAction } from "./agent_actions_hub.js";
import { evaluateReleaseReadiness } from "./release_readiness.js";
import { validateQuarterTransactions } from "../tax_engine/tax_validator.js";
import { buildFinanceAndTaxScreenState } from "../screens/finance_tax_screen.js";
import { buildStockScreenState, buildOperationsScreenState, buildAgentsScreenState } from "../screens/operations_stock_agents_screen.js";
import { getBusinessModeConfig, BUSINESS_MODES } from "../screens/business_modes.js";
import { buildExecutiveSummary } from "../screens/executive_summary.js";
import { runGlobalBusinessSearch } from "../screens/global_search.js";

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
const orderRes = createBusinessOrder({
  id: "ord_1",
  orderType: "delivery",
  status: "confirmed",
  deliveryAddress: "ул. Садовая, 12",
  deliveryZone: "Центр",
  scheduledAt: 2000,
  items: [{ titleSnapshot: "Кофе зерновой 1 кг", qty: 2, unitPrice: 900 }]
});
const orderDone = updateOrderState(orderRes.order, { status: "completed", paidAmountDelta: 1800 });
assert.equal(orderDone.order.paid_amount, 1800);

const routeSheet = buildDeliveryRouteSheet([orderRes.order]);
assert.equal(routeSheet.totalStops, 1);

const taskRes = createBusinessTask({ id: "t_1", title: "Проверить витрину", dueAt: 100 });
const shiftEval = evaluateShiftTasks([taskRes.task], 500);
assert.equal(shiftEval.summary.overdueCount, 1);
const taskDone = setTaskStatus(shiftEval.tasks[0], "done");
assert.equal(taskDone.task.status, "done");

// 5. Разбор команды, подтверждение и исполнение предложений агентов
const parsedTax = parseBusinessCommand("Сформируй декларацию за 4 квартал 2026 года");
assert.equal(parsedTax.agentName, AGENT_NAMES.TAX);
assert.equal(parsedTax.extracted.quarter, 4);
assert.equal(parsedTax.extracted.year, 2026);

const prop = buildAgentProposal({
  agentName: AGENT_NAMES.TAX,
  title: "Декларация 4 квартал",
  summary: "Готов черновик",
  actionType: "generate_quarterly_declaration",
  payload: { year: 2026, quarter: 4 }
});
const approved = approveAgentProposal(prop);
assert.equal(approved.proposal.status, "executed");
const rejected = rejectAgentProposal(prop, "Перепроверить чеки");
assert.equal(rejected.proposal.status, "rejected");

const stockProp = buildAgentProposal({
  agentName: AGENT_NAMES.STOCK,
  title: "Приемка кофе",
  summary: "Принять 5 шт.",
  actionType: "receive_stock",
  payload: { itemId: "item_1", qty: 5, unitCost: 650 }
});
const hubStockExec = executeAgentProposalAction({
  proposal: stockProp,
  store: { items: [afterSale.item], outbox: [] }
});
assert.equal(hubStockExec.ok, true);
assert.equal(hubStockExec.store.items[0].stock_qty, 8);
assert.equal(hubStockExec.store.outbox.length, 1);

const hubTaxExec = executeAgentProposalAction({
  proposal: prop,
  store: { transactions: [txIncome.transaction, txExpense.transaction] }
});
assert.equal(hubTaxExec.ok, true);
assert.ok(hubTaxExec.artifact.readableSummary.includes("ЧЕРНОВИК КВАРТАЛЬНОЙ ДЕКЛАРАЦИИ"));

// 6. Экраны, режимы бизнеса, быстрый поиск и управленческая сводка
const modeCfg = getBusinessModeConfig(BUSINESS_MODES.RETAIL_STOCK);
assert.equal(modeCfg.primaryScreen, "Склад");

const stockScreen = buildStockScreenState([afterSale.item]);
assert.equal(stockScreen.lowStockCount, 1);

const opsScreen = buildOperationsScreenState({ orders: [orderRes.order], tasks: [taskDone.task], nowMs: 600 });
assert.equal(opsScreen.ordersCount, 1);

const agentsScreen = buildAgentsScreenState([approved.proposal]);
assert.equal(agentsScreen.agents.length, 6);

const finTaxScreen = buildFinanceAndTaxScreenState({
  transactions: [txIncome.transaction, txExpense.transaction],
  counterparties: [cpUpdated.counterparty],
  year: 2026,
  quarter: 4,
  taxRegime: "usn_6",
  includeDeclarationDraft: true
});
assert.ok(finTaxScreen.declarationExport.readableSummary.includes("ЧЕРНОВИК КВАРТАЛЬНОЙ ДЕКЛАРАЦИИ"));

const searchRes = runGlobalBusinessSearch("Кофе", {
  items: [afterSale.item],
  counterparties: [cpUpdated.counterparty],
  orders: [orderRes.order],
  tasks: [taskDone.task],
  transactions: [txIncome.transaction, txExpense.transaction]
});
assert.equal(searchRes.totalMatches, 2);

const outboxSample = createOutboxItem({
  entityTable: "tasks",
  entityId: taskDone.task.id,
  operation: "update",
  delta: { status: "done" }
});

const summary = buildExecutiveSummary({
  modeConfig: modeCfg,
  transactions: [txIncome.transaction, txExpense.transaction],
  counterparties: [cpUpdated.counterparty],
  items: [afterSale.item],
  orders: [orderRes.order],
  tasks: [taskDone.task],
  proposals: [approved.proposal],
  outbox: [outboxSample],
  year: 2026,
  quarter: 4,
  nowMs: 600
});
assert.ok(summary.readableReport.includes("СВОДКА ПО БИЗНЕСУ"));

// 7. Архивация, резервная копия и восстановление локальных данных
const oldDeletedTask = {
  ...taskDone.task,
  deleted_at: 1000,
  sync_status: "synced"
};
const prunable = selectPrunableDeletedRecords([oldDeletedTask], {
  retentionDays: 30,
  nowMs: 1000 + 31 * 24 * 60 * 60 * 1000
});
assert.equal(prunable.length, 1);

const backupSnapshot = buildLocalBackupSnapshot({
  businessMode: BUSINESS_MODES.RETAIL_STOCK,
  items: [afterSale.item],
  counterparties: [cpUpdated.counterparty],
  orders: [orderRes.order],
  transactions: [txIncome.transaction, txExpense.transaction],
  tasks: [taskDone.task],
  proposals: [approved.proposal],
  outbox: [outboxSample]
});
const backupCheck = validateBackupSnapshot(backupSnapshot);
assert.equal(backupCheck.valid, true);

const mergedRestore = restoreFromBackupSnapshot({
  snapshot: backupSnapshot,
  currentStore: {
    tasks: [{ ...taskDone.task, title: "Более свежая задача", updated_at: Date.now() + 999999 }]
  },
  mode: "merge"
});
assert.equal(mergedRestore.store.tasks[0].title, "Более свежая задача");

const replacedRestore = restoreFromBackupSnapshot({
  snapshot: backupSnapshot,
  currentStore: { tasks: [] },
  mode: "replace"
});
assert.equal(replacedRestore.counts.tasks, 1);

// 8. Проверка готовности проекта на диске
const readiness = evaluateReleaseReadiness();
assert.equal(readiness.ready, true);
assert.equal(readiness.totalPresent, readiness.totalExpected);

// 9. Слияние входящих серверных изменений с защитой свежих локальных правок
const inboundMerge = applyInboundSyncChanges({
  localStore: {
    tasks: [
      { id: "t_local_newer", title: "Локальная правка", status: "done", sync_status: "pending", updated_at: 5000 }
    ]
  },
  changes: {
    tasks: [
      { id: "t_local_newer", title: "Старая версия с сервера", status: "open", updated_at: 2000 },
      { id: "t_from_server", title: "Новая задача с сервера", status: "open", updated_at: 6000 }
    ]
  },
  nextCursor: 1500
});
assert.equal(inboundMerge.summary.keptLocal, 1);
assert.equal(inboundMerge.summary.inserted, 1);
assert.equal(inboundMerge.serverCursor, 1500);

// 10. Проверка клиента облачной отправки, цикла синхронизации, retry, 401 и UI-раннера
async function runAsyncChecks() {
  const flushResult = await flushOfflineOutbox({
    outboxRows: [outboxSample],
    endpointUrl: "https://example.local/api/sync",
    fetchImpl: async (_url, options) => {
      const parsedBody = JSON.parse(options.body);
      return {
        ok: true,
        json: async () => ({
          syncedOutboxIds: parsedBody.items.map((i) => i.outboxId),
          nextCursor: 999
        })
      };
    }
  });

  assert.equal(flushResult.processedIds.length, 1);
  assert.equal(flushResult.remainingOutbox.length, 0);

  let pushAttempts = 0;
  let pullAttempts = 0;

  const cycleResult = await runFullSyncCycle({
    outboxRows: [outboxSample],
    localStore: { tasks: [taskDone.task] },
    cursor: 100,
    pushEndpointUrl: "https://example.local/api/sync/push",
    pullEndpointUrl: "https://example.local/api/sync/pull",
    authToken: "test_bearer_token",
    maxRetries: 2,
    baseRetryDelayMs: 10,
    fetchImpl: async (_url, options) => {
      if (options?.method === "POST") {
        pushAttempts += 1;
        assert.equal(options.headers.Authorization, "Bearer test_bearer_token");
        if (pushAttempts === 1) {
          return {
            ok: false,
            status: 503,
            statusText: "Service Unavailable",
            json: async () => ({ error: "Temporary overload" })
          };
        }
        const parsedBody = JSON.parse(options.body);
        return {
          ok: true,
          json: async () => ({
            syncedOutboxIds: parsedBody.items.map((i) => i.outboxId),
            nextCursor: 200
          })
        };
      }

      pullAttempts += 1;
      if (pullAttempts === 1) {
        const abortErr = new Error("Aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }
      return {
        ok: true,
        json: async () => ({
          changes: {
            tasks: [
              { id: "t_remote_1", title: "Задача из облака", status: "open", updated_at: 8000 }
            ]
          },
          nextCursor: 250
        })
      };
    }
  });

  assert.equal(cycleResult.ok, true);
  assert.equal(pushAttempts, 2);
  assert.equal(pullAttempts, 2);
  assert.equal(cycleResult.pushedCount, 1);
  assert.equal(cycleResult.remainingOutbox.length, 0);
  assert.equal(cycleResult.pullSummary.inserted, 1);
  assert.equal(cycleResult.cursor, 250);

  let authFailAttempts = 0;
  const unauthResult = await runFullSyncCycle({
    outboxRows: [outboxSample],
    localStore: { tasks: [taskDone.task] },
    cursor: 250,
    pushEndpointUrl: "https://example.local/api/sync/push",
    pullEndpointUrl: "https://example.local/api/sync/pull",
    authToken: "expired_token",
    maxRetries: 2,
    baseRetryDelayMs: 10,
    fetchImpl: async () => {
      authFailAttempts += 1;
      return {
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        json: async () => ({ error: "Invalid token" })
      };
    }
  });

  assert.equal(unauthResult.ok, false);
  assert.equal(unauthResult.error.status, 401);
  assert.equal(authFailAttempts, 1);
  assert.equal(unauthResult.remainingOutbox.length, 1);
  assert.equal(unauthResult.cursor, 250);

  const notConfiguredUi = await runSyncForUi({
    store: { tasks: [taskDone.task], outbox: [outboxSample] },
    cursor: 250,
    config: {},
    env: {}
  });
  assert.equal(notConfiguredUi.ok, false);
  assert.equal(notConfiguredUi.status, "not_configured");
  assert.equal(notConfiguredUi.remainingOutbox.length, 1);

  const authErrorUi = await runSyncForUi({
    store: { tasks: [taskDone.task], outbox: [outboxSample] },
    cursor: 250,
    env: {
      SYNC_PUSH_URL: "https://example.local/api/sync/push",
      SYNC_PULL_URL: "https://example.local/api/sync/pull",
      SYNC_AUTH_TOKEN: "bad_token",
      SYNC_MAX_RETRIES: "1",
      SYNC_RETRY_DELAY_MS: "10"
    },
    fetchImpl: async () => ({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: async () => ({ error: "Token expired" })
    })
  });
  assert.equal(authErrorUi.ok, false);
  assert.equal(authErrorUi.status, "auth_error");
  assert.equal(authErrorUi.requiresAuth, true);
  assert.equal(authErrorUi.canRetry, false);
  assert.equal(authErrorUi.remainingOutbox.length, 1);

  const syncedUi = await runSyncForUi({
    store: { tasks: [taskDone.task], outbox: [outboxSample] },
    cursor: 250,
    env: {
      SYNC_PUSH_URL: "https://example.local/api/sync/push",
      SYNC_PULL_URL: "https://example.local/api/sync/pull",
      SYNC_AUTH_TOKEN: "valid_token",
      SYNC_MAX_RETRIES: "1",
      SYNC_RETRY_DELAY_MS: "10"
    },
    fetchImpl: async (_url, options) => {
      if (options?.method === "POST") {
        const parsedBody = JSON.parse(options.body);
        return {
          ok: true,
          json: async () => ({
            syncedOutboxIds: parsedBody.items.map((i) => i.outboxId),
            nextCursor: 260
          })
        };
      }
      return {
        ok: true,
        json: async () => ({
          changes: {
            tasks: [
              { id: "t_ui_synced", title: "Задача для UI", status: "open", updated_at: 9000 }
            ]
          },
          nextCursor: 270
        })
      };
    }
  });
  assert.equal(syncedUi.ok, true);
  assert.equal(syncedUi.status, "synced");
  assert.equal(syncedUi.pushedCount, 1);
  assert.equal(syncedUi.pulledCount, 1);
  assert.equal(syncedUi.remainingOutbox.length, 0);
  assert.equal(syncedUi.cursor, 270);

  console.log("Расширенная проверка пройдена: все модули, экраны, синхронизация, резервные копии и 6 ИИ-агентов готовы.");
}

runAsyncChecks().catch((err) => {
  console.error(err);
  process.exit(1);
});
