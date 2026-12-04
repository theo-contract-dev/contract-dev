// WHAT FIRED — one row each time an alert went off, with its evidence and the messages it sent (no acknowledging and
// no reminders since 2026-12-03: one message when it starts, one when it clears). Until 6.0.0 this was the `alerts`
// command itself (and `incidents` before that); `alerts` is now the alerts set up (./alerts), and what they opened is
// `alert fired` under it, which hands to this module. `alert show <id>` takes a fired id as well as an alert's name.
import { refuseGoneFlags } from './gone';
import { lastDays, lastFlag } from '../last';
import { parseFlags, flag, requirePositional } from './_args';
import { apiRequest, requireAuth } from '../credentials';
import { runTool } from '../tools';
import { formatValue, shortHex, TrackedMetric } from './metrics';
import { monitorTrigger } from './_alertWords';
import { table } from '../view';

/** One episode as list_fired_alerts returns it. */
export interface FiredRow {
  id: string;
  invariantId?: string;
  level?: string;
  peakLevel?: string;
  openedAt: string;
  resolvedAt?: string | null;
  /** The app's word for it: Sent (something happened), Alerting (a condition holds) or Cleared. */
  status?: 'Sent' | 'Alerting' | 'Cleared';
  chainId?: number | null;
  address?: string | null;
  /** The alert that opened it, by name. */
  alert: string | null;
  /** What it printed: a default monitor's reading, an event's or a silence's own words; null for a plain threshold. */
  words: string | null;
  url?: string | null;
}

/** list_fired_alerts' answer: the totals first, then the rows. */
export interface Fired {
  days: number;
  total: number;
  open: number;
  byLevel?: Record<string, number>;
  /** How many times each alert alerted in the window. */
  byAlert?: Record<string, number>;
  alerts: FiredRow[];
  more: number;
  notes?: string[];
}

// A default monitor's episode carries its reading instead of alias-keyed metric values.
interface BuiltinEvidence {
  builtin: string;
  chainId: number;
  address: string;
  label: string | null;
  at: string;
  sentence: string;
  detail: string;
  reading: Record<string, number | string | null>;
  txHashes: string[];
}

type InputEvidence = Record<string, { raw: string; at: string | null; block?: string }>;

// An event, silence or unanswered monitor's episode carries its own words and the firing behind them.
interface WatchEvidence {
  watch: 'eventFired' | 'silence' | 'unanswered';
  words: string;
  event?: string | null;
  txHash?: string | null;
  logIndex?: number | null;
  blockNumber?: number | null;
  from?: string | null;
  fromLabel?: string | null;
  args?: Array<{ name: string; type: string; raw: string; text: string }>;
  values?: Record<string, string>;
  /** a loop of firings folded into one episode */
  firings?: number;
  lastSeen?: number | null;
  windowSec?: number;
  open?: number | null;
  overdue?: number | null;
  oldest?: { txHash: string; logIndex: number; openedAt: number; fields?: Record<string, string> } | null;
}
const isWatchEvidence = (e: unknown): e is WatchEvidence => !!e && typeof e === 'object' && typeof (e as WatchEvidence).watch === 'string' && typeof (e as WatchEvidence).words === 'string';
const whenSec = (s: number | null | undefined): string => (s == null ? '—' : new Date(s * 1000).toISOString());

const isBuiltinEvidence = (e: unknown): e is BuiltinEvidence =>
  !!e && typeof e === 'object' && typeof (e as BuiltinEvidence).builtin === 'string' && typeof (e as BuiltinEvidence).sentence === 'string';

interface IncidentDetail {
  id: string;
  kind: string;
  openedAt: string;
  resolvedAt: string | null;
  level: string;
  peakLevel: string;
  alertedAt: string | null;
  openInputs: InputEvidence | BuiltinEvidence | WatchEvidence;
  alertInputs: InputEvidence | BuiltinEvidence | WatchEvidence | null;
  /** when its first message went out; null when none has */
  notifiedAt?: string | null;
  /** the messages sent so far; a delivery's round is its message, from 0 (the server still sends ackedAt, unused) */
  notifyCount: number;
  deliveries: Array<{
    id: string;
    round: number;
    status: string;
    attempts: number;
    lastError: string | null;
    sentAt: string | null;
    channel: { id: string; kind: string; label: string | null } | null;
  }>;
  invariant: {
    id: string;
    name: string;
    /** eventFired / metricEvent: an alert on something happening, each firing Sent */
    kind?: string | null;
    exprText: string;
    warnExprText: string | null;
    inputs: Array<{ alias: string; trackedOnchainValue: TrackedMetric | null }>;
  };
}

/**
 * Its state in the app's words (the alert page's History): something happening is Sent; a condition met is Alerting
 * until it clears, then Cleared.
 */
