import { goneCommand, goneVerb, refuseGoneFlags, METRIC_GONE } from './gone';
import { lastFlag, lastWindow } from '../last';
import { isAddress } from 'ethers';
import { parseFlags, flag, requirePositional, type ParsedFlags } from './_args';
import { apiRequest, requireAuth, ResolvedAuth } from '../credentials';
import { parseChainId } from './watch';

import { runTool } from '../tools';
import { defineMetricCommand, listMetricsCommand, resolveAnyMetric } from './_define';
import { METRIC_PIN_WORDS, pinCommand, pinMade, takePin } from './overview';
import { EVENT_METRIC_HELP, deleteEventMetric, showEventMetric, updateEventMetric } from './eventMetric';
import { showHelp, unknownCommand } from './_help';

/** A list narrowed to one contract: --address or --chain is on the line. */
const onOneContract = (args: string[]): boolean => {
  const flags = parseFlags(args);
  return flag(flags, 'address') !== undefined || flag(flags, 'chain') !== undefined;
};

const TRACK_HELP = `contract-dev track is gone (6.0.0): a metric is made one way, with metric create

  contract-dev metric create "<name>" --on <address|name> --call "balance(self)"                 Its native balance
  contract-dev metric create "<name>" --on <address|name> --call "balanceOf(self) on <token>"    Its balance of a token
  contract-dev metric create "<name>" --on <address|name> --call "totalSupply()"                 Any view's result
  contract-dev metric create "<name>" --on <contract> --call "a=<read>" --call "b=<read>" --value "a / b"
                                                                                                 Several views and an expression
  contract-dev metric delete <id|name>                                                           Stop reading it (was: untrack)

try: contract-dev metric create help
`;

const METRICS_HELP = `contract-dev metric — the workspace's metrics, of two kinds

A STATE metric says how things stand (a balance, a supply, a view's result, a column added up): read every
block, drawn as a level. An ACTIVITY metric says what happened over a window (swaps, fees, deposits): added
up from events, drawn as bars. One command defines either, on a contract, a wallet, a group or a table.

  contract-dev metric [--kind state|activity] [--hidden] [--on <what>]   Every metric: kind, name, on, reads, unit, id
  contract-dev metric create "<name>" --on <what> --call "<read>"… | --each <Event>…   (try: metric create help)
  contract-dev metric show <id|name> [--last 24h|7d|30d|90d | --since launch | --since <date> [--until <date>]] [--limit <n>]
                            (a state metric reads those windows; an activity metric any whole days, 1d to 365d)
  contract-dev metric delete <id|name>…
  contract-dev metric rename <id|name> "<new name>"
  contract-dev metric pause <id|name> / resume <id|name>     A state metric on one contract or wallet: stop reading (history kept) / go on
  contract-dev metric decimals <id|name> <n|clear>          Its display scale (one contract or wallet)
  contract-dev metric export <id|name> [--last 24h|7d|30d|90d | --since launch] [--format csv|json]
  contract-dev metric update <id|name> [--name "<name>"] [--description "<sentence>"] […the parts of its definition]

A metric is named by its id or, when one has it, its name. An alert on one is contract-dev alert create "<name>"
--on metric:"<metric>" --when "<formula>". Renamed in 6.0.0, each answering with the command to use instead: metric define ·
track · untrack · track formula · metric events · metric table · metric group · metric monitor.
`;

// The serialized TrackedOnchainValue row the app's API returns (lastValueRaw decoded to lastValue).
export interface TrackedMetric {
  id: string;
  chainId: number;
  address: string;
  kind: string;
  label: string | null;
  params: Record<string, unknown> | null;
  enabled: boolean;
  cadence: string;
  intervalSec: number;
  lastValue: number | null;
  lastValueAt: string | null;
  lastSampledAt: string | null;
  createdAt: string;
  liveTracking?: boolean;
  liveValue?: number | null;
  liveBlockNumber?: number | null;
}


export const shortHex = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

function requireAddress(raw: string, label: string): string {
  const trimmed = raw.trim();
  if (!isAddress(trimmed)) throw new Error(`${label} must be a 0x address (got: ${raw})`);
  return trimmed;
}

/** What `track <address> <kind> …` read, as the `--call` that reads it now. */
const TRACK_CALL: Record<string, string> = {
  'native-balance': '--call "balance(self)"',
  'erc20-balance': '--call "balanceOf(self) on <token>"',
  function: '--call "<view>" (totalSupply(); convertToAssets(1e18); with <args> for its arguments, decimals <n> for its scale)',
};

