// WHAT THE WORKSPACE SENDS, read into one shape for the two commands that manage it: `alerts` (./alerts)
// and `reports` (./reports). Until 6.0.0 they were one command, `notify`, over one list; the app split
// its Notifications page into Alerts and Reports on 2026-11-30 and the CLI follows it.
//
// Underneath there are still two stores, and neither is one of the two commands: a REPORT on a schedule
// is a Report; an ALERT is an each-time Report (an activity alert: a message when something happens), an
// Invariant (a condition alert), or a rule on a table's rows (one Invariant per open row). So both lists
// are read from the same three reads, and an item says which store it is in (`source`) for the module
// that changes it (./report, ./monitor). The words match the app's pages: the types, and the status a
// row wears.
import { apiRequest, requireAuth, type ResolvedAuth } from '../credentials';
import { flag, parseFlags } from './_args';
import { ALERT_TYPE_WORD, monitorTrigger, type AlertTrigger } from './_alertWords';
import { listChannels, monitorCommand, type AlertChannel, type Invariant } from './monitor';
import { loadReports, reportCommand, scheduleWords, type ReportView } from './report';
import { DASH, fmtAge, plural, table } from '../view';

/** Which of the two lists a thing is on: the alerts, or the reports. */
export type SendKind = 'alert' | 'report';
export type { AlertTrigger } from './_alertWords';
export type SendStatus = 'Alerting' | 'No data' | 'Active' | 'Paused';

/** Each status's place in the list: what needs a look first. */
const STATUS_RANK: Record<SendStatus, number> = { Alerting: 0, 'No data': 1, Active: 2, Paused: 3 };

export interface SendItem {
  type: SendKind;
  /** An alert's trigger; absent on a report. */
  trigger?: AlertTrigger;
  id: string;
  name: string;
  /** When it sends: the schedule, the trigger, the rule. */
  when: string;
  /** Where it goes, by label or target; empty = nowhere (in --json; the list leaves it to `show`). */
  sendsTo: string[];
  status: SendStatus;
  /** Its latest run or alert (ISO), null when none. */
  lastAt: string | null;
  /** Which of the server's stores it is, for the commands it hands to: a report, a monitor, a rule on a table's rows, or a rule on a group's column. */
  source: 'report' | 'monitor' | 'table' | 'group';
  /** A row threshold (source table): its table and the alert each open row has. A group's column (source group): its group and the alert each contract has. */
  tableId?: string;
  tag?: string;
  rows?: string[];
}

const destinationName = (c: Pick<AlertChannel, 'label' | 'target' | 'kind'>): string => c.label ?? c.target ?? c.kind;

export { monitorTrigger };

/** A monitor read as the app's row: its type, its one line, where it pages and its status. */
export function monitorItem(m: Invariant, channels: AlertChannel[] | null): SendItem {
  const trigger = monitorTrigger(m);
  const live = (channels ?? []).filter((c) => c.enabled);
  const dests = m.notifyAll ? live : live.filter((c) => (m.channelIds ?? []).includes(c.id));
  let status: SendStatus;
  if (!m.enabled || m.status === 'disabled') status = 'Paused';
  // one line per monitor since 2026-11-06: an older warning tier crossed pages too, so it reads Alerting
  else if (trigger === 'condition' && ['breached', 'alerting', 'warning'].includes(m.status)) status = 'Alerting';
  else if (trigger === 'condition' && ['stale', 'warming'].includes(m.status)) status = 'No data';
  else status = 'Active';
  const w = m.alertsWhen;
  const line = w?.critical ?? w?.warning ?? null;
  const when = trigger === 'event' ? line ?? m.exprText : line ? `alerts when ${line.charAt(0).toLowerCase()}${line.slice(1)}` : m.exprText;
  return {
    type: 'alert',
    trigger,
    id: m.id,
    name: m.name,
    when,
    sendsTo: channels ? dests.map(destinationName) : (m.channelIds ?? []),
    status,
    lastAt: m.lastIncidentAt ?? null,
    source: 'monitor',
  };
}

/** A report read as the app's row: a report on a schedule, an alert (on something happening) when it sends each time. */
export function reportItem(r: ReportView): SendItem {
  const type: SendKind = r.each ? 'alert' : 'report';
  const live = (r.channels ?? []).filter((c) => c.enabled);
  const status: SendStatus = r.enabled ? 'Active' : 'Paused';
  const when = r.each ? `each ${r.each.subject}${r.each.when && r.each.when !== 'true' ? ` when ${r.each.when}` : ''}${r.each.digestMinutes ? ` (digest every ${fmtMinutes(r.each.digestMinutes)})` : ''}` : scheduleWords(r);
  return {
    type,
    ...(r.each ? { trigger: 'event' as const } : {}),
    id: r.id,
    name: r.name,
    when,
    sendsTo: live.map(destinationName),
    status,
    lastAt: r.lastRun ? r.lastRun.finishedAt ?? r.lastRun.createdAt : null,
    source: 'report',
  };
}

