// Token Launch Radar: the entry point.
//
// Reads the sealed snapshot, prices every pre-token protocol with the
// peer-anchor model in lib/, and writes the ranked board. Run locally with
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
// In the grader's container the snapshot is at /input/snapshot.json and the
// output directory is /output.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardProblem, buildBoard, buildLiveSet, buildPageData, pageDataScript } from './lib/board.ts';
import { parseSnapshotDoc } from './lib/snapshot.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps, mirrored so a bad hand-in fails here first. */
const DOSSIER_TEXT_MAX = 65_536;
const SHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASH_CAPS = { max_files: 400, max_bytes: 4_194_304 };
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Read a --name value from the arguments, in either spelling. */
function argument(name: string, fallback: string): string {
  const args = process.argv.slice(2);
  const at = args.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < args.length) return args[at + 1]!;
  const joined = args.find((a) => a.startsWith(`--${name}=`));
  return joined === undefined ? fallback : joined.slice(name.length + 3);
}

/** Where the snapshot lives: a file, or a directory holding snapshot.json. */
function snapshotPath(): string {
  const given = argument('input', '/input');
  return given.endsWith('.json') ? given : join(given, 'snapshot.json');
}

const inputFile = snapshotPath();
if (!existsSync(inputFile)) {
  process.stderr.write(`launch radar: no snapshot at ${inputFile} (pass --input <file|dir>)\n`);
  process.exit(2);
}
const outputDir = argument('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const doc = parseSnapshotDoc(readFileSync(inputFile, 'utf8'));
const { rows, anchors } = buildBoard(doc);
const problem = boardProblem(rows, doc);
if (problem !== null) {
  process.stderr.write(`launch radar: refusing to write a board the gate would reject: ${problem}\n`);
  process.exit(1);
}

/** Copy a directory's regular files across, skipping dot-names; returns the names copied. */
function copyDirectory(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const source = join(from, name);
    if (!statSync(source).isFile()) continue;
    copyFileSync(source, join(to, name));
    copied.push(name);
  }
  return copied;
}

mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, 'board.json'), `${JSON.stringify({ rows })}\n`);
const live = buildLiveSet(doc);
const pageData = buildPageData(doc, rows, anchors, live);
writeFileSync(join(outputDir, 'data.js'), pageDataScript(pageData));
const dashboardFiles = copyDirectory(join(repoRoot, 'dashboard'), join(outputDir, 'dashboard'));
const shotFiles = copyDirectory(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));
if (shotFiles.length < 3) {
  process.stderr.write(`launch radar: screenshots/ holds ${shotFiles.length} images: hand in 3 (the board, a detail view, a filtered view)\n`);
  process.exit(1);
}
for (const name of shotFiles) {
  if (!SHOT_NAME.test(name)) {
    process.stderr.write(`launch radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier goes last: the scorer rebuilds it from this same output and
// compares the bytes, so nothing may be written after it.
writeFileSync(
  join(outputDir, 'dossier.json'),
  buildDossier(outputDir, { text_max_bytes: DOSSIER_TEXT_MAX, screenshots: SHOT_CAPS, dashboard: DASH_CAPS }),
);
process.stdout.write(
  `launch radar: ${doc.protocols.length} protocols read, ${rows.length} rows ranked (${pageData.counts.early} early finds), ${live.length} live tokens set aside\n` +
    `launch radar: wrote board.json, data.js, dashboard/ (${dashboardFiles.length} files), screenshots/ (${shotFiles.length} images) and dossier.json under ${outputDir}\n`,
);