/**
 * `track …`, gone in 6.0.0 (2026-11-30): a metric is made one way, `metric create`, which reads a balance, a token
 * balance, a view or several views with an expression. Refused with the line that makes the same metric. (The method
 * kinds, calls and reverts, went with it: call-level data has not been collected since 2026-10-22.)
 */
export async function trackCommand(args: string[]): Promise<void> {
  if (args[0] === 'help' || args[0] === '-h' || args[0] === '--help' || args[0] === undefined) {
    showHelp(TRACK_HELP);
    return;
  }
  if (args[0] === 'formula') {
    throw new Error(goneCommand('track formula', 'metric create "<name>" --on <contract> --call "<a>=<read>" --call "<b>=<read>" --value "<expr>"', 'a value worked out from several reads is a metric like any other.'));
  }
  const on = args[0];
  const call = TRACK_CALL[args[1] ?? ''] ?? '--call "<read>"';
  throw new Error(goneCommand('track', `metric create "<name>" --on ${on} ${call}`, 'a metric is made one way, whatever it reads (try: contract-dev metric create help).'));
}

// A metric by id, or by label when exactly one matches (case-insensitive).
export async function resolveMetric(auth: ResolvedAuth, ref: string): Promise<TrackedMetric> {
  // By id or label, over EVERY value the workspace has — the method values (`track calls`…)
  // and the values the app's monitor composer made are not listed by `metrics`, but a
  // monitor can still be added on them.
  const { trackedMetrics } = await apiRequest<{ trackedMetrics: TrackedMetric[] }>(auth, 'GET', '/api/mainnet/tracked-metrics?include=unlisted');
  const all = trackedMetrics ?? [];
  const byId = all.find((m) => m.id === ref);
  if (byId) return byId;
  const lower = ref.trim().toLowerCase();
  const byLabel = all.filter((m) => (m.label ?? '').toLowerCase() === lower);
  if (byLabel.length === 1) return byLabel[0];
  if (byLabel.length > 1) {
    throw new Error(`${byLabel.length} metrics are labelled "${ref}" — use an id: ${byLabel.map((m) => m.id).join(', ')}`);
  }
  throw new Error(`No tracked metric matches "${ref}" (run \`contract-dev metric\` to list them).`);
}

export function formatValue(value: number | null | undefined): string {
  // A measured zero is a value; the dash means unknown (no reading yet / chain unreachable).
  if (value == null || !Number.isFinite(value)) return '—';
  if (Number.isInteger(value)) return value.toLocaleString('en-US');
  return Number(value.toPrecision(8)).toLocaleString('en-US', { maximumFractionDigits: 8 });
}

const currentValue = (m: TrackedMetric) => (m.liveValue != null ? m.liveValue : m.lastValue);

