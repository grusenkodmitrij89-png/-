// Настройка режимов работы приложения под разные направления бизнеса
// База данных и 6 ИИ-агентов остаются общими для всех режимов

export const BUSINESS_MODES = {
  UNIVERSAL: "universal",
  RETAIL_STOCK: "retail_stock",
  SERVICES: "services",
  DELIVERY: "delivery"
};

const MODE_CONFIGS = {
  [BUSINESS_MODES.UNIVERSAL]: {
    id: BUSINESS_MODES.UNIVERSAL,
    title: "Универсальный / Микробизнес",
    description: "Быстрый учет продаж, расходов, задач и квартальных налогов для любого небольшого дела.",
    primaryScreen: "Пульс",
    quickActions: [
      "Записать продажу или оплату голосом",
      "Добавить расход и чек",
      "Сформировать декларацию за квартал"
    ],
    highlightedAgents: ["SalesAgent", "FinanceAgent", "OpsAgent", "TaxAgent"]
  },
  [BUSINESS_MODES.RETAIL_STOCK]: {
    id: BUSINESS_MODES.RETAIL_STOCK,
    title: "Розница и склад",
    description: "Контроль остатков, прием накладных, себестоимость, автозакупки и квартальная отчетность.",
    primaryScreen: "Склад",
    quickActions: [
      "Сфотографировать накладную поставщика",
      "Проверить товары ниже минимального остатка",
      "Сформировать декларацию за квартал"
    ],
    highlightedAgents: ["StockAgent", "FinanceAgent", "SalesAgent", "TaxAgent"]
  },
  [BUSINESS_MODES.SERVICES]: {
    id: BUSINESS_MODES.SERVICES,
    title: "Сфера услуг",
    description: "Запись клиентов, расходники, повторные визиты, расчет выручки и налоги раз в квартал.",
    primaryScreen: "Операции",
    quickActions: [
      "Записать клиента на услугу голосом",
      "Напомнить о визите или оплате",
      "Сформировать декларацию за квартал"
    ],
    highlightedAgents: ["SalesAgent", "OpsAgent", "FinanceAgent", "TaxAgent"]
  },
  [BUSINESS_MODES.DELIVERY]: {
    id: BUSINESS_MODES.DELIVERY,
    title: "Доставка и логистика",
    description: "Группировка заказов по районам, порядок объезда, оплата при вручении и квартальные налоги.",
    primaryScreen: "Операции",
    quickActions: [
      "Собрать маршрут доставок на сегодня",
      "Отметить вручение и оплату у двери",
      "Сформировать декларацию за квартал"
    ],
    highlightedAgents: ["RouteAgent", "SalesAgent", "FinanceAgent", "TaxAgent"]
  }
};

/**
 * Возвращает настройки экрана и быстрые кнопки для выбранного режима бизнеса
 */
export function getBusinessModeConfig(mode = BUSINESS_MODES.UNIVERSAL) {
  return MODE_CONFIGS[mode] || MODE_CONFIGS[BUSINESS_MODES.UNIVERSAL];
}

/**
 * Возвращает список всех доступных режимов для экрана выбора профиля
 */
export function listBusinessModes() {
  return Object.values(MODE_CONFIGS);
}