const firedState = (incident: Pick<IncidentDetail, 'kind' | 'openedAt' | 'notifiedAt' | 'resolvedAt' | 'invariant'>): string =>
  incident.kind === 'fired' || monitorTrigger(incident.invariant) === 'event'
    ? `Sent ${incident.notifiedAt ?? incident.openedAt}`
    : `${incident.resolvedAt ? `Cleared ${incident.resolvedAt}` : 'Alerting'} — opened ${incident.openedAt}`;

/** When an older two-line alert opened on its warning and later crossed its critical line: the app's "Entered critical". */
const enteredCritical = (incident: Pick<IncidentDetail, 'openedAt' | 'alertedAt' | 'peakLevel'>): string | null => {
  if (!incident.alertedAt || incident.peakLevel === 'warning') return null;
  return Date.parse(incident.alertedAt) - Date.parse(incident.openedAt) > 1000 ? incident.alertedAt : null;
};

const FIRED_LIMIT = 100;
const FIRED_MAX = 200;

/**
 * `alert fired [--last <n>d | --since <date> [--until <date>]] [--open] [--limit <n>]`: what fired, newest first,
 * under a line of totals. The last 7 days unless said; a window past the plan's history is clamped by the server.
 */
export async function listFired(args: string[]): Promise<Fired> {
  refuseGoneFlags(args, { days: '--last <n>d', range: '--last <n>d', window: '--last <n>d' }, 'alert');
  const flags = parseFlags(args);
  const input: Record<string, unknown> = {};
  // --last <n>d: whole days (the tool's days)
  const last = lastFlag(flags);
  if (last !== undefined) input.days = lastDays(last, 'Alerts');
  // days in the past: --since <date> [--until <date>], a date alone as --until running through that whole day
  const since = flag(flags, 'since');
  const until = flag(flags, 'until');
  if (since === 'true' || until === 'true') throw new Error('--since and --until take a date: --since 2026-11-01 --until 2026-11-15.');
  if (since !== undefined && last !== undefined) throw new Error('Give --last (back from now, or from --until) or --since (from a date), not both.');
  if (since !== undefined) input.from = since;
  if (until !== undefined) input.to = until;
  if (flag(flags, 'open') === 'true') input.open = true;
  const raw = flag(flags, 'limit');
  let limit = FIRED_LIMIT;
  if (raw !== undefined) {
    limit = Number(raw);
    if (!Number.isInteger(limit) || limit <= 0 || limit > FIRED_MAX) throw new Error(`--limit is how many to list, 1 to ${FIRED_MAX}.`);
  }
  input.limit = limit;
  const r = await runTool<Fired>(requireAuth(), 'list_fired_alerts', input);
  const span = since !== undefined || until !== undefined ? 'in that window' : r.days === 1 ? 'in the last day' : `in the last ${r.days} days`;
  if (!r.alerts?.length) {
    console.log(input.open ? `Nothing alerting ${span}.` : `No alerts fired ${span}.`);
    return r;
  }
  console.log(`${r.total} alert${r.total === 1 ? '' : 's'} fired ${span} · ${r.open} alerting`);
  const by = Object.entries(r.byAlert ?? {}).sort((a, b) => b[1] - a[1]);
  if (by.length > 1) console.log(`By alert: ${by.map(([name, n]) => `${name} ${n}`).join(' · ')}`);
  const stamp = (iso: string | null | undefined): string => (iso ? iso.slice(0, 16).replace('T', ' ') : '');
  for (const line of table(r.alerts, [
    { header: 'Id', value: (inc) => inc.id },
    { header: 'Level', value: (inc) => String(inc.peakLevel ?? inc.level ?? '') },
    { header: 'Opened (UTC)', value: (inc) => stamp(inc.openedAt) },
    // the app's words (Sent, Alerting, Cleared), from the server. An older server sends none: something that happened
    // is stored cleared the moment it opened (nothing to clear), so that one is Sent; the rest Cleared or Alerting
    { header: 'Status', value: (inc) => ((inc.status ?? (inc.resolvedAt && inc.resolvedAt === inc.openedAt ? 'Sent' : null)) === 'Sent' ? 'Sent' : inc.resolvedAt ? `Cleared ${stamp(inc.resolvedAt)}` : 'Alerting') },
    // the alert, then what it printed when it has words of its own ("Reverting 6.7% of transactions…", "Transfer fired.")
    { header: 'Alert', value: (inc) => `${inc.alert ?? ''}${inc.words ? ` — ${inc.words}` : ''}${inc.chainId != null && inc.address ? `  [chain ${inc.chainId} ${shortHex(inc.address)}]` : ''}` },
  ]))
    console.log(line);
  if (r.more > 0) console.log(`(${r.more} more: --limit <n>, up to ${FIRED_MAX}, or a shorter window)`);
  for (const n of r.notes ?? []) console.log(n);
  return r;
}

