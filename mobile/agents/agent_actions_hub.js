// Единый хаб исполнения подтвержденных предложений всех 6 ИИ-агентов (оффлайн-первый режим)
// Преобразует actionType предложения в безопасные изменения локального состояния и оффлайн-очереди (outbox)

import { approveAgentProposal } from "./proposal_executor.js";
import { applyDeliveryNoteToItem, deductStockForSale } from "../db/stock_manager.js";
import { recordFinancialTransaction, updateCounterpartyBalance } from "../db/finance_manager.js";
import { createBusinessOrder, updateOrderState } from "../db/orders_manager.js";
import { createBusinessTask, setTaskStatus } from "../db/tasks_manager.js";
import { createOutboxItem } from "../db/sync_manager.js";
import { buildQuarterlyTaxReport } from "../tax_engine/tax_calculator.js";
import { buildDeclarationDraftExport } from "../tax_engine/declaration_exporter.js";

function cloneStore(store = {}) {
  return {
    items: Array.isArray(store.items) ? [...store.items] : [],
    counterparties: Array.isArray(store.counterparties) ? [...store.counterparties] : [],
    orders: Array.isArray(store.orders) ? [...store.orders] : [],
    transactions: Array.isArray(store.transactions) ? [...store.transactions] : [],
    tasks: Array.isArray(store.tasks) ? [...store.tasks] : [],
    proposals: Array.isArray(store.proposals) ? [...store.proposals] : [],
    outbox: Array.isArray(store.outbox) ? [...store.outbox] : []
  };
}

/**
 * Исполняет подтвержденное предложение агента над локальным хранилищем
 */
export function executeAgentProposalAction({
  proposal,
  store = {},
  nowMs = Date.now(),
  taxRegime = "usn_6"
}) {
  const approval = approveAgentProposal(proposal, { nowMs });
  if (!approval.ok) {
    return {
      ok: false,
      error: approval.error,
      proposal,
      store: cloneStore(store)
    };
  }

  const nextProposal = approval.proposal;
  const nextStore = cloneStore(store);
  const actionType = nextProposal.actionType;
  const payload = nextProposal.payload || {};

  let actionSummary = `Выполнено действие «${actionType}».`;
  let extraArtifact = null;

  if (actionType === "receive_stock" || actionType === "create_purchase_order") {
    const itemId = payload.itemId || payload.id;
    const qty = Number(payload.qty || 1);
    const unitCost = Number(payload.unitCost || 0);
    const idx = nextStore.items.findIndex((x) => x && x.id === itemId);

    if (idx !== -1) {
      const res = applyDeliveryNoteToItem(nextStore.items[idx], { qty, unitCost, nowMs });
      if (res.ok) {
        nextStore.items[idx] = res.item;
        nextStore.outbox.push(
          createOutboxItem({
            entityTable: "items",
            entityId: res.item.id,
            operation: "update",
            delta: { stock_qty: res.item.stock_qty, cost_price: res.item.cost_price },
            nowMs
          })
        );
        actionSummary = `Принято на склад: ${res.item.name} (+${qty} шт.), остаток ${res.item.stock_qty}.`;
      }
    }
  } else if (actionType === "deduct_stock_sale") {
    const itemId = payload.itemId || payload.id;
    const qty = Number(payload.qty || 1);
    const idx = nextStore.items.findIndex((x) => x && x.id === itemId);

    if (idx !== -1) {
      const res = deductStockForSale(nextStore.items[idx], { qty, nowMs });
      if (res.ok) {
        nextStore.items[idx] = res.item;
        nextStore.outbox.push(
          createOutboxItem({
            entityTable: "items",
            entityId: res.item.id,
            operation: "update",
            delta: { stock_qty: res.item.stock_qty },
            nowMs
          })
        );
        actionSummary = `Списано по продаже: ${res.item.name} (-${qty} шт.), остаток ${res.item.stock_qty}.`;
      }
    }
  } else if (actionType === "record_transaction") {
    const txRes = recordFinancialTransaction({
      id: payload.id,
      direction: payload.direction || "income",
      category: payload.category || "sales",
      amount: payload.amount || 0,
      isTaxable: payload.isTaxable !== undefined ? payload.isTaxable : true,
      hasProofDoc: payload.hasProofDoc !== undefined ? payload.hasProofDoc : true,
      occurredAt: payload.occurredAt || nowMs,
      comment: payload.comment || nextProposal.title,
      nowMs
    });
    if (txRes.ok) {
      nextStore.transactions.push(txRes.transaction);
      nextStore.outbox.push(
        createOutboxItem({
          entityTable: "transactions",
          entityId: txRes.transaction.id,
          operation: "create",
          delta: txRes.transaction,
          nowMs
        })
      );
      actionSummary = `Проведена операция (${txRes.transaction.direction}): ${txRes.transaction.amount} ₽.`;
    }
  } else if (actionType === "update_counterparty_balance") {
    const cpId = payload.counterpartyId || payload.id;
    const amountDelta = Number(payload.amountDelta || 0);
    const idx = nextStore.counterparties.findIndex((x) => x && x.id === cpId);

    if (idx !== -1) {
      const cpRes = updateCounterpartyBalance(nextStore.counterparties[idx], {
        amountDelta,
        lastContactAt: nowMs,
        nowMs
      });
      if (cpRes.ok) {
        nextStore.counterparties[idx] = cpRes.counterparty;
        nextStore.outbox.push(
          createOutboxItem({
            entityTable: "counterparties",
            entityId: cpRes.counterparty.id,
            operation: "update",
            delta: { balance: cpRes.counterparty.balance, last_contact_at: cpRes.counterparty.last_contact_at },
            nowMs
          })
