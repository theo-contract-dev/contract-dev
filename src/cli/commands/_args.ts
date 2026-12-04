// Tiny shared arg-parsing helpers used by every subcommand-style CLI module
// (function-override, balance, state, impersonate, …).

export interface ParsedFlags {
  _: string[];
  [key: string]: string | string[] | undefined;
}

// Tiny flag parser. Supports --key=value and --key value. Booleans (--flag with
// no value) come back as 'true'. Anything not preceded by --flag is positional.
// A flag given twice keeps both values, in order (`--row a --row b`); `flag` reads
// the last one, `flagAll` every one.
export function parseFlags(args: string[]): ParsedFlags {
  const out: ParsedFlags = { _: [] };
  const set = (key: string, value: string) => {
    const prev = out[key];
    out[key] = prev === undefined ? value : Array.isArray(prev) ? [...prev, value] : [prev, value];
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq >= 0) {
        set(a.slice(2, eq), a.slice(eq + 1));
      } else {
        // an empty value (--value "") is a value, given to clear the part; only a missing one reads as true
        const next = args[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          set(a.slice(2), next);
          i++;
        } else {
          set(a.slice(2), 'true');
        }
      }
    } else {
      (out._ as string[]).push(a);
    }
  }
  // every flag a command looks at is noted, so one it never looked at can be said (index.ts: it did nothing)
  const note = (key: string | symbol): void => {
    if (typeof key !== 'string' || key === '_') return;
    FLAGS_READ.add(key);
  };
  for (const key of Object.keys(out)) if (key !== '_') FLAGS_PARSED.add(key);
  return new Proxy(out, {
    get: (target, key, receiver) => (note(key), Reflect.get(target, key, receiver)),
    has: (target, key) => (note(key), Reflect.has(target, key)),
  });
}

const FLAGS_READ = new Set<string>();
const FLAGS_PARSED = new Set<string>();

/**
 * The flags on the line that the command never looked at: each changed nothing. `raw` is the flags some command reads
 * straight off its arguments (commands/_flagNames RAW_FLAGS), which are never counted. Empty when the command rewrote
 * its arguments before reading them (a flag parsed that was not typed), since the names no longer line up.
 */
export function flagsUnused(args: string[], raw: ReadonlySet<string>): string[] {
  const typed = Array.from(new Set(args.filter((a) => a.startsWith('--') && a.length > 2).map((a) => a.slice(2).split('=')[0])));
  if (Array.from(FLAGS_PARSED).some((k) => !typed.includes(k))) return [];
  return typed.filter((k) => !FLAGS_READ.has(k) && !raw.has(k));
}

/** Test hook: the notes are kept for the life of the process. */
export function resetFlagNotes(): void {
  FLAGS_READ.clear();
  FLAGS_PARSED.clear();
}

export function flag(flags: ParsedFlags, name: string): string | undefined {
  const v = flags[name];
  if (Array.isArray(v)) return v[v.length - 1];
  return typeof v === 'string' ? v : undefined;
}

/** Every value of a repeated flag, in order; `[]` when it was not passed. */
export function flagAll(flags: ParsedFlags, name: string): string[] {
  const v = flags[name];
  if (Array.isArray(v)) return v;
  return typeof v === 'string' ? [v] : [];
}

/**
 * Refuse a flag the command does not take, naming the ones it does: a flag dropped silently
 * changes what the command means (an alert condition left out fires on everything).
 */
export function onlyFlags(flags: ParsedFlags, command: string, takes: readonly string[]): void {
  const unknown = Object.keys(flags).filter((k) => k !== '_' && !takes.includes(k));
  if (unknown.length) throw new Error(`Unknown flag --${unknown[0]} for ${command}. It takes ${takes.length ? takes.map((f) => `--${f}`).join(', ') : 'no flags'}.`);
}

export function requirePositional(positional: string[], idx: number, label: string): string {
  const v = positional[idx];
  if (!v) throw new Error(`Missing the ${label}.`);
  return v;
}

export function requireFlag(flags: ParsedFlags, name: string): string {
  const v = flag(flags, name);
  if (v === undefined || v.length === 0 || v === 'true') {
    throw new Error(`Missing --${name}.`);
  }
  return v;
}

export function parseJsonStringArray(raw: string, label: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`${label} must be a JSON array (got: ${raw})`);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON array (got: ${raw})`);
  }
  return parsed.map((v) => (typeof v === 'string' ? v : String(v)));
}

// Accept an amount as decimal ("1000"), 0x-hex ("0x3e8"), or with a `wei`/`ether`
// unit suffix ("1 ether"). Returns the value as a decimal string (BigInt fits).
// Negative values are rejected — every caller currently maps to a non-negative.
export function parseAmount(raw: string, label: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error(`Missing the ${label}.`);

  // Inline unit suffix: "1 ether", "1000000 wei"
  const unitMatch = trimmed.match(/^(\S+)\s+(wei|ether)$/i);
  if (unitMatch) {
    const num = parseAmount(unitMatch[1], label);
    if (unitMatch[2].toLowerCase() === 'ether') {
      return (BigInt(num) * BigInt(10) ** BigInt(18)).toString();
    }
    return num;
  }

  let value: bigint;
  try {
    value = BigInt(trimmed);
  } catch {
    throw new Error(`${label} must be a non-negative integer (decimal or 0x-hex). Got: ${raw}`);
  }
  if (value < BigInt(0)) {
    throw new Error(`${label} must be non-negative. Got: ${raw}`);
  }
  return value.toString();
}
