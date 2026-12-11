// Documentation consistency checker — enforcement helper for the rules in
// AGENTS.md. Checks that required documentation files exist and that relative
// Markdown links resolve to real files. It cannot understand *semantic* drift
// (see Phase 16 rules): the agent remains responsible for factual accuracy.
// Usage: node docs/check-docs.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const REQUIRED_DOCS = [
  'AGENTS.md',
  'README.md',
  'docs/AI_GUIDEBOOK.md',
  'docs/ENVIRONMENT_GUIDE.md',
  'docs/ARCHITECTURE.md',
  'docs/DATABASE_GUIDE.md',
  'docs/BACKEND_GUIDE.md',
  'docs/FRONTEND_GUIDE.md',
  'docs/SECURITY_RULES.md',
  'docs/CODING_CONVENTIONS.md',
  'docs/WORKFLOW.md',
  'docs/PROJECT_KNOWLEDGE.md',
  'docs/CURRENT_STATE.md',
  'docs/TASK_TRACKER.md',
  'docs/CHANGELOG.md',
  'docs/decisions/README.md',
  '.opencode/opencode.json',
];

const SKIP = new Set(['node_modules', '.git', 'dist', 'dist-ssr', 'storage', 'logs', '.vscode']);

function collectMarkdown(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue;
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) collectMarkdown(full, out);
    else if (entry.endsWith('.md')) out.push(full);
  }
  return out;
}

let failures = 0;
const fail = (msg) => { failures += 1; console.error(`FAIL ${msg}`); };

// 1. Required files exist (relative links in the doc set depend on them).
for (const rel of REQUIRED_DOCS) {
  if (!statSync(path.join(ROOT, ...rel.split('/')), { throwIfNoEntry: false })) {
    fail(`missing required file: ${rel}`);
  }
}

// 2. Relative links in every Markdown file point at existing files.
//    Skips http(s)/mailto/# targets and pure directory+dir index (README.md).
const mdFiles = collectMarkdown(ROOT);
for (const file of mdFiles) {
  const text = readFileSync(file, 'utf8');
  for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    let target = match[1]
      .replace(/^<|>$/g, '')
      .split('#')[0]
      .trim();
    if (!target || /^(https?:|mailto:)/.test(target)) continue;
    if (target.startsWith('/')) {
      fail(`${path.relative(ROOT, file)}: absolute link '${target}' is not portable`);
      continue;
    }
    const resolved = path.resolve(path.dirname(file), decodeURIComponent(target));
    const exists =
      statSync(resolved, { throwIfNoEntry: false }) ??
      statSync(path.join(resolved, 'README.md'), { throwIfNoEntry: false });
    if (!exists) fail(`${path.relative(ROOT, file)}: broken link -> ${target}`);
  }
}

// 3. Know where you are: report only (skip existing-but-untracked judgment —
//    that's git status, which agents check separately per Phase 12).
console.log(
  `Checked ${REQUIRED_DOCS.length} required files and links in ${mdFiles.length} Markdown files.`
);
if (failures > 0) {
  process.exitCode = 1;
  console.error(`${failures} documentation problem(s) found.`);
} else {
  console.log('Documentation consistency: OK');
}
