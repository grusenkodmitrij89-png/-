// Модуль запуска синхронизации для UI-слоя
// Читает настройки из явного конфига и переменных окружения, вызывает runFullSyncCycle
// и возвращает понятный статус и сообщение для интерфейса

import { runFullSyncCycle } from "./full_sync_cycle.js";

function parsePositiveInt(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return fallback;
  }
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.floor(num) : fallback;
}

/**
 * Собирает параметры подключения к облаку из переданного конфига и переменных окружения
 */
export function resolveSyncConfig(config = {}, env = typeof process !== "undefined" ? process.env : {}) {
  const pushEndpointUrl = String(
    config.pushEndpointUrl ?? env.SYNC_PUSH_URL ?? ""
  ).trim();

  const pullEndpointUrl = String(
    config.pullEndpointUrl ?? env.SYNC_PULL_URL ?? ""
  ).trim();

  const authToken = String(
    config.authToken ?? env.SYNC_AUTH_TOKEN ?? ""
  ).trim();

  const timeoutMs = parsePositiveInt(
    config.timeoutMs ?? env.SYNC_TIMEOUT_MS,
    15000
  );

  const batchSize = Math.max(
    1,
    parsePositiveInt(config.batchSize ?? env.SYNC_BATCH_SIZE, 50)
  );

  const maxRetries = parsePositiveInt(
    config.maxRetries ?? env.SYNC_MAX_RETRIES,
    2
  );

  const baseRetryDelayMs = parsePositiveInt(
    config.baseRetryDelayMs ?? env.SYNC_RETRY_DELAY_MS,
    300
  );

  return {
    pushEndpointUrl,
    pullEndpointUrl,
    authToken,
    timeoutMs,
    batchSize,
    maxRetries,
    baseRetryDelayMs
  };
}

function buildUiStatusFromError(error) {
  const status = error && typeof error.status === "number" ? error.status : null;
  const code = error && error.code ? String(error.code) : "SYNC_ERROR";

  if (status === 401 || status === 403) {
    return {
      status: "auth_error",
      requiresAuth: true,
      canRetry: false,
      uiMessage: "Требуется повторный вход или обновление токена доступа."
    };
  }

  if (code === "SYNC_TIMEOUT" || code === "SYNC_PULL_TIMEOUT") {
    return {
      status: "timeout",
      requiresAuth: false,
      canRetry: true,
      uiMessage: "Сервер отвечает слишком долго. Попробуйте повторить синхронизацию."
    };
  }

  if (status !== null && status >= 400 && status < 500) {
    return {
      status: "client_error",
      requiresAuth: false,
      canRetry: false,
      uiMessage: error?.message || "Ошибка запроса к серверу синхронизации."
    };
  }

  return {
    status: "offline_or_server_error",
    requiresAuth: false,
    canRetry: true,
    uiMessage: "Нет связи с сервером. Изменения сохранены локально и будут отправлены позже."
  };
}

/**
 * Запускает цикл синхронизации и возвращает состояние для UI
 */
export async function runSyncForUi({
  store = {},
  cursor = 0,
  config = {},
  env = typeof process !== "undefined" ? process.env : {},
  fetchImpl = fetch
} = {}) {
  const resolved = resolveSyncConfig(config, env);
  const outboxRows = Array.isArray(store.outbox) ? store.outbox : [];
  const syncedAt = Date.now();

  if (!resolved.pushEndpointUrl || !resolved.pullEndpointUrl) {
    return {
      ok: false,
      status: "not_configured",
      requiresAuth: false,
      canRetry: false,
      uiMessage: "Не заданы адреса сервера синхронизации (SYNC_PUSH_URL / SYNC_PULL_URL).",
      pushedCount: 0,
      pulledCount: 0,
      remainingOutbox: outboxRows,
      cursor,
      syncedAt,
      store: {
        ...store,
        outbox: outboxRows
      },
      error: {
        code: "SYNC_NOT_CONFIGURED",
        status: null,
        message: "Не заданы адреса push/pull эндпоинтов."
      }
    };
  }

  const cycle = await runFullSyncCycle({
    outboxRows,
    localStore: store,
    cursor,
    pushEndpointUrl: resolved.pushEndpointUrl,
    pullEndpointUrl: resolved.pullEndpointUrl,
    authToken: resolved.authToken,
    timeoutMs: resolved.timeoutMs,
    batchSize: resolved.batchSize,
    maxRetries: resolved.maxRetries,
    baseRetryDelayMs: resolved.baseRetryDelayMs,
    fetchImpl
  });

  if (!cycle.ok) {
    const uiState = buildUiStatusFromError(cycle.error);
    return {
      ok: false,
      status: uiState.status,
      requiresAuth: uiState.requiresAuth,
      canRetry: uiState.canRetry,
      uiMessage: uiState.uiMessage,
      pushedCount: 0,
      pulledCount: 0,
      remainingOutbox: cycle.remainingOutbox,
      cursor: cycle.cursor,
      syncedAt,
      store: {
        ...cycle.store,
        outbox: cycle.remainingOutbox
      },
      error: cycle.error
    };
  }

  const pulledCount = cycle.pullSummary
    ? Number(cycle.pullSummary.inserted || 0) + Number(cycle.pullSummary.updated || 0)
    : 0;

  let uiMessage = "Данные актуальны, очередь синхронизации пуста.";
  if (cycle.pushedCount > 0 || pulledCount > 0) {
    uiMessage = `Синхронизировано: отправлено ${cycle.pushedCount}, получено ${pulledCount}.`;
  } else if (cycle.remainingOutbox.length > 0) {
    uiMessage = `Осталось в очереди на отправку: ${cycle.remainingOutbox.length}.`;
  }

  return {
    ok: true,
    status: "synced",
    requiresAuth: false,
    canRetry: false,
    uiMessage,
    pushedCount: cycle.pushedCount,
    pulledCount,
    remainingOutbox: cycle.remainingOutbox,
    cursor: cycle.cursor,
    syncedAt,
    store: {
      ...cycle.store,
      outbox: cycle.remainingOutbox
    },
    error: null
  };
}
