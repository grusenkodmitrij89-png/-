// Полный цикл оффлайн-синхронизации:
// 1) отправляет локальную очередь outbox на сервер с Bearer-токеном
// 2) забирает входящие изменения с сервера по cursor и объединяет их с локальным состоянием

import { flushOfflineOutbox } from "./sync_client.js";
import { applyInboundSyncChanges } from "./inbound_sync.js";

function buildAuthHeaders(authToken) {
  const headers = {
    "Content-Type": "application/json"
  };

  if (authToken && String(authToken).trim().length > 0) {
    headers.Authorization = `Bearer ${String(authToken).trim()}`;
  }

  return headers;
}

async function fetchInboundChanges({ pullEndpointUrl, cursor, authToken, timeoutMs, fetchImpl }) {
  if (!pullEndpointUrl || typeof pullEndpointUrl !== "string") {
    throw new Error("Не указан корректный URL pull-эндпоинта синхронизации.");
  }

  const separator = pullEndpointUrl.includes("?") ? "&" : "?";
  const urlWithCursor = `${pullEndpointUrl}${separator}cursor=${encodeURIComponent(String(cursor ?? 0))}`;

  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(urlWithCursor, {
      method: "GET",
      headers: buildAuthHeaders(authToken),
      signal: controller.signal
    });

    let bodyData = null;
    try {
      bodyData = await response.json();
    } catch {
      bodyData = null;
    }

    if (!response.ok) {
      const serverMsg = bodyData && (bodyData.error || bodyData.message)
        ? String(bodyData.error || bodyData.message)
        : `HTTP ${response.status} ${response.statusText || ""}`.trim();
      const err = new Error(`Ошибка получения изменений (${response.status}): ${serverMsg}`);
      err.status = response.status;
      err.responseData = bodyData;
      throw err;
    }

    return bodyData || {};
  } catch (err) {
    if (err && err.name === "AbortError") {
      const timeoutErr = new Error(`Превышено время ожидания при загрузке изменений (${timeoutMs} мс).`);
      timeoutErr.code = "SYNC_PULL_TIMEOUT";
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timerId);
  }
}

/**
 * Выполняет полный цикл push + pull синхронизации с обработкой ошибок сети
 */
export async function runFullSyncCycle({
  outboxRows = [],
  localStore = {},
  cursor = 0,
  pushEndpointUrl,
  pullEndpointUrl,
  authToken = "",
  timeoutMs = 15000,
  batchSize = 50,
  fetchImpl = fetch
}) {
  const safeOutbox = Array.isArray(outboxRows) ? [...outboxRows] : [];

  try {
    const flushRes = await flushOfflineOutbox({
      outboxRows: safeOutbox,
      endpointUrl: pushEndpointUrl,
      authToken,
      timeoutMs,
      batchSize,
      fetchImpl
    });

    const effectiveCursor = flushRes.nextCursor !== null && flushRes.nextCursor !== undefined
      ? flushRes.nextCursor
      : cursor;

    const pullData = await fetchInboundChanges({
      pullEndpointUrl,
      cursor: effectiveCursor,
      authToken,
      timeoutMs,
      fetchImpl
    });

    const nextCursor = pullData.nextCursor !== undefined && pullData.nextCursor !== null
      ? pullData.nextCursor
      : effectiveCursor;

    const merged = applyInboundSyncChanges({
      localStore,
      changes: pullData.changes || {},
      nextCursor
    });

    return {
      ok: true,
      pushedCount: flushRes.processedIds.length,
      processedIds: flushRes.processedIds,
      remainingOutbox: flushRes.remainingOutbox,
      store: merged.store,
      pullSummary: merged.summary,
      cursor: merged.serverCursor,
      error: null
    };
  } catch (err) {
    return {
      ok: false,
      pushedCount: 0,
      processedIds: [],
      remainingOutbox: safeOutbox,
      store: localStore,
      pullSummary: null,
      cursor,
      error: {
        message: err && err.message ? err.message : "Неизвестная ошибка синхронизации",
        status: err && err.status ? err.status : null,
        code: err && err.code ? err.code : "SYNC_NETWORK_ERROR"
      }
    };
  }
}
