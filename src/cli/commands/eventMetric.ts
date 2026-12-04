// Event metrics, through the platform's tools (2026-10-14): a number added up from events, each
// event a record with the views it needs read as of its own transaction. define (saved at once;
// its history fills in behind), show (the total, the largest contracts, a
// series, and the records behind it), update (rename, or replace parts of the definition: the
// history is read again) and delete. They live under `contract-dev metric`, beside tracked values.
// --json hands back the tool's own result.
import { refuseGoneFlags, METRIC_GONE } from './gone';
import { lastDays, lastFlag } from '../last';
import { parseFlags, flag, flagAll, requirePositional, type ParsedFlags } from './_args';
import { requireAuth } from '../credentials';
import { runTool } from '../tools';

import { printResult } from './_print';
import { showHelp } from './_help';

/** The units a metric takes; said before the call so a wrong one is explained, not refused. */
const UNITS = ['usd', 'count', 'number'];
export function checkUnit(unit: unknown): void {
  if (unit === undefined || UNITS.includes(String(unit))) return;
  throw new Error(`--unit is usd, count or number, not "${String(unit)}". Dollars are usd, a tally is count, anything else (a token amount, a rate, a percentage) is number: a percentage is --unit number with the value scaled (--value "u * 100") and % in the name or description.`);
}


export const EVENT_METRIC_HELP = `Event metrics — a number added up from events, each read exactly at its own transaction:
  contract-dev metric create "<name>" --on <what> --each <Event>… [--value …] [--where …] [--read …]… [--field …]…
                              [--aggregate …] [--split …] [--unit …] [--keep …] [--pair …] [--last <n>d] [--hidden]
                                                      An ACTIVITY metric: what happened, added up from events. The
                                                      full grammar, and a STATE metric (--call): metric create help
  contract-dev metric --kind activity                 The event metrics: scope, events, unit, status, records
  contract-dev metric show <name> [--last <n>d | --since launch] [--by hour|day] [--split <contract|key>] [--records <n>] [--newest]
                                                      Its total, the largest contracts, a series, and the records behind
                                                      it with their parameters, reads and fields
  contract-dev metric update <name> [--name "<new>"] [any define flag]   Replace those parts; the history is read again
  contract-dev metric delete <name>                   Remove a metric, by name or id
  contract-dev metric create "<name>" --on table:"<table>" [--column "<label>"] [--among active|done|all]
                              [--aggregate sum|count|avg|min|max] [--split contract|none] [--unit usd|count|number]
                                                      A number over a table's rows, recorded each minute; on a table
                                                      whose rows come from events, earlier values are read back where
                                                      the chain has them (a row count, a read column; an event,
                                                      formula or status column starts now). In dollars only when its
                                                      column states a token
  contract-dev metric create "<name>" --on group:<group> --column <key|label> [--aggregate sum|avg|min|max|count]
                              [--split contract|none] [--unit usd|number] [--token <token>]
                                                      A column the group's table already has, rolled up into one number
                                                      across its contracts, recorded each minute, its earlier values
                                                      read back where the chain has them: the plain sum, or in dollars
                                                      when the column states its token (or --token: an address, self,
                                                      or a view each contract answers, like asset())
  contract-dev alert create "<name>" --on metric:"<metric>" --when "<formula>" [--per total|each]
                              [--level critical|warning] [--to <destination>…]
                                                      An alert on a metric, one formula:
                                                        total(1h) > 5000000       the metric over a moving window, against
                                                                                  a line (< for below)
                                                        total(1h) > before(1h) * 1.1    up more than 10% on the hour before
                                                      total(24h) < before(24h) * 0.5  down more than half on the day before
                                                        total(1h) > 3 * usual(1h, 7d)   over three times its usual hour,
                                                                                  averaged over 7 days
                                                        value > 50000             a table or group metric's level now
                                                      A window is 5 minutes to 7 days, and alerts while it holds. --per
                                                      goes with a window or level rule on a split metric: total (as a
                                                      whole) or each (every contract on its own)
  contract-dev alert create "<name>" --on metric:"<event metric>" --message "<text>" --when "value > 1000"
                                                      A message for each new record that meets the rule, with its
                                                      transaction

A read calls a view as of the start of the event's transaction: on the emitting contract unless "on" names another
(a parameter, an earlier read, or 0x…); "with" passes arguments. A view that reads no storage is read once.
Expressions use the event's parameters by name (a struct's member as swapInfo.fromAmount; a string as text, swapInfo.dex;
a struct array's member as a list: sum(usd(swapInfo.fromAmount, swapInfo.fromToken)), len(swapInfo.fromAmount)), the reads, earlier fields, emitter(), sender(), time(), block(),
tx(), amount(raw, token), usd(raw, token) at the event's day's price (native ETH is token 0x0000…0000, written out in
full), price(token), if(), min(), max(), abs(),
round(). Arithmetic is exact. Every chain the workspace watches; the plan's history (7 days on Free, 90 on Team).
--aggregate latest reads a LEVEL off the events: each split's newest value is carried forward until its next
event and the splits add up, so the figure is the value now, never a sum over the period (an index's AUM from
the per-Garden value every rebalance round emits). Use it when the event carries a balance or a total.

Example (Uniswap v3 swap fees in dollars, per pool):
  contract-dev metric create "Swap fees" --on group:"Uniswap v3" --each Swap \\
    --read "fee=fee()" --read "t0=token0()" --read "t1=token1()" \\
    --field "in0=if(amount0 > 0, amount0, 0)" --field "in1=if(amount1 > 0, amount1, 0)" \\
    --value "usd(in0 * fee / 1000000, t0) + usd(in1 * fee / 1000000, t1)"
  contract-dev metric show "Swap fees" --last 7d
`;