export async function metricsCommand(args: string[]): Promise<unknown> {
  const [sub, ...rest] = args;
  switch (sub) {
    case undefined:
    case 'list': {
      // one list of both kinds (2026-11-07); the old filters by address or chain still list tracked values alone
      const a = sub === undefined ? args : rest;
      return onOneContract(a) ? await listMetrics(a) : await listMetricsCommand(a);
    }
    case 'events':
      throw new Error(goneCommand('metric events', 'metric --kind activity', 'the metrics are one list.'));
    case 'show': {
      // by id or name, whichever kind: a state metric's readings, an activity metric's records
      refuseGoneFlags(rest, METRIC_GONE, 'metric');
      const flags = parseFlags(rest);
      const ref = (flags._ as string[]).join(' ').trim();
      if (!ref) throw new Error('Missing the metric (name or id): contract-dev metric show <name>.');
      const found = await resolveAnyMetric(ref);
      const after = rest.filter((x) => !(flags._ as string[]).includes(x));
      return found.source === 'tracked' ? await showMetric([found.id, ...after]) : await showEventMetric([found.id, ...after]);
    }
    case 'define':
      throw new Error(goneVerb('metric', 'define', 'create', rest));
    case 'create': {
      // --pin puts what is defined on the overview: a figure, or --pin graph, or --pin both
      const { args: defineArgs, pin } = takePin(rest, METRIC_PIN_WORDS);
      const made = (await defineMetricCommand(defineArgs)) as { metric?: { id: string | null } } | undefined;
      if (pin && made?.metric?.id) await pinMade('metric', made.metric.id, pin);
      return made;
    }
    case 'pin':
      return await pinCommand('metric', rest);
    case 'unpin':
      return await pinCommand('metric', rest, true);
    case 'update':
      return await updateEventMetric(rest);
    case 'delete':
      return await deleteEventMetric(rest);
    // 6.0.0: one command makes a metric and one makes an alert, whatever it is on
    case 'monitor':
      throw new Error(goneCommand('metric monitor', 'alert create "<name>" --on metric:"<metric>" --when "<formula>" [--per total|each] [--level critical|warning] [--to <dest>…]', 'an alert on a metric is made like every other alert.'));
    case 'table':
    case 'item':
      throw new Error(goneCommand(`metric ${sub}`, 'metric create "<name>" --on table:"<table>" [--column "<label>"]', 'a metric on a table is made like every other metric.'));
    case 'group':
      throw new Error(goneCommand('metric group', 'metric create "<name>" --on group:<group> --column <key>', 'a group\'s column is rolled up like every other metric is made.'));
    case 'rename':
      return await patchMetric(rest, 'rename');
    case 'pause':
      return await patchMetric(rest, 'pause');
    case 'resume':
      return await patchMetric(rest, 'resume');
    case 'decimals':
      return await patchMetric(rest, 'decimals');
    case 'export':
      refuseGoneFlags(rest, METRIC_GONE, 'metric');
      return await exportMetric(rest);
    case 'track':
      return await trackCommand(rest);
    case 'untrack':
      throw new Error(goneVerb('metric', 'untrack', 'delete', rest));
    case 'remove':
    case 'rm':
      return await deleteEventMetric(rest);
    case 'help':
    case '-h':
    case '--help':
      showHelp(METRICS_HELP);
      showHelp(EVENT_METRIC_HELP);
      return;
    default:
      // `metrics --kind …` — flags only, no subcommand.
      if (sub.startsWith('--')) return onOneContract(args) ? await listMetrics(args) : await listMetricsCommand(args);
      throw unknownCommand('metric', sub, ['list', 'show', 'create', 'update', 'rename', 'pause', 'resume', 'delete', 'pin', 'unpin', 'decimals', 'export']);
  }
}

async function listMetrics(args: string[]): Promise<Array<TrackedMetric | ListedMetric>> {
  const flags = parseFlags(args);
  const query: string[] = [];
  const address = flag(flags, 'address');
  if (address) query.push(`address=${requireAddress(address, '--address').toLowerCase()}`);
  const chainRaw = flag(flags, 'chain');
  if (chainRaw) query.push(`chainId=${parseChainId(chainRaw, '--chain')}`);

  const auth = requireAuth();
  const { trackedMetrics } = await apiRequest<{ trackedMetrics: TrackedMetric[] }>(
    auth,
    'GET',
    `/api/mainnet/tracked-metrics${query.length ? `?${query.join('&')}` : ''}`,
  );
  const tracked = trackedMetrics ?? [];
  // event, table and group metrics have no one address or chain: listed when nothing narrows the list
  let others: ListedMetric[] = [];
  let othersFailed = false;
  if (query.length === 0) {
    try {
      others = (await runTool<{ metrics?: ListedMetric[] }>(auth, 'describe_metric', {})).metrics ?? [];
    } catch {
      othersFailed = true;
    }
  }
  if (!tracked.length && !others.length) {
    console.log(othersFailed ? 'No tracked metrics. Event metrics could not be listed just now: contract-dev metric --kind activity.' : 'No metrics. Define one with `contract-dev metric create "<name>" --on <what> --call "<read>" | --each <Event>` (try: metric create help).');
    return [];
  }
  for (const m of tracked) {
    const state = m.enabled ? '' : '  (paused)';
    console.log(
      `${m.id}  ${m.kind.padEnd(14)} ${String(m.chainId).padEnd(6)} ${shortHex(m.address)}  ${(m.label ?? '').padEnd(36)} ${formatValue(currentValue(m))}${state}`,
    );
  }
  if (others.length) {
    if (tracked.length) console.log('');
    console.log('Event, table and group metrics');
    for (const m of others) console.log(`${m.id}  ${(METRIC_KIND_WORDS[m.kind] ?? m.kind).padEnd(14)} ${m.name.padEnd(36)} ${(m.scope ?? '').padEnd(28)} ${listedStatus(m)}`);
  } else if (othersFailed) console.log('\nEvent metrics could not be listed just now: contract-dev metric --kind activity.');
  return [...tracked, ...others];
}

