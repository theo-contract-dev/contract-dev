// `contract-dev overview` and the pin commands (2026-11-23): the workspace's overview is a board of pins, the first
// page anyone opens in the app. A FIGURE is a metric's value with its day's change and a small trend; a GRAPH is a
// metric over the day; a TABLE is the top rows of a table or of the users. `overview` lists the board; `metric pin`,
// `table pin` and `user pin` put something on it (or change a pin already there), and the `unpin` of each takes it
// off. Three tools on the server (describe_overview, pin_to_overview, unpin_from_overview), so the assistant on
// Slack and Telegram does the same.
import { parseFlags, flag, onlyFlags, type ParsedFlags } from './_args';
import { requireAuth } from '../credentials';
import { runTool } from '../tools';
import { showHelp } from './_help';

export const OVERVIEW_HELP = `contract-dev overview — what is on the workspace's overview, the first page the app opens on

The overview is a board you pin to. A figure is a metric's value with its day's change and a small trend; a graph is
a metric over the day; a table is the top rows of a table or of the users. It holds 6 figures, 6 graphs and 4 tables.
With nothing pinned it shows the watched contracts and their transactions; with pins, the board takes the left of the
page and the transactions run down the right.

  contract-dev overview                                   The board: every pin, by kind, in the order it is drawn
  contract-dev metric pin "<metric>"                      A metric as a figure
  contract-dev metric pin "<metric>" --graph [--half]     The same metric as a graph (it may be both)
  contract-dev table pin "<table>" [--rows 5] [--sort "<column>"] [--asc] [--columns "<A>, <B>…"] [--last 24h] [--half]
                                                          A table's top rows: ranked by --sort, largest first (else
                                                          the table's own order), showing the columns named (else its
                                                          first few). --last 24h (or 7d, 30d) reads a window inside
                                                          the table's own: a week's trades pinned as the last day's
                                                          largest, a ranking added up over that day alone; --last all
                                                          takes the window off
  contract-dev user pin ["<Group>"] [--rows …] [--sort …] [--columns …] [--half]
                                                          The users' top rows: one group, or all of them
  contract-dev user pin "<Group>" --figure                The group as a figure: holders by how many are in it now
                                                          (LPs), any other group by how many of it acted in the last
                                                          24h (Traders: who swapped)
  contract-dev metric unpin "<metric>" [--graph | --figure]
  contract-dev table unpin "<table>"
  contract-dev user unpin ["<Group>"] [--figure]          Off the board; the metric, table and users stay as they are

A graph or a table takes the board's whole width. --half lets two next to each other (graphs come before tables)
share a row; a half one with no half neighbour still takes the row, and --full puts it back. Figures take no width.
A pin joins the end of its kind: --first puts it first, --after "<name>" straight after the pin of that name.
Pinning something already pinned changes that pin (its rows, its order) rather than adding another.
--pin on \`metric create\` (\`--pin graph\`, \`--pin both\`) and on \`table create\` pins what it makes.`;

interface PinWords {
  as: 'figure' | 'graph' | 'table';
  what: 'metric' | 'table' | 'users';
  name: string;
  width?: 'half';
  rows?: number;
  sort?: string;
  asc?: boolean;
  columns?: string[];
  url: string;
}

export interface OverviewWords {
  figures: PinWords[];
  graphs: PinWords[];
  tables: PinWords[];
  room: { figures: number; graphs: number; tables: number };
  layout: string;
  url: string;
}

const shape = (p: PinWords): string => {
  if (p.as !== 'table') return p.width === 'half' ? '  (half width)' : '';
  const parts = [`${p.rows ?? 5} rows`];
  if (p.width === 'half') parts.push('half width');
  if (p.sort) parts.push(`by ${p.sort}${p.asc ? ', smallest first' : ''}`);
  if (p.columns?.length) parts.push(p.columns.join(', '));
  return `  (${parts.join(' · ')})`;
};

/** The board in lines: each kind with how many it holds of how many it may, then its pins in order. */
export function overviewLines(o: OverviewWords): string[] {
  const total = o.figures.length + o.graphs.length + o.tables.length;
  if (total === 0) return ['Nothing is pinned to the overview: it shows the watched contracts and their transactions.', 'Pin a metric with `contract-dev metric pin "<metric>"`, a table with `contract-dev table pin "<table>"` (contract-dev overview help).'];
  const out: string[] = [];
  const section = (title: string, pins: PinWords[], left: number) => {
    out.push(`${title} (${pins.length} of ${pins.length + left})`);
    if (pins.length === 0) out.push('  none');
    pins.forEach((p, i) => out.push(`  ${i + 1}. ${p.name}${p.what === 'users' ? ' (users)' : ''}${shape(p)}`));
  };
  section('Figures', o.figures, o.room.figures);
  section('Graphs', o.graphs, o.room.graphs);
  section('Tables', o.tables, o.room.tables);
  out.push('', o.layout, o.url);
  return out;
}

