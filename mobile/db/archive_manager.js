// Модуль архивации удаленных записей и создания локального среза данных (оффлайн-первый режим)
// Помогает поддерживать локальную базу в чистоте и делать резервную копию данных бизнеса

/**
 * Возвращает записи, помеченные как удаленные (deleted_at) старше указанного срока
 * и уже синхронизированные (sync_status === 'synced')
 */
export function selectPrunableDeletedRecords(
  records = [],
  { retentionDays = 30, nowMs = Date.now() } = {}
) {
  const retentionMs = Math.max(1, Number(retentionDays || 30)) * 24 * 60 * 60 * 1000;

  return (records || []).filter((row) => {
    if (!row || !row.deleted_at) return false;
    const isSynced = row.sync_status === "synced" || row.sync_status === undefined;
    const ageMs = nowMs - Number(row.deleted_at);
    return isSynced && ageMs >= retentionMs;
  });
}

/**
 * Собирает локальный пакет резервной копии всех ключевых сущностей бизнеса
 */
export function buildLocalBackupSnapshot({
  businessMode = "universal",
  items = [],
  counterparties = [],
  orders = [],
  transactions = [],
  tasks = [],
  proposals = [],
  outbox = [],
  exportedAt = Date.now()
}) {
  return {
    schemaVersion: 1,
    exportedAt,
    exportedIso: new Date(exportedAt).toISOString(),
    businessMode,
    counts: {
      items: items.length,
      counterparties: counterparties.length,
      orders: orders.length,
      transactions: transactions.length,
      tasks: tasks.length,
      proposals: proposals.length,
      outbox: outbox.length
    },
    data: {
      items,
      counterparties,
      orders,
      transactions,
      tasks,
      proposals,
      outbox
    }
  };
}

/**
 * Проверяет целостность пакета резервной копии перед восстановлением
 */
export function validateBackupSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object") {
    return { valid: false, error: "Резервная копия пуста или повреждена." };
  }
  if (!snapshot.data || typeof snapshot.data !== "object") {
    return { valid: false, error: "В резервной копии отсутствует раздел data." };
  }

  const requiredArrays = [
    "items",
    "counterparties",
    "orders",
    "transactions",
    "tasks",
    "proposals",
    "outbox"
  ];

  for (const key of requiredArrays) {
    if (!Array.isArray(snapshot.data[key])) {
      return { valid: false, error: `Раздел «${key}» должен быть списком записей.` };
    }
  }

  return { valid: true, error: null };
}
