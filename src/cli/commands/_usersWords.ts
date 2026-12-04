// The words of `contract-dev user` (2026-11-28), turned into the clauses the server keeps a definition in, and
// back. The command says a group in flags a reader can take in at a glance (`user create Traders --who Swap.sender
// --sum Volume=Swap.amount --rank Volume`); the server's own grammar is one quoted phrase a thing
// (`Traders={Swaps} > 0; rank Volume`, `Swap.amount:Volume`), which is what this writes and reads. Pure: no network.

/** A label as a clause carries it: in quotes when it holds a space. */
const q = (label: string): string => (/\s/.test(label) ? `"${label}"` : label);
const unq = (label: string): string => label.trim().replace(/^"(.*)"$/, '$1').trim();

/** `Label=rest`, split at the first `=` that is not part of a comparison; null when there is none. */
function assign(text: string): [string, string] | null {
  const m = /^([^=<>!]+?)=(?!=)([\s\S]*)$/.exec(text.trim());
  return m && m[1].trim() && m[2].trim() ? [unq(m[1]), m[2].trim()] : null;
}

/** `--count Swaps=Swap` (with `on <field>` after it when the event has no who line) as the server's `Swap:Swaps`. */
export function countClause(text: string): string {
  const eq = assign(text);
  const m = eq ? /^([A-Za-z_]\w*)(\s+.*)?$/.exec(eq[1]) : null;
  if (!eq || !m) throw new Error(`--count "${text}": write it <Label>=<Event>, like --count Swaps=Swap.`);
  return `${m[1]}:${q(eq[0])}${m[2] ?? ''}`;
}

/**
 * `--sum Volume=Swap.amount` (with `token <token>`, `show usd`, `decimals <n>`, `on <field>` after it) as the
 * server's `Swap.amount:Volume …`. A sum over event data (`Volume=usd from table:Swaps by id`, the table's own
 * column grammar; `Volume=each Swap; …` from scratch; the older `Volume=from table:Swaps; value usd`) is the
 * server's own form already and goes as it is.
 */
export function sumClause(text: string): string {
  const eq = assign(text);
  if (!eq) throw new Error(`--sum "${text}": write it <Label>=<Event>.<field>, like --sum Volume=Swap.amount.`);
  if (/^(each|from)\s/i.test(eq[1])) return `${eq[0]}=${eq[1]}`;
  // a field of a table of events, the way a table's own column takes it: Volume=usd from table:Swaps by id (2026-12-01)
  if (/^[A-Za-z_]\w*\s+from\s+table:/i.test(eq[1])) return `${eq[0]}=${eq[1]}`;
  const m = /^(abs\(\s*[A-Za-z_]\w*\.\w+\s*\)|[A-Za-z_]\w*\.\w+)(\s+.*)?$/.exec(eq[1]);
  if (!m) throw new Error(`--sum "${text}": after the = goes the event and the field to add up (Swap.amount; abs(Swap.amount0) for a signed one), then token, show usd or decimals.`);
  return `${m[1].replace(/\s+/g, '')}:${q(eq[0])}${m[2] ?? ''}`;
}

/** The event a who line is of: `Swap.sender on group:Pools` → Swap. */
export function whoEvent(text: string): string {
  const m = /^([A-Za-z_]\w*)\./.exec(text.trim());
  if (!m) throw new Error(`--who "${text}": write it <Event>.<field>, the event field that holds the user (--who Swap.sender).`);
  return m[1];
}

/** A who line with the group's `--on` scope, unless the line says its own; the scope goes ahead of a `where`. */
export function whoClause(text: string, on: string | undefined): string {
  whoEvent(text);
  const line = text.trim();
  if (!on || /\son\s/i.test(line)) return line;
  const at = line.search(/\swhere\s/i);
  return at < 0 ? `${line} on ${on}` : `${line.slice(0, at)} on ${on}${line.slice(at)}`;
}

/** The label a `Label=…` flag (a column, a formula) or a `Label: …` one (a status) makes. */
export function labelOf(text: string, flag: string): string {
  const m = flag === 'status' ? /^([^:]+):/.exec(text.trim()) : null;
  const label = m ? unq(m[1]) : assign(text)?.[0];
  if (!label) throw new Error(`--${flag} "${text}": it starts with the label it makes (${flag === 'status' ? '"Tier: Whale={Volume} > 1000000; Other"' : '"Net={Deposited} - {Withdrawn}"'}).`);
  return label;
}

/** The count a group's rule reads for an event nothing counts yet: `Swaps`, `Votes`; `Deposited events` for a name that is no noun. */
export const autoCountLabel = (event: string): string => (/(ed|s)$/i.test(event) ? `${event} events` : `${event}s`);

/** The rule a group has when none is written: it did the thing its who lines name, at least once. */
export const impliedRule = (counts: string[]): string => `${counts.map((c) => `{${c}}`).join(' + ')} > 0`;
/** Whether a rule is that one (so an update that adds an event can widen it without guessing at a hand-written rule). */
export const isImpliedRule = (rule: string): boolean => /^\{[^{}]+\}(\s*\+\s*\{[^{}]+\})*\s*>\s*0$/.test(rule.trim());

