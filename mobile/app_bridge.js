import { BUSINESS_MODES, getBusinessModeConfig } from "./screens/business_modes.js";
import { buildExecutiveSummary } from "./screens/executive_summary.js";
import { runGlobalBusinessSearch } from "./screens/global_search.js";
import { parseBusinessCommand } from "./agents/command_parser.js";
import { buildAgentProposal } from "./agents/agent_router.js";
import { executeAgentProposalAction } from "./agents/agent_actions_hub.js";
import { runSyncForUi } from "../backend/sync_runner.js";

export function createInitialPocketCooState() {
  return {
    mode: BUSINESS_MODES.RETAIL_STOCK,
    cursor: 0,
    store: {
      items: [
        {
          id: "item_1",
          name: "Кофе зерновой 1 кг",
          item_type: "product",
          stock_qty: 4,
          min_stock_qty: 5,
          cost_price: 650,
          sale_price: 950
        }
      ],
      counterparties: [
        { id: "cp_1", name: "Иван Петров", balance: 2500, last_contact_at: Date.now() }
      ],
      orders: [],
      transactions: [
        {
          id: "tx_init_1",
          direction: "income",
          category: "sales",
          amount: 12000,
          isTaxable: true,
          hasProofDoc: true,
          occurredAt: Date.now(),
          comment: "Стартовая выручка"
        }
      ],
      tasks: [
        {
          id: "task_1",
          title: "Проверить остатки на складе",
          status: "open",
          dueAt: Date.now() + 3600 * 1000
        }
      ],
      proposals: [],
      outbox: []
    },
    lastSyncStatus: "Оффлайн-режим: данные хранятся локально",
    lastError: null
  };
}

export function runCommandInPocketCoo(state, commandText) {
  const parsed = parseBusinessCommand(commandText);
  const proposal = buildAgentProposal({
    agentName: parsed.agentName,
    title: commandText.trim() || "Команда агенту",
    summary: `Назначен агент: ${parsed.agentName}`,
    actionType: parsed.actionType || "create_task",
    payload: {
      title: commandText.trim() || "Новая задача",
      ...(parsed.extracted || {})
    }
  });

  const executed = executeAgentProposalAction({
    proposal,
    store: state.store
  });

  return {
    ...state,
    store: executed.ok ? executed.store : state.store,
    lastError: executed.ok ? null : executed.error
  };
}

export function searchPocketCoo(state, query) {
  return runGlobalBusinessSearch(query, state.store);
}

export function getPocketCooSummary(state) {
  const modeConfig = getBusinessModeConfig(state.mode);
  const now = new Date();
  const quarter = Math.floor(now.getUTCMonth() / 3) + 1;
  return buildExecutiveSummary({
    modeConfig,
    transactions: state.store.transactions,
    counterparties: state.store.counterparties,
    items: state.store.items,
    orders: state.store.orders,
    tasks: state.store.tasks,
    proposals: state.store.proposals,
    outbox: state.store.outbox,
    year: now.getUTCFullYear(),
    quarter,
    nowMs: Date.now()
  });
}

export async function syncPocketCooNow(state, config = {}, fetchImpl = fetch) {
  const syncRes = await runSyncForUi({
    store: state.store,
    cursor: state.cursor,
    config,
    fetchImpl
  });

  return {
    ...state,
    store: syncRes.store,
    cursor: syncRes.cursor,
    lastSyncStatus: syncRes.uiMessage,
    lastError: syncRes.ok ? null : syncRes.error?.message || syncRes.uiMessage
  };
}