/** An event, table or group metric as describe_metric lists it. */
interface ListedMetric {
  id: string;
  name: string;
  kind: string;
  scope?: string;
  status?: string;
  records?: number;
  error?: string;
  /** On the overview's header strip. */
  pinned?: boolean;
}

/** The CLI's word for each kind: an item metric is one made on a table (`metric create --on table:`). */
const METRIC_KIND_WORDS: Record<string, string> = { event: 'event', item: 'table', group: 'group' };

/** Where a listed metric stands: its records once it reads new events, or what it is still doing. */
const listedStatus = (m: ListedMetric): string =>
  m.error ? `error: ${m.error}` : m.status === 'ready' && m.kind === 'event' && m.records != null ? `${m.records.toLocaleString('en-US')} records` : (m.status ?? '—');

interface SeriesPayload {
  trackedMetric: TrackedMetric;
  points: Array<{ at: string; value: number | null; blockNumber?: number; txHash?: string }>;
  prev: { at: string; value: number | null } | null;
  /** the window the server actually served — narrower than asked when the plan clamps it */
  range?: string;
}

/** The windows a state metric's readings are served over (the series route's range), by their length in hours. */
const SERIES_WINDOWS: Record<number, string> = { 24: '24h', 168: '7d', 720: '30d', 2160: '90d' };

/** A state metric's window from --last (one the series serves, never rounded) or --since launch (all of it). */
function seriesRange(flags: ParsedFlags, fallback: string): string {
  const last = lastFlag(flags);
  const since = flag(flags, 'since');
  if (last !== undefined && since !== undefined) throw new Error('Say one of --last <window> or --since launch.');
  if (since !== undefined) {
    if (since.trim().toLowerCase() !== 'launch') throw new Error(`A state metric takes --since launch, for all of it (got: ${since}); a window is --last 24h, 7d, 30d or 90d.`);
    return 'all';
  }
  return last === undefined ? fallback : lastWindow(last, SERIES_WINDOWS, "a state metric's readings", { since: true });
}

async function showMetric(args: string[]): Promise<SeriesPayload> {
  const flags = parseFlags(args);
  const ref = requirePositional(flags._ as string[], 0, 'metric (name or id)');
  const range = seriesRange(flags, '30d');
  const limitRaw = flag(flags, 'limit');
  const limit = limitRaw === undefined ? 50 : Number(limitRaw);
  if (!Number.isInteger(limit) || limit <= 0) throw new Error('--limit must be a positive integer');

  const auth = requireAuth();
  const metric = await resolveMetric(auth, ref);
  const payload = await apiRequest<SeriesPayload>(auth, 'GET', `/api/mainnet/tracked-metrics/${metric.id}/series?range=${range}`);
  const m = payload.trackedMetric;
  console.log(`${m.label ?? m.kind}  (${m.id})`);
  console.log(`  kind: ${m.kind}   chain: ${m.chainId}   address: ${m.address}`);
  if (m.params && Object.keys(m.params).length) console.log(`  params: ${JSON.stringify(m.params)}`);
  console.log(`  value: ${formatValue(currentValue(m))}${m.lastValueAt ? `   last change: ${m.lastValueAt}` : ''}${m.enabled ? '' : '   (paused)'}`);
  const shown = payload.points.slice(-limit);
  const served = payload.range ?? range;
  console.log(`  history (${served}${served !== range ? `, the widest window on this plan` : ''}): ${payload.points.length} point${payload.points.length === 1 ? '' : 's'}${shown.length < payload.points.length ? `, showing the last ${shown.length}` : ''}`);
  if (payload.prev && shown.length === 0) console.log(`  carried in from ${payload.prev.at}: ${formatValue(payload.prev.value)}`);
  for (const p of shown) {
    console.log(`  ${p.at}  ${formatValue(p.value).padStart(20)}${p.blockNumber != null ? `  block ${p.blockNumber}` : ''}${p.txHash ? `  ${p.txHash}` : ''}`);
  }
  return payload;
}

