// Модуль восстановления локальной базы бизнеса из резервной копии (оффлайн-первый режим)
// Поддерживает полную замену (replace) и бережное слияние с учетом updated_at (merge)

import { validateBackupSnapshot } from "./archive_manager.js";

const STORE_KEYS = [
  "items",
  "counterparties",
  "orders",
  "transactions",
  "tasks",
  "proposals",
  "outbox"
];

/**
 * Восстанавливает локальное состояние бизнеса из проверенного снапшота резервной копии
 */
export function restoreFromBackupSnapshot({
  snapshot,
  currentStore = {},
  currentBusinessMode = "universal",
  mode = "merge" // 'merge' | 'replace'
}) {
  const check = validateBackupSnapshot(snapshot);
  if (!check.valid) {
    throw new Error(`Невозможно восстановить резервную копию: ${check.error}`);
  }

  if (!["merge", "replace"].includes(mode)) {
    throw new Error(`Неподдерживаемый режим восстановления: ${mode}`);
  }

  const restoredStore = {};
  const counts = {};

  if (mode === "replace") {
    for (const key of STORE_KEYS) {
      const list = Array.isArray(snapshot.data[key]) ? snapshot.data[key] : [];
      restoredStore[key] = list;
      counts[key] = list.length;
    }

    return {
      mode: "replace",
      businessMode: snapshot.businessMode || currentBusinessMode,
      restoredAt: Date.now(),
      counts,
      store: restoredStore
    };
  }

  // Режим 'merge': бережно объединяет текущие записи и данные из снапшота по id и updated_at
  for (const key of STORE_KEYS) {
    const existingList = Array.isArray(currentStore[key]) ? currentStore[key] : [];
    const backupList = Array.isArray(snapshot.data[key]) ? snapshot.data[key] : [];

    const mergedById = new Map();

    for (const row of existingList) {
      if (row && row.id) {
        mergedById.set(row.id, row);
      }
    }

    for (const backupRow of backupList) {
      if (!backupRow || !backupRow.id) continue;
      const currentRow = mergedById.get(backupRow.id);

      if (!currentRow) {
        mergedById.set(backupRow.id, backupRow);
        continue;
      }

      const currentTs = Number(currentRow.updated_at || 0);
      const backupTs = Number(backupRow.updated_at || 0);

      if (backupTs > currentTs) {
        mergedById.set(backupRow.id, backupRow);
      }
    }

    const finalList = Array.from(mergedById.values());
    restoredStore[key] = finalList;
    counts[key] = finalList.length;
  }

  return {
    mode: "merge",
    businessMode: snapshot.businessMode || currentBusinessMode,
    restoredAt: Date.now(),
    counts,
    store: restoredStore
  };
}