/** Split on commas outside brackets and quotes: `a, if(b, c), "x,y"` is three. */
function topLevel(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) {
      out.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  const last = text.slice(start).trim();
  if (last) out.push(last);
  return out;
}

const READ_HELP = '--read takes name=call, then optionally ".output", "on <target>" and "with <args>": --read "price=slot0().sqrtPriceX96", --read "dec=decimals() returns (uint8) on t0", --read "f=getFee(address) on 0xReg… with emitter()"; a coin balance --read "eth=balance(emitter())"; a storage word --read "cap=slot(emitter(), 7)" or --read "owed=slot(emitter(), keccak(sender(), 3))"; each read exactly as of the event\'s transaction.';

/** `--read "f=getFee(address) returns (uint24) on 0xReg… with emitter()"` as the tool's read. */
export function parseRead(raw: string, fixed: Set<string>): Record<string, unknown> {
  const eq = raw.indexOf('=');
  if (eq <= 0) throw new Error(READ_HELP);
  const name = raw.slice(0, eq).trim();
  let rest = raw.slice(eq + 1).trim();
  let args: string[] | undefined;
  const withAt = rest.search(/\swith\s/);
  if (withAt > 0) {
    args = topLevel(rest.slice(withAt + 6));
    rest = rest.slice(0, withAt).trim();
  }
  let on: string | undefined;
  const onAt = rest.search(/\son\s/);
  if (onAt > 0) {
    on = rest.slice(onAt + 4).trim();
    rest = rest.slice(0, onAt).trim();
  }
  // a trailing ".output" after the call's closing bracket names one of several outputs
  let output: string | undefined;
  const dot = /\)\.([A-Za-z_][A-Za-z0-9_.]*)$/.exec(rest);
  if (dot) {
    output = dot[1];
    rest = rest.slice(0, dot.index + 1);
  }
  if (!name || !rest) throw new Error(READ_HELP);
  return { name, call: rest, ...(on ? { on } : {}), ...(args ? { args } : {}), ...(output ? { output } : {}), ...(fixed.has(name) ? { fixed: true } : {}) };
}