// `metric export`: every point of the window, one row per reading — for a spreadsheet or a
// script. CSV by default; --format json prints the series payload. Newest 2,000 readings.
async function exportMetric(args: string[]): Promise<SeriesPayload> {
  const flags = parseFlags(args);
  const ref = requirePositional(flags._ as string[], 0, 'metric (name or id)');
  const range = seriesRange(flags, 'all');
  const format = flag(flags, 'format') ?? 'csv';
  if (format !== 'csv' && format !== 'json') throw new Error('--format must be csv or json');

  const auth = requireAuth();
  let metric: TrackedMetric;
  try {
    metric = await resolveMetric(auth, ref);
  } catch (e) {
    // a group or table total, or an activity metric: added up, with no readings to export (2026-11-09)
    if (!(e instanceof Error && /No tracked metric matches/.test(e.message))) throw e;
    const other = await resolveAnyMetric(ref).catch(() => null);
    if (!other || other.source === 'tracked') throw e;
    throw new Error(`${other.name} is added up from ${other.reads}, so it has no readings to export. Export is for a state metric on one contract or wallet; metric show "${other.name}" --json prints its series.`);
  }
  const payload = await apiRequest<SeriesPayload>(auth, 'GET', `/api/mainnet/tracked-metrics/${metric.id}/series?range=${range}`);
  if (payload.range && payload.range !== range) console.error(`Note: ${payload.range} is the widest window on this plan; exporting that.`);
  if (format === 'json') {
    console.log(JSON.stringify(payload, null, 2));
    return payload;
  }
  const csv = (v: unknown) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  console.log('at,value,block,tx');
  for (const p of payload.points) console.log([p.at, p.value, p.blockNumber, p.txHash].map(csv).join(','));
  return payload;
}

async function patchMetric(args: string[], action: 'rename' | 'pause' | 'resume' | 'decimals'): Promise<TrackedMetric> {
  const flags = parseFlags(args);
  const positional = flags._ as string[];
  const ref = requirePositional(positional, 0, 'metric (name or id)');
  const auth = requireAuth();
  let metric: TrackedMetric;
  try {
    metric = await resolveMetric(auth, ref);
  } catch (e) {
    if (!(e instanceof Error && /No tracked metric matches/.test(e.message))) throw e;
    const other = await resolveAnyMetric(ref);
    if (other.source === 'tracked') throw e;
    if (action === 'rename') {
      const name = positional.slice(1).join(' ').trim();
      if (!name) throw new Error('Missing the new name: contract-dev metric rename <name> "<new name>".');
      const { metric: renamed } = await apiRequest<{ metric: { id: string; name: string } }>(auth, 'PATCH', `/api/mainnet/custom-metrics/${other.id}`, { name });
      console.log(`Renamed ${other.id} to "${renamed.name}".`);
      return renamed as unknown as TrackedMetric;
    }
    // pause, resume and decimals are for a state metric on one contract or wallet; a group or table total
    // and an activity metric are added up, not read (2026-11-09: was "is an state metric … it is not sampled")
    throw new Error(`${other.name} is added up from ${other.reads}, so it can't be ${action === 'decimals' ? 'given a display scale' : 'paused or resumed'}. Pause, resume and decimals are for a state metric on one contract or wallet. Delete it (metric delete) or define it again.`);
  }

  let body: Record<string, unknown>;
  switch (action) {
    case 'rename': {
      const label = positional.slice(1).join(' ').trim();
      if (!label) throw new Error('Missing the new name: contract-dev metric rename <name> "<new name>".');
      body = { label };
      break;
    }
    case 'pause':
      body = { enabled: false };
      break;
    case 'resume':
      body = { enabled: true };
      break;
    case 'decimals': {
      const raw = requirePositional(positional, 1, 'decimals (a number, or "clear")');
      if (raw === 'clear') body = { decimals: null };
      else {
        const n = Number(raw);
        if (!Number.isInteger(n) || n < 0 || n > 36) throw new Error('decimals must be a whole number between 0 and 36, or "clear"');
        body = { decimals: n };
      }
      break;
    }
  }

  const { trackedMetric } = await apiRequest<{ trackedMetric: TrackedMetric }>(auth, 'PATCH', `/api/mainnet/tracked-metrics/${metric.id}`, body);
  const name = trackedMetric.label ?? trackedMetric.kind;
  switch (action) {
    case 'rename':
      console.log(`Renamed ${metric.id} to "${trackedMetric.label}".`);
      break;
    case 'pause':
      console.log(`Paused ${name} — sampling stops, history is kept.`);
      break;
    case 'resume':
      console.log(`Resumed ${name}.`);
      break;
    case 'decimals': {
      const d = (trackedMetric.params as any)?.decimals;
      console.log(d == null ? `Cleared the display scale on ${name}: a supply, an ERC-20 balance or a share price takes its token's decimals again; any other value shows as the chain holds it.` : `${name} now displays with ${d} decimals.`);
      console.log('Alerts on this metric compare against the new scale — check their thresholds.');
    }
  }
  return trackedMetric;
}

