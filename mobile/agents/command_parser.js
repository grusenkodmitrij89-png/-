// Разбор голосовых и текстовых команд пользователя на русском языке
// Помогает быстро превратить фразу в параметры для одного из 6 ИИ-агентов

import { resolveAgentForInput, AGENT_NAMES } from "./agent_router.js";

/**
 * Извлекает первую числовую сумму из строки (например, "15 000" или "2500.50")
 */
export function extractAmountFromText(text = "") {
  const cleaned = String(text).replace(/\s+/g, " ");
  const match = cleaned.match(/(\d+(?:[.,]\d{1,2})?)/);
  if (!match) return null;

  const normalized = Number(match[1].replace(",", "."));
  return Number.isFinite(normalized) && normalized > 0 ? normalized : null;
}

/**
 * Извлекает номер квартала (1..4) и год из фразы пользователя
 */
export function extractQuarterAndYear(text = "", defaultYear = 2026) {
  const normalized = String(text).toLowerCase();

  let quarter = null;
  const qMatch = normalized.match(/([1-4])\s*(?:-?\s*(?:й|го|му|ой|ом)?\s*)?квартал/);
  if (qMatch) {
    quarter = Number(qMatch[1]);
  } else if (normalized.includes("первый квартал") || normalized.includes("1 квартал")) {
    quarter = 1;
  } else if (normalized.includes("второй квартал") || normalized.includes("2 квартал")) {
    quarter = 2;
  } else if (normalized.includes("третий квартал") || normalized.includes("3 квартал")) {
    quarter = 3;
  } else if (normalized.includes("четвертый квартал") || normalized.includes("четвёртый квартал") || normalized.includes("4 квартал")) {
    quarter = 4;
  }

  const yearMatch = normalized.match(/\b(20\d{2})\b/);
  const year = yearMatch ? Number(yearMatch[1]) : defaultYear;

  return {
    quarter,
    year
  };
}

/**
 * Разбирает команду пользователя в структурированное намерение
 */
export function parseBusinessCommand(text = "", { source = "voice", defaultYear = 2026 } = {}) {
  const cleanText = String(text || "").trim();
  const agentName = resolveAgentForInput({ text: cleanText, source });
  const amount = extractAmountFromText(cleanText);
  const { quarter, year } = extractQuarterAndYear(cleanText, defaultYear);

  let intent = "general_task";
  if (agentName === AGENT_NAMES.TAX) {
    intent = "quarterly_tax_declaration";
  } else if (agentName === AGENT_NAMES.STOCK) {
    intent = "stock_operation";
  } else if (agentName === AGENT_NAMES.FINANCE) {
    intent = "finance_entry";
  } else if (agentName === AGENT_NAMES.SALES) {
    intent = "sales_order_or_booking";
  } else if (agentName === AGENT_NAMES.ROUTE) {
    intent = "delivery_route";
  } else if (agentName === AGENT_NAMES.OPS) {
    intent = "task_or_shift";
  }

  return {
    rawText: cleanText,
    source,
    agentName,
    intent,
    extracted: {
      amount,
      quarter,
      year
    }
  };
}
