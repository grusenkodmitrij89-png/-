// Серверные обработчики синхронизации оффлайн-очереди и запросов к 6 ИИ-агентам

import { resolveAgentForInput, buildAgentProposal, AGENT_NAMES } from "../../mobile/agents/agent_router.js";
import { auditQuarterReadiness, prepareQuarterlyDeclaration } from "../../mobile/tax_engine/tax_calculator.js";

/**
 * Обрабатывает пакет изменений из оффлайн-очереди (outbox) устройства
 * Идемпотентен по outboxId: повторная отправка того же пакета не создаст дублей
 */
export async function handleSyncBatch({ batch, alreadyProcessedIds = new Set(), persistDelta }) {
  if (!batch || !Array.isArray(batch.items)) {
    throw new Error("Некорректный формат пакета синхронизации.");
  }

  const syncedOutboxIds = [];
  const failedItems = [];

  for (const item of batch.items) {
    if (!item || !item.outboxId) {
      continue;
    }

    if (alreadyProcessedIds.has(item.outboxId)) {
      syncedOutboxIds.push(item.outboxId);
      continue;
    }

    try {
      if (typeof persistDelta === "function") {
        await persistDelta(item);
      }
      alreadyProcessedIds.add(item.outboxId);
      syncedOutboxIds.push(item.outboxId);
    } catch (err) {
      failedItems.push({
        outboxId: item.outboxId,
        error: err && err.message ? err.message : "Ошибка сохранения на сервере"
      });
    }
  }

  return {
    batchId: batch.batchId || null,
    syncedOutboxIds,
    failedItems,
    nextCursor: Date.now()
  };
}

/**
 * Обрабатывает запрос к системе из 6 ИИ-агентов (голосовой ввод, фото накладной, квартальная декларация)
 */
export async function handleAgentRequest({
  text = "",
  source = "manual",
  explicitAgent = null,
  transactions = [],
  year = 2026,
  quarter = 4,
  taxRegime = "usn_6",
  deductibleContributions = 0
}) {
  const agentName = resolveAgentForInput({ text, source, explicitAgent });

  if (agentName === AGENT_NAMES.TAX) {
    const readiness = auditQuarterReadiness(transactions, year, quarter);
    const declarationDraft = prepareQuarterlyDeclaration({
      transactions,
      year,
      quarter,
      taxRegime,
      deductibleContributions
    });

    const proposal = buildAgentProposal({
      agentName: AGENT_NAMES.TAX,
      title: `Квартальная декларация: ${declarationDraft.period}`,
      summary: readiness.isReadyForDraft
        ? `Данные проверены. Предварительный налог: ${declarationDraft.summary.estimatedTaxPayable} ₽`
        : `Есть предупреждения (${readiness.warnings.length}). Черновик собран, предварительный налог: ${declarationDraft.summary.estimatedTaxPayable} ₽`,
      actionType: "generate_quarterly_declaration",
      payload: {
        readiness,
        declarationDraft
      }
    });

    return {
      agentName,
      requiresApproval: true,
      proposal,
      declarationDraft
    };
  }

  const proposal = buildAgentProposal({
    agentName,
    title: `Задача для ${agentName}`,
    summary: text ? `Обработан запрос: ${text}` : `Запущена проверка по источнику: ${source}`,
    actionType: "review_and_apply",
    payload: {
      inputText: text,
      source
    }
  });

  return {
    agentName,
    requiresApproval: true,
    proposal
  };
}