/** The table rule a monitor is one row of (lib/console/tables fans a row threshold out, one alert per open row), or null. */
const tableRuleOf = (m: Invariant): { monitorId: string; tableId: string } | null => {
  const p = (m.params ?? {}) as { tagTableMonitorId?: unknown; tagTableId?: unknown };
  return typeof p.tagTableMonitorId === 'string' && typeof p.tagTableId === 'string' ? { monitorId: p.tagTableMonitorId, tableId: p.tagTableId } : null;
};

/**
 * A row threshold as one line (2026-11-08): the rule, however many open rows carry it. Its name is
 * the rule's own (each row's alert is named "<rule> · <contract> · <row>"); it is Alerting while any
 * row is, Paused when every row is.
 */
export function tableRuleItems(monitors: Invariant[], channels: AlertChannel[] | null): { items: SendItem[]; rest: Invariant[] } {
  const groups = new Map<string, { tableId: string; rows: Invariant[] }>();
  // a rule on a group's column is one alert too (2026-11-30): the one it put on every contract of the group folds back into it
  const columns = new Map<string, { tag: string; name: string; rows: Invariant[] }>();
  const rest: Invariant[] = [];
  for (const m of monitors) {
    const rule = tableRuleOf(m);
    const column = (m as { groupAlert?: { id: string; name: string; tag: string } | null }).groupAlert ?? null;
    if (!rule && column) {
      const g = columns.get(column.id) ?? { tag: column.tag, name: column.name, rows: [] };
      g.rows.push(m);
      columns.set(column.id, g);
      continue;
    }
    if (!rule) {
      rest.push(m);
      continue;
    }
    const g = groups.get(rule.monitorId) ?? { tableId: rule.tableId, rows: [] };
    g.rows.push(m);
    groups.set(rule.monitorId, g);
  }
  const items = Array.from(groups, ([id, g]) => {
    const each = g.rows.map((m) => monitorItem(m, channels));
    const alerting = each.filter((i) => i.status === 'Alerting').length;
    const status: SendStatus = alerting > 0 ? 'Alerting' : each.every((i) => i.status === 'Paused') ? 'Paused' : each.some((i) => i.status === 'No data') ? 'No data' : 'Active';
    const latest = each.map((i) => i.lastAt).filter((x): x is string => !!x).sort().pop() ?? null;
    return {
      type: 'alert' as const,
      trigger: 'condition' as const,
      id,
      name: g.rows[0].name.split(' · ')[0],
      when: `${each[0].when} · ${plural(each.length, 'open row')}${alerting > 0 ? `, ${alerting} alerting` : ''}`,
      sendsTo: each[0].sendsTo,
      status,
      lastAt: latest,
      source: 'table' as const,
      tableId: g.tableId,
      rows: g.rows.map((m) => m.id),
    };
  });
  const onColumns = Array.from(columns, ([id, g]) => {
    const each = g.rows.map((m) => monitorItem(m, channels));
    const alerting = each.filter((i) => i.status === 'Alerting').length;
    const status: SendStatus = alerting > 0 ? 'Alerting' : each.every((i) => i.status === 'Paused') ? 'Paused' : each.some((i) => i.status === 'No data') ? 'No data' : 'Active';
    const latest = each.map((i) => i.lastAt).filter((x): x is string => !!x).sort().pop() ?? null;
    return {
      type: 'alert' as const,
      trigger: 'condition' as const,
      id,
      name: g.name,
      when: `${each[0].when} · ${plural(each.length, 'contract')} of ${g.tag}${alerting > 0 ? `, ${alerting} alerting` : ''}`,
      sendsTo: each[0].sendsTo,
      status,
      lastAt: latest,
      source: 'group' as const,
      tag: g.tag,
      rows: g.rows.map((m) => m.id),
    };
  });
  return { items: [...items, ...onColumns], rest };
}

const fmtMinutes = (m: number): string => (m % 1440 === 0 ? `${m / 1440}d` : m % 60 === 0 ? `${m / 60}h` : `${m}m`);

export function compareItems(a: SendItem, b: SendItem): number {
  return STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.name.localeCompare(b.name);
}

export interface Loaded {
  /** Every alert and every report, what needs a look first. */
  items: SendItem[];
  monitors: Invariant[];
  reports: ReportView[];
}

