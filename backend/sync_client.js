// Клиент отправки локальной очереди изменений (outbox) на сервер синхронизации
// Поддерживает Bearer-авторизацию, таймаут, retry с backoff при таймаутах/5xx и обработку ошибок

function buildAuthHeaders(authToken) {
  const headers = {
    "Content-Type": "application/json"
  };

  if (authToken && String(authToken).trim().length > 0) {
    headers.Authorization = `Bearer ${String(authToken).trim()}`;
  }

  return headers;
}

function isRetryableSyncError(err) {
  if (!err) return false;
  if (err.code === "SYNC_TIMEOUT" || err.name === "AbortError") return true;
  if (typeof err.status === "number" && err.status >= 500 && err.status <= 599) return true;
  if (err.status === undefined && err.name !== "SyntaxError") return true;
  return false;
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoffDelay(attemptIndex, baseDelayMs = 300) {
  const exp = baseDelayMs * Math.pow(2, attemptIndex);
  const jitter = Math.floor(Math.random() * Math.min(100, baseDelayMs));
  return exp + jitter;
}

async function postJsonOnce(url, payload, { authToken = "", timeoutMs = 15000, fetchImpl = fetch } = {}) {
  if (!url || typeof url !== "string") {
    throw new Error("Не указан корректный URL эндпоинта синхронизации.");
  }

  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: buildAuthHeaders(authToken),
      body: JSON.stringify(payload),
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
      const err = new Error(`Ошибка сервера синхронизации (${response.status}): ${serverMsg}`);
      err.status = response.status;
      err.responseData = bodyData;
      throw err;
    }

    return bodyData || {};
  } catch (err) {
    if (err && err.name === "AbortError") {
      const timeoutErr = new Error(`Превышено время ожидания ответа от сервера (${timeoutMs} мс).`);
      timeoutErr.code = "SYNC_TIMEOUT";
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timerId);
  }
}

async function postJsonWithRetry(
  url,
  payload,
  { authToken = "", timeoutMs = 15000, maxRetries = 2, baseRetryDelayMs = 300, fetchImpl = fetch } = {}
) {
  let attempt = 0;

  while (true) {
    try {
      return await postJsonOnce(url, payload, { authToken, timeoutMs, fetchImpl });
    } catch (err) {
      if (attempt >= maxRetries || !isRetryableSyncError(err)) {
        throw err;
      }
      const delay = computeBackoffDelay(attempt, baseRetryDelayMs);
      attempt += 1;
      await sleepMs(delay);
    }
  }
}

/**
 * Отправляет элементы очереди outbox на сервер и возвращает обновленную очередь
 */
export async function flushOfflineOutbox({
  outboxRows = [],
  endpointUrl,
  authToken = "",
  timeoutMs = 15000,
  batchSize = 50,
  maxRetries = 2,
  baseRetryDelayMs = 300,
  fetchImpl = fetch
}) {
  const queue = Array.isArray(outboxRows) ? [...outboxRows] : [];
  if (queue.length === 0) {
    return {
      ok: true,
      processedIds: [],
      remainingOutbox: [],
      nextCursor: null
    };
  }

  const processedIds = [];
  let latestCursor = null;

  for (let i = 0; i < queue.length; i += batchSize) {
    const batch = queue.slice(i, i + batchSize);
    const itemsPayload = batch.map((row) => ({
      outboxId: row.outboxId || row.id,
      entityTable: row.entityTable || row.entity_table,
      entityId: row.entityId || row.entity_id,
      operation: row.operation,
      delta: row.delta,
      createdAt: row.createdAt || row.created_at
    }));

    const data = await postJsonWithRetry(
      endpointUrl,
      { items: itemsPayload },
      { authToken, timeoutMs, maxRetries, baseRetryDelayMs, fetchImpl }
    );

    const syncedIds = Array.isArray(data.syncedOutboxIds)
      ? data.syncedOutboxIds
      : itemsPayload.map((x) => x.outboxId);

    for (const id of syncedIds) {
      if (id && !processedIds.includes(id)) {
        processedIds.push(id);
      }
    }

    if (data.nextCursor !== undefined && data.nextCursor !== null) {
      latestCursor = data.nextCursor;
    }
  }

  const processedSet = new Set(processedIds);
  const remainingOutbox = queue.filter((row) => !processedSet.has(row.outboxId || row.id));

  return {
    ok: true,
    processedIds,
    remainingOutbox,
    nextCursor: latestCursor
  };
}