/** The definition flags as the tool's input; only the parts given. */
export function definitionFrom(flags: ParsedFlags): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  // --each names the events; --event is the table command's own rewrite of it (a person's --event is refused first)
  const events = [...flagAll(flags, 'each'), ...flagAll(flags, 'event')];
  if (events.length > 0) input.events = events;
  const fixed = new Set(flagAll(flags, 'fixed').map((f) => f.trim()));
  const reads = flagAll(flags, 'read').map((r) => parseRead(r, fixed));
  if (reads.length > 0) input.reads = reads;
  // "<name>=<expr> on <Event>": the expression is for that event alone, the same name given once per event when
  // the events name the same thing differently (an update with no --event takes any name there; the server checks it)
  const eventNames = events.map((e) => e.trim().split('(')[0].trim().toLowerCase());
  const fields = flagAll(flags, 'field').map((raw) => {
    const eq = raw.indexOf('=');
    const name = eq > 0 ? raw.slice(0, eq).trim() : '';
    const whole = eq > 0 ? raw.slice(eq + 1).trim() : '';
    if (!name || !whole) throw new Error('--field takes name=expression: --field "in0=if(amount0 > 0, amount0, 0)", or name=expression on <Event>: --field "amt=amount on BridgeStarted" --field "amt=amountIn on CctpBridgeTransferStarted".');
    const m = /^(.*\S)\s+on\s+([A-Za-z_][A-Za-z0-9_]*)$/s.exec(whole);
    const on = m && (eventNames.length === 0 || eventNames.includes(m[2].toLowerCase())) ? m[2] : undefined;
    return { name, expr: on ? m![1].trim() : whole, ...(on ? { on } : {}) };
  });
  if (fields.length > 0) input.fields = fields;
  for (const key of ['value', 'where', 'aggregate', 'split', 'line', 'unit'] as const) {
    const v = flag(flags, key);
    if (v !== undefined) input[key] = v;
  }
  checkUnit(input.unit);
  // how far back its history is read: --last <n>d, whole days, 1 to 365
  const last = lastFlag(flags);
  if (last !== undefined) {
    const n = lastDays(last, "A metric's history");
    if (n > 365) throw new Error(`--last on a metric reaches back a year at most: --last 365d (got: ${last.trim()}).`);
    input.history = n;
  }
  // parameters kept on every record beyond what the formulas read: --keep recipient --keep swapInfo.dex, or --keep all
  const keep = flagAll(flags, 'keep').flatMap((k) => String(k).split(',')).map((k) => k.trim()).filter(Boolean);
  if (keep.length > 0) input.keep = keep;
  // another event of the same transaction, its fields then read as Event.field: --pair "DZapBridgeStarted on transactionId"
  const pair = flagAll(flags, 'pair').map((raw) => {
    const m = /^\s*(\S+)(?:\s+on\s+(\S+))?\s*$/.exec(String(raw));
    if (!m) throw new Error('--pair takes "<Event> [on <field>]": --pair "DZapBridgeStarted on transactionId".');
    return { event: m[1], ...(m[2] ? { on: m[2] } : {}) };
  });
  if (pair.length > 0) input.pair = pair;
  return input;
}

async function print(tool: string, input: Record<string, unknown>): Promise<unknown> {
  const result = await runTool<Record<string, unknown>>(requireAuth(), tool, input);
  for (const line of printResult(result)) console.log(line);
  return result;
}

/** How far back `metric show` reads an activity metric, in days: --last <n>d, or --since launch (90 days, what the server keeps). A date is showWindow's. */
export function showDays(flags: ParsedFlags): number | undefined {
  const last = lastFlag(flags);
  const since = flag(flags, 'since');
  if (last !== undefined && since !== undefined) throw new Error('Say one of --last <n>d, --since launch or --since <date> [--until <date>].');
  if (since !== undefined) {
    if (since.trim().toLowerCase() !== 'launch') return undefined;
    return 90;
  }
  if (last === undefined) return undefined;
  const n = lastDays(last, "A metric's records");
  if (n > 365) throw new Error(`--last reaches back a year at most: --last 365d (got: ${last.trim()}).`);
  return n;
}

/** `metric show <name>` for an event metric; null when no event metric has that name. */
export async function showEventMetric(args: string[]): Promise<unknown> {
  refuseGoneFlags(args, METRIC_GONE, 'metric');
  const flags = parseFlags(args);
  const metric = (flags._ as string[]).join(' ').trim();
  const input: Record<string, unknown> = { metric };
  // --last <n>d, whole days 1 to 365; --since launch is all of it, the longest the server keeps for these (90 days)
  const days = showDays(flags);
  if (days !== undefined) input.days = days;
  // a window in the past (2026-11-18): --since <date> [--until <date>], a date alone as --until running through that day
  const since = flag(flags, 'since');
  const until = flag(flags, 'until');
  if (since === 'true' || until === 'true') throw new Error('--since and --until take a UTC date or time: --since 2026-11-16 --until 2026-11-16.');
  if (since !== undefined && since.trim().toLowerCase() !== 'launch') input.from = since.trim();
  if (until !== undefined) input.to = until.trim();
  for (const key of ['by', 'split'] as const) {
    const v = flag(flags, key);
    if (v !== undefined) input[key] = v;
  }
  const records = flag(flags, 'records') ?? flag(flags, 'limit');
  if (records !== undefined) input.records = Math.max(0, Math.min(50, Number(records) || 0));
  if (flag(flags, 'newest') !== undefined) input.order = 'time';
  return print('describe_metric', input);
}

