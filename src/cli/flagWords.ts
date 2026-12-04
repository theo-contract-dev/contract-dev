// A REFUSAL IN THE WORDS YOU TYPED (2026-12-03, Theo: "make sure it uses the correct error messages, ie with what you
// typed"). The server's tools are shared with the Slack assistant, so their refusals name the tool's inputs: againAfter,
// maxAgeSec, "when: …", "pass by too". At the terminal those are flags. Every refusal that reaches the CLI passes through
// callTool (./tools), and this turns the input names in it back into the flags that fill them, once, for every command.
//
// It is careful with plain words. "againAfter" or "input.top" is never English, so it is always a name; "when", "by"
// or "top" usually is English, so it is taken for a name only where a name stands: opening a sentence ("when: …",
// "measure folds groups"), after pass/give/with/leave ("pass by too"), or in a list with other names ("name, when,
// message or to"). Anything in quotes or braces is someone's value and is left alone.

/** Inputs whose flag is not their own name in dashes. */
const RENAMED: Record<string, string> = {
  maxAgeSec: 'max-age',
  chainId: 'chain',
  everyMinutes: 'every',
  addRows: 'add-row',
  removeRows: 'remove-row',
  windowSec: 'for',
  noAbout: 'no-about',
  channelIds: 'to',
};

/**
 * Plain words that are also inputs, each with its flag: rewritten only where a name stands. A word the CLI says
 * another way for one tool is given in BY_TOOL.
 */
const PLAIN: Record<string, string> = {
  when: 'when',
  by: 'by',
  measure: 'measure',
  having: 'having',
  breakdown: 'breakdown',
  total: 'total',
  sort: 'sort',
  where: 'where',
  happens: 'happens',
  message: 'message',
  top: 'top',
  each: 'each',
  every: 'every',
  match: 'match',
  answer: 'answer',
  for: 'for',
  to: 'to',
  name: 'name',
  since: 'since',
  until: 'until',
  last: 'last',
  among: 'among',
  detail: 'detail',
  field: 'field',
  show: 'show',
  row: 'row',
  column: 'column',
  formula: 'formula',
  about: 'about',
  opens: 'opens',
  closes: 'closes',
  // English words for things whose flag is said another way: a name only where a name stands
  rows: 'row',
  reads: 'read',
  timezone: 'tz',
};

/**
 * Whole sentences the terminal says its own way: where an input is not one flag (a group is `--on group:<group>`), or
 * a list of inputs is a different list of flags. Applied first; the words they leave are flags already.
 */
const PHRASES: [RegExp, string][] = [
  [/Narrow with group, chainId or kind/g, 'Narrow with --on group:<group>, --chain or --kind'],
  [/\bor a coarser every\b/g, 'or a coarser --every'],
  [
    /Pass name, description, statuses, formulas, columns, finished, events, tokens, foundLabel, sort, rowPage, rowName, detail or listed: there is nothing to change\./g,
    'Nothing to change: pass --name, --description, --column, --count, --sum, --status, --formula, --token, --finished, --never-finishes, --found-label, --sort, --row-name, --row-page, --detail, --show or --hide.',
  ],
];

/** Words one tool's CLI command says another way (the tool's input → that command's flag). */
const BY_TOOL: Record<string, Record<string, string>> = {
  // an alert's failures rule counts transactions with --rows; a table's rows are --row
  create_alert: { rows: 'rows' },
  update_alert: { rows: 'rows' },
};

/**
 * The tools' inputs written in camel case that have a flag of the same name in dashes. A closed list, because a
 * refusal also carries the workspace's own names ("veFABLES locks"), which are never an input however they are cased.
 */
const CAMEL = new Set(['againAfter', 'closesOn', 'decimalsFrom', 'foundLabel', 'idShown', 'moneyMoved', 'namePattern', 'noAbout', 'onlyWhen', 'rowName', 'rowPage']);

const camel = (w: string): boolean => CAMEL.has(w) || w in RENAMED;
const dashed = (w: string): string => w.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function flagFor(word: string, tool: string | undefined, flags: ReadonlySet<string> | null): string | null {
  const own = tool ? BY_TOOL[tool]?.[word] : undefined;
  if (own) return own.includes(' ') ? own : `--${own}`;
  if (RENAMED[word]) return `--${RENAMED[word]}`;
  if (PLAIN[word]) return `--${PLAIN[word]}`;
  if (CAMEL.has(word)) {
    const d = dashed(word);
    return !flags || flags.has(d) ? `--${d}` : null;
  }
  return null;
}