/** `alert show <fired id>`: one that fired, in full: its state, its evidence and the messages it sent. */
export async function showIncident(args: string[]): Promise<IncidentDetail> {
  const flags = parseFlags(args);
  const id = requirePositional(flags._ as string[], 0, 'id (from `contract-dev alert fired`)');
  const auth = requireAuth();
  const { incident } = await apiRequest<{ incident: IncidentDetail }>(auth, 'GET', `/api/mainnet/incidents/${id}`);
  const inv = incident.invariant;

  console.log(`${inv.name}  (fired ${incident.id}, alert ${inv.id})`);
  // the app's words: Sent, Alerting or Cleared; an older two-line alert says when it went from its warning to critical,
  // or that it only crossed its warning line. An alert on users opens at warning to say nothing between (usersJudge),
  // and a metric's alert may be set to warning: neither has a warning line, and the app says no level for them
  const critical = enteredCritical(incident);
  const warnedOnly = incident.peakLevel === 'warning' && !!inv.warnExprText;
  console.log(`  ${firedState(incident)}${warnedOnly ? ' (warning)' : ''}${critical ? `, entered critical ${critical}` : ''}`);
  console.log(`  alert:  ${inv.exprText}`);
  if (inv.warnExprText) console.log(`  warn:   ${inv.warnExprText}`);
  const evidence = incident.alertInputs ?? incident.openInputs;
  console.log(`  evidence${incident.alertInputs ? ' (when it entered critical)' : ''}:`);
  if (isWatchEvidence(evidence)) {
    // an event firing, a silence or an unanswered open: its own words, then what it saw
    console.log(`    ${evidence.words}`);
    if (evidence.watch === 'eventFired') {
      if (evidence.firings != null) console.log(`    firings:  ${evidence.firings} in this alert (the newest below)`);
      if (evidence.event) console.log(`    event:    ${evidence.event}`);
      if (evidence.txHash) console.log(`    tx:       ${evidence.txHash}${evidence.blockNumber != null ? ` (block ${evidence.blockNumber}${evidence.logIndex != null ? `, log ${evidence.logIndex}` : ''})` : ''}`);
      if (evidence.from) console.log(`    from:     ${evidence.fromLabel ? `${evidence.fromLabel} ` : ''}${evidence.from}`);
      for (const a of evidence.args ?? []) console.log(`    ${a.name.padEnd(24)} ${a.text}`);
      for (const [k, v] of Object.entries(evidence.values ?? {})) console.log(`    ${k.padEnd(24)} ${v}`);
    } else if (evidence.watch === 'silence') {
      console.log(`    last seen: ${whenSec(evidence.lastSeen)}${evidence.windowSec ? `   expected within ${Math.round(evidence.windowSec / 60)} min` : ''}`);
    } else {
      console.log(`    open: ${evidence.open ?? '—'}   overdue: ${evidence.overdue ?? '—'}${evidence.windowSec ? `   expected within ${Math.round(evidence.windowSec / 60)} min` : ''}`);
      if (evidence.oldest) console.log(`    oldest:   ${evidence.oldest.txHash} opened ${whenSec(evidence.oldest.openedAt)}`);
    }
  } else if (isBuiltinEvidence(evidence)) {
    console.log(`    contract: chain ${evidence.chainId} ${evidence.address}${evidence.label ? ` (${evidence.label})` : ''}`);
    console.log(`    reading:  ${evidence.sentence}`);
    if (evidence.detail) console.log(`              ${evidence.detail}`);
    for (const [k, v] of Object.entries(evidence.reading ?? {})) console.log(`    ${k.padEnd(24)} ${v == null ? '—' : String(v)}`);
    if (evidence.txHashes.length) console.log(`    tx: ${evidence.txHashes.join(', ')}`);
  } else {
    for (const input of inv.inputs) {
      const e = evidence?.[input.alias];
      const m = input.trackedOnchainValue;
      const now = m ? formatValue(m.liveValue != null ? m.liveValue : m.lastValue) : '—';
      console.log(`    ${input.alias.padEnd(24)} raw ${e?.raw ?? '—'}${e?.block ? ` @ block ${e.block}` : ''}   now ${now}`);
    }
  }
  // each message to each destination: a delivery's round is the message it carried (0 when it started, then the all-clear)
  console.log(`  messages sent: ${incident.notifyCount}`);
  for (const d of incident.deliveries) {
    const dest = d.channel ? `${d.channel.kind} ${d.channel.label ?? d.channel.id}` : 'unknown destination';
    console.log(`    message ${d.round + 1}  ${d.status.padEnd(9)} ${dest}${d.sentAt ? `  sent ${d.sentAt}` : ''}${d.lastError ? `  error: ${d.lastError}` : ''}`);
  }
  return incident;
}
