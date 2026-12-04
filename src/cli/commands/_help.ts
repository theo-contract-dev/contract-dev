// HELP THAT FITS THE TERMINAL (2026-12-03). The help texts are written as a usage on the left and what it does in a
// column on the right, and many of their lines ran past 120 characters (one to 196), which a terminal breaks mid-word
// and back at the left edge, so the column was lost. Every help prints through here: a line that does not fit is
// broken at a space and carried on under the column it belongs to. A line that fits is printed as it was written.

/** The widest a help line is printed: the terminal's width, between 60 and 120; 120 where there is no terminal. */
export function helpWidth(): number {
  const cols = process.stdout.isTTY ? process.stdout.columns : undefined;
  return Math.max(60, Math.min(120, cols && cols > 0 ? cols : 120));
}

/** Where the right-hand column starts on a "usage   what it does" line; null for a line with no such column. */
function columnOf(line: string): number | null {
  const m = /^(\s*\S(?:.*?\S)?)(\s{3,})\S/.exec(line);
  return m ? m[1].length + m[2].length : null;
}

const indentOf = (line: string): number => /^\s*/.exec(line)![0].length;

/** The words of a line, a short quoted phrase kept whole so `--where "id in Pools"` is never broken inside its quotes. */
const wordsOf = (text: string): string[] => text.match(/(?:[^\s"]+|"[^"\n]{0,60}"|")+/g) ?? [];

/** Words broken into lines of at most `width`, the first after `lead`, the rest under `hang` spaces. */
function wrap(lead: string, text: string, hang: number, width: number): string[] {
  const out: string[] = [];
  let cur = lead;
  let fresh = true;
  for (const word of wordsOf(text)) {
    if (!fresh && cur.length + 1 + word.length > width) {
      out.push(cur);
      cur = ' '.repeat(hang) + word;
    } else {
      cur += (fresh ? '' : ' ') + word;
    }
    fresh = false;
  }
  out.push(cur);
  return out;
}

/** A line that carries on a list of flags (`[--column …]`, `--read …`), which keeps one line per flag. */
const isFlags = (body: string): boolean => /^(?:\[|--|\||contract-dev\b)/.test(body);

/** A help text with every line fitted to `width`. */
export function fitHelp(text: string, width = helpWidth()): string {
  const lines = text.split('\n');
  const out: string[] = [];
  // a description keeps at least this much of the line; past it (a narrow terminal) it goes under its usage instead
  const furthest = width - 56;
  // the column the descriptions around a line were written in, and where the last usage began
  let column: number | null = null;
  let usageIndent = 2;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const body = line.trim();
    const indent = indentOf(line);
    const col = columnOf(line);
    if (!body) {
      column = null;
      out.push(line);
      continue;
    }
    // a line in the description's own column is part of it, even when it opens with a flag's name
    const prose: boolean = col == null && indent >= 12 && (!isFlags(body) || indent === column);
    if (col == null && !prose) {
      // a usage with no description, a list of flags or a paragraph: a long one is carried on under itself
      if (indent < 12) usageIndent = indent;
      if (line.length <= width) out.push(line);
      else out.push(...wrap(' '.repeat(indent), body, Math.min(indent + (isFlags(body) ? 6 : 0), Math.max(8, furthest)), width));
      continue;
    }
    if (col != null) usageIndent = indent;
    // the column this description was written in: its own, or the page's when a long usage pushed it further right
    const pushed = col != null && column != null && col > column;
    const written: number = pushed ? column! : (col ?? indent);
    column = written;
    // the sentence runs on over the lines under it that sit in that column
    let j = i + 1;
    while (j < lines.length && lines[j].trim() && columnOf(lines[j]) == null && indentOf(lines[j]) === written) j++;
    const block = lines.slice(i, j);
    i = j - 1;
    const at = written > furthest ? usageIndent + 8 : written;
    if (at === written && !pushed && block.every((l) => l.length <= width)) {
      out.push(...block);
      continue;
    }
    if (at === written && pushed && block.every((l) => l.length <= width)) {
      out.push(...block);
      continue;
    }
    const usage = col != null ? line.slice(0, col).trimEnd() : '';
    // the block's sentences: a line that was ended early on purpose, or that opens on a flag's own note (`--to: …`),
    // still starts a line of its own
    const longest = Math.max(...block.map((l) => l.length));
    const parts: string[] = [];
    block.forEach((l, k) => {
      const words = k === 0 && col != null ? l.slice(col) : l.trim();
      const own = k === 0 || block[k - 1].length < longest - 30 || /^--[a-z][a-z-]*:/.test(words);
      if (own) parts.push(words);
      else parts[parts.length - 1] += ` ${words}`;
    });
    if (col != null && (at !== col || usage.length >= at)) {
      // the usage has the line to itself, and what it does goes under it
      out.push(...wrap(' '.repeat(indent), usage.trim(), indent + 6, width));
      for (const part of parts) out.push(...wrap(' '.repeat(at), part, at, width));
    } else {
      parts.forEach((part, k) => out.push(...wrap(k === 0 ? usage.padEnd(at) : ' '.repeat(at), part, at, width)));
    }
  }
  return out.join('\n');
}

/** Print a help text, fitted to the terminal. */
export function showHelp(text: string, toStderr = false): void {
  (toStderr ? console.error : console.log)(fitHelp(text));
}

/** How many single-letter edits turn one word into the other. */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
}

/** The word of `known` nearest to what was typed, when it is near enough to be what was meant. */
export function nearest(said: string, known: readonly string[]): string | null {
  const word = said.toLowerCase();
  let best: string | null = null;
  let bestAt = Infinity;
  for (const k of known) {
    // one word opening the other counts as near, when the shorter is long enough to mean it
    const d = Math.min(k.length, word.length) >= 3 && (k.startsWith(word) || word.startsWith(k)) ? 1 : distance(word, k);
    if (d < bestAt) [best, bestAt] = [k, d];
  }
  return best && bestAt <= (word.length <= 3 ? 1 : 2) ? best : null;
}

/**
 * A word a command does not know, said the same way everywhere: one line naming it, the nearest word the command
 * does know, and where its help is. Thrown, so it prints and exits like every other error (and reaches --json).
 */
export function unknownCommand(command: string, said: string, known: readonly string[] = []): Error {
  const near = nearest(said, known);
  const help = command ? `contract-dev ${command} help` : 'contract-dev help';
  return new Error(`Unknown command: contract-dev ${command ? `${command} ` : ''}${said}.${near ? ` Did you mean "${near}"?` : ''} Try: ${help}`);
}