/** The columns a rule reads, by label: `{Swaps} > 0 and {Volume} > 1000` → Swaps, Volume. */
export const ruleRefs = (rule: string): string[] => Array.from(new Set(Array.from(rule.matchAll(/\{([^{}]+)\}/g), (m) => m[1].trim())));

/** The kind of user a group is of: it decides how its users are judged and what is looked up about them elsewhere. */
export const GROUP_TYPES = ['traders', 'holders', 'other'] as const;
export type GroupType = (typeof GROUP_TYPES)[number];

export interface Group {
  name: string;
  when: string;
  show?: string[];
  /** The numbers only a user's page shows for the group, as a table's --detail. */
  detail?: string[];
  rank?: string;
  type?: GroupType;
  /** A clause from before a group said its type (`activity`, or `position <Column>`): kept as the server holds it, never written anew. */
  judge?: string;
}

/** A group as the server keeps it: `Traders={Swaps} > 0; show Swaps, Volume; rank Volume`. */
export function groupClause(g: Group): string {
  return `${g.name}=${g.when}${g.show?.length ? `; show ${g.show.join(', ')}` : ''}${g.detail?.length ? `; detail ${g.detail.join(', ')}` : ''}${g.rank ? `; rank ${g.rank}` : ''}${g.type ? `; type ${g.type}` : ''}${g.judge ? `; judge ${g.judge}` : ''}`;
}

/** The server's clause read back; null for one that is not a group's. */
export function parseGroup(clause: string): Group | null {
  const [first, ...rest] = clause.split(';').map((p) => p.trim());
  const eq = assign(first ?? '');
  if (!eq) return null;
  const g: Group = { name: eq[0], when: eq[1] };
  for (const part of rest) {
    const m = /^(show|detail|rank|type|judge)\s+(.+)$/i.exec(part);
    if (!m) continue;
    const word = m[1].toLowerCase();
    if (word === 'show') g.show = m[2].split(',').map(unq).filter(Boolean);
    else if (word === 'detail') g.detail = m[2].split(',').map(unq).filter(Boolean);
    else if (word === 'rank') g.rank = unq(m[2]);
    else if (word === 'type') g.type = GROUP_TYPES.find((t) => t === m[2].trim().toLowerCase());
    else g.judge = m[2].trim();
  }
  return g;
}

/** A count as the server prints it (`Swap:Swaps on owner`), in the flag's words (`Swaps=Swap on owner`). */
export function countFlag(clause: string): string {
  const m = /^([A-Za-z_]\w*):("[^"]+"|\S+)(.*)$/.exec(clause.trim());
  return m ? `${unq(m[2])}=${m[1]}${m[3]}` : clause;
}
/** The event a count is of, with its label: what a group's rule can read for that event. */
export function countOf(clause: string): { event: string; label: string } | null {
  const m = /^([A-Za-z_]\w*):("[^"]+"|\S+)/.exec(clause.trim());
  return m ? { event: m[1], label: unq(m[2]) } : null;
}
/** A sum as the server prints it (`abs(Swap.amount0):Volume token 0x… show usd`), in the flag's words. */
export function sumFlag(clause: string): string {
  const m = /^((?:abs\()?[A-Za-z_]\w*\.\w+\)?):("[^"]+"|\S+)(.*)$/.exec(clause.trim());
  return m ? `${unq(m[2])}=${m[1]}${m[3]}` : clause;
}
/** The label of a number as the server prints it, whichever kind it is. */
export function clauseLabel(kind: 'count' | 'sum' | 'column' | 'formula' | 'status', clause: string): string | null {
  if (kind === 'count') return countOf(clause)?.label ?? null;
  if (kind === 'sum') {
    const m = /^(?:abs\()?[A-Za-z_]\w*\.\w+\)?:("[^"]+"|\S+)/.exec(clause.trim());
    return m ? unq(m[1]) : (assign(clause)?.[0] ?? null);
  }
  if (kind === 'status') return unq(/^([^:]+):/.exec(clause.trim())?.[1] ?? '') || null;
  return assign(clause)?.[0] ?? null;
}

export interface TrackLine {
  group: string;
  top?: number;
  by?: string;
}

/** A line of the tracked set as the server keeps it: `Traders top 100`, `Voters top 20 by Votes`, `Partners`. */
export function trackClause(l: TrackLine): string {
  const name = /\s(top|by)\s|\s(top|by)$|^"/i.test(l.group) ? `"${l.group}"` : l.group;
  return `${name}${l.top !== undefined ? ` top ${l.top}` : ''}${l.by ? ` by ${l.by}` : ''}`;
}

/** The group a kept line names. */
export function trackGroup(line: string): string {
  const quoted = /^"([^"]+)"/.exec(line.trim());
  if (quoted) return quoted[1];
  return (/^(.+?)(?:\s+top\s+\S+)?(?:\s+by\s+.+)?$/i.exec(line.trim())?.[1] ?? line).trim();
}

/** A shell word for a flag's value: bare when it needs no quoting, else in the quotes that let it be pasted back. */
export const shell = (value: string): string => (/^[\w.,:=@%+/-]+$/.test(value) ? value : value.includes('"') ? `'${value}'` : `"${value}"`);
