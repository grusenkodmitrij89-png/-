// Модуль формирования читаемого квартального отчета и выгрузки черновика декларации (TaxAgent)

const REGIME_TITLES_RU = {
  npd: "Налог на профессиональный доход (самозанятость)",
  usn_6: "УСН «Доходы»",
  usn_15: "УСН «Доходы минус расходы»",
  patent: "Патентная система налогообложения",
  ooo_usn: "ООО на упрощенной системе налогообложения"
};

/**
 * Формирует понятную текстовую сводку квартальной декларации для экрана «Финансы и налоги»
 */
export function formatQuarterlyDeclarationSummary(declarationDraft) {
  if (!declarationDraft || !declarationDraft.summary) {
    throw new Error("Не переданы данные черновика квартальной декларации.");
  }

  const { period, taxRegime, summary, audit, ledgerRows = [] } = declarationDraft;
  const regimeName = REGIME_TITLES_RU[taxRegime] || taxRegime;
  const warningsText =
    audit && Array.isArray(audit.warnings) && audit.warnings.length > 0
      ? audit.warnings.map((w) => `- ${w}`).join("\n")
      : "- Замечаний по документам и разметке операций не найдено.";

  return [
    `ЧЕРНОВИК КВАРТАЛЬНОЙ ДЕКЛАРАЦИИ (${period})`,
    `Режим налогообложения: ${regimeName}`,
    `Операций в книге учета: ${ledgerRows.length}`,
    ``,
    `Итоги за период:`,
    `- Налогооблагаемые доходы: ${summary.taxableIncome} ₽`,
    `- Необлагаемые поступления: ${summary.nonTaxableIncome} ₽`,
    `- Подтвержденные расходы: ${summary.deductibleExpenses} ₽ (всего расходов: ${summary.totalExpenses} ₽)`,
    `- Налоговая база: ${summary.taxBase} ₽`,
    `- Учтенные взносы / вычет: ${summary.deductibleContributions} ₽`,
    `- Предварительный налог к уплате: ${summary.estimatedTaxPayable} ₽`,
    `- Ориентировочная чистая прибыль после налога: ${summary.estimatedNetProfitAfterTax} ₽`,
    ``,
    `Проверка перед сдачей:`,
    warningsText
  ].join("\n");
}

/**
 * Собирает структурированный пакет выгрузки для сохранения или передачи бухгалтеру / в сервис отчетности
 */
export function buildQuarterlyDeclarationExport(declarationDraft) {
  const readableSummary = formatQuarterlyDeclarationSummary(declarationDraft);

  return {
    fileName: `declaration_${declarationDraft.period.replace(/\s+/g, "_")}.json`,
    readableReportFileName: `report_${declarationDraft.period.replace(/\s+/g, "_")}.txt`,
    readableSummary,
    rawPackage: declarationDraft
  };
}