export async function loadAll(auth: ResolvedAuth): Promise<Loaded> {
  const [{ invariants }, payload, channels] = await Promise.all([
    apiRequest<{ invariants: Invariant[] }>(auth, 'GET', '/api/mainnet/invariants'),
    loadReports(auth),
    listChannels(auth).catch(() => null),
  ]);
  const monitors = invariants ?? [];
  const reports = payload.reports ?? [];
  const rules = tableRuleItems(monitors, channels);
  const items = [...rules.rest.map((m) => monitorItem(m, channels)), ...rules.items, ...reports.map(reportItem)].sort(compareItems);
  return { items, monitors, reports };
}

const A: Record<SendKind, string> = { alert: 'an alert', report: 'a report' };

/**
 * One of the kind's own by id, or by name when exactly one matches (case-insensitive). A name or id that is on
 * the other list is told where it is, since `alert pause "Daily report"` means a report by its other command.
 */
export function matchItem(items: SendItem[], ref: string, kind: SendKind): SendItem {
  const mine = items.filter((i) => i.type === kind);
  const byId = mine.find((i) => i.id === ref);
  if (byId) return byId;
  const lower = ref.trim().toLowerCase();
  const byName = mine.filter((i) => i.name.toLowerCase() === lower);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) throw new Error(`${byName.length} ${kind}s are named "${ref}" — use an id: ${byName.map((i) => i.id).join(', ')}`);
  const other = items.find((i) => i.type !== kind && (i.id === ref || i.name.toLowerCase() === lower));
  if (other) throw new Error(`"${other.name}" is ${A[other.type]}, not ${A[kind]}: use \`contract-dev ${other.type}\` (try: contract-dev ${other.type} help).`);
  throw new Error(`No ${kind} matches "${ref}" (run \`contract-dev ${kind}\`).`);
}

export async function resolveItem(ref: string | undefined, kind: SendKind): Promise<{ item: SendItem; loaded: Loaded }> {
  if (!ref) throw new Error(`Missing the ${kind} (name or id): contract-dev ${kind} lists them.`);
  const loaded = await loadAll(requireAuth());
  return { item: matchItem(loaded.items, ref, kind), loaded };
}

const STATUSES: Record<SendKind, readonly SendStatus[]> = { alert: ['Alerting', 'No data', 'Active', 'Paused'], report: ['Active', 'Paused'] };
/** `alerts --type activity|condition`: the two kinds of alert, by the word the app's Type column leads with. */
const TRIGGER_OF: Record<string, AlertTrigger> = { activity: 'event', event: 'event', condition: 'condition' };
/** What an empty list offers: the shortest line that makes one (a report has only the lines it is given, so none is named for it). */
const FIRST: Record<SendKind, string> = {
  alert: 'contract-dev alert create "<name>" --on <contract> --each <Event> --message "<text>"',
  report: 'contract-dev report create "<name>" --row <line>… --columns 24h --to <dest>',
};

/** `alerts [list]` or `reports [list]`: the kind's own, one line each, as its page in the app lists them. */
export async function listItems(kind: SendKind, args: string[]): Promise<SendItem[]> {
  const flags = parseFlags(args);
  const statusRaw = flag(flags, 'status');
  const status = statusRaw === undefined ? undefined : STATUSES[kind].find((s) => s.toLowerCase() === statusRaw.toLowerCase().replace(/-/g, ' '));
  if (statusRaw !== undefined && !status) throw new Error(`--status is one of ${STATUSES[kind].join(', ')} (got "${statusRaw}").`);
  const typeRaw = flag(flags, 'type');
  if (typeRaw !== undefined && kind === 'report') throw new Error('--type is gone: contract-dev report lists the reports, contract-dev alert the alerts.');
  const trigger = typeRaw === undefined ? undefined : TRIGGER_OF[typeRaw.toLowerCase().replace(/\s*alerts?$/, '')];
  if (typeRaw !== undefined && !trigger) throw new Error(`--type is activity or condition (got "${typeRaw}"). The reports are \`contract-dev report\`.`);
  const { items } = await loadAll(requireAuth());
  const mine = items.filter((i) => i.type === kind);
  const shown = mine.filter((i) => (!trigger || i.trigger === trigger) && (!status || i.status === status || (status === 'Active' && i.status !== 'Paused')));
  if (!mine.length) {
    console.log(`No ${kind}s. Create one with \`${FIRST[kind]}\` (try: ${kind} help).`);
    return [];
  }
  if (!shown.length) {
    console.log(`No ${kind}s match.`);
    return [];
  }
  for (const line of table(shown, [
    ...(kind === 'alert' ? [{ header: 'Type', value: (i: SendItem) => ALERT_TYPE_WORD[i.trigger ?? 'condition'] }] : []),
    { header: 'Name', value: (i: SendItem) => i.name, max: 32 },
    { header: 'When', value: (i: SendItem) => i.when, max: 48 },
    // as the page's two pills: whether it runs, then what needs a look
    { header: 'Status', value: (i: SendItem) => (i.status === 'Alerting' || i.status === 'No data' ? `Active · ${i.status}` : i.status) },
    { header: 'Latest', value: (i: SendItem) => (i.lastAt ? fmtAge(Date.parse(i.lastAt)) : DASH) },
    { header: 'Id', value: (i: SendItem) => i.id },
  ])) {
    console.log(line);
  }
  return shown;
}

