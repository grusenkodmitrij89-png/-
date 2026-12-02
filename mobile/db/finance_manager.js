// Модуль учета денег, долгов контрагентов и проверки кассовых разрывов (FinanceAgent)
// Работает в оффлайн-режиме и фиксирует изменения в очереди синхронизации

import { createOutboxItem } from "./sync_manager.js";

/**
 * Создает финансовую операцию (доход или расход) и запись для оффлайн-очереди
 */
export function recordFinancialTransaction({
  id,
  orderId = null,
  counterpartyId = null,
  direction, // 'income' | 'expense'
  category = "other",
  amount,
  paymentMethod = "cash", // 'cash' | 'card' | 'sbp' | 'bank_transfer'
  isTaxable = true,
  hasProofDoc = false,
  occurredAt = Date.now(),
  updatedAt = Date.now()
}) {
  if (!["income", "expense"].includes(direction)) {
    throw new Error("Направление операции должно быть 'income' (доход) или 'expense' (расход).");
  }

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new Error("Сумма операции должна быть больше нуля.");
  }

  const transaction = {
    id: id || `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    order_id: orderId,
    counterparty_id: counterpartyId,
    direction,
    category,
    amount: Math.round(numericAmount * 100) / 100,
    payment_method: paymentMethod,
    is_taxable: isTaxable ? 1 : 0,
    has_proof_doc: hasProofDoc ? 1 : 0,
    occurred_at: occurredAt,
    updated_at: updatedAt,
    deleted_at: null,
    sync_status: "pending"
  };

  const outboxItem = createOutboxItem({
    entityTable: "transactions",
    entityId: transaction.id,
    operation: "insert",
    delta: transaction,
    createdAt: updatedAt
  });

  return {
    transaction,
    outboxItem
  };
}

/**
 * Пересчитывает баланс клиента или поставщика при оплате/отгрузке
 * balance > 0: клиент должен нам
 * balance < 0: мы должны поставщику
 */
export function updateCounterpartyBalance(counterparty, { amountDelta = 0, updatedAt = Date.now() }) {
  if (!counterparty || !counterparty.id) {
    throw new Error("Не передана карточка клиента или поставщика.");
  }

  const currentBalance = Number(counterparty.balance || 0);
  const nextBalance = Math.round((currentBalance + Number(amountDelta || 0)) * 100) / 100;

  const updatedCounterparty = {
    ...counterparty,
    balance: nextBalance,
    last_contact_at: updatedAt,
    updated_at: updatedAt,
    sync_status: "pending"
  };

  const outboxItem = createOutboxItem({
    entityTable: "counterparties",
    entityId: counterparty.id,
    operation: "update",
    delta: {
      balance: nextBalance,
      last_contact_at: updatedAt,
      updated_at: updatedAt
    },
    createdAt: updatedAt
  });

  return {
    counterparty: updatedCounterparty,
    outboxItem
  };
}

/**
 * Оценивает текущий остаток денег, долги и риск кассового разрыва
 */
export function evaluateCashflowAndDebts({
  transactions = [],
  counterparties = [],
  upcomingExpenses = 0,
  safetyBuffer = 0
}) {
  const activeTx = (transactions || []).filter((t) => !t.deleted_at);

  const incomeTotal = activeTx
    .filter((t) => t.direction === "income")
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const expenseTotal = activeTx
    .filter((t) => t.direction === "expense")
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const currentCash = Math.round((incomeTotal - expenseTotal) * 100) / 100;

  const customerReceivables = (counterparties || [])
    .filter((c) => !c.deleted_at && Number(c.balance || 0) > 0)
    .reduce((sum, c) => sum + Number(c.balance || 0), 0);

  const supplierPayables = (counterparties || [])
    .filter((c) => !c.deleted_at && Number(c.balance || 0) < 0)
    .reduce((sum, c) => sum + Math.abs(Number(c.balance || 0)), 0);

  const projectedCashAfterUpcoming =
    Math.round((currentCash - Number(upcomingExpenses || 0)) * 100) / 100;

  const cashGapRisk = projectedCashAfterUpcoming < Number(safetyBuffer || 0);

  return {
    currentCash,
    customerReceivables: Math.round(customerReceivables * 100) / 100,
    supplierPayables: Math.round(supplierPayables * 100) / 100,
    upcomingExpenses: Math.round(Number(upcomingExpenses || 0) * 100) / 100,
    projectedCashAfterUpcoming,
    cashGapRisk,
    warningMessage: cashGapRisk
      ? `Внимание: с учетом предстоящих трат остаток денег может составить ${projectedCashAfterUpcoming} ₽ (ниже порога ${Number(safetyBuffer || 0)} ₽).`
      : null
  };
}
