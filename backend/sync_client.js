// Клиент отправки оффлайн-очереди на облачный сервер и приема подтверждений
// Соединяет локальную очередь устройства (sync_manager.js) с сервером синхронизации

import { buildSyncBatch, applySyncServerResponse } from "../mobile/db/sync_manager.js";

/**
 * Отправляет очередную порцию изменений из локальной очереди на сервер
 * и возвращает очищенную/обновленную очередь для сохранения в локальной базе
 */
export async function flushOfflineOutbox({
  outboxRows = [],
  endpointUrl,
  authToken = null,
  batchSize = 50,
  timeoutMs = 10000,
  fetchImpl = globalThis.fetch
}) {
  if (!endpointUrl || typeof endpointUrl !== "string") {
    throw new Error("Не указан адрес сервера синхронизации (endpointUrl).");
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("Сетевой клиент fetch недоступен в текущем окружении.");
  }

  const batch = buildSyncBatch(outboxRows, batchSize);
  if (batch.items.length === 0) {
    return {
      skipped: true,
      reason: "empty_outbox",
      batchId: null,
      processedIds: [],
      remainingOutbox: outboxRows || [],
      serverCursor: null
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = {
      "Content-Type": "application/json"
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const response = await fetchImpl(endpointUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(batch),
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`Сервер синхронизации вернул статус ${response.status}`);
    }

    const serverResult = await response.json();
    const applied = applySyncServerResponse(outboxRows, serverResult);

    return {
      skipped: false,
      batchId: batch.batchId,
      processedIds: applied.processedIds,
      remainingOutbox: applied.remainingOutbox,
      serverCursor: applied.serverCursor
    };
  } finally {
    clearTimeout(timer);
  }
}