// ── the arguments as written: what `add` translates for the module that owns the thing ──

/** The arguments as written: a positional, or a flag with its value (null for a bare flag), in order. */
export type Token = { flag: string; value: string | null } | { positional: string };

export function tokens(args: string[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('--')) {
      out.push({ positional: a });
      continue;
    }
    const eq = a.indexOf('=');
    if (eq >= 0) {
      out.push({ flag: a.slice(2, eq), value: a.slice(eq + 1) });
      continue;
    }
    const next = args[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      out.push({ flag: a.slice(2), value: next });
      i++;
    } else out.push({ flag: a.slice(2), value: null });
  }
  return out;
}

export const untokens = (ts: Token[]): string[] => ts.flatMap((t) => ('positional' in t ? [t.positional] : t.value === null ? [`--${t.flag}`] : [`--${t.flag}`, t.value]));
export const has = (ts: Token[], ...names: string[]) => ts.some((t) => 'flag' in t && names.includes(t.flag));
export const positionals = (ts: Token[]) => ts.filter((t): t is { positional: string } => 'positional' in t).map((t) => t.positional);
export const flagsOnly = (ts: Token[]) => ts.filter((t): t is { flag: string; value: string | null } => 'flag' in t);

/** The flags that name what happens: with one, it is an alert on something happening (an activity alert), never a report on a schedule. */
export const UPDATE_TRIGGERS = ['event', 'method', 'on-event', 'on-call', 'on-value', 'on-row', 'on-member', 'metric', 'each'];
// (--method and --on-call stay in the list so they are read as an alert on something happening, and refused: NO_CALLS)

// ── the rest of a report: resolve the name on the reports' list, hand it to ./report (an alert's are in ./alerts) ──

export async function renameItem(kind: 'report', args: string[]): Promise<unknown> {
  const [ref, name, ...more] = args;
  if (!name) throw new Error(`Missing the new name: contract-dev ${kind} rename <name> "<new name>".`);
  if (more.length) throw new Error(`Unexpected "${more[0]}": quote a name with spaces.`);
  const { item } = await resolveItem(ref, kind);
  return await reportCommand(['update', item.id, '--name', name]);
}

export async function toggleItem(kind: 'report', args: string[], action: 'pause' | 'resume'): Promise<unknown> {
  const { item } = await resolveItem(args[0], kind);
  return await reportCommand([action, item.id]);
}

export async function deleteItems(kind: 'report', args: string[]): Promise<unknown[]> {
  if (!args.length) throw new Error(`Missing the ${kind} (name or id): contract-dev ${kind} lists them.`);
  const { items } = await loadAll(requireAuth());
  // every name resolves before anything is deleted, so a typo deletes nothing
  const picked = args.map((ref) => matchItem(items, ref, kind));
  const out: unknown[] = [];
  for (const item of picked) out.push(await reportCommand(['delete', item.id]));
  return out;
}

/** Its settings and its history: a report's runs, an alert's messages; a row threshold's rows. */
export async function showItem(item: SendItem, loaded: Loaded, rest: string[]): Promise<unknown> {
  if (item.source === 'table' || item.source === 'group') {
    const rows = loaded.monitors.filter((m) => (item.rows ?? []).includes(m.id)).map((m) => monitorItem(m, null));
    console.log(`${item.name}  (${item.id})`);
    console.log(`  type:        ${ALERT_TYPE_WORD.condition}`);
    console.log(`  trigger:     ${item.source === 'table' ? 'Row threshold' : `Column of ${item.tag}`}`);
    console.log(`  alerts when: ${item.when}`);
    console.log(`  sends to:    ${item.sendsTo.length ? item.sendsTo.join(', ') : 'nobody: every alert shows on its page in the app'}`);
    console.log('');
    for (const line of table(rows, [
      { header: item.source === 'table' ? 'Row' : 'Contract', value: (i) => i.name.split(' · ').slice(1).join(' · '), max: 40 },
      { header: 'Status', value: (i) => i.status },
      { header: 'Latest', value: (i) => (i.lastAt ? fmtAge(Date.parse(i.lastAt)) : DASH) },
      { header: 'Id', value: (i) => i.id },
    ]))
      console.log(line);
    return { ...item, rowAlerts: rows };
  }
  return item.source === 'report' ? await reportCommand(['show', item.id, ...rest]) : await monitorCommand(['show', item.id, ...rest]);
}
