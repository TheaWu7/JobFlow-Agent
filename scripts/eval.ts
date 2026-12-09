import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generateArtifact } from "@/lib/generate";
import { judgeArtifact } from "@/lib/judge";
import type { ChatRequest } from "@/lib/types";
import { SAMPLES } from "./samples";

const ARTIFACT_DIR = join(process.cwd(), "docs", "eval-artifacts");

interface Row {
  name: string;
  task: string;
  overall: number | null;
  dimensions: string[];
  genMs: number | null;
  judgeMs: number | null;
  artifactFile: string | null; // 相对 docs/ 的路径，如 eval-artifacts/xxx.json
  error?: string;
}

async function main() {
  const startedAt = Date.now();
  const stamp = fileStamp();
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const rows: Row[] = [];

  for (const sample of SAMPLES) {
    const request: ChatRequest = {
      requestId: `eval_${Date.now()}_${sample.name}`,
      task: sample.task,
      input: sample.input,
      context: sample.context,
      transcript: sample.transcript,
      demoMode: false
    };

    const genStart = Date.now();
    const artifact = await generateArtifact(request);
    const genMs = Date.now() - genStart;
    if (!artifact) {
      rows.push({ name: sample.name, task: sample.task, overall: null, dimensions: [], genMs, judgeMs: null, artifactFile: null, error: "生成失败" });
      continue;
    }

    // 每个 artifact 单独存一个 json 文件（命令行不打印，太长看不清）
    const fileName = `${stamp}-${sample.name}.json`;
    const artifactFile = `eval-artifacts/${fileName}`;
    writeFileSync(join(ARTIFACT_DIR, fileName), JSON.stringify(artifact, null, 2));

    const judgeStart = Date.now();
    const score = await judgeArtifact(artifact.type, artifact);
    const judgeMs = Date.now() - judgeStart;
    if (!score) {
      rows.push({ name: sample.name, task: artifact.type, overall: null, dimensions: [], genMs, judgeMs, artifactFile, error: "打分失败" });
      continue;
    }

    rows.push({
      name: sample.name,
      task: artifact.type,
      overall: score.overall,
      dimensions: score.dimensions.map((d) => `${d.name}:${d.score}`),
      genMs,
      judgeMs,
      artifactFile
    });
  }

  const scored = rows.filter((r) => r.overall !== null);
  const avg = scored.length
    ? scored.reduce((sum, r) => sum + (r.overall ?? 0), 0) / scored.length
    : null;
  const totalMs = Date.now() - startedAt;

  printReport(rows, avg, totalMs);
  appendReport(rows, avg, totalMs);
}

function printReport(rows: Row[], avg: number | null, totalMs: number) {
  console.log("\n===== 评测报告 =====\n");
  for (const row of rows) {
    const timing = `生成 ${fmtMs(row.genMs)} / 打分 ${fmtMs(row.judgeMs)}`;
    if (row.error) {
      console.log(`❌ [${row.name}] ${row.error}（${timing}）`);
    } else {
      console.log(`[${row.name}] (${row.task}) overall=${row.overall}  ${timing}`);
      console.log(`    ${row.dimensions.join("  ")}`);
    }
  }
  if (avg !== null) {
    console.log(`\n平均分：${avg.toFixed(2)} / 5`);
    const low = rows.filter((r) => (r.overall ?? 5) < 3);
    if (low.length) {
      console.log("低分样例（<3，优先改进）：");
      low.forEach((r) => console.log(`  - ${r.name} (${r.overall})`));
    }
  }
  console.log(`总耗时：${fmtMs(totalMs)}`);
  console.log("");
}

// 把每次报告追加进 docs/eval-reports.md（不覆盖，形成分数历史）
function appendReport(rows: Row[], avg: number | null, totalMs: number) {
  const lines: string[] = [];
  lines.push(`\n## ${now()}`);
  lines.push("");
  lines.push("| 样例 | 任务 | overall | 生成耗时 | 打分耗时 | 维度 | 结果 |");
  lines.push("|---|---|---|---|---|---|---|");
  for (const row of rows) {
    const overall = row.error ? `❌ ${row.error}` : String(row.overall);
    const dims = row.error ? "-" : row.dimensions.join("；");
    const link = row.artifactFile ? `[查看](${row.artifactFile})` : "-";
    lines.push(`| ${row.name} | ${row.task} | ${overall} | ${fmtMs(row.genMs)} | ${fmtMs(row.judgeMs)} | ${dims} | ${link} |`);
  }
  if (avg !== null) {
    lines.push("");
    lines.push(`**平均分：${avg.toFixed(2)} / 5**`);
  }
  lines.push(`**总耗时：${fmtMs(totalMs)}**`);
  lines.push("");

  const reportPath = join(process.cwd(), "docs", "eval-reports.md");
  appendFileSync(reportPath, lines.join("\n"));
  console.log(`报告已追加到 docs/eval-reports.md\n`);
}

function fmtMs(ms: number | null) {
  if (ms === null) return "-";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function now() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function fileStamp() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

main();
