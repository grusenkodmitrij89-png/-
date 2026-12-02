// Модуль управления клиентами и поставщиками (SalesAgent и FinanceAgent)
// Работает в оффлайн-режиме и фиксирует изменения в очереди синхронизации

import { createOutboxItem } from "./sync_manager.js";

const VALID_TYPES = ["customer", "supplier", "both"];

/**
 * Создает карточку клиента или поставщика и ставит изменение в оффлайн-очередь
 */
export function createCounterparty({
  id,
  type = "customer",
  name,
  phone = null,
  channel = null,
  balance = 0,
  notes = null,
  createdAt = Date.now()
}) {
  if (!VALID_TYPES.includes(type)) {
    throw new Error(`Недопустимый тип контрагента: ${type}`);
  }

  const cleanName = String(name || "").trim();
  if (!cleanName) {
    throw new Error("Имя клиента или название поставщика не может быть пустым.");
  }

  const counterparty = {
    id: id || `cp_${createdAt}_${Math.random().toString(36).slice(2, 7)}`,
    type,
    name: cleanName,
    phone: phone ? String(phone).trim() : null,
    channel: channel ? String(channel).trim() : null,
    balance: Math.round(Number(balance || 0) * 100) / 100,
    last_contact_at: createdAt,
    notes: notes ? String(notes).trim() : null,
    updated_at: createdAt,
    deleted_at: null,
    sync_status: "pending"
  };

  const outboxItem = createOutboxItem({
    entityTable: "counterparties",
    entityId: counterparty.id,
    operation: "insert",
    delta: counterparty,
    createdAt
  });

  return {
    counterparty,
    outboxItem
  };
}

/**
 * Ищет клиентов и поставщиков по фрагменту имени или телефона
 */
export function findCounterparties(counterparties = [], query = "") {
  const normalizedQuery = String(query || "").trim().toLowerCase();
  const active = (counterparties || []).filter((cp) => !cp.deleted_at);

  if (!normalizedQuery) {
    return active;
  }

  return active.filter((cp) => {
    const byName = String(cp.name || "").toLowerCase().includes(normalizedQuery);
    const byPhone = String(cp.phone || "").toLowerCase().includes(normalizedQuery);
    return byName || byPhone;
  });
}

/**
 * Возвращает список клиентов с долгами и клиентов, которым давно не писали/не продавали
 */
export function getFollowupCandidates(
  counterparties = [],
  { inactiveDays = 30, nowMs = Date.now() } = {}
) {
  const inactiveThresholdMs = Number(inactiveDays || 30) * 24 * 60 * 60 * 1000;
  const activeCustomers = (counterparties || []).filter(
    (cp) => !cp.deleted_at && (cp.type === "customer" || cp.type === "both")
  );

  const debtors = activeCustomers
    .filter((cp) => Number(cp.balance || 0) > 0)
    .map((cp) => ({
      id: cp.id,
      name: cp.name,
      phone: cp.phone,
      channel: cp.channel,
      debtAmount: Math.round(Number(cp.balance || 0) * 100) / 100
    }));

  const dormantCustomers = activeCustomers
    .filter((cp) => {
      const lastContact = Number(cp.last_contact_at || 0);
      return lastContact > 0 && nowMs - lastContact >= inactiveThresholdMs;
    })
    .map((cp) => ({
      id: cp.id,
      name: cp.name,
      phone: cp.phone,
      channel: cp.channel,
      lastContactAt: cp.last_contact_at
    }));

  return {
    debtors,
    dormantCustomers
  };
}
