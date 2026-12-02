// Логика экрана «Финансы и налоги»
// Объединяет текущее состояние денег, долгов и квартальную декларацию от TaxAgent

import { evaluateCashflowAndDebts } from "../db/finance_manager.js";
import { auditQuarterReadiness, prepareQuarterlyDeclaration } from "../tax_engine/tax_calculator.js";
import { buildQuarterlyDeclarationExport } from "../tax_engine/declaration_exporter.js";

/**
 * Собирает данные для экрана «Финансы и налоги»
 */
export function buildFinanceAndTaxScreenState({
  transactions = [],
  counterparties = [],
  upcomingExpenses = 0,
  safetyBuffer = 0,
  year = 2026,
  quarter = 4,
  taxRegime = "usn_6",
  customRate = null,
  deductibleContributions = 0,
  includeDeclarationDraft = false
}) {
  const cashflow = evaluateCashflowAndDebts({
    transactions,
    counterparties,
    upcomingExpenses,
    safetyBuffer
  });

  const quarterAudit = auditQuarterReadiness(transactions, year, quarter);

  let declarationExport = null;
  if (includeDeclarationDraft) {
    const draft = prepareQuarterlyDeclaration({
      transactions,
      year,
      quarter,
      taxRegime,
      customRate,
      deductibleContributions
    });
    declarationExport = buildQuarterlyDeclarationExport(draft);
  }

  return {
    screenTitle: "Финансы и налоги",
    cashflow,
    quarterAudit,
    declarationAction: {
      buttonLabel: "Сформировать декларацию за квартал",
      year,
      quarter,
      taxRegime
    },
    declarationExport
  };
}
