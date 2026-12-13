// Builds data/trends.json from data/archive/: which tracked questions came up in which weeks.
//
// A week starts on Monday, Central time (the run is scheduled for Monday 7:00 Central). When a week has more than one
// run (a rerun after a failure), the latest one counts. Weeks between the first and the latest run that have no run
// are kept as gaps, so the page shows missed weeks instead of hiding them.
//
// Each archived briefing carries a questionId: one of the ids in scripts/questions.json, or "new" when it fits none.
// Briefings without a questionId (tagging failed) are listed under the week but count toward no question.
//
// Run on its own: node scripts/build-trends.mjs (ingest.mjs also runs it after each successful run).

import { readFile, readdir, writeFile } from 'node:fs/promises';

const ROOT = new URL('../', import.meta.url);
const TZ = 'America/Chicago';

// Calendar date (YYYY-MM-DD) of an instant in Central time
function centralDate(iso) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

// Monday of the week that a YYYY-MM-DD date falls in, as YYYY-MM-DD (date math in UTC on a plain date: no DST surprises)
export function weekOf(isoInstant) {
  const d = new Date(centralDate(isoInstant) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

const addDays = (ymd, n) => {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export async function buildTrends() {
  const questions = JSON.parse(await readFile(new URL('scripts/questions.json', ROOT), 'utf8'));
  const dir = new URL('data/archive/', ROOT);
  const files = (await readdir(dir)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f));

  // latest run per week
  const runs = new Map();
  for (const f of files) {
    const run = JSON.parse(await readFile(new URL(f, dir), 'utf8'));
    if (run.status !== 'ok' || !Array.isArray(run.briefings)) continue;
    const week = weekOf(run.generatedAt);
    const prev = runs.get(week);
    if (!prev || run.generatedAt > prev.generatedAt) runs.set(week, run);
  }
  if (!runs.size) throw new Error('No archived runs to build trends from');

  const known = new Set(questions.map((q) => q.id));
  const sorted = [...runs.keys()].sort();
  const weeks = [];
  for (let w = sorted[0]; w <= sorted[sorted.length - 1]; w = addDays(w, 7)) {
    const run = runs.get(w);
    weeks.push(run
      ? {
          week: w,
          run: true,
          generatedAt: run.generatedAt,
          briefings: run.briefings.map((b) => ({
            questionId: known.has(b.questionId) || b.questionId === 'new' ? b.questionId : null,
            title: b.title,
            category: b.category,
          })),
        }
      : { week: w, run: false, briefings: [] });
  }

  const out = { generatedAt: new Date().toISOString(), timeZone: TZ, questions, weeks };
  await writeFile(new URL('data/trends.json', ROOT), JSON.stringify(out, null, 2) + '\n');
  const withRun = weeks.filter((w) => w.run).length;
  console.log(`Trends: ${weeks.length} weeks (${withRun} with a run) written to data/trends.json`);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  buildTrends().catch((err) => {
    console.error(`Trends build failed: ${err.message}`);
    process.exit(1);
  });
}
