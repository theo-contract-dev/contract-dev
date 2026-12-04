import { parseFlags, flag, onlyFlags, requirePositional, type ParsedFlags } from './_args';
import { ALERT_TYPE_WORD, monitorTrigger, monitorTriggerWord } from './_alertWords';
import { apiRequest, requireAuth, ResolvedAuth } from '../credentials';
import { openBrowser } from '../browser';
import { formatValue, shortHex, TrackedMetric } from './metrics';
import { parseChainId } from './watch';
import { chainFlag, chainOf, limitFlag, parseRange } from '../data';
import { DASH, chainLabel, fmtAge, fmtInt, fmtTime, plural, shortAddr, sparkline, table } from '../view';
import { fmtSpan } from './oracles';
import { parseUntil, type InvariantExpr } from '../monitor-expr';
import { showHelp, unknownCommand } from './_help';

// The flags this module takes are written once, in `alert help` (./alerts): `monitor` is no longer a
// command of its own (4.4.0, 2026-11-08), only what `alerts` hands an alert on a condition to.
const HELP = `An alert is made and changed with contract-dev alert: contract-dev alert help (contract-dev alert create …).`;

const CHANNELS_HELP = `contract-dev channel — the workspace's alert destinations

Usage:
  contract-dev channel                    List destinations (id, kind, label, target)
  contract-dev channel add telegram       Connect a Telegram chat or group: prints a link to open in Telegram
  contract-dev channel add slack [--channel <name>] [--workspace <name>] [--connect] [--no-browser]
                                          Connect Slack (approved once in a browser), then add a channel
  contract-dev channel test <id|label>    Send a test alert to one destination
  contract-dev channel disable <id|label> Stop sending to it (kept, can be enabled again)
  contract-dev channel enable <id|label>
  contract-dev channel remove <id|label>  Disconnect it

add telegram prints a link for a chat with the bot and one for a group; open one in Telegram
and press Start, and the command waits until the chat is connected.

add slack connects a Slack workspace the first time (or with --connect, another one): it opens
Slack's approval page in a browser signed in to contract.dev. With --channel alerts it then adds
that channel as a destination and the bot posts a note there; without it, it lists the channels
it can add. A private channel appears once the bot is invited to it (/invite @contract.dev).
Write the channel without its # (or quote it): an unquoted # starts a comment in most shells.

Email is added in the app, under Settings → Message destinations. Discord and webhook destinations can no
longer be added; existing ones are listed, tested and removed here.
Connecting Telegram or Slack, adding a channel and test need write access; enable, disable and remove
need an owner or admin. Enabling one again is done here: the app has no switch for it.
`;

export interface AlertChannel {
  id: string;
  kind: string;
  enabled: boolean;
  label: string | null;
  target: string;
}

export interface BuiltinSubject {
  chainId: number;
  address: string;
  state: string;
  openIncidentId: string | null;
  level: 'warning' | 'alert' | null;
  since: string | null;
  sentence: string | null;
}

export const BUILTIN_KINDS = new Set(['controlChange', 'outboundCalls', 'revertRate']);
export const isBuiltinMonitor = (m: { kind?: string | null }) => !!m.kind && BUILTIN_KINDS.has(m.kind);

export type MonitorState = 'alerting' | 'warning' | 'healthy' | 'warming' | 'disabled';

/**
 * A monitor's state as the app shows it (lib/invariants/monitor.ts). The server records
 * breached / warning / warming / stale / ok; "breached" is what the app calls alerting, and a
 * stale reading leaves a rule healthy.
 */
export function monitorState(inv: Pick<Invariant, 'enabled' | 'status'>): MonitorState {
  if (!inv.enabled || inv.status === 'disabled') return 'disabled';
  switch (inv.status) {
    case 'breached':
    case 'alerting':
      return 'alerting';
    case 'warning':
      return 'warning';
    case 'warming':
      return 'warming';
    default:
      return 'healthy';
  }
}

/** What a silence or event monitor watches (the app's lib/invariants/watch WatchParams). */
export interface WatchParams {
  kind: 'silence' | 'eventFired';
  chainId: number;
  address: string;
  topic0: string | null;
  /** Silence only: the method's selector; null = any call to the contract. */
  selector: string | null;
  /** Silence only: how long a quiet stretch has to be before it is a breach. */
  windowSec: number;
  /** The method or event name, for the sentences. */
  subject: string | null;
}

export interface Invariant {
  id: string;
  name: string;
  /** null for a custom rule; controlChange / outboundCalls / revertRate for a default; silence / eventFired for a watch */
  kind?: string | null;
  /** a default's settings: the contracts left out, as "<chainId>:<address>"; a watch's subject and window */
  params?: (Partial<WatchParams> & { excluded?: string[] }) | null;
  /** a watch's last tick: `lastSeen` (unix seconds) for a silence monitor */
  lastEvalInputs?: { watch?: string; words?: string; txHash?: string | null; lastSeen?: number | null } | null;
  /** a default's contracts, each with its state (present on list and show) */
  subjects?: BuiltinSubject[] | null;
  exprAst: InvariantExpr;
  /** the healthy side the monitor checks ("tvl >= tvl 1h ago × 0.95"): `alertsWhen` says it the way it alerts */
  exprText: string;
  warnExprAst: InvariantExpr | null;
  warnExprText: string | null;
  /** the rule the way it alerts, per tier ("Below 25,000", "TVL < TVL 1h ago × 0.95", "Emitted"); an older server sends none */
  alertsWhen?: { critical: string | null; warning: string | null } | null;
  /** what it tracks, in words ("ETH balance of Treasury", "A count of Transfer events from stETH"), on show; an older server sends none */
  tracks?: string | null;
  maxInputAgeSec: number | null;
  enabled: boolean;
  snoozedUntil: string | null;
  notifyAll: boolean;
  channelIds: string[];
  status: string;
  statusSince: string | null;
  lastEvalAt: string | null;
  inputs: Array<{ alias: string; trackedOnchainValueId: string; trackedOnchainValue: TrackedMetric | null }>;
  openIncident?: { id: string; openedAt: string; level: string; peakLevel: string } | null;
  incidents30d?: number;
  lastIncidentAt?: string | null;
  /** the times it alerted, newest first; `kind` 'fired' closes at once (Sent), `notifiedAt` is when its message went out */
  incidents?: Array<{ id: string; kind?: string; openedAt: string; notifiedAt?: string | null; resolvedAt: string | null; level: string; peakLevel: string }>;
}

