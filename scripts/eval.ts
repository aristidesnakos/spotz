/**
 * M1 eval: extract → match → label on every screenshot in eval/screenshots,
 * scored against eval/labels.csv.
 *
 *   npm run eval                       # all labelled screenshots
 *   npm run eval -- --only athens      # files whose name contains "athens"
 *   SPOTZ_VISION_MODEL=claude-opus-5-5 npm run eval   # compare a second model
 *
 * Needs ANTHROPIC_API_KEY and GOOGLE_PLACES_API_KEY (e.g. in .env.local).
 * Writes eval/results/<timestamp>.{md,json}.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { config } from "../src/lib/config";
import { parseCsv } from "../src/lib/eval/csv";
import {
  type LabelRow,
  type RowResult,
  type Summary,
  gate,
  pairOutcomes,
  renderTable,
  scoreRow,
  toLabelRow,
} from "../src/lib/eval/evaluate";
import { extractWithClaude } from "../src/lib/pipeline/extract";
import { type PipelineDeps, type PipelineResult, runPipeline } from "../src/lib/pipeline/pipeline";
import { searchGooglePlaces } from "../src/lib/pipeline/places";

export interface EvalOptions {
  dir: string; // folder with labels.csv and screenshots/
  only?: string;
  concurrency?: number;
  log?: (s: string) => void;
}

export async function runEval(opts: EvalOptions, deps: PipelineDeps): Promise<Summary & { raw: Record<string, PipelineResult | { error: string }> }> {
  const log = opts.log ?? (() => {});
  const labels = parseCsv(readFileSync(join(opts.dir, "labels.csv"), "utf8"))
    .map(toLabelRow)
    .filter((l) => l.file && (!opts.only || l.file.includes(opts.only)));

  const byFile = new Map<string, LabelRow[]>();
  for (const l of labels) byFile.set(l.file, [...(byFile.get(l.file) ?? []), l]);
  const files = [...byFile.keys()];

  const rows: RowResult[] = [];
  const costs = { vision: [] as number[], places: [] as number[] };
  const latencyMs: number[] = [];
  const raw: Record<string, PipelineResult | { error: string }> = {};

  let next = 0;
  async function worker() {
    while (next < files.length) {
      const file = files[next++];
      const fileLabels = byFile.get(file)!;
      const path = join(opts.dir, "screenshots", file);
      if (!existsSync(path)) {
        log(`  missing file: ${file}`);
        for (const l of fileLabels) rows.push(scoreRow(l, null, "screenshot file not found"));
        continue;
      }
      const t0 = Date.now();
      try {
        const result = await runPipeline(readFileSync(path), deps);
        latencyMs.push(Date.now() - t0);
        raw[file] = result;
        costs.vision.push(result.costUsd.vision);
        costs.places.push(result.costUsd.placesListPrice);
        for (const { label, outcome } of pairOutcomes(fileLabels, result.outcomes)) {
          rows.push(scoreRow(label, outcome, result.extract.error));
        }
        log(`  ${file}: ${result.outcomes.map((o) => `${o.candidates[0]?.name ?? o.extracted.name} [${o.decision} ${o.confidence}]`).join("; ") || "no places"}`);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        raw[file] = { error: msg };
        log(`  ${file}: ERROR ${msg}`);
        for (const l of fileLabels) rows.push(scoreRow(l, null, msg));
      }
    }
  }
  await Promise.all(Array.from({ length: opts.concurrency ?? 4 }, worker));
  rows.sort((a, b) => a.label.file.localeCompare(b.label.file));
  return { rows, screenshots: files.length, costs, latencyMs, raw };
}

async function main() {
  // Load .env.local if present (no dependency on dotenv).
  for (const f of [".env.local", ".env"]) {
    if (!existsSync(f)) continue;
    for (const line of readFileSync(f, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
  const args = process.argv.slice(2);
  const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : undefined;
  const dir = resolve("eval");

  console.log(`Spotz eval — model ${config.visionModel}, threshold ${config.autoSaveThreshold}`);
  const summary = await runEval(
    { dir, only, log: console.log },
    { extract: extractWithClaude, search: searchGooglePlaces },
  );
  const table = renderTable(summary);
  const g = gate(summary);
  const verdict = g.pass ? "GATE: PASS" : `GATE: FAIL — ${g.reasons.join("; ")}`;

  console.log(`\n${table}\n\n${verdict}`);

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  mkdirSync(join(dir, "results"), { recursive: true });
  const header = `# Eval ${stamp}\n\nModel: ${config.visionModel} · screenshots: ${summary.screenshots} · threshold: ${config.autoSaveThreshold}\n\n`;
  writeFileSync(join(dir, "results", `${stamp}.md`), `${header}${table}\n\n${verdict}\n`);
  writeFileSync(join(dir, "results", `${stamp}.json`), JSON.stringify({ config, summary }, null, 2));
  console.log(`\nSaved eval/results/${stamp}.md`);
  process.exitCode = g.pass ? 0 : 1;
}

if (process.argv[1]?.endsWith("eval.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(2);
  });
}