/** `contract-dev overview` */
export async function overviewCommand(args: string[]): Promise<unknown> {
  if (['help', '-h', '--help'].includes(args[0])) return void showHelp(OVERVIEW_HELP);
  if (args.length > 0) throw new Error(`\`contract-dev overview\` takes nothing: it lists the board. To change it: contract-dev metric pin, table pin, user pin (contract-dev overview help).`);
  const o = await runTool<OverviewWords>(requireAuth(), 'describe_overview', {});
  for (const line of overviewLines(o)) console.log(line);
  return o;
}

type What = 'metric' | 'table' | 'users';

const PLACE_FLAGS = ['first', 'after'];
const WIDTH_FLAGS = ['half', 'full'];
const TABLE_FLAGS = ['rows', 'sort', 'asc', 'columns', 'last', ...WIDTH_FLAGS, ...PLACE_FLAGS];
const PIN_FLAGS: Record<What, string[]> = { metric: ['graph', 'figure', ...WIDTH_FLAGS, ...PLACE_FLAGS], table: TABLE_FLAGS, users: ['segment', 'figure', ...TABLE_FLAGS] };
const UNPIN_FLAGS: Record<What, string[]> = { metric: ['graph', 'figure'], table: [], users: ['segment', 'figure'] };

const isOn = (flags: ParsedFlags, name: string): boolean => flag(flags, name) !== undefined && flag(flags, name) !== 'false';

/** What a pin command names: the metric or table (its name or id), or the users with a segment or none. */
function whatInput(what: What, flags: ParsedFlags, command: string): Record<string, unknown> {
  const ref = (flags._ as string[]).join(' ').trim();
  if (what === 'users') {
    const segment = (flag(flags, 'segment') ?? ref).trim();
    return { users: true, ...(segment && segment.toLowerCase() !== 'all' ? { segment } : {}) };
  }
  if (!ref) throw new Error(`Missing the ${what}: contract-dev ${command} "<${what}>" (contract-dev ${what === 'metric' ? 'metric' : 'table list'} names them).`);
  return { [what]: ref };
}

/** A table's shape and a pin's place, from the flags. */
function shapeInput(what: What, flags: ParsedFlags): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (what !== 'metric') {
    const rows = flag(flags, 'rows');
    if (rows !== undefined) {
      const n = Number(rows);
      if (!Number.isInteger(n) || n < 1 || n > 10) throw new Error(`--rows takes a whole number from 1 to 10 (got: ${rows}).`);
      out.rows = n;
    }
    const sort = flag(flags, 'sort');
    if (sort !== undefined) out.sort = sort;
    if (isOn(flags, 'asc')) {
      if (sort === undefined) throw new Error('--asc goes with --sort "<column>".');
      out.asc = true;
    }
    const columns = flag(flags, 'columns');
    if (columns !== undefined) {
      const list = columns.split(',').map((c) => c.trim()).filter(Boolean);
      if (list.length === 0) throw new Error('--columns takes the columns to show, by label: --columns "Volume, Fees, Liquidity".');
      out.columns = list;
    }
    const last = flag(flags, 'last');
    if (last !== undefined) {
      if (what !== 'table') throw new Error('--last goes with a table made from events: contract-dev table pin "<table>" --last 24h.');
      // 24h, 7d, 30d; all (or none) takes the window off
      const m = /^(\d+)\s*(h|d|w)$/i.exec(last.trim());
      const days = /^(all|none|off)$/i.test(last.trim()) ? 0 : m ? Math.ceil((Number(m[1]) * (m[2].toLowerCase() === 'h' ? 1 : m[2].toLowerCase() === 'w' ? 168 : 24)) / 24) : NaN;
      if (!Number.isInteger(days) || days < 0 || days > 365) throw new Error(`--last takes a window like 24h, 7d or 30d, or all for the table's own (got: ${last}).`);
      out.days = days;
    }
  }
  if (isOn(flags, 'half') && isOn(flags, 'full')) throw new Error('Say one of --half or --full.');
  if (isOn(flags, 'half')) out.width = 'half';
  else if (isOn(flags, 'full')) out.width = 'full';
  if (isOn(flags, 'first') && flag(flags, 'after') !== undefined) throw new Error('Say one of --first or --after "<name>".');
  if (isOn(flags, 'first')) out.first = true;
  const after = flag(flags, 'after');
  if (after !== undefined) out.after = after;
  return out;
}

