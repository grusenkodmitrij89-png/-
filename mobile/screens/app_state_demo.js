// Сценарий работы главных экранов и 6 ИИ-агентов для проверки логики

import { createOutboxItem, buildSyncBatch } from "../db/sync_manager.js";
import { resolveAgentForInput, buildAgentProposal, AGENT_NAMES } from "../agents/agent_router.js";
import { auditQuarterReadiness, prepareQuarterlyDeclaration } from "../tax_engine/tax_calculator.js";

/**
 * Собирает данные для главного экрана «Пульс»
 */
export function buildPulseScreenState({ transactions = [], proposals = [], outbox = [] }) {
  const incomeTotal = transactions
    .filter((t) => !t.deleted_at && t.direction === "income")
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const expenseTotal = transactions
    .filter((t) => !t.deleted_at && t.direction === "expense")
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const cashBalance = Math.round((incomeTotal - expenseTotal) * 100) / 100;
  const pendingProposals = proposals.filter((p) => p.status === "pending");

  return {
    screenTitle: "Пульс бизнеса",
    metrics: {
      revenue: incomeTotal,
      expenses: expenseTotal,
      cashBalance
    },
    pendingAgentProposalsCount: pendingProposals.length,
    pendingProposals,
    offlineQueueCount: outbox.length
  };
}

/**
 * Пример прохода по сценарию: голосовая/текстовая команда -> агент -> предложение -> оффлайн-очередь
 */
export function runSampleBusinessFlow() {
  const now = Date.now();
  const agentName = resolveAgentForInput({
    text: "Сформируй черновик квартальной декларации по налогам за 3 квартал",
    source: "manual"
  });

  const sampleTransactions = [
    {
      id: "tx_1",
      direction: "income",
      category: "sales",
      amount: 180000,
      is_taxable: 1,
      has_proof_doc: 1,
      occurred_at: new Date(Date.UTC(2026, 7, 15)).getTime()
    },
    {
      id: "tx_2",
      direction: "expense",
      category: "supplier_payout",
      amount: 65000,
      is_taxable: 1,
      has_proof_doc: 1,
      occurred_at: new Date(Date.UTC(2026, 7, 20)).getTime()
    }
  ];

  const readiness = auditQuarterReadiness(sampleTransactions, 2026, 3);
  const declarationDraft = prepareQuarterlyDeclaration({
    transactions: sampleTransactions,
    year: 2026,
    quarter: 3,
    taxRegime: "usn_6",
    deductibleContributions: 5000
  });

  const proposal = buildAgentProposal({
    agentName: agentName || AGENT_NAMES.TAX,
    title: `Квартальная декларация: ${declarationDraft.period}`,
    summary: `Налог к уплате (предварительно): ${declarationDraft.summary.estimatedTaxPayable} ₽`,
    actionType: "generate_quarterly_declaration",
    payload: declarationDraft,
    createdAt: now
  });

  const outboxItem = createOutboxItem({
    entityTable: "agent_proposals",
    entityId: proposal.id,
    operation: "insert",
    delta: proposal,
    createdAt: now
  });

  const pulse = buildPulseScreenState({
    transactions: sampleTransactions,
    proposals: [proposal],
    outbox: [outboxItem]
  });

  return {
    pulse,
    readiness,
    syncBatchPreview: buildSyncBatch([outboxItem])
  };
}