export async function listChannels(auth: ResolvedAuth): Promise<AlertChannel[]> {
  const { channels } = await apiRequest<{ channels: AlertChannel[] }>(auth, 'GET', '/api/cli/alert-channels');
  return channels ?? [];
}

// One destination by id, label (with or without its '#'), target, or kind when the workspace
// has exactly one of that kind — disabled ones included, so `enable` can name them.
export function findChannel(all: AlertChannel[], raw: string): AlertChannel {
  const ref = raw.trim();
  const lower = ref.toLowerCase();
  const bare = lower.replace(/^#/, '');
  const hit = all.find((c) => c.id === ref || (c.label ?? '').toLowerCase().replace(/^#/, '') === bare || c.target.toLowerCase() === lower);
  if (hit) return hit;
  const byKind = all.filter((c) => c.kind.toLowerCase() === lower || c.kind.toLowerCase().replace(/_bot$/, '') === lower);
  if (byKind.length === 1) return byKind[0];
  if (byKind.length > 1) throw new Error(`${byKind.length} ${ref} destinations — name one by label: ${byKind.map((c) => c.label ?? c.id).join(', ')}`);
  throw new Error(`No alert destination matches "${ref}" (run \`contract-dev channel\`).`);
}

const describeChannel = (c: AlertChannel) => `${c.kind} ${c.label ?? c.target}`;

/** Where a monitor pages: each destination by kind and label (its id when the list did not have it), every one, or nobody. */
export function sendsToText(m: Pick<Invariant, 'channelIds' | 'notifyAll'>, channels: AlertChannel[] | null): string {
  const ids = m.channelIds ?? [];
  if (ids.length === 0) return m.notifyAll ? 'every destination' : 'nobody';
  if (!channels) return plural(ids.length, 'destination');
  return ids
    .map((id) => {
      const c = channels.find((ch) => ch.id === id);
      return c ? describeChannel(c) : id;
    })
    .join(', ');
}

/** A first letter lowercased unless it starts an acronym: "Below" → "below", "TVL" stays. */
const lowerFirst = (s: string): string => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/**
 * A monitor's rule the way it alerts, with its warning: "alerts when below 25,000; warns when below 30,000",
 * "alerts when TVL < TVL 1h ago × 0.95", "alerts when emitted". The stored text is the healthy side the monitor
 * checks, which reads backwards (2026-10-22), so it is shown only when the server has no words for the rule.
 */
export function ruleText(m: Pick<Invariant, 'exprText' | 'warnExprText' | 'alertsWhen'>): string {
  const w = m.alertsWhen;
  if (w && (w.critical || w.warning)) return [w.critical ? `alerts when ${lowerFirst(w.critical)}` : null, w.warning ? `warns when ${lowerFirst(w.warning)}` : null].filter(Boolean).join('; ');
  return `${m.exprText}${m.warnExprText ? `  (warn: ${m.warnExprText})` : ''}`;
}

// ── connecting a destination (2026-10-22): Telegram by a link opened in Telegram, Slack by one approval in a browser, then a channel ──

/** How long a connect waits between looks; tests make it short. */
const pollMs = (): number => Number(process.env.CONTRACT_DEV_POLL_MS) || 3_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asks `look` again and again until it answers or the deadline passes (null); a failed look is tried again. */
async function waitFor<T>(look: () => Promise<T | null | undefined>, untilMs: number): Promise<T | null> {
  while (Date.now() < untilMs) {
    await sleep(pollMs());
    const hit = await look().catch(() => null);
    if (hit) return hit;
  }
  return null;
}

interface TelegramLink {
  expiresAt: string;
  directUrl: string;
  groupUrl: string;
}

async function addTelegram(): Promise<AlertChannel> {
  const auth = requireAuth();
  const before = new Set((await listChannels(auth)).map((c) => c.id));
  const link = await apiRequest<TelegramLink>(auth, 'POST', '/api/cli/alert-channels/telegram');
  console.log('Open one of these in Telegram and press Start:');
  console.log(`  a chat with the bot   ${link.directUrl}`);
  console.log(`  a group               ${link.groupUrl}`);
  console.log('Waiting for Telegram…');
  const expires = Date.parse(link.expiresAt);
  const channel = await waitFor(async () => (await listChannels(auth)).find((c) => c.kind === 'telegram' && !before.has(c.id)), Number.isFinite(expires) ? expires : Date.now() + 10 * 60_000);
  if (!channel) throw new Error('The link expired before a chat was connected. Run contract-dev channel add telegram again.');
  console.log(`Connected ${describeChannel(channel)} (${channel.id}). Send it a test with: contract-dev channel test ${channel.id}`);
  return channel;
}

interface SlackWorkspace {
  id: string;
  teamName: string | null;
  connectedAt: string;
}

interface SlackChannel {
  id: string;
  name: string;
  isPrivate: boolean;
  isMember: boolean;
}

const SLACK_FLAGS = ['channel', 'workspace', 'connect', 'no-browser'] as const;
/** The channels listed when none is named. */
const SLACK_LIST_MAX = 40;

/** The connected Slack workspace a command means: the only one, or the one named by --workspace. */
function pickWorkspace(all: SlackWorkspace[], ref: string | undefined): SlackWorkspace {
  const names = all.map((w) => w.teamName ?? w.id).join(', ');
  if (ref) {
    const lower = ref.trim().toLowerCase();
    const hit = all.find((w) => w.id === ref.trim() || (w.teamName ?? '').toLowerCase() === lower);
    if (!hit) throw new Error(`No connected Slack workspace is called "${ref}". Connected: ${names}.`);
    return hit;
  }
  if (all.length === 1) return all[0];
  throw new Error(`Several Slack workspaces are connected (${names}): name one with --workspace.`);
}

async function addSlack(flags: ParsedFlags): Promise<unknown> {
  onlyFlags(flags, 'channel add slack', SLACK_FLAGS);
  const channelRef = flag(flags, 'channel');
  const workspaceRef = flag(flags, 'workspace');
  if (channelRef === 'true') throw new Error('--channel needs a channel name, like --channel alerts.');
  if (workspaceRef === 'true') throw new Error("--workspace needs the Slack workspace's name.");
  const auth = requireAuth();
  let { workspaces } = await apiRequest<{ available: boolean; workspaces: SlackWorkspace[] }>(auth, 'GET', '/api/cli/slack');
  workspaces = workspaces ?? [];
  let fresh: SlackWorkspace | null = null;
  if (workspaces.length === 0 || flags.connect === 'true') {
    // the approval is Slack's own page, so it happens in a browser; this waits for the connection to land
    const { url } = await apiRequest<{ url: string }>(auth, 'POST', '/api/cli/slack');
    const before = new Set(workspaces.map((w) => w.id));
    console.log('Approve contract.dev in Slack, in a browser signed in to contract.dev:');
    console.log(`  ${url}`);
    if (flags['no-browser'] !== 'true') openBrowser(url);
    console.log('Waiting for Slack…');
    fresh = await waitFor(async () => (await apiRequest<{ workspaces: SlackWorkspace[] }>(auth, 'GET', '/api/cli/slack')).workspaces?.find((w) => !before.has(w.id)), Date.now() + 10 * 60_000);
    if (!fresh) throw new Error('Slack was not connected within 10 minutes. Run contract-dev channel add slack again.');
    console.log(`Connected the Slack workspace ${fresh.teamName ?? fresh.id}.`);
  }
  const ws = fresh ?? pickWorkspace(workspaces, workspaceRef);
  const team = ws.teamName ?? 'that Slack workspace';
  const { channels } = await apiRequest<{ teamName: string | null; channels: SlackChannel[] }>(auth, 'GET', `/api/cli/slack/${encodeURIComponent(ws.id)}/channels`);
  if (!channelRef) {
    console.log(channels.length > 0 ? `Channels in ${team} that can be added:` : `No channels in ${team} can be added yet.`);
    for (const c of channels.slice(0, SLACK_LIST_MAX)) console.log(`  #${c.name}${c.isPrivate ? '  (private)' : ''}`);
    if (channels.length > SLACK_LIST_MAX) console.log(`  … ${fmtInt(channels.length - SLACK_LIST_MAX)} more`);
    console.log('Add one with: contract-dev channel add slack --channel <name>');
    return { workspace: ws, channels };
  }
  const want = channelRef.trim().replace(/^#/, '').toLowerCase();
  const picked = channels.find((c) => c.id === channelRef.trim() || c.name.toLowerCase() === want);
  if (!picked) throw new Error(`No channel #${want} in ${team} can be added. A private channel appears once the bot is invited to it (/invite @contract.dev); contract-dev channel add slack lists the ones that can.`);
  const r = await apiRequest<{ channel: AlertChannel; created: boolean }>(auth, 'POST', '/api/cli/alert-channels', { kind: 'slack', installId: ws.id, channelId: picked.id });
  console.log(r.created ? `Added #${picked.name} in ${team} (${r.channel.id}); the bot posted a note there.` : `#${picked.name} in ${team} is already a destination (${r.channel.id}).`);
  return r;
}

export async function channelsCommand(args: string[] = []): Promise<AlertChannel[] | unknown> {
  const [sub, ...rest] = args;
  switch (sub) {
    case 'help':
    case '-h':
    case '--help':
      showHelp(CHANNELS_HELP);
      return;
    case 'add': {
      const flags = parseFlags(rest);
      const kind = String(flags._[0] ?? '').toLowerCase();
      if (kind === 'telegram') {
        onlyFlags(flags, 'channel add telegram', []);
        return await addTelegram();
      }
      if (kind === 'slack') return await addSlack(flags);
      // what a destination can be now: Slack and Telegram from here, those and email in the app; Discord and webhook no longer
      const ADDABLE = 'contract-dev channel add telegram, or contract-dev channel add slack [--channel <name>]; email is added in the app, under Settings → Message destinations.';
      if (kind === 'email') throw new Error('Email is added in the app, under Settings → Message destinations.');
      if (['discord', 'discord_bot', 'webhook'].includes(kind)) throw new Error(`${kind === 'webhook' ? 'Webhook' : 'Discord'} destinations can no longer be added. Add one with ${ADDABLE}`);
      throw new Error(`Missing the kind of channel: ${ADDABLE}`);
    }
    case 'test':
    case 'enable':
    case 'disable':
    case 'remove':
    case 'rm': {
      const flags = parseFlags(rest);
      const ref = requirePositional(flags._ as string[], 0, 'channel (id or label)');
      const auth = requireAuth();
      const channel = findChannel(await listChannels(auth), ref);
      if (sub === 'test') {
        await apiRequest(auth, 'POST', `/api/cli/alert-channels/${channel.id}/test`);
        console.log(`Test alert sent to ${describeChannel(channel)}.`);
        return { ok: true, id: channel.id };
      }
      if (sub === 'remove' || sub === 'rm') {
        await apiRequest(auth, 'DELETE', `/api/cli/alert-channels/${channel.id}`);
        console.log(`Removed ${describeChannel(channel)}. Alerts and reports that sent there no longer do.`);
        return { ok: true, id: channel.id };
      }
      const enabled = sub === 'enable';
      await apiRequest(auth, 'PATCH', `/api/cli/alert-channels/${channel.id}`, { enabled });
      console.log(`${enabled ? 'Enabled' : 'Disabled'} ${describeChannel(channel)}.`);
      return { ok: true, id: channel.id, enabled };
    }
    case undefined:
    case 'list':
      break;
    default:
      throw unknownCommand('channel', sub, ['add', 'test', 'enable', 'disable', 'list']);
  }
  const channels = await listChannels(requireAuth());
  if (!channels.length) {
    console.log('No alert destinations. Connect one with contract-dev channel add telegram or contract-dev channel add slack, or add email in the app under Settings → Message destinations.');
    return [];
  }
  for (const line of table(channels, [
    { header: 'Id', value: (c) => c.id },
    { header: 'Kind', value: (c) => c.kind },
    { header: 'Label', value: (c) => c.label ?? '' },
    { header: 'Target', value: (c) => `${c.target}${c.enabled ? '' : '  (disabled)'}` },
  ]))
    console.log(line);
  return channels;
}

// `--to` entries → channel ids. Each entry matches an id exactly, else a label
// (with or without its leading '#'), else a target, else a kind when the workspace has
// exactly one destination of that kind. Only enabled destinations count — the composer
// offers the same set, and a disabled one would be a pick that never delivers.
export function resolveChannelIds(allChannels: AlertChannel[], refs: string[]): string[] {
  const channels = allChannels.filter((c) => c.enabled);
  const ids = new Set<string>();
  for (const raw of refs) {
    const ref = raw.trim();
    if (!ref) continue;
    const lower = ref.toLowerCase();
    const bare = lower.replace(/^#/, '');
    const matches = (c: AlertChannel) =>
      c.id === ref || (c.label ?? '').toLowerCase().replace(/^#/, '') === bare || c.target.toLowerCase() === lower;
    const hit = channels.find(matches);
    if (hit) {
      ids.add(hit.id);
      continue;
    }
    const disabled = allChannels.find((c) => !c.enabled && matches(c));
    if (disabled) throw new Error(`"${ref}" is a disabled destination. Enable it first: contract-dev channel enable ${disabled.id}`);
    const byKind = channels.filter((c) => c.kind.toLowerCase() === lower || c.kind.toLowerCase().replace(/_bot$/, '') === lower);
    if (byKind.length === 1) {
      ids.add(byKind[0].id);
      continue;
    }
    if (byKind.length > 1) {
      throw new Error(`${byKind.length} ${ref} destinations — name one by label: ${byKind.map((c) => c.label ?? c.id).join(', ')}`);
    }
    throw new Error(`No alert destination matches "${ref}" (run \`contract-dev channel\`).`);
  }
  if (ids.size === 0) throw new Error('Pick at least one destination with --to (see `contract-dev channel`).');
  return Array.from(ids);
}

export const metricName = (m: TrackedMetric | null | undefined) => (m ? m.label ?? m.kind : 'value');

// A monitor by id, or by name when exactly one matches (case-insensitive). A default
// monitor also answers to its slug — control-change, dependency-failure, revert-spike — the
// name of its page in the app.
const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export async function resolveMonitor(auth: ResolvedAuth, ref: string): Promise<Invariant> {
  const { invariants } = await apiRequest<{ invariants: Invariant[] }>(auth, 'GET', '/api/mainnet/invariants');
  const all = invariants ?? [];
  const byId = all.find((m) => m.id === ref);
  if (byId) return byId;
  const lower = ref.trim().toLowerCase();
  const byName = all.filter((m) => m.name.toLowerCase() === lower || slugOf(m.name) === lower);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) throw new Error(`${byName.length} alerts are named "${ref}" — use an id: ${byName.map((m) => m.id).join(', ')}`);
  throw new Error(`No alert matches "${ref}" (run \`contract-dev alert\` to list them).`);
}

export async function monitorsCommand(args: string[] = []): Promise<Invariant[] | void> {
  if (args[0] === 'help' || args[0] === '-h' || args[0] === '--help') {
    showHelp(HELP);
    return;
  }
  const auth = requireAuth();
  const { invariants } = await apiRequest<{ invariants: Invariant[] }>(auth, 'GET', '/api/mainnet/invariants');
  if (!invariants?.length) {
    console.log('No alerts on a condition. Create one with `contract-dev alert create --on metric:"<metric>" --when "value < 25000"`.');
    return [];
  }
  // the destinations by name, so routing can be checked from the list; a count when they cannot be read
  const channels = invariants.some((m) => (m.channelIds ?? []).length > 0) ? await listChannels(auth).catch(() => null) : [];
  for (const m of invariants) {
    const rule = ruleText(m);
    const open = m.openIncident ? `  OPEN ${m.openIncident.level} since ${m.openIncident.openedAt}` : '';
    const snoozed = m.snoozedUntil && new Date(m.snoozedUntil) > new Date() ? `  snoozed until ${m.snoozedUntil}` : '';
    console.log(`${monitorState(m).padEnd(9)} ${m.id}  ${m.name}  —  ${rule}${open}${snoozed}  sends to: ${sendsToText(m, channels)}`);
  }
  return invariants;
}

export async function monitorCommand(args: string[]): Promise<unknown> {
  const [sub, ...rest] = args;
  switch (sub) {
    case 'show':
      return await showMonitor(rest);
    case 'snooze':
      return await patchMonitor(rest, 'snooze');
    case 'unsnooze':
      return await patchMonitor(rest, 'unsnooze');
    case 'sightings':
      return await sightingsSubcommand(rest);
    case 'exclude':
      return await excludeSubcommand(rest, true);
    case 'include':
      return await excludeSubcommand(rest, false);
    case 'list':
      return await monitorsCommand(rest);
    case 'help':
    case '-h':
    case '--help':
    case undefined:
      showHelp(HELP);
      return;
    default:
      throw unknownCommand('monitor', sub, ['show', 'snooze', 'unsnooze', 'sightings', 'exclude', 'include', 'list']);
  }
}

export interface BacktestFiring {
  txHash: string;
  at: string;
  blockNumber: number | null;
  from: string | null;
  args: Record<string, string>;
}

export type Backtest = { window: string; matches: number; recent: BacktestFiring[]; scanned?: number; capped?: boolean } | { window: string; occurrences: number; lastSeenAt: string | null };

/** 90m · 24h · 3d (also 3600s, 1w) → seconds, from a minute to 30 days. */
export function parseDuration(raw: string, label = '--for'): number {
  const m = /^(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|wk|week|weeks)$/i.exec(raw.trim());
  if (!m) throw new Error(`${label} must be a duration like 90m, 24h or 3d (got: ${raw})`);
  const unit = m[2].toLowerCase()[0];
  const sec = Number(m[1]) * (unit === 's' ? 1 : unit === 'm' ? 60 : unit === 'h' ? 3600 : unit === 'd' ? 86_400 : 604_800);
  if (sec < 60 || sec > 2_592_000) throw new Error(`${label} must be between 1 minute and 30 days (got: ${raw})`);
  return sec;
}

const windowDays = (w: string): string => (/^\d+d$/.test(w) ? `${w.slice(0, -1)} days` : w);

/** The backtest, as the composer shows it: how often it would have fired, the newest firings; or how often it has been seen. */
export function backtestLines(b: Backtest | null | undefined): string[] {
  if (!b) return ['  backtest:    unavailable'];
  if ('matches' in b) {
    // a capped read is the newest events only: shorter than the window, so it must not claim the week
    const span = b.capped ? `the newest ${plural(b.scanned ?? 0, 'event')} read (less than ${windowDays(b.window)}: the week holds more)` : windowDays(b.window);
    const lines = [`  backtest:    Would have fired ${plural(b.matches, 'time')} in ${span}`];
    for (const f of (b.recent ?? []).slice(0, 3)) {
      const args = Object.entries(f.args ?? {})
        .map(([k, v]) => `${k}=${v}`)
        .join(' ');
      lines.push(`    ${fmtTime(Date.parse(f.at))}  ${f.from ? shortAddr(f.from) : DASH}  ${args || DASH}  ${f.txHash}`);
    }
    return lines;
  }
  return [`  backtest:    Seen ${plural(b.occurrences, 'time')} in ${windowDays(b.window)}${b.lastSeenAt ? `, last ${fmtTime(Date.parse(b.lastSeenAt))}` : ''}`];
}

/** What the server answers for a group: a sentence for all, the contracts it fitted, and the ones it left out. */
export interface GroupSet {
  monitors?: number;
  sentence?: string | null;
  /** Every contract left out; `skipped` names only those left out for a reason other than lacking the event. */
  skippedCount?: number;
  skipped?: Array<{ contract: string; reason: string }>;
  created?: Array<{ id: string; name: string; contract: string }>;
  failed?: Array<{ contract: string; error: string }>;
  notes?: string[];
}

/** A group's monitors in a few lines: the sentence, how many, and what was left out or failed. */
export function groupSetLines(r: GroupSet, group: string): string[] {
  const made = r.created ? r.created.length : r.monitors ?? 0;
  const lines = [r.sentence ?? DASH, `${r.created ? 'Created' : 'Would create'} ${plural(made, 'alert')} in ${group}, one on each contract that has it.`];
  const skipped = r.skipped ?? [];
  const leftOut = r.skippedCount ?? skipped.length;
  if (leftOut) lines.push(`Left out ${plural(leftOut, 'contract')} that ${leftOut === 1 ? 'does' : 'do'} not have it.`);
  const byReason = new Map<string, string[]>();
  for (const x of skipped) byReason.set(x.reason, [...(byReason.get(x.reason) ?? []), x.contract]);
  for (const [reason, names] of byReason) if (!reason.startsWith('no ') || reason === 'no ABI known') lines.push(`  ${reason}: ${names.join(', ')}`);
  for (const f of r.failed ?? []) lines.push(`  failed ${f.contract} — ${f.error}`);
  return lines;
}

// ── a silence monitor's sightings: the calls or emissions it counts, off the chain's record ──

const SIGHTING_RANGES = ['24h', '7d', '30d'] as const;
type SightingRange = (typeof SIGHTING_RANGES)[number];

export interface Sighting {
  /** unix seconds */
  s: number;
  tx: string;
}

export interface SightingsPayload {
  range: string;
  stepSec: number;
  fromSec: number;
  toSec: number;
  /** How far the chain's record reaches; null = the chain is not collected. */
  frontierSec: number | null;
  total: number;
  /** More sightings than `sightings` carries — the bins say the rest. */
  capped: boolean;
  /** Oldest first. */
  sightings: Sighting[];
  bins: Array<{ t: number; n: number }>;
}

export interface QuietStretch {
  fromSec: number;
  toSec: number;
  /** The last sighting before it; null when the stretch began before the window. */
  before: Sighting | null;
  /** The first sighting after it; null when it ran to the window's end. */
  after: Sighting | null;
}

/** How long a quiet stretch has to be, in words — as the app says it: 30 minutes · 6 hours · 3 days. */
export function windowWords(sec: number): string {
  if (sec < 5400) return `${Math.round(sec / 60)} minutes`;
  if (sec < 172_800) return `${Math.round(sec / 3600)} hours`;
  return `${Math.round(sec / 86_400)} days`;
}

/**
 * The stretches between sightings that outgrew the window, as the page shades them: between
 * two consecutive sightings, from the window's start to the first (a lower bound — it may have
 * begun earlier), and from the last to the window's end. None when the read was capped: then
 * the sightings are a sample and a gap between them means nothing.
 */
export function quietStretches(p: SightingsPayload, windowSec: number): QuietStretch[] {
  if (p.capped || windowSec <= 0) return [];
  const out: QuietStretch[] = [];
  const s = p.sightings;
  if (!s.length) return p.toSec - p.fromSec > windowSec ? [{ fromSec: p.fromSec, toSec: p.toSec, before: null, after: null }] : [];
  if (s[0].s - p.fromSec > windowSec) out.push({ fromSec: p.fromSec, toSec: s[0].s, before: null, after: s[0] });
  for (let i = 1; i < s.length; i++) if (s[i].s - s[i - 1].s > windowSec) out.push({ fromSec: s[i - 1].s, toSec: s[i].s, before: s[i - 1], after: s[i] });
  const last = s[s.length - 1];
  if (p.toSec - last.s > windowSec) out.push({ fromSec: last.s, toSec: p.toSec, before: last, after: null });
  return out;
}

const watchOf = (inv: Invariant): WatchParams | null => {
  const w = inv.params;
  if (inv.kind !== 'silence' || !w || typeof w.chainId !== 'number' || typeof w.address !== 'string') return null;
  return { kind: 'silence', chainId: w.chainId, address: w.address, topic0: w.topic0 ?? null, selector: w.selector ?? null, windowSec: Number(w.windowSec ?? 0), subject: w.subject ?? null };
};

async function loadSightings(auth: ResolvedAuth, id: string, range: SightingRange): Promise<SightingsPayload> {
  return apiRequest<SightingsPayload>(auth, 'GET', `/api/mainnet/invariants/${id}/sightings?range=${range}`, undefined, { timeoutMs: 60_000 });
}

/** The lines `monitor show` adds for a silence monitor: the count, how long quiet, the longest gap, the strip, the quiet stretches. */
export function sightingLines(inv: Invariant, watch: WatchParams, p: SightingsPayload | null, now = Date.now()): string[] {
  const word = watch.topic0 ? 'emission' : 'call';
  const lines: string[] = [`  window:  alerts after ${windowWords(watch.windowSec)} without a${watch.topic0 ? 'n' : ''} ${word}`];
  if (!p) {
    lines.push('  sightings: unavailable right now. Retry in a moment.');
    return lines;
  }
  if (p.frontierSec == null) {
    lines.push('  sightings: chain not collected');
    return lines;
  }
  const endSec = p.toSec;
  const lastSeenSec = p.sightings.length ? p.sightings[p.sightings.length - 1].s : inv.lastEvalInputs?.lastSeen ?? null;
  const quietSec = lastSeenSec != null ? Math.max(0, endSec - lastSeenSec) : null;
  const parts = [`${plural(p.total, word)} in the last ${p.range}`];
  // the count already says "none in the window"; a last sighting from before it is worth a word
  if (lastSeenSec != null) parts.push(`last seen ${fmtSpan((now - lastSeenSec * 1000) / 1000)} ago (${fmtTime(lastSeenSec * 1000)})${p.sightings.length ? '' : ', from the alert\'s own record'}`);
  if (quietSec != null) parts.push(`quiet ${fmtSpan(quietSec)}${watch.windowSec > 0 && quietSec > watch.windowSec ? ' (over the window)' : ''}`);
  if (!p.capped && p.sightings.length) {
    let longest = endSec - p.sightings[p.sightings.length - 1].s;
    for (let i = 1; i < p.sightings.length; i++) longest = Math.max(longest, p.sightings[i].s - p.sightings[i - 1].s);
    parts.push(`longest gap ${fmtSpan(longest)}`);
  }
  lines.push(`  sightings: ${parts.join(' · ')}`);
  if (p.bins.length) {
    // the strip: one bin per step across the whole window, empty bins included
    const n = Math.max(1, Math.round((p.toSec - p.fromSec) / p.stepSec));
    const counts = new Array<number>(n).fill(0);
    for (const b of p.bins) {
      const i = Math.floor((b.t - p.fromSec) / p.stepSec);
      if (i >= 0 && i < n) counts[i] += b.n;
    }
    lines.push(`    ${sparkline(counts, { width: 64 })}  ${fmtSpan(p.stepSec)} bins${p.capped ? ` · ${fmtInt(p.total)} sightings, more than the read carries` : ''}`);
  }
  const stretches = quietStretches(p, watch.windowSec);
  if (p.capped) lines.push('    quiet stretches: not read — the sightings are a sample at this volume');
  else if (!stretches.length) lines.push(`    quiet stretches over ${windowWords(watch.windowSec)}: none in the last ${p.range}`);
  else {
    lines.push(`    quiet stretches over ${windowWords(watch.windowSec)}: ${fmtInt(stretches.length)}`);
    for (const q of stretches) {
      const span = `${q.before ? '' : 'at least '}${fmtSpan(q.toSec - q.fromSec)}`;
      const ends = [q.before ? `after ${shortAddr(q.before.tx)}` : 'began before the window', q.after ? `ended by ${shortAddr(q.after.tx)}` : 'still quiet at the end of the record'];
      lines.push(`      ${fmtTime(q.fromSec * 1000)} → ${fmtTime(q.toSec * 1000)} · ${span} · ${ends.join(' · ')}`);
    }
  }
  if (p.frontierSec != null && p.frontierSec < Math.floor(now / 1000) - 600) lines.push(`    the record reaches ${fmtTime(p.frontierSec * 1000)}; later is not collected yet, not quiet`);
  return lines;
}

async function sightingsSubcommand(args: string[]): Promise<SightingsPayload> {
  const flags = parseFlags(args);
  const ref = requirePositional(flags._ as string[], 0, 'alert (name or id)');
  const range = parseRange(flags, SIGHTING_RANGES, '24h');
  const limit = limitFlag(flags, 50, 2000);
  const auth = requireAuth();
  const inv = await resolveMonitor(auth, ref);
  const watch = watchOf(inv);
  if (!watch) throw new Error(`"${inv.name}" is not a silence monitor — sightings are what a silence monitor counts.`);
  const p = await loadSightings(auth, inv.id, range);
  const word = watch.topic0 ? 'emission' : 'call';
  console.log(`${inv.name} · sightings · last ${p.range}`);
  if (p.frontierSec == null) {
    console.log('Chain not collected');
    return p;
  }
  console.log(`${plural(p.total, word)} between ${fmtTime(p.fromSec * 1000)} and ${fmtTime(p.toSec * 1000)}${p.capped ? ` · the newest ${fmtInt(p.sightings.length)} listed` : ''}`);
  if (!p.sightings.length) {
    console.log(`No ${word}s in the window.`);
    return p;
  }
  console.log('');
  for (const line of table(
    p.sightings.slice().reverse().slice(0, limit),
    [
      { header: 'Time', value: (r) => fmtTime(r.s * 1000) },
      { header: 'Age', value: (r) => fmtAge(r.s * 1000), align: 'right' },
      { header: 'Tx', value: (r) => r.tx },
    ],
    '  ',
  )) {
    console.log(line);
  }
  if (p.sightings.length > limit) console.log(`  … ${fmtInt(p.sightings.length - limit)} more (--limit, or --json for all)`);
  return p;
}

async function showMonitor(args: string[]): Promise<Invariant> {
  const flags = parseFlags(args);
  const ref = requirePositional(flags._ as string[], 0, 'alert (name or id)');
  const range = parseRange(flags, SIGHTING_RANGES, '24h');
  const auth = requireAuth();
  const found = await resolveMonitor(auth, ref);
  const [{ invariant }, channels] = await Promise.all([
    apiRequest<{ invariant: Invariant }>(auth, 'GET', `/api/mainnet/invariants/${found.id}`),
    listChannels(auth).catch(() => [] as AlertChannel[]),
  ]);
  const watch = watchOf(invariant);
  const sightings = watch ? await loadSightings(auth, invariant.id, range).catch(() => null) : null;

  console.log(`${invariant.name}  (${invariant.id})`);
  console.log(`  type:   ${ALERT_TYPE_WORD[monitorTrigger(invariant)]}`);
  console.log(`  trigger: ${monitorTriggerWord(invariant)}`);
  // what it measures, before the condition, the app rail's Tracks line (2026-11-09)
  if (invariant.tracks) console.log(`  tracks: ${invariant.tracks}`);
  console.log(`  status: ${invariant.status}${invariant.statusSince ? ` since ${invariant.statusSince}` : ''}${invariant.enabled ? '' : '  (paused)'}`);
  // the rule the way it alerts; the stored text (the healthy side it checks) only when the server words none
  const words = invariant.alertsWhen;
  if (words && (words.critical || words.warning)) {
    if (words.critical) console.log(`  alerts when: ${words.critical}`);
    if (words.warning) console.log(`  warns when:  ${words.warning}`);
  } else {
    console.log(`  alert:  ${invariant.exprText}`);
    if (invariant.warnExprText) console.log(`  warn:   ${invariant.warnExprText}`);
  }
  if (invariant.maxInputAgeSec != null) console.log(`  stale after: ${invariant.maxInputAgeSec}s without a fresh reading`);
  if (invariant.snoozedUntil && new Date(invariant.snoozedUntil) > new Date()) console.log(`  snoozed until: ${invariant.snoozedUntil}`);
  if (watch) {
    console.log(`  watches: ${watch.subject ?? (watch.topic0 ? 'an event' : 'any call')} on ${watch.address} (chain ${watch.chainId})`);
    for (const line of sightingLines(invariant, watch, sightings)) console.log(line);
  }
  if (invariant.inputs.length) console.log('  inputs:');
  for (const input of invariant.inputs) {
    const m = input.trackedOnchainValue;
    const value = m ? formatValue(m.liveValue != null ? m.liveValue : m.lastValue) : '—';
    console.log(`    ${input.alias.padEnd(24)} = ${value.padStart(16)}   ${metricName(m)} (chain ${m?.chainId ?? '?'}, ${m ? shortHex(m.address) : '?'}, ${input.trackedOnchainValueId})`);
  }
  console.log(`  sends to: ${sendsToText(invariant, channels)}`);
  if (isBuiltinMonitor(invariant)) {
    const subjects = invariant.subjects;
    const excluded = invariant.params?.excluded ?? [];
    if (subjects == null) console.log('  covers: unknown — the contracts could not be read right now');
    else {
      console.log(`  covers: ${subjects.length} contract${subjects.length === 1 ? '' : 's'}`);
      for (const s of subjects) {
        console.log(`    ${s.state.padEnd(9)} chain ${String(s.chainId).padEnd(9)} ${s.address}${s.sentence ? `  ${s.sentence}` : ''}`);
      }
    }
    if (excluded.length) console.log(`  excluded: ${excluded.join(', ')}`);
  }
  // the app's History: each time it alerted, newest first, when its message went out and its status: something
  // happening is Sent; a condition met is Alerting until it clears, then Cleared (no acknowledging since 2026-12-03)
  const incidents = invariant.incidents ?? [];
  const event = monitorTrigger(invariant) === 'event';
  // the route sends its newest 50 (api/mainnet/invariants/[id]): a full read may be short of the whole count
  console.log(`  alerted: ${incidents.length >= 50 ? 'at least ' : ''}${plural(incidents.length, 'time')}${incidents.length > 10 ? ' (the newest 10)' : incidents.length ? ' (newest first)' : ''}`);
  for (const inc of incidents.slice(0, 10)) {
    const state = event || inc.kind === 'fired' ? 'Sent' : inc.resolvedAt ? `Cleared ${inc.resolvedAt}` : 'Alerting';
    console.log(`    ${inc.id}  ${inc.notifiedAt ?? inc.openedAt}  ${state}`);
  }
  return invariant;
}

// renamed, paused, resumed and deleted through update_alert and delete_alert (./alerts): only the snooze is here
async function patchMonitor(args: string[], action: 'snooze' | 'unsnooze'): Promise<Invariant> {
  const flags = parseFlags(args);
  const positional = flags._ as string[];
  const ref = requirePositional(positional, 0, 'alert (name or id)');
  const auth = requireAuth();
  const existing = await resolveMonitor(auth, ref);

  let body: Record<string, unknown>;
  if (action === 'snooze') {
    const until = parseUntil(requirePositional(positional, 1, 'duration (30m, 2h, 1d) or ISO date'));
    if (until <= new Date()) throw new Error('The snooze must end in the future');
    body = { snoozedUntil: until.toISOString() };
  } else body = { snoozedUntil: null };

  const { invariant } = await apiRequest<{ invariant: Invariant }>(auth, 'PATCH', `/api/mainnet/invariants/${existing.id}`, body);
  if (action === 'snooze') console.log(`Snoozed "${invariant.name}" until ${invariant.snoozedUntil} — still evaluates, pages nobody.`);
  else console.log(`Unsnoozed "${invariant.name}".`);
  return invariant;
}

// `monitor exclude|include <default> <address> [--chain <id>]`: edit a default monitor's
// excluded list — the one setting a default has besides on/off and destinations. Sent whole,
// as the API takes it (params.excluded replaces).
async function excludeSubcommand(args: string[], exclude: boolean): Promise<Invariant> {
  const flags = parseFlags(args);
  const positional = flags._ as string[];
  const ref = requirePositional(positional, 0, 'default alert (control-change, dependency-failure or revert-spike)');
  const address = requirePositional(positional, 1, 'contract address');
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error(`contract address must be a 0x address (got: ${address})`);
  const auth = requireAuth();
  // the contract's own chain when the workspace watches it on one, else --chain: never assumed
  const chainId = await chainOf(auth, address, chainFlag(flags));
  const existing = await resolveMonitor(auth, ref);
  if (!isBuiltinMonitor(existing)) {
    throw new Error(`"${existing.name}" is a custom monitor — only default monitors cover contracts. Delete or edit its rule instead.`);
  }
  const key = `${chainId}:${address.toLowerCase()}`;
  const current = new Set((existing.params?.excluded ?? []).map((k) => k.toLowerCase()));
  if (exclude === current.has(key)) {
    console.log(`${shortHex(address)} on chain ${chainId} is already ${exclude ? 'excluded from' : 'covered by'} ${existing.name}.`);
    return existing;
  }
  if (exclude) current.add(key);
  else current.delete(key);
  const { invariant } = await apiRequest<{ invariant: Invariant }>(auth, 'PATCH', `/api/mainnet/invariants/${existing.id}`, {
    params: { excluded: Array.from(current) },
  });
  console.log(exclude ? `Excluded ${shortHex(address)} on chain ${chainId} from ${invariant.name}.` : `${invariant.name} covers ${shortHex(address)} on chain ${chainId} again.`);
  return invariant;
}
