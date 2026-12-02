// Модуль итоговой оценки готовности проекта к запуску, синхронизации и сборке
// Проверяет наличие всех заявленных файлов разделов и формирует читаемый отчёт

import fs from "node:fs";
import path from "node:path";
import { PROJECT_MODULES_MAP } from "./project_status.js";

/**
 * Проверяет наличие файлов проекта на диске и возвращает отчёт по каждому разделу
 */
export function evaluateReleaseReadiness(rootDir = process.cwd()) {
  const sectionsReport = PROJECT_MODULES_MAP.map((section) => {
    const fileChecks = section.files.map((relPath) => {
      const fullPath = path.resolve(rootDir, relPath);
      const exists = fs.existsSync(fullPath);
      return {
        file: relPath,
        exists
      };
    });

    const presentCount = fileChecks.filter((f) => f.exists).length;
    const missingFiles = fileChecks.filter((f) => !f.exists).map((f) => f.file);

    return {
      key: section.key,
      title: section.title,
      presentCount,
      totalCount: fileChecks.length,
      complete: missingFiles.length === 0,
      missingFiles
    };
  });

  const totalPresent = sectionsReport.reduce((sum, s) => sum + s.presentCount, 0);
  const totalExpected = sectionsReport.reduce((sum, s) => sum + s.totalCount, 0);
  const allSectionsComplete = sectionsReport.every((s) => s.complete);

  const lines = [
    "ОТЧЁТ ГОТОВНОСТИ ПРОЕКТА: Pocket COO (Local-First + 6 AI Agents)",
    `Файлов на месте: ${totalPresent} из ${totalExpected}`,
    `Статус готовности ядра: ${allSectionsComplete ? "ГОТОВО К ЗАПУСКУ И СБОРКЕ" : "ТРЕБУЕТСЯ ДОРАБОТКА"}`,
    ""
  ];

  for (const s of sectionsReport) {
    const badge = s.complete ? "[OK]" : "[НЕ ХВАТАЕТ ФАЙЛОВ]";
    lines.push(`${badge} ${s.title} (${s.presentCount}/${s.totalCount})`);
    if (!s.complete) {
      lines.push(`    Отсутствуют: ${s.missingFiles.join(", ")}`);
    }
  }

  return {
    ready: allSectionsComplete,
    totalPresent,
    totalExpected,
    sections: sectionsReport,
    readableReport: lines.join("\n")
  };
}
