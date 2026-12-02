// Менеджер оффлайн-очереди и синхронизации (оффлайн-первый режим)
// Гарантирует, что данные не пропадут без интернета и не задвоятся при появлении связи

export function createOutboxItem({
  id,
  entityTable,
  entityId,
  operation, // 'insert' | 'update' | 'delete'
  delta = {},
  createdAt = Date.now()
}) {
  if (!entityTable || !entityId || !operation) {
    throw new Error("Не указаны таблица, идентификатор записи или тип операции для очереди синхронизации.");
  }

  return {
    id: id || `outbox_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    entity_table: entityTable,
    entity_id: entityId,
    operation,
    delta_json: JSON.stringify(delta),
    created_at: createdAt,
    attempts: 0,
    last_error: null
  };
}

/**
 * Формирует пакет изменений для отправки на сервер при наличии интернета
 */
export function buildSyncBatch(outboxRows, batchSize = 50) {
  const pendingRows = (outboxRows || [])
    .filter((row) => row.operation && row.entity_table && row.entity_id)
    .sort((a, b) => a.created_at - b.created_at)
    .slice(0, batchSize);

  return {
    batchId: `batch_${Date.now()}`,
    sentAt: new Date().toISOString(),
    items: pendingRows.map((row) => ({
      outboxId: row.id,
      table: row.entity_table,
      recordId: row.entity_id,
      operation: row.operation,
      delta: safeParseJson(row.delta_json),
      createdAt: row.created_at
    }))
  };
}

/**
 * Обрабатывает ответ сервера после синхронизации:
 * удаляет успешно отправленные записи из очереди и помечает ошибки для повтора
 */
export function applySyncServerResponse(outboxRows, serverResult = {}) {
  const syncedIds = new Set(serverResult.syncedOutboxIds || []);
  const failedMap = new Map(
    (serverResult.failedItems || []).map((item) => [item.outboxId, item.error || "Ошибка синхронизации"])
  );

  const remainingOutbox = [];
  const processedIds = [];

  for (const row of outboxRows || []) {
    if (syncedIds.has(row.id)) {
      processedIds.push(row.id);
      continue;
    }

    if (failedMap.has(row.id)) {
      remainingOutbox.push({
        ...row,
        attempts: Number(row.attempts || 0) + 1,
        last_error: failedMap.get(row.id)
      });
    } else {
      remainingOutbox.push(row);
    }
  }

  return {
    processedIds,
    remainingOutbox,
    serverCursor: serverResult.nextCursor || null
  };
}

function safeParseJson(text) {
  if (!text || typeof text !== "string") return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}
