// Модуль быстрого поиска по локальным данным бизнеса (оффлайн-первый режим)
// Ищет совпадения среди товаров/услуг, контрагентов, заказов, задач и финансовых записей

function includesQuery(text, normalizedQuery) {
  if (!text) return false;
  return String(text).toLowerCase().includes(normalizedQuery);
}

/**
 * Выполняет поиск по всем основным сущностям бизнеса и группирует результаты
 */
export function runGlobalBusinessSearch(
  query,
  {
    items = [],
    counterparties = [],
    orders = [],
    tasks = [],
    transactions = []
  } = {}
) {
  const cleanQuery = String(query || "").trim().toLowerCase();
  if (!cleanQuery) {
    return {
      query: "",
      totalMatches: 0,
      results: {
        items: [],
        counterparties: [],
        orders: [],
        tasks: [],
        transactions: []
      }
    };
  }

  const matchedItems = (items || [])
    .filter((row) => row && !row.deleted_at)
    .filter(
      (row) =>
        includesQuery(row.name, cleanQuery) ||
        includesQuery(row.sku, cleanQuery) ||
        includesQuery(row.item_type, cleanQuery)
    );

  const matchedCounterparties = (counterparties || [])
    .filter((row) => row && !row.deleted_at)
    .filter(
      (row) =>
        includesQuery(row.name, cleanQuery) ||
        includesQuery(row.phone, cleanQuery) ||
        includesQuery(row.kind, cleanQuery) ||
        includesQuery(row.notes, cleanQuery)
    );

  const matchedOrders = (orders || [])
    .filter((row) => row && !row.deleted_at)
    .filter(
      (row) =>
        includesQuery(row.id, cleanQuery) ||
        includesQuery(row.status, cleanQuery) ||
        includesQuery(row.delivery_address, cleanQuery) ||
        includesQuery(row.delivery_zone, cleanQuery)
    );

  const matchedTasks = (tasks || [])
    .filter((row) => row && !row.deleted_at)
    .filter(
      (row) =>
        includesQuery(row.title, cleanQuery) ||
        includesQuery(row.status, cleanQuery) ||
        includesQuery(row.assignee, cleanQuery)
    );

  const matchedTransactions = (transactions || [])
    .filter((row) => row && !row.deleted_at)
    .filter(
      (row) =>
        includesQuery(row.category, cleanQuery) ||
        includesQuery(row.comment, cleanQuery) ||
        includesQuery(row.direction, cleanQuery)
    );

  const totalMatches =
    matchedItems.length +
    matchedCounterparties.length +
    matchedOrders.length +
    matchedTasks.length +
    matchedTransactions.length;

  return {
    query: String(query || "").trim(),
    totalMatches,
    results: {
      items: matchedItems,
      counterparties: matchedCounterparties,
      orders: matchedOrders,
      tasks: matchedTasks,
      transactions: matchedTransactions
    }
  };
}
