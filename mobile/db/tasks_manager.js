// Модуль управления задачами, сменами и чек-листами (OpsAgent)
// Работает в оффлайн-режиме и фиксирует изменения в очереди синхронизации

import { createOutboxItem } from "./sync_manager.js";

const VALID_TASK_STATUSES = ["open", "done", "overdue"];
const VALID_TASK_SOURCES = ["manual", "voice", "agent"];

/**
 * Создает новую задачу или пункт чек-листа смены и ставит изменение в оффлайн-очередь
 */
export function createBusinessTask({
  id,
  title,
  assigneeName = null,
  relatedOrderId = null,
  dueAt = null,
  source = "manual",
  createdAt = Date.now()
}) {
  const cleanTitle = String(title || "").trim();
  if (!cleanTitle) {
    throw new Error("Название задачи не может быть пустым.");
  }

  const taskSource = VALID_TASK_SOURCES.includes(source) ? source : "manual";

  const task = {
    id: id || `task_${createdAt}_${Math.random().toString(36).slice(2, 7)}`,
    title: cleanTitle,
    assignee_name: assigneeName ? String(assigneeName).trim() : null,
    related_order_id: relatedOrderId,
    due_at: dueAt !== null ? Number(dueAt) : null,
    status: "open",
    source: taskSource,
    updated_at: createdAt,
    deleted_at: null,
    sync_status: "pending"
  };

  const outboxItem = createOutboxItem({
    entityTable: "tasks",
    entityId: task.id,
    operation: "insert",
    delta: task,
    createdAt
  });

  return {
    task,
    outboxItem
  };
}

/**
 * Обновляет статус задачи (открыта, выполнена, просрочена)
 */
export function setTaskStatus(task, status, updatedAt = Date.now()) {
  if (!task || !task.id) {
    throw new Error("Не передана карточка задачи для обновления статуса.");
  }
  if (!VALID_TASK_STATUSES.includes(status)) {
    throw new Error(`Недопустимый статус задачи: ${status}`);
  }

  const updatedTask = {
    ...task,
    status,
    updated_at: updatedAt,
    sync_status: "pending"
  };

  const outboxItem = createOutboxItem({
    entityTable: "tasks",
    entityId: task.id,
    operation: "update",
    delta: {
      status,
      updated_at: updatedAt
    },
    createdAt: updatedAt
  });

  return {
    task: updatedTask,
    outboxItem
  };
}

/**
 * Помечает просроченные открытые задачи и возвращает сводку по смене/дню
 */
export function evaluateShiftTasks(tasks = [], nowMs = Date.now()) {
  const activeTasks = (tasks || []).filter((t) => !t.deleted_at);

  const normalizedTasks = activeTasks.map((t) => {
    if (t.status === "open" && t.due_at && Number(t.due_at) < nowMs) {
      return {
        ...t,
        status: "overdue"
      };
    }
    return t;
  });

  const openCount = normalizedTasks.filter((t) => t.status === "open").length;
  const overdueCount = normalizedTasks.filter((t) => t.status === "overdue").length;
  const doneCount = normalizedTasks.filter((t) => t.status === "done").length;

  return {
    tasks: normalizedTasks,
    summary: {
      total: normalizedTasks.length,
      openCount,
      overdueCount,
      doneCount,
      readyToCloseShift: openCount === 0 && overdueCount === 0
    }
  };
}
