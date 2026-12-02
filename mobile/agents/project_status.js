// Модуль оценки готовности разделов и модулей проекта

export const PROJECT_MODULES_MAP = [
  {
    key: "offline_core",
    title: "Оффлайн-база, очередь и резервные копии",
    files: [
      "mobile/db/sync_manager.js",
      "mobile/db/stock_manager.js",
      "mobile/db/finance_manager.js",
      "mobile/db/orders_manager.js",
      "mobile/db/tasks_manager.js",
      "mobile/db/counterparties_manager.js",
      "mobile/db/archive_manager.js",
      "mobile/db/restore_manager.js"
    ]
  },
  {
    key: "six_agents",
    title: "6 ИИ-агентов, команды и исполнение решений",
    files: [
      "mobile/agents/agent_router.js",
      "mobile/agents/command_parser.js",
      "mobile/agents/proposal_executor.js",
      "mobile/agents/agent_actions_hub.js",
      "backend/prompts_tools/agents.json"
    ]
  },
  {
    key: "tax_and_declaration",
    title: "Квартальный расчет налогов, проверка и декларация",
    files: [
      "mobile/tax_engine/tax_calculator.js",
      "mobile/tax_engine/tax_validator.js",
      "mobile/tax_engine/declaration_exporter.js"
    ]
  },
  {
    key: "screens_and_modes",
    title: "Экраны, режимы бизнеса, поиск и управленческая сводка",
    files: [
      "mobile/screens/app_state_demo.js",
      "mobile/screens/business_modes.js",
      "mobile/screens/finance_tax_screen.js",
      "mobile/screens/operations_stock_agents_screen.js",
      "mobile/screens/executive_summary.js",
      "mobile/screens/global_search.js"
    ]
  },
  {
    key: "backend_and_ci",
    title: "Сервер, клиент синхронизации, тесты и GitHub Actions",
    files: [
      "backend/routes/sync_and_agents.js",
      "backend/sync_client.js",
      "backend/inbound_sync.js",
      "backend/full_sync_cycle.js",
      "backend/sync_runner.js",
      "mobile/agents/test_runner.js",
      "mobile/agents/full_system_check.js",
      "mobile/agents/release_readiness.js",
      ".github/workflows/build-android.yml"
    ]
  }
];

/**
 * Формирует сводку по разделам проекта и списку файлов
 */
export function getProjectReadinessReport() {
  const sections = PROJECT_MODULES_MAP.map((section) => ({
    key: section.key,
    title: section.title,
    filesCount: section.files.length,
    files: section.files
  }));

  const totalFiles = sections.reduce((sum, s) => sum + s.filesCount, 0);

  return {
    projectName: "Pocket COO (Local-First + 6 AI Agents)",
    sectionsCount: sections.length,
    totalFiles,
    sections
  };
}
