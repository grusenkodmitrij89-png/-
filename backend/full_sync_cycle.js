// Полный цикл синхронизации при появлении сети:
// 1) отправляет локальную очередь (outbox) на сервер и очищает подтвержденные записи
// 2) принимает входящие серверные изменения и безопасно сливает их с локальной базой

import { flushOfflineOutbox } from "./sync_client.js";
import { applyInboundSyncChanges } from "./inbound_sync.js";

/**
 * Выполняет полный цикл синхронизации (исходящая очередь + входящие изменения)
 */
export async function runFullSyncCycle({
  outboxRows = [],
  localStore = {},
  cursor = 0,
  pushEndpointUrl,
  pullEndpointUrl = null,
  authToken = null,
  batchSize = 50,
  timeoutMs = 10000,
  fetchImpl = globalThis.fetch,
  nowMs = Date.now()
}) {
  const pushResult = await flushOfflineOutbox({
    outboxRows,
    endpointUrl: pushEndpointUrl,
    authToken,
    batchSize,
    timeoutMs,
    fetchImpl
  });

  let nextCursor = pushResult.serverCursor ?? cursor;
  let mergedStore = { ...localStore };
  let pullSummary = {
    inserted: 0,
    updated: 0,
    keptLocal: 0,
    skipped: 0
  };

  if (pullEndpointUrl && typeof fetchImpl === "function") {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers = {
        "Content-Type": "application/json"
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const separator = pullEndpointUrl.includes("?") ? "&" : "?";
      const urlWithCursor = `${pullEndpointUrl}${separator}cursor=${encodeURIComponent(String(nextCursor ?? 0))}`;

      const pullResponse = await fetchImpl(urlWithCursor, {
        method: "GET",
        headers,
        signal: controller.signal
      });

      if (!pullResponse.ok) {
        throw new Error(`Сервер входящих изменений вернул статус ${pullResponse.status}`);
      }

      const pullPayload = await pullResponse.json();
      const applied = applyInboundSyncChanges({
        changes: pullPayload.changes || {},
        localStore: mergedStore,
        nextCursor: pullPayload.nextCursor ?? nextCursor,
        nowMs
      });

      mergedStore = applied.mergedStore;
      pullSummary = applied.summary;
      nextCursor = applied.serverCursor;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    pushedCount: pushResult.processedIds.length,
    remainingOutbox: pushResult.remainingOutbox,
    mergedStore,
    pullSummary,
    cursor: nextCursor
  };
}