const isName = (word: string): boolean => camel(word);

/** Where a plain word stands as a name: opening a sentence, after a verb that hands it over, or in a list of names. */
const OPENS = /^(?:is|are|must|goes|go|takes|take|needs|need|folds|keeps|picks|names|splits|reads|lists|sends|opens|closes|alone|only|was|has|have|with|without|cannot|can)\b/;
const HANDS = /(?:\bpass|\bgive|\bwith|\bleave|\bwithout|\bdrop|\btakes|\bor|\band|\bnot)\s+$/;
const CLOSES = /^(?:\s*(?:too|alone|only|out)\b|\s*[,.;:)]|\s+(?:or|and)\b|\s*$)/;

/**
 * The server's refusal with its input names said as the flags you typed. `tool` is the tool that refused (its own
 * words first); `flags`, when given, is every flag the CLI has, so a name is never turned into a flag that does not exist.
 */
export function inFlagWords(message: string, tool?: string, flags: ReadonlySet<string> | null = null): string {
  if (!message) return message;
  // `input.top: …` (the schema checker) and `users.top` (a nested input): the last part is the name
  let said = message;
  for (const [from, to] of PHRASES) said = said.replace(from, to);
  let out = said.replace(/\binput\.([A-Za-z][A-Za-z0-9]*)(?:\.[A-Za-z0-9.[\]]+)?(?=:)/g, (_all, w: string) => flagFor(w, tool, flags) ?? `--${dashed(w)}`);
  // a list's names are names: two or more of them, separated by commas, "or" and "and"
  // (a word is a name inside its list only: "by" in "rows, by, windowSec" is, in "not taken by a table" it is not)
  const lists: { from: number; to: number; names: Set<string> }[] = [];
  for (const m of out.matchAll(/\b[A-Za-z][A-Za-z0-9]*(?:\s*\([^)]*\))?(?:\s*(?:,|\bor\b|\band\b)\s*[A-Za-z][A-Za-z0-9]*(?:\s*\([^)]*\))?)+/g)) {
    const words = m[0].replace(/\([^)]*\)/g, '').split(/\s*(?:,|\bor\b|\band\b)\s*/).filter(Boolean);
    const named = words.filter((w) => isName(w) || (w in PLAIN && words.some((o) => o !== w && (isName(o) || o in PLAIN))));
    if (named.length >= 2 && named.some((w) => isName(w)) && named.length >= words.length - 1) lists.push({ from: m.index, to: m.index + m[0].length, names: new Set(named) });
  }
  const listedAt = (word: string, at: number): boolean => lists.some((l) => at >= l.from && at < l.to && l.names.has(word));
  // walk the words outside quotes, braces and backticks
  return out.replace(/("[^"]*"|“[^”]*”|`[^`]*`|\{[^}]*\})|\b([A-Za-z][A-Za-z0-9]*)\b/g, (all, quoted: string | undefined, word: string | undefined, at: number, whole: string) => {
    if (quoted || !word) return all;
    const before = whole.slice(0, at);
    const after = whole.slice(at + word.length);
    // already a flag, a function call, a property or a field of something
    if (/--$|[.\w-]$/.test(before) || /^\(|^\.\w/.test(after)) return all;
    const flag = flagFor(word, tool, flags);
    if (!flag) return all;
    if (isName(word) || listedAt(word, at)) return flag;
    const opensSentence = /(?:^|[.;!?]\s+|:\s+)$/.test(before) && (/^:/.test(after) || OPENS.test(after.trimStart()));
    const handed = HANDS.test(before) && CLOSES.test(after) && /\b(?:pass|give|leave|drop|takes)\s+(?:\w+\s*(?:,|or|and)\s*)*$/.test(before);
    return opensSentence || handed ? flag : all;
  });
}

/** Each tool a refusal names said as its command (the server sends them: `commands`), in backticks. */
export function inCommandWords(message: string, commands: Record<string, string> | null | undefined): string {
  if (!commands) return message;
  return message.replace(/\b[a-z]+(?:_[a-z]+)+\b/g, (w) => (typeof commands[w] === 'string' ? `\`${commands[w]}\`` : w));
}

/** A refusal from the server as the CLI prints it: its tools as commands, its inputs as flags. */
export function cliWords(message: string, tool?: string, commands?: Record<string, string> | null): string {
  return inFlagWords(inCommandWords(message, commands), tool);
}
