// Модуль квартального расчета налогов и подготовки данных для декларации (TaxAgent)
// Работает строго по правилам и формулам, без выдумок со стороны нейросети

function getQuarterRange(year, quarter) {
  const startMonth = (quarter - 1) * 3; // 0, 3, 6, 9
  const startDate = new Date(Date.UTC(year, startMonth, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(year, startMonth + 3, 0, 23, 59, 59, 999));

  return {
    startMs: startDate.getTime(),
    endMs: endDate.getTime(),
    label: `${quarter}-й квартал ${year} г.`
  };
}

/**
 * Проверяет готовность данных за квартал перед формированием декларации
 */
export function auditQuarterReadiness(transactions, year, quarter) {
  const range = getQuarterRange(year, quarter);
  const qTx = transactions.filter(
    (t) => !t.deleted_at && t.occurred_at >= range.startMs && t.occurred_at <= range.endMs
  );

  const expensesWithoutProof = qTx.filter(
    (t) => t.direction === "expense" && t.is_taxable === 1 && !t.has_proof_doc
  );

  const unclassifiedTransfers = qTx.filter(
    (t) =>
      t.direction === "income" &&
      t.is_taxable === 1 &&
      ["transfer", "deposit", "other"].includes(t.category)
  );

  const warnings = [];
  if (expensesWithoutProof.length > 0) {
    warnings.push(
      `Найдено расходов без подтверждающих документов: ${expensesWithoutProof.length} шт.`
    );
  }
  if (unclassifiedTransfers.length > 0) {
    warnings.push(
      `Есть поступления с общей категорией, которые стоит проверить перед налогами: ${unclassifiedTransfers.length} шт.`
    );
  }

  return {
    period: range.label,
    totalOperations: qTx.length,
    isReadyForDraft: warnings.length === 0,
    warnings,
    expenseIdsWithoutProof: expensesWithoutProof.map((x) => x.id),
    unclassifiedIds: unclassifiedTransfers.map((x) => x.id)
  };
}

/**
 * Формирует квартальный пакет данных для декларации, книги учета и платежа
 */
export function prepareQuarterlyDeclaration(options) {
  const {
    transactions = [],
    year,
    quarter,
    taxRegime = "usn_6",
    customRate = null,
    deductibleContributions = 0
  } = options;

  const range = getQuarterRange(year, quarter);
  const qTx = transactions.filter(
    (t) => !t.deleted_at && t.occurred_at >= range.startMs && t.occurred_at <= range.endMs
  );

  const taxableIncome = qTx
    .filter((t) => t.direction === "income" && t.is_taxable === 1)
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const nonTaxableIncome = qTx
    .filter((t) => t.direction === "income" && t.is_taxable !== 1)
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const deductibleExpenses = qTx
    .filter((t) => t.direction === "expense" && t.is_taxable === 1 && t.has_proof_doc === 1)
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const totalExpenses = qTx
    .filter((t) => t.direction === "expense")
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  let taxBase = 0;
  let rate = 0;
  let grossTax = 0;

  switch (taxRegime) {
    case "npd": {
      // Самозанятость / НПД: условно 4% с физлиц или 6% с компаний (если не задана иная ставка)
      rate = customRate ?? 0.06;
      taxBase = taxableIncome
