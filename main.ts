// main.ts — hand in the Emberfall Vale survival game.
//
// Copies game/ and screenshots/ from this repository into the output
// directory and writes dossier.json there with buildDossier from
// vendor/makefun-game.ts.
//
// The grader runs `node main.ts` with the working directory /: the
// repository is read-only (at /bot, or MAKEFUN_BOT_DIR) and the output
// directory is a root-owned 0777 mount (at /output, or
// MAKEFUN_OUTPUT_DIR). This program therefore never removes, renames,
// recreates or chmods the output directory itself. It only creates
// entries inside it, and if it clears anything it clears only entries
// inside it. Node 22 standard library only, no network, deterministic:
// no timestamps and no random numbers, so two runs write byte-identical
// output.

import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

// The competition's own caps, from the kit's RULES.txt: the dossier's
// text holds at most 163,840 UTF-8 bytes, screenshots/ holds at most 4
// images of at most 256 KiB each, game/ holds at most 993 entries and
// 48 MiB, and no path under game/ is longer than 1,000 UTF-8 bytes.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

/** The repository this file lives in, never the working directory. */
function botDir(): string {
  const fromEnv = process.env.MAKEFUN_BOT_DIR;
  if (fromEnv !== undefined && fromEnv !== '') return resolve(fromEnv);
  return dirname(fileURLToPath(import.meta.url));
}

/** The output directory, never the working directory. */
function outputDir(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR;
  if (fromEnv !== undefined && fromEnv !== '') return resolve(fromEnv);
  return '/output';
}

/** A name sort that is the same on every machine. */
function byName(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Make one entry inside the output directory removable: a copied tree
 * can hold read-only directories, and removing those needs write
 * permission on the directory itself first. Only ever called on entries
 * inside the output directory, never on the output directory.
 */
function makeRemovable(target: string): void {
  const stat = lstatSync(target);
  if (stat.isSymbolicLink()) return;
  if (stat.isDirectory()) {
    for (const child of readdirSync(target)) {
      makeRemovable(join(target, child));
    }
    chmodSync(target, 0o755);
  } else {
    chmodSync(target, 0o644);
  }
}

/**
 * Remove every entry inside `dir`, and nothing else: the directory
 * itself is never removed, renamed, recreated or chmodded. A fresh
 * output directory is empty, so this normally removes nothing.
 */
function clearInside(dir: string): void {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    if ((err as { code?: unknown }).code === 'ENOENT') return;
    throw err;
  }
  entries.sort((a, b) => byName(a.name, b.name));
  for (const entry of entries) {
    const target = join(dir, entry.name);
    makeRemovable(target);
    rmSync(target, { recursive: true, force: true });
  }
}

/**
 * Copy a directory tree of plain files and directories, in name order,
 * so the copy is byte for byte the source. Anything that is neither a
 * file nor a directory (a symlink, a socket, ...) is left out: the
 * entry hands in plain files and directories only.
 */
function copyTree(srcDir: string, destDir: string): void {
  mkdirSync(destDir, { recursive: true });
  const entries = readdirSync(srcDir, { withFileTypes: true });
  entries.sort((a, b) => byName(a.name, b.name));
  for (const entry of entries) {
    const src = join(srcDir, entry.name);
    const dest = join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyTree(src, dest);
    } else if (entry.isFile()) {
      copyFileSync(src, dest);
    }
  }
}

function main(): void {
  const bot = botDir();
  const out = outputDir();
  // Create the output directory when it is missing. When it already
  // exists this is a no-op: it is never removed or touched itself.
  mkdirSync(out, { recursive: true });
  clearInside(out);
  copyTree(join(bot, 'game'), join(out, 'game'));
  copyTree(join(bot, 'screenshots'), join(out, 'screenshots'));
  // Fail fast with a clear message when the copied game has no entry
  // page, instead of leaving buildDossier to report it.
  if (!existsSync(join(out, 'game', 'index.html'))) {
    throw new Error('main.ts: game/index.html is missing after the copy');
  }
  const dossier = buildDossier(out, CAPS);
  // dossier.json is a fresh file written here, never an overwrite of a
  // copied file: the copies keep their read-only mode, this one is new.
  writeFileSync(join(out, 'dossier.json'), dossier);
}

main();
