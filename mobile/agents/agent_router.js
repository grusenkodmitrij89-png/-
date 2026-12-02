// Распределитель задач и предложений между 6 ИИ-агентами приложения

export const AGENT_NAMES = {
  STOCK: "StockAgent",
  FINANCE: "FinanceAgent",
  SALES: "SalesAgent",
  OPS: "OpsAgent",
  ROUTE: "RouteAgent",
  TAX: "TaxAgent"
};

/**
 * Определяет нужного агента по запросу пользователя или событию системы
 */
export function resolveAgentForInput({ text = "", source = "manual", explicitAgent = null }) {
  if (explicitAgent && Object.values(AGENT_NAMES).includes(explicitAgent)) {
    return explicitAgent;
  }

  const normalized = String(text).toLowerCase();

  // Налоговый агент: декларация, квартал, налоги, книга учета
  if (
    normalized.includes("декларац") ||
    normalized.includes("квартал") ||
    normalized.includes("налог") ||
    normalized.includes("кудир")
  ) {
    return AGENT_NAMES.TAX;
  }

  // Складской агент: накладная, остатки, закупка, товар, срок годности
  if (
    source === "ocr_invoice" ||
    normalized.includes("накладн") ||
    normalized.includes("остат") ||
    normalized.includes("закуп") ||
    normalized.includes("склад") ||
    normalized.includes("себестоим")
  ) {
    return AGENT_NAMES.STOCK;
  }

  // Логистический агент: доставка, маршрут, курьер, адрес, привез
  if (
    normalized.includes("достав") ||
    normalized.includes("маршрут") ||
    normalized.includes("курьер") ||
    normalized.includes("адрес") ||
    normalized.includes("вруч")
  ) {
    return AGENT_NAMES.ROUTE;
  }

  // Финансовый агент: прибыль, касса, расход, долг, оплата, выручка
  if (
    normalized.includes("прибыл") ||
    normalized.includes("касс") ||
    normalized.includes("расход") ||
    normalized.includes("долг") ||
    normalized.includes("выруч")
  ) {
    return AGENT_NAMES.FINANCE;
  }

  // Агент продаж и заявок: продал, заказ, запись, клиент, напомни клиенту
  if (
    normalized
