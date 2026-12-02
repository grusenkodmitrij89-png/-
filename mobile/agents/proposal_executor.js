// Исполнитель решений пользователя по предложениям 6 ИИ-агентов
// Работает в оффлайн-режиме и фиксирует изменения в очереди синхронизации

import { createOutboxItem } from "../db/sync_manager.js";

/**
 * Применяет одобрение предложения от агента:
 * обновляет статус предложения, готовит полезную нагрузку и кладет событие в очередь отправки
 */
export function approveAgentProposal(proposal, resolvedAt = Date.now()) {
  if (!proposal || !proposal.id) {
    throw new Error("Не передано предложение агента для подтверждения.");
  }

  let parsedPayload = {};
  if (proposal.payload_json) {
    try {
      parsedPayload =
        typeof proposal.payload_json === "string"
          ? JSON.parse(proposal.payload_json)
          : proposal.payload_json;
    } catch {
      parsedPayload = {};
    }
  }

  const updatedProposal = {
    ...proposal,
    status: "executed",
    resolved_at: resolvedAt
  };

  const outboxItem = createOutboxItem({
    entityTable: "agent_proposals",
    entityId: proposal.id,
    operation: "update",
    delta: {
      status: "executed",
      resolved_at: resolvedAt,
      action_type: proposal.action_type,
      payload: parsedPayload
    },
    createdAt: resolvedAt
  });

  return {
    proposal: updatedProposal,
    outboxItem,
    executedAction: {
      agentName: proposal.agent_name,
      actionType: proposal.action_type,
      payload: parsedPayload
    }
  };
}

/**
 * Отклоняет предложение агента без запуска действия в учете
 */
export function rejectAgentProposal(proposal, reason = "", resolvedAt = Date.now()) {
  if (!proposal || !proposal.id) {
    throw new Error("Не передано предложение агента для отклонения.");
  }

  const updatedProposal = {
    ...proposal,
    status: "rejected",
    resolved_at: resolvedAt,
    rejection_reason: reason || null
  };

  const outboxItem = createOutboxItem({
    entityTable: "agent_proposals",
    entityId: proposal.id,
    operation: "update",
    delta: {
      status: "rejected",
      resolved_at: resolvedAt,
      rejection_reason: reason || null
    },
    createdAt: resolvedAt
  });

  return {
    proposal: updatedProposal,
    outboxItem
  };
}
