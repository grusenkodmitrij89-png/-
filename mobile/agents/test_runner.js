// Автопроверка логики 6 ИИ-агентов, оффлайн-очереди и квартальной декларации

import assert from "node:assert/strict";
import { resolveAgentForInput, AGENT_NAMES } from "./agent_router.js";
import { createOutboxItem, buildSyncBatch, applySyncServerResponse } from "../db/sync_manager.js";
import { prepareQuarterlyDeclaration } from "../tax_engine/tax_calculator.js";
import { runSampleBusinessFlow } from "../screens/app_state_demo.js";

// 1. Проверяем маршрутизацию запросов к 6 агентам
assert.equal(resolveAgentForInput({ text: "остатки на складе и закупка" }), AGENT_NAMES.STOCK);
assert.equal(resolveAgentForInput({ text: "кассовый разрыв и чистая прибыль" }), AGENT_NAMES.FINANCE);
assert.equal(resolveAgentForInput({ text: "запись клиента на услугу" }), AGENT_NAMES.SALES);
assert.equal(resolveAgentForInput({ text: "задача закрыть смену" }), AGENT_NAMES.OPS);
assert.equal(resolveAgentForInput({ text: "маршрут доставки курьеру" }), AGENT_NAMES.ROUTE);
assert.equal(resolveAgentForInput({ text: "сформируй декларацию за квартал" }), AGENT_NAMES.TAX);

// 2. Проверяем работу оффлайн-очереди и подтверждение сервером
const outboxItem = createOutboxItem({
  entityTable: "orders",
  entityId: "ord_101",
  operation: "insert",
  delta: { total_amount: 12500 }
});

const batch = buildSyncBatch([outboxItem]);
assert.equal(batch.items.length, 1);

const syncResult = applySyncServerResponse([outboxItem], {
  syncedOutboxIds: [outboxItem.id],
  nextCursor: 123456
});
assert.equal(syncResult.remainingOutbox.length, 0);
assert.equal(syncResult.processedIds.length, 1);

// 3. Проверяем квартальный расчет налога и декларации
const taxDraft = prepareQuarterlyDeclaration({
  transactions: [
    {
      id: "t1",
      direction: "income",
      category: "sales",
      amount: 100000,
      is_taxable: 1,
      has_proof_doc: 1,
      occurred_at: new Date(Date.UTC(2026, 0, 15)).getTime()
    }
  ],
  year: 2026,
  quarter: 1,
  taxRegime: "usn_6",
  deductibleContributions: 1000
});
assert.equal(taxDraft.summary.estimatedTaxPayable, 5000);

// 4. Проверяем связку экранов и сценария
const demo = runSampleBusinessFlow();
assert.equal(demo.pulse.pendingAgentProposalsCount, 1);

console.log("Все проверки пройдены успешно: 6 агентов, оффлайн-очередь и квартальная декларация работают.");