interface Pinned {
  pinned?: boolean;
  unpinned?: boolean;
  changed?: boolean;
  as?: 'figure' | 'graph' | 'table';
  name: string;
  was?: string[];
  overview?: OverviewWords;
}

const counts = (o: OverviewWords | undefined): string => (o ? `The overview holds ${o.figures.length} figures, ${o.graphs.length} graphs, ${o.tables.length} tables.` : '');

/** `metric pin|unpin`, `table pin|unpin`, `user pin|unpin`. */
export async function pinCommand(what: What, args: string[], unpin = false): Promise<unknown> {
  if (['help', '-h', '--help'].includes(args[0])) return void showHelp(OVERVIEW_HELP);
  const command = `${what} ${unpin ? 'unpin' : 'pin'}`;
  const flags = parseFlags(args);
  onlyFlags(flags, command, unpin ? UNPIN_FLAGS[what] : PIN_FLAGS[what]);
  const input = whatInput(what, flags, command);
  if (what === 'metric') {
    if (isOn(flags, 'graph') && isOn(flags, 'figure')) throw new Error(unpin ? 'Say one of --graph or --figure, or neither to take both off.' : 'A pin is one of a figure or a graph: run it once for each.');
    if (!unpin && !isOn(flags, 'graph') && (isOn(flags, 'half') || isOn(flags, 'full'))) throw new Error('--half and --full go with --graph: a figure takes no width.');
    if (isOn(flags, 'graph')) input.as = 'graph';
    else if (isOn(flags, 'figure')) input.as = 'figure';
  }
  // a group as one number on the board: how many are in it now (holders), or did its thing in the last 24 hours
  if (what === 'users' && isOn(flags, 'figure')) {
    const shaped = ['rows', 'sort', 'asc', 'columns', 'last', 'half', 'full'].filter((f) => flag(flags, f) !== undefined);
    if (!unpin && shaped.length > 0) throw new Error(`--${shaped[0]} shapes the users' rows; a figure is one number.`);
    input.as = 'figure';
  }
  if (unpin) {
    const r = await runTool<Pinned>(requireAuth(), 'unpin_from_overview', input);
    console.log(`Unpinned ${r.name}${r.was?.length ? ` (${r.was.join(' and ')})` : ''}.`);
    if (r.overview) console.log(counts(r.overview));
    return r;
  }
  const r = await runTool<Pinned>(requireAuth(), 'pin_to_overview', { ...input, ...shapeInput(what, flags) });
  console.log(`${r.changed ? 'Changed the pin of' : 'Pinned'} ${r.name} ${r.changed ? 'on' : 'to'} the overview as a ${r.as}.`);
  if (r.overview) console.log(`${counts(r.overview)} ${r.overview.url}`);
  return r;
}

/**
 * `--pin` on a command that makes something (`metric create`, `table create`): taken out of the arguments, with what
 * it asked for. A metric's takes a word (figure, the default; graph; both); a table's takes none.
 */
export function takePin(args: string[], words: readonly string[] = []): { args: string[]; pin: string | null } {
  const out: string[] = [];
  let pin: string | null = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--pin') {
      const next = args[i + 1];
      if (next !== undefined && words.includes(next.toLowerCase())) {
        pin = next.toLowerCase();
        i++;
      } else pin = 'true';
    } else if (a.startsWith('--pin=')) {
      pin = a.slice('--pin='.length).toLowerCase() || 'true';
    } else out.push(a);
  }
  if (pin != null && pin !== 'true' && !words.includes(pin)) throw new Error(words.length > 0 ? `--pin takes ${words.join(', ')} or nothing (got: ${pin}).` : '--pin takes no value.');
  return { args: out, pin };
}

export const METRIC_PIN_WORDS = ['figure', 'graph', 'both'] as const;

/** Pins what a command just made, saying so; a refusal (the board is full) is said and never undoes what was made. */
export async function pinMade(what: 'metric' | 'table', ref: string, pin: string): Promise<void> {
  const kinds: ('figure' | 'graph' | null)[] = what === 'table' ? [null] : pin === 'both' ? ['figure', 'graph'] : [pin === 'graph' ? 'graph' : 'figure'];
  for (const as of kinds) {
    try {
      const r = await runTool<Pinned>(requireAuth(), 'pin_to_overview', { [what]: ref, ...(as ? { as } : {}) });
      console.log(`Pinned ${r.name} to the overview as a ${r.as}.`);
    } catch (e) {
      console.log(`Not pinned: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
