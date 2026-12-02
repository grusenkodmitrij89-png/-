// Модуль приема и слияния входящих серверных изменений с локальной базой
// Защищает свежие локальные оффлайн-правки при конфликте версий по updated_at

const SUPPORTED_TABLES = [
  "items",
  "counterparties",
  "orders",
  "order_items",
  "transactions",
  "tasks",
  "agent_proposals"
];

/**
 * Применяет один входящий серверный объект к текущей локальной записи
 * Если локальная запись новее (updated_at больше), сохраняет локальную версию
 */
export function mergeServerRecordWithLocal(localRecord, serverRecord, nowMs = Date.now()) {
  if (!serverRecord || !serverRecord.id) {
    return {
      action: "skip",
      reason: "missing_server_id",
      record: localRecord || null
    };
  }

  if (!localRecord) {
    return {
      action: "insert",
      reason: "new_from_server",
      record: {
        ...serverRecord,
        sync_status: "synced",
        updated_at: Number(serverRecord.updated_at || nowMs)
      }
    };
  }

  const localUpdatedAt = Number(localRecord.updated_at || 0);
  const serverUpdatedAt = Number(serverRecord.updated_at || 0);

  if (localRecord.sync_status === "pending" && localUpdatedAt > serverUpdatedAt) {
    return {
      action: "keep_local",
      reason: "local_pending_is_newer",
      record: localRecord
    };
  }

  if (serverUpdatedAt >= localUpdatedAt) {
    return {
      action: "update",
      reason: "server_is_newer_or_equal",
      record: {
        ...localRecord,
        ...serverRecord,
        sync_status: "synced",
        updated_at: serverUpdatedAt || nowMs
      }
    };
  }

  return {
    action: "keep_local",
    reason: "local_is_newer",
    record: localRecord
  };
}

/**
 * Обрабатывает пакет входящих изменений от сервера по всем поддерживаемым таблицам
 */
export function applyInboundSyncChanges({
  changes = {},
  localStore = {},
  nextCursor = null,
  nowMs = Date.now()
}) {
  const summary = {
    inserted: 0,
    updated: 0,
    keptLocal: 0,
    skipped: 0
  };

  const mergedStore = { ...localStore };

  for (const tableName of SUPPORTED_TABLES) {
    const incomingRows = Array.isArray(changes[tableName]) ? changes[tableName] : [];
    const currentRows = Array.isArray(localStore[tableName]) ? localStore[tableName] : [];

    const byId = new Map();
    for (const row of currentRows) {
      if (row && row.id) {
        byId.set(row.id, row);
      }
    }

    for (const srvRow of incomingRows) {
      const existing = srvRow && srvRow.id ? byId.get(srvRow.id) : null;
      const result = mergeServerRecordWithLocal(existing, srvRow, nowMs);

      if (result.action === "insert") {
        summary.inserted += 1;
        byId.set(result.record.id, result.record);
      } else if (result.action === "update") {
        summary.updated += 1;
        byId.set(result.record.id, result.record);
      } else if (result.action === "keep_local") {
        summary.keptLocal += 1;
      } else {
        summary.skipped += 1;
      }
    }

    mergedStore[tableName] = Array.from(byId.values());
  }

  return {
    mergedStore,
    summary,
    serverCursor: nextCursor
  };
}
