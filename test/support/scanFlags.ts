// Every flag name the CLI's source knows: each `--name` written anywhere in it (help, errors, examples) and each name a
// command reads off its flags. src/cli/commands/_flagNames.ts is this list, checked in; flagNames.test.ts keeps it current.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const READS = /\b(?:flag|flagAll|wordFlag|valueOf|value|values|isOn|listOf|listFlag|numberFlag|requireFlag|has|seriesRange|refuseDays|nameOf|onScope)\(\s*\w+\s*,\s*'([a-z][a-z0-9-]*)'/g;
const TOKENS = /--([a-z][a-z0-9]*(?:-[a-z0-9]+)*)/g;

export function scanFlags(root: string): string[] {
  const names = new Set<string>();
  const walk = (dir: string): void => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith('.ts') && !p.endsWith('_flagNames.ts')) {
        const src = readFileSync(p, 'utf8');
        for (const m of src.matchAll(TOKENS)) names.add(m[1]);
        for (const m of src.matchAll(READS)) names.add(m[1]);
      }
    }
  };
  walk(root);
  return [...names].sort();
}

const IMPORTS = /(?:from|import\()\s*'(\.[^']+)'/g;

/** Every flag a file reads off its flags (not the ones it only writes about). */
const readsOf = (src: string): string[] => [...src.matchAll(READS)].map((m) => m[1]);
/** Every flag a file names: the ones it reads and each `--name` in its help, errors and examples. */
const namesOf = (src: string): string[] => [...readsOf(src), ...[...src.matchAll(TOKENS)].map((m) => m[1])];

/**
 * The flags each command takes: every flag its own file names (its help documents them) and every flag read by a
 * file it imports, however far down. Read off index.ts: `case '<command>'` to the `<x>Command(` it calls to the file
 * that function is imported from. Wider than the truth (a helper's reads count for every command that imports it),
 * never narrower, so nothing a command reads is refused.
 */
export function scanCommandFlags(root: string): Record<string, string[]> {
  const index = readFileSync(join(root, 'index.ts'), 'utf8');
  const fileOf = new Map<string, string>();
  for (const m of index.matchAll(/import\s*\{([^}]+)\}\s*from\s*'\.\/commands\/([A-Za-z_]+)'/g)) for (const name of m[1].split(',')) fileOf.set(name.trim(), join(root, 'commands', `${m[2]}.ts`));
  const body = index.slice(index.indexOf('export async function run('));
  const entry = new Map<string, Set<string>>();
  let labels: string[] = [];
  let open = false;
  for (const line of body.split('\n')) {
    const label = /^\s*case '([a-z-]+)':/.exec(line);
    if (label) {
      if (!open) labels = [];
      labels.push(label[1]);
      open = true;
      continue;
    }
    if (!labels.length) continue;
    open = false;
    for (const call of line.matchAll(/\b([a-z][A-Za-z]*Command)\(/g)) {
      const file = fileOf.get(call[1]);
      if (file) for (const l of labels) entry.set(l, (entry.get(l) ?? new Set()).add(file));
    }
    if (/^\s*default:/.test(line)) break;
  }
  const src = (p: string): string => readFileSync(p, 'utf8');
  const closure = (file: string): string[] => {
    const seen = new Set([file]);
    const stack = [file];
    while (stack.length) {
      const at = stack.pop()!;
      for (const m of src(at).matchAll(IMPORTS)) {
        const next = join(at, '..', `${m[1]}.ts`);
        if (seen.has(next) || next.endsWith('index.ts') || next.endsWith('_flagNames.ts')) continue;
        try {
          statSync(next);
        } catch {
          continue;
        }
        seen.add(next);
        stack.push(next);
      }
    }
    seen.delete(file);
    return [...seen];
  };
  const out: Record<string, string[]> = {};
  for (const [command, files] of [...entry].sort(([a], [b]) => a.localeCompare(b))) {
    const names = new Set<string>();
    for (const file of files) {
      for (const n of namesOf(src(file))) names.add(n);
      for (const dep of closure(file)) for (const n of namesOf(src(dep))) names.add(n);
    }
    out[command] = [...names].sort();
  }
  return out;
}

const wrapped = (names: string[], indent: string): string => {
  const lines: string[] = [];
  let cur = indent;
  for (const n of names) {
    const word = ` '${n}',`;
    if (cur.length + word.length > 118) {
      lines.push(cur);
      cur = indent;
    }
    cur += word;
  }
  lines.push(cur);
  return lines.join('\n');
};

/** The flags some command reads straight off its arguments (`a === '--name'`, `args.includes('--name')`): never counted as unused. */
export function scanRawFlags(root: string): string[] {
  const names = new Set<string>();
  const walk = (dir: string): void => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith('.ts') && !p.endsWith('_flagNames.ts')) for (const m of readFileSync(p, 'utf8').matchAll(/(?:===\s*|includes\(|startsWith\(|indexOf\()'--([a-z][a-z0-9]*(?:-[a-z0-9]+)*)=?'/g)) names.add(m[1]);
    }
  };
  walk(root);
  return [...names].sort();
}

/** The checked-in file's text for the names and each command's own. */
export function flagNamesFile(names: string[], byCommand: Record<string, string[]> = {}, raw: string[] = []): string {
  const commands = Object.entries(byCommand)
    .map(([c, ns]) => `  ${/^[a-z]+$/.test(c) ? c : `'${c}'`}: new Set([\n${wrapped(ns, '   ')}\n  ]),`)
    .join('\n');
  return (
    `// GENERATED by \`npx ts-node test/support/genFlagNames.ts\`: every flag name the CLI's source knows (test/support/scanFlags.ts).\n// A flag typed that is not here is a typo, refused before the command runs (index.ts). Do not edit by hand.\nexport const FLAG_NAMES: ReadonlySet<string> = new Set([\n${wrapped(names, ' ')}\n]);\n` +
    `\n// The flags each command takes: what its own file names and what the files it imports read. A flag another command\n// takes is refused before this one runs.\nexport const COMMAND_FLAGS: Record<string, ReadonlySet<string>> = {\n${commands}\n};\n` +
    `\n// The flags some command reads straight off its arguments: never said to have done nothing.\nexport const RAW_FLAGS: ReadonlySet<string> = new Set([\n${wrapped(raw, ' ')}\n]);\n`
  );
}
