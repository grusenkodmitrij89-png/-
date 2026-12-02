// Модуль предварительной проверки финансовых операций перед формированием квартальной декларации (TaxAgent)
// Выявляет пробелы в документах, налоговой разметке и датах операций за выбранный квартал

import { getQuarterDateRange } from "./tax_calculator.js";

/**
 * Проверяет список операций за указанный год и квартал и возвращает найденные проблемы
 */
export function validateQuarterTransactions(transactions = [], year = 2026, quarter = 1) {
  const { startMs, endMs } = getQuarterDateRange(year, quarter);
  const issues = [];

  const activeList = (transactions || []).filter((tx) => tx && !tx.deleted_at);

  for (const tx of activeList) {
    const occurredAt = Number(tx.occurred_at || 0);
    if (!occurredAt || Number.isNaN(occurredAt)) {
      issues.push({
        transactionId: tx.id || null,
        severity: "error",
        code: "MISSING_DATE",
        message: `Операция ${tx.id || "без ID"} не имеет корректной даты проведения.`
      });
      continue;
    }

    if (occurredAt < startMs || occurredAt > endMs) {
      continue;
    }

    const amount = Number(tx.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      issues.push({
        transactionId: tx.id,
        severity: "error",
        code: "INVALID_AMOUNT",
        message: `Операция ${tx.id} за ${year} Q${quarter} имеет некорректную сумму (${tx.amount}).`
      });
      continue;
    }

    if (!["income", "expense"].includes(tx.direction)) {
      issues.push({
        transactionId: tx.id,
        severity: "error",
        code: "INVALID_DIRECTION",
        message: `Операция ${tx.id} имеет неизвестное направление: ${tx.direction}.`
      });
      continue;
    }

    if (tx.direction === "expense" && tx.is_taxable && !tx.has_proof_doc) {
      issues.push({
        transactionId: tx.id,
        severity: "warning",
        code: "EXPENSE_WITHOUT_PROOF",
        message: `Расход ${amount} ₽ (${tx.category || "без категории"}) учтен в расходах, но не отмечен подтверждающий документ.`
      });
    }

    if (tx.is_taxable === undefined || tx.is_taxable === null) {
      issues.push({
        transactionId: tx.id,
        severity: "warning",
        code: "UNMARKED_TAXABILITY",
        message: `Для операции ${tx.id} на сумму ${amount} ₽ не указано, учитывается ли она при расчете налога.`
      });
    }
  }

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  return {
    period: `${year} Q${quarter}`,
    isClean: issues.length === 0,
    canBuildDraft: errorCount === 0,
    errorCount,
    warningCount,
    issues
  };
}