/** An event, table or group metric by its id or name (case-insensitively), or null when none has it. */
export async function findEventMetric(ref: string): Promise<{ id: string; name: string } | null> {
  const list = await runTool<{ metrics?: { id: string; name: string }[] }>(requireAuth(), 'describe_metric', {});
  const r = ref.trim().toLowerCase();
  return (list.metrics ?? []).find((m) => m.id === ref.trim() || m.name.trim().toLowerCase() === r) ?? null;
}

/** Whether a name is an event metric's (for `metric show`, which also reads tracked values). */
export async function isEventMetric(ref: string): Promise<boolean> {
  return (await findEventMetric(ref)) != null;
}

/** The event metrics, for `metric events`. */
export async function listEventMetrics(): Promise<{ id: string; name: string }[]> {
  const list = await runTool<{ metrics?: Record<string, unknown>[] }>(requireAuth(), 'describe_metric', {});
  const rows = list.metrics ?? [];
  if (rows.length === 0) console.log('No event metrics. Define one with `contract-dev metric create`.');
  else for (const line of printResult({ metrics: rows.map((m) => ({ name: m.name, scope: m.scope, events: m.events, unit: m.unit, status: m.status, records: m.records })) })) console.log(line);
  return rows as { id: string; name: string }[];
}

export async function updateEventMetric(args: string[]): Promise<unknown> {
  if (!args.length || ['help', '-h', '--help'].includes(args[0])) return void showHelp(EVENT_METRIC_HELP);
  refuseGoneFlags(args, METRIC_GONE, 'metric');
  const flags = parseFlags(args);
  const metric = requirePositional(flags._ as string[], 0, 'metric');
  const name = flag(flags, 'name');
  const description = flag(flags, 'description');
  const definition = definitionFrom(flags);
  if (!name && description === undefined && Object.keys(definition).length === 0) throw new Error('Nothing to change: pass --name "<name>", --description "<sentence>" or the parts of the definition to replace (--each, --read, --field, --value, --where, --last, …).');
  return print('update_metric', { metric, ...(name ? { name } : {}), ...(description !== undefined ? { description } : {}), ...definition });
}

export async function deleteEventMetric(args: string[]): Promise<unknown> {
  const flags = parseFlags(args);
  const metric = requirePositional(flags._ as string[], 0, 'metric');
  return print('delete_metric', { metric });
}

const CALL_HELP = '--call takes name=call, then optionally ".output", "on <target>", "with <args>" and "decimals <n>": --call "pooled=getTotalPooledEther() decimals 18"; a coin balance is --call "eth=balance(self)"; a storage word --call "cap=slot(self, 7)" or --call "owed=slot(self, keccak(0xLender…, 3))".';

/** `--call "debt=totalDebt() on 0x… with 0xabc…, 5 decimals 18"` as the tool's call. */
export function parseFormulaCall(raw: string): Record<string, unknown> {
  let rest = raw.trim();
  let decimals: number | undefined;
  const dec = /\sdecimals\s+(\d+)\s*$/.exec(rest);
  if (dec) {
    decimals = Number(dec[1]);
    rest = rest.slice(0, dec.index).trim();
  }
  const read = parseRead(rest, new Set());
  if (!read.name || !read.call) throw new Error(CALL_HELP);
  const args = (read.args as string[] | undefined)?.map((a) => (/^-?\d+$/.test(a) ? a : a === 'true' ? true : a === 'false' ? false : a));
  return { name: read.name, call: read.call, ...(read.on ? { on: read.on } : {}), ...(args ? { args } : {}), ...(read.output ? { output: read.output } : {}), ...(decimals != null ? { decimals } : {}) };
}

