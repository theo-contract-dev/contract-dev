// `contract-dev alert` — the alerts: a message when something happens (an activity alert, stored as a
// Report that sends each time), or when a condition is met (a condition alert: an Invariant, or a rule
// on a table's rows), and what they opened (`alert fired`, ./incidents). A command of its own since
// 6.0.0 (2026-11-30), as the app's Alerts page is a page of its own: until then the alerts set up were
// half of `notify`, with the reports, and `alerts` alone listed what fired. Since 2026-12-01 every change
// goes through the assistant's own three tools (create_alert, update_alert, delete_alert), whatever the
// alert is on; the list and the name resolved on it are shared with `reports` in ./_sends.
import { goneVerb, refuseGoneFlags } from './gone';
import { NO_OUTSIDE_READS, USERS_OUTSIDE_READS } from './_switches';
import { ApiRequestError, apiRequest, requireAuth } from '../credentials';
import { defineInline, inlineDefinition } from './_define';
import { runTool } from '../tools';
import { flag, flagAll, parseFlags, type ParsedFlags } from './_args';
import { chainFlag } from '../data';
import { parseRead } from './eventMetric';
import { listFired, showIncident } from './incidents';
import { backtestLines, groupSetLines, parseDuration, type Backtest, type GroupSet } from './monitor';
import { NO_CALLS, settingsLines, type ReportView } from './report';
import { listItems, loadAll, matchItem, resolveItem, showItem, type Loaded, type SendItem } from './_sends';
import { plural } from '../view';
import { showHelp, unknownCommand } from './_help';

/** Gone 2026-12-03: an alert sends once when it starts and once when it clears, so there is nothing to remind of or acknowledge. */
export const NO_REMIND = 'Alerts no longer remind: each sends once when it starts and once when it clears. Drop --remind.';
export const NO_ACK = 'Alerts are not acknowledged any more: each sends once when it starts and once when it clears, with nothing in between to stop.';

const HELP = `contract-dev alert — a message when something happens, or when a condition is met

Usage:
  contract-dev alert [list] [--type activity|condition] [--status <status>]
                                                          Every alert set up: type, name, when it sends, status
  contract-dev alert fired [--last <n>d | --since <date> [--until <date>]] [--open] [--limit <n>]
                                                          What fired, newest first (the last 7 days unless said), under how
                                                          many fired, how many are alerting now and how many times each alert alerted

An alert sends on one of two triggers.
  When something happens (an activity alert; once per block: a block's matches in one message):
  contract-dev alert create ["<name>"] --on <contract> --each <Event> --message "<text>" [--when "<condition>"]
                             [--value "<expr>"] [--read "name=call()"]… [--where "<rule>"] [--to <dest>…]
                                                          --value is what each emission is worth (usd(amount, token));
                                                          a view of the emitting contract it needs is a --read, named
                                                          (--read "t0=token0()" --value "usd(abs(amount0), t0)");
                                                          --on group:<group> for every contract in a group, --on workspace
                                                          for every watched contract
  contract-dev alert create ["<name>"] --on metric:"<metric>" --message "<text>" [--when "<condition>"]
                                                          Each record of an activity metric (--when "value >= 10000"), or
                                                          each move of a state metric (--when "{value} > {prev} * 1.1")
  contract-dev alert create ["<name>"] --on table:"<table>" --message "<text>" [--happens opened|finished|both]
                                                          Each row of a table opened or finished (opened unless said)
  contract-dev alert create ["<name>"] --on group:<group> --message "<text>" [--happens joined|left|both]
                                                          Each contract joining or leaving a group (joined unless said)
  When a condition is met (a condition alert; sent when it starts, and the all-clear when it clears):
  contract-dev alert create ["<name>"] --on metric:"<metric>" --when "<formula>" [--to <dest>…]
                             [--max-age <sec>] [--per total|each] [--level critical|warning]
                                                          Any metric, state or activity, by name or id; or defined here for
                                                          this alert: --on "metric:Supply=on steth; call totalSupply()"
                                                          (the clauses of metric create, off the Metrics page)
  contract-dev alert create ["<name>"] --on <contract> --silence --each <Event> [--for 24h]
                                                          It goes quiet: no such event for the window
  contract-dev alert create ["<name>"] --on <contract> --failures [--rows "<where>"] [--by <column>] [--when "<rule>"] [--for 1h]
                                                          Its calls fail: a rule over failed, total and share in the window
  contract-dev alert create ["<name>"] --on <contract> --overdue --each <Open> --answer <Close>… [--match <field>]… --for 3d
                                                          Something opened is not answered in time; --match pairs each open
                                                          with its own answer (requestId, or requestId=_requestId); without
                                                          it any answer closes the oldest open
  contract-dev alert create "<name>" --on table:"<table>" --column "<label>" --when "value < 1.1" [--to <dest>…]
                                                          A row threshold: the rule on every open row of a state table, on a
                                                          read column; each row alerts and clears on its own, and sends where
                                                          the rule does (alert update <name> --to … changes it for every row)
  contract-dev alert create "<name>" --on group:<group> --column <key> --when "value < 1000000"
                                                          The rule on a column of the group's table, on every contract of the
                                                          group and each that joins; sends where the workspace's alerts go
  contract-dev alert create "<name>" --on users:<Group> --when "<rule>" [--top <N>] [--again-after 7d] [--to <dest>…]
                                                          A rule over a group's users: judged every 10 minutes on each of
                                                          the group's accounts (all of them unless --top says), from your own
                                                          record; each account alerts and clears on its own. The rule names
                                                          the group's columns ({LP now}), {State} (Quiet, Left, …) and
                                                          figures over a period: count(Swap, 7d) · sum(Volume, 7d) ·
                                                          sum(Volume, 7d, 7d) (the 7 days before) · usual(Volume, 7d) (the
                                                          account's own average) · hoursSince(Swap) · daysSince(Swap) ·
                                                          usualGap() · ago({LP now}, 7d) · peak({LP now}, 30d)
                                                          --again-after: none for the same account again for that long

  contract-dev alert show <name>                          Its settings and the messages it sent; with an id from
                                                          \`alert fired\`, that one in full: evidence and the messages sent
  contract-dev alert update <name> [--when …] [--to <dest>… | --to none] [flags for its kind of alert]
                                                          Change it in place: the same alert and page. --when is the rule
                                                          (which happenings send, for an activity alert). What else it takes:
                                                          an activity alert --message, --happens
                                                          on a contract's value --max-age <sec> | --no-max-age
                                                          on users --top <N> | --top all, --again-after 7d | none
                                                          on a table's rows or a group's column --column
                                                          a silence alert --each, --for
                                                          an overdue alert --each, --answer, --match | --match none, --for
                                                          a failures alert --rows | --rows none, --by | --by none, --for
                                                          What still holds under the new rule says nothing again. What it
                                                          is on (--on) is set when it is made.
  contract-dev alert rename <name> "<new name>"
  contract-dev alert pause <name> / resume <name>
  contract-dev alert delete <name>…

<name> is the alert's name or id (show also takes an id from \`alert fired\`). Status: Active
(running) or Paused; an active alert on a condition may also be Alerting (it is met) or No data (no fresh reading
to judge, so it cannot alert). Where one sends is in \`alert show <name>\`. Nothing sends for what happened before
it was made. An alert on a condition sends once when it starts and once when it clears, never in between.

alert fired: --last counts whole days (--last 1d and up); --since <date> [--until <date>] is days in the past, UTC
dates or times, a date alone as --until running through that whole day. A window past the plan's history is clamped
by the server.

Destinations (--to): channel ids, labels ("#alerts") or kinds (telegram) from \`contract-dev channel\`. Optional:
without one it still runs, and every alert shows on its page in the app.

An alert on a condition has one line: --warn is not taken. A table of figures on a schedule is a report:
contract-dev report help.

Examples:
  contract-dev alert create "Large swaps" --on group:"Uniswap pools" --each Swap \\
    --read "t0=token0()" --read "t1=token1()" --value "max(usd(abs(amount0), t0), usd(abs(amount1), t1))" \\
    --when "value >= 100000" --message "{name(sender())} swapped {value} on {name(emitter())}" --to "#trades"
  contract-dev alert create "New markets" --on group:"Wildcat markets" --message "{name(contract)} joined"
  contract-dev alert create "Loans repaid" --on table:"Loans" --happens finished --message "Loan {id} repaid"
  contract-dev alert create "Treasury low" --on metric:"Treasury ETH" --when "value < 25000" --to telegram
  contract-dev alert create "stETH quiet" --on steth --silence --each Transfer --for 24h
  contract-dev alert create "Withdrawal unclaimed" --on "Withdrawal Queue" --overdue --each WithdrawalRequested \\
    --answer WithdrawalClaimed --match requestId --for 7d
  contract-dev alert create "Loan at risk" --on table:"Loans" --column "Health factor" --when "value < 1.1"
  contract-dev alert create "LPs withdrawing" --on users:LPs --when "{LP now} <= 0.5 * peak({LP now}, 30d)" \\
    --again-after 7d --to "#growth"
  contract-dev alert create "Traders slowing" --on users:Traders --when "sum(Volume, 7d) < 0.5 * usual(Volume, 7d)" \\
    --again-after 7d
  contract-dev alert create "Traders stopped" --on users:Traders --top 100 --when "hoursSince(Swap) > 48"
  contract-dev alert pause "Large swaps"
  contract-dev alert fired --last 30d
  contract-dev alert fired --since 2026-11-01 --until 2026-11-15 --open
`;

// ── create: the flags as create_alert takes them, one word each (6.0.0, 2026-12-01) ──
//
// Every alert is made by one tool, create_alert, whatever it is on: the flag is the input of the same name. The kind
// (an event, a metric, a table's rows, a group's column, users, a contract going quiet) is read by the server from
// what is given, as it is for the assistant, so the two cannot drift apart.

/** The metrics an alert create defined on the way (inline --on), deleted again if the alert is not made. */
export const MADE_FOR_ALERT: string[] = [];

/**
 * A metric defined for this alert, off the Metrics page (2026-11-07): --on "metric:Supply=on steth; call totalSupply()"
 * is made first, with the clauses of metric create, and the alert is put on it by id.
 */
export async function inlineMetrics(args: string[]): Promise<string[]> {
  const out = [...args];
  for (let i = 0; i < out.length - 1; i++) {
    if (out[i] !== '--on' || !/^metric:/i.test(out[i + 1])) continue;
    const inline = inlineDefinition(out[i + 1].replace(/^metric:/i, '').trim());
    if (!inline) continue;
    const { id } = await defineInline(inline.name, inline.clauses);
    MADE_FOR_ALERT.push(id);
    out[i + 1] = `metric:${id}`;
    i++;
  }
  return out;
}

/** What `alert create` takes: each flag is the create_alert input beside it. */
const CREATE_FLAGS: Record<string, string> = {
  name: 'name', on: 'on', chain: 'chainId', each: 'each', message: 'message', happens: 'happens', value: 'value', read: 'reads', where: 'where', when: 'when',
  column: 'column', silence: 'mode', failures: 'mode', overdue: 'mode', answer: 'answer', match: 'match', rows: 'rows', by: 'by', for: 'windowSec',
  per: 'per', level: 'level', 'max-age': 'maxAgeSec', top: 'top', 'again-after': 'againAfter', 'money-moved': 'moneyMoved', to: 'to',
};

const NO_DIGEST = 'An alert on something happening sends once per block, every match in the block in one message: it takes no --digest. Figures every so often are a report: `contract-dev report create --every 1h`.';

/** The flags an alert took before 6.0.0, refused with the --on that replaced them, built from what was typed. */
function refuseOldFlags(flags: ParsedFlags): void {
  const v = (k: string): string => {
    const raw = flag(flags, k);
    return raw === undefined || raw === 'true' ? '<…>' : raw;
  };
  const split = (raw: string): [string, string | null] => {
    const m = /^(.*?)(?::(opened|finished|joined|left|both))?$/i.exec(raw)!;
    return [m[1].trim(), m[2] ? m[2].toLowerCase() : null];
  };
  const gone = (old: string, now: string) => new Error(`--${old} is gone (6.0.0): what an alert is on is --on. Say ${now} (contract-dev alert help).`);
  if (flag(flags, 'on-value') !== undefined) throw gone('on-value', `--on metric:"${v('on-value')}" --message "…"`);
  if (flag(flags, 'metric') !== undefined) throw gone('metric', `--on metric:"${v('metric')}" --message "…"`);
  if (flag(flags, 'on-row') !== undefined) {
    const [table, on] = split(v('on-row'));
    throw gone('on-row', `--on table:"${table}"${on ? ` --happens ${on}` : ''} --message "…"`);
  }
  if (flag(flags, 'on-member') !== undefined) {
    const [group, on] = split(v('on-member'));
    throw gone('on-member', `--on group:"${group}"${on ? ` --happens ${on}` : ''} --message "…"`);
  }
  if (flag(flags, 'on-event') !== undefined) throw gone('on-event', `--each ${v('on-event')}`);
  if (flag(flags, 'scope') !== undefined) throw gone('scope', `--on ${v('scope')}`);
  if (flag(flags, 'method') !== undefined || flag(flags, 'on-call') !== undefined) throw new Error(NO_CALLS);
  if (flag(flags, 'call') !== undefined) throw new Error('--call is a read, the way a metric takes one (metric create help); an alert on an event names a view it needs with --read "name=call()".');
  if (flag(flags, 'digest') !== undefined) throw new Error(NO_DIGEST);
  if (flag(flags, 'warn') !== undefined) throw new Error('An alert on a condition has one line: --when. Make a second alert for a second line.');
}

/** A flag's values, repeated or comma-separated. */
const listOf = (flags: ParsedFlags, k: string): string[] =>
  flagAll(flags, k).flatMap((x) => {
    if (x === 'true') throw new Error(`--${k} needs a value.`);
    return x.split(',');
  }).map((x) => x.trim()).filter(Boolean);

/** A flag's one value; a bare flag is refused with what it takes. */
const valueOf = (flags: ParsedFlags, k: string, takes: string): string | undefined => {
  const raw = flag(flags, k);
  if (raw === undefined) return undefined;
  if (raw === 'true' || !raw.trim()) throw new Error(`--${k} needs ${takes}.`);
  return raw.trim();
};

/**
 * `alert create` as create_alert inputs: one, or one per event when a condition on a contract names several (--silence
 * --each Upgraded --each Paused). Pure: what it reads off the flags and refuses before anything is sent.
 */
export function alertInputs(args: string[]): Record<string, unknown>[] {
  const flags = parseFlags(args);
  refuseOldFlags(flags);
  if (flag(flags, 'remind') !== undefined || flag(flags, 'no-remind') !== undefined) throw new Error(NO_REMIND);
  const unknown = Object.keys(flags).filter((k) => k !== '_' && !(k in CREATE_FLAGS));
  if (unknown.length) throw new Error(`--${unknown[0]} is not taken by alert create (try: alert help).`);
  const positional = flags._ as string[];
  if (positional.length > 1) throw new Error(`Unexpected "${positional[1]}": an alert takes its name, then flags (try: alert help).`);
  const input: Record<string, unknown> = {};
  const name = positional[0] ?? valueOf(flags, 'name', 'a name');
  if (name) input.name = name.trim();
  const on = valueOf(flags, 'on', 'what the alert is on: a contract, group:<group>, metric:"<metric>", table:"<table>" or users:<Group>');
  if (!on) throw new Error('Missing --on (what the alert is on): --on <contract>, --on group:<group>, --on metric:"<metric>", --on table:"<table>" or --on users:<Group> (try: alert help).');
  input.on = on;
  const chainId = chainFlag(flags);
  if (chainId !== undefined) input.chainId = chainId;
  for (const k of ['message', 'value', 'where', 'column', 'rows', 'by'] as const) {
    const x = valueOf(flags, k, `a value`);
    if (x !== undefined) input[k] = x;
  }
  // a bare --when is every one: the condition every record meets
  const when = flag(flags, 'when');
  if (when !== undefined) input.when = when === 'true' ? 'true' : when;
  const happens = valueOf(flags, 'happens', 'opened, finished, joined, left or both');
  if (happens !== undefined) {
    if (!['opened', 'finished', 'joined', 'left', 'both'].includes(happens.toLowerCase())) throw new Error(`--happens is opened, finished, joined, left or both (got "${happens}").`);
    input.happens = happens.toLowerCase();
  }
  const reads = flagAll(flags, 'read').map((r) => parseRead(r, new Set()));
  if (reads.length) input.reads = reads;
  const modes = (['silence', 'failures', 'overdue'] as const).filter((m) => flag(flags, m) !== undefined);
  if (modes.length > 1) throw new Error('Pick one of --silence, --failures or --overdue.');
  for (const m of modes) if (flag(flags, m) !== 'true') throw new Error(`--${m} takes no value; ${m === 'overdue' ? 'the open is --each <Event> and the answer --answer <Event>' : 'the event is --each <Event>'}.`);
  if (modes.length) input.mode = modes[0];
  const answer = listOf(flags, 'answer');
  if (answer.length) input.answer = answer;
  const match = listOf(flags, 'match');
  if (match.length) input.match = match;
  const forRaw = valueOf(flags, 'for', 'a stretch: 90m, 24h, 3d');
  if (forRaw !== undefined) input.windowSec = parseDuration(forRaw);
  const per = valueOf(flags, 'per', 'total or each');
  if (per !== undefined) {
    if (per !== 'total' && per !== 'each') throw new Error('--per takes total (the metric as a whole) or each (every contract on its own).');
    input.per = per;
  }
  const level = valueOf(flags, 'level', 'critical or warning');
  if (level !== undefined) {
    if (level !== 'critical' && level !== 'warning') throw new Error('--level takes critical or warning.');
    input.level = level;
  }
  const maxAge = valueOf(flags, 'max-age', 'seconds');
  if (maxAge !== undefined) {
    if (!/^\d+$/.test(maxAge) || Number(maxAge) < 30) throw new Error('--max-age is in seconds and must be at least 30');
    input.maxAgeSec = Number(maxAge);
  }
  const top = valueOf(flags, 'top', 'a whole number: --top 50');
  if (top !== undefined) {
    if (!/^[1-9][\d,]*$/.test(top)) throw new Error('--top takes a whole number: --top 50.');
    input.top = Number(top.replace(/,/g, ''));
  }
  const again = valueOf(flags, 'again-after', 'a stretch from 1h to 90d: --again-after 7d');
  if (again !== undefined) {
    if (!/^\d+(\.\d+)?\s*[hdw]$/i.test(again)) throw new Error('--again-after takes a stretch from 1h to 90d: --again-after 7d.');
    input.againAfter = again.replace(/\s+/g, '');
  }
  // where a holder's money is now: one of the outside reads (./_switches USERS_OUTSIDE_READS)
  if (flag(flags, 'money-moved') !== undefined) {
    if (!USERS_OUTSIDE_READS) throw new Error(`--money-moved is not taken: ${NO_OUTSIDE_READS.charAt(0).toLowerCase()}${NO_OUTSIDE_READS.slice(1)}`);
    input.moneyMoved = true;
  }
  const to = listOf(flags, 'to');
  if (to.length) input.to = to;
  // a contract or a group going quiet, or left unanswered, on several events: one alert each, side by side
  const events = flagAll(flags, 'each').filter((e) => e !== 'true');
  if (flag(flags, 'each') === 'true') throw new Error('--each needs the event: --each Swap.');
  // the person typed it: past 25 contracts the server asks whether they mean it, and they do
  if (input.mode && /^group:/i.test(on)) input.confirmMany = true;
  if (events.length > 1) {
    if (!input.mode) throw new Error('An alert on something happening follows one event: make one alert for each.');
    return events.map((each) => ({ ...input, each, ...(input.name ? { name: `${input.name} · ${each}` } : {}) }));
  }
  if (events.length === 1) input.each = events[0];
  // a message each time something happens is named for it when no name is given
  if (input.message && !input.name) input.name = `Each time: ${input.each ?? on.replace(/^[a-z]+:\s*/i, '').replace(/^"(.*)"$/, '$1')}`;
  return [input];
}

/** What create_alert answers: the type and kind it made, the alert, and what the kind's own tool said about it. */
interface Made {
  type: 'activity' | 'condition';
  kind: string;
  alert?: { id?: string; name?: string; words?: string; rows?: number; contracts?: number } & Record<string, unknown>;
  table?: { id: string; name: string };
  group?: string;
  contracts?: number;
  sentence?: string;
  backtest?: Backtest | null;
  notes?: string[];
  // a condition on each contract of a group
  created?: GroupSet['created'];
  // an alert over users
  watches?: string;
  users?: string;
  accounts?: number | null;
  judged?: number | null;
  holdsNowFor?: number | null;
  largest?: { user: string; rank: number; words: string }[];
  notJudged?: number;
  notEnoughHistoryFor?: number;
  /** The rule holds for many accounts now: each one newly meeting it sends a message. */
  warning?: string;
  notJudgedYet?: string;
  historyFrom?: string;
  url?: string;
}

const NOWHERE = 'No destination yet: its alerts show in the app until one is set (alert update <name> --to <dest>).';

/** What was made, in the words of its kind. */
function sayMade(r: Made, input: Record<string, unknown>): void {
  const to = (input.to as string[] | undefined) ?? [];
  const named = `"${r.alert?.name ?? input.name}"${r.alert?.id ? ` (${r.alert.id})` : ''}`;
  if (r.type === 'activity') {
    console.log(`Created alert ${named}.`);
    if (r.alert?.each) for (const line of settingsLines(r.alert as unknown as ReportView, {})) console.log(line);
    console.log('It sends on every new match from now; the history never sends.');
    if (!to.length) console.log("No destination yet: each message shows on the alert's page in the app until one is linked.");
    return;
  }
  switch (r.kind) {
    case 'metric':
      console.log(`Created alert ${named}: alerts when ${input.when}.`);
      console.log('First verdict on the next reading.');
      break;
    case 'table rows':
      console.log(`Created row threshold ${named} on ${r.table?.name ?? input.on}: ${r.alert?.words ?? input.when}.`);
      console.log(`${plural(r.alert?.rows ?? 0, 'open row')} carry it now; each row opened from now gets it, each row finished loses it.`);
      console.log(to.length ? `Every row's alert sends to ${to.join(', ')}.` : NOWHERE);
      break;
    case 'group column':
      console.log(`Created alert ${named} on ${r.group ?? String(input.on).replace(/^group:\s*/i, '')}.`);
      if (r.alert?.words) console.log(r.alert.words);
      console.log(`Covers ${plural(r.alert?.contracts ?? r.contracts ?? 0, 'contract')}, and each that joins the group.`);
      break;
    case 'users': {
      // the whole group unless --top was given: said with its size, so who it is over is never a guess
      console.log(`Created alert ${named} on ${r.users ?? String(input.on).replace(/^users?:\s*/i, '')}${input.top == null && r.accounts != null ? ` (${r.accounts.toLocaleString('en-US')} accounts)` : ''}.`);
      if (r.watches) console.log(r.watches);
      const judged = r.judged ?? null;
      if (r.notJudgedYet) console.log(`Not judged yet: ${r.notJudgedYet}.`);
      else console.log(`It holds for ${plural(r.holdsNowFor ?? 0, 'account')} now${judged != null && r.accounts != null ? `, of ${r.accounts} (${judged} could be judged)` : ''}; those are not sent, only what changes from here on.`);
      for (const x of (r.largest ?? []).slice(0, 5)) console.log(`  #${x.rank} ${x.user}  ${x.words}`);
      // a rule that holds for a crowd: every one that newly meets it sends a message
      if (r.warning) console.log(r.warning);
      if (r.notEnoughHistoryFor) console.log(`Not enough history for ${plural(r.notEnoughHistoryFor, 'account')}: a figure the rule reads needs more of the past than is kept. They are judged once it is there.`);
      else if (r.notJudged) console.log(`${plural(r.notJudged, 'account')} could not be judged yet.`);
      if (r.historyFrom) console.log(`History: ${r.historyFrom}.`);
      console.log(to.length ? `Sends to ${to.join(', ')}.` : NOWHERE);
      if (r.url) console.log(r.url);
      break;
    }
    default:
      // a contract going quiet, failing or leaving something unanswered: one alert, or one on each contract of a group
      if (/^group:/i.test(String(input.on))) {
        for (const line of groupSetLines(r as GroupSet, String(input.on).replace(/^group:\s*/i, '').replace(/^"(.*)"$/, '$1'))) console.log(line);
      } else {
        if (r.sentence) console.log(r.sentence);
        if (r.backtest) for (const line of backtestLines(r.backtest)) console.log(line);
        for (const note of r.notes ?? []) console.log(note);
        console.log(`Created alert ${named}.`);
      }
  }
}

async function createAlertOnce(args: string[]): Promise<unknown> {
  // 6.0.0: `notify add alert …` put the type first; here the command is the type, so a leading `alert` or `report` is a slip
  if (args[0] === 'report' || args[0] === 'reports') throw new Error('A report is made with `contract-dev report create "<name>" …` (try: report help).');
  const given = args[0] === 'alert' ? args.slice(1) : args;
  refuseGoneFlags(given, { group: '--on group:<group>', event: '--each <Event>' }, 'alert');
  const inputs = alertInputs(await inlineMetrics(given));
  const auth = requireAuth();
  if (inputs.length === 1) {
    const r = await runTool<Made>(auth, 'create_alert', inputs[0]);
    sayMade(r, inputs[0]);
    return r;
  }
  // several events: made side by side, one line each; nothing made is one error with each reason once
  const outcomes = await Promise.all(
    inputs.map(async (input) => {
      try {
        return { event: String(input.each), result: await runTool<Made>(auth, 'create_alert', input) };
      } catch (err) {
        return { event: String(input.each), error: err instanceof Error ? err.message : String(err) };
      }
    }),
  );
  if (outcomes.every((o) => 'error' in o)) {
    const reasons = Array.from(new Set(outcomes.map((o) => (o as { error: string }).error)));
    throw new Error(reasons.length === 1 ? reasons[0] : outcomes.map((o) => `${o.event}: ${(o as { error: string }).error}`).join('\n'));
  }
  for (const o of outcomes) {
    if ('error' in o) console.log(`${o.event}: not created — ${o.error}`);
    else if (o.result.created) console.log(`${o.event}: ${plural(o.result.created.length, 'alert')}${(o.result as GroupSet).skippedCount ? ` · left out ${(o.result as GroupSet).skippedCount}` : ''}`);
    else console.log(`${o.event}: created "${o.result.alert?.name}" (${o.result.alert?.id})${o.result.sentence ? ` — ${o.result.sentence}` : ''}`);
  }
  return outcomes;
}

async function createAlert(args: string[]): Promise<unknown> {
  MADE_FOR_ALERT.splice(0);
  try {
    const made = await createAlertOnce(args);
    MADE_FOR_ALERT.splice(0);
    return made;
  } catch (e) {
    // a metric defined for this alert goes with it when the alert is not made
    for (const id of MADE_FOR_ALERT.splice(0)) await runTool(requireAuth(), 'delete_metric', { metric: id }).catch(() => undefined);
    throw e;
  }
}

// ── change, rename, pause, resume, delete: update_alert and delete_alert, on the alert by its id ──

/** What `alert update` takes: each flag is the update_alert input beside it. */
const UPDATE_FLAGS = ['name', 'when', 'message', 'happens', 'to', 'column', 'each', 'answer', 'match', 'rows', 'by', 'for', 'max-age', 'no-max-age', 'top', 'again-after'];

interface Updated {
  type: 'activity' | 'condition';
  alert?: { id?: string; name?: string; enabled?: boolean; rows?: number; contracts?: number; destinations?: number } & Record<string, unknown>;
}

/** `alert update <name> [flags]` as an update_alert input. Pure. */
export function updateInput(raw: string[]): Record<string, unknown> {
  const flags = parseFlags(raw);
  if ((flags._ as string[]).length) throw new Error(`Unexpected "${(flags._ as string[])[0]}": quote a name with spaces.`);
  if (flag(flags, 'warn') !== undefined) throw new Error('An alert on a condition has one line: --when. Make a second alert for a second line.');
  if (flag(flags, 'no-warn') !== undefined) throw new Error('--no-warn is gone (6.0.0): a new --when replaces the rule and drops an older warning line with it.');
  if (flag(flags, 'digest') !== undefined || flag(flags, 'no-digest') !== undefined) throw new Error(NO_DIGEST);
  // alerts no longer remind (2026-12-03): one message when it starts, one when it clears
  if (flag(flags, 'remind') !== undefined || flag(flags, 'no-remind') !== undefined) throw new Error(NO_REMIND);
  const unknown = Object.keys(flags).filter((k) => k !== '_' && !UPDATE_FLAGS.includes(k));
  if (unknown.length) throw new Error(`--${unknown[0]} is set when the alert is made. alert update takes ${UPDATE_FLAGS.map((f) => `--${f}`).join(', ')}.`);
  const input: Record<string, unknown> = {};
  const name = valueOf(flags, 'name', 'a value');
  if (name !== undefined) input.name = name;
  const when = flag(flags, 'when');
  if (when !== undefined) input.when = when === 'true' ? 'true' : when;
  const message = valueOf(flags, 'message', 'a value');
  if (message !== undefined) input.message = message;
  const happens = valueOf(flags, 'happens', 'opened, finished, joined, left or both');
  if (happens !== undefined) input.happens = happens.toLowerCase();
  // the rule of a table's rows or a group's column (--column), a silence or overdue alert (--each, --answer, --match,
  // --for) and a failures alert (--rows, --by, --for): each changed in place
  const column = valueOf(flags, 'column', 'a column: its label or key');
  if (column !== undefined) input.column = column;
  if (flag(flags, 'each') === 'true') throw new Error('--each needs the event: --each Swap.');
  const events = flagAll(flags, 'each');
  if (events.length > 1) throw new Error('An alert follows one event: --each once.');
  if (events.length === 1) input.each = events[0];
  const answer = listOf(flags, 'answer');
  if (answer.length) input.answer = answer;
  const match = flag(flags, 'match') === undefined ? null : listOf(flags, 'match');
  if (match) input.match = match.length === 1 && match[0].toLowerCase() === 'none' ? [] : match;
  for (const k of ['rows', 'by'] as const) {
    const x = valueOf(flags, k, k === 'rows' ? 'which transactions count, or none for every one' : 'what it is judged per, or none');
    if (x !== undefined) input[k] = x;
  }
  const forRaw = valueOf(flags, 'for', 'a stretch: 90m, 24h, 3d');
  if (forRaw !== undefined) input.windowSec = parseDuration(forRaw);
  // an alert on users: how many of its largest accounts (all: the whole group), and its quiet period (none drops it)
  const top = valueOf(flags, 'top', 'a whole number, or all: --top 50');
  if (top !== undefined) {
    if (top.toLowerCase() === 'all') input.top = 0;
    else if (/^\d+$/.test(top) && Number(top) >= 1) input.top = Number(top);
    else throw new Error('--top takes a whole number, or all for the whole group: --top 50.');
  }
  const again = valueOf(flags, 'again-after', 'a stretch from 1h to 90d, or none: --again-after 7d');
  if (again !== undefined) {
    if (again.toLowerCase() !== 'none' && !/^\d+(\.\d+)?\s*[hdw]$/i.test(again)) throw new Error('--again-after takes a stretch from 1h to 90d, or none to drop it: --again-after 7d.');
    input.againAfter = again.toLowerCase();
  }
  const maxAge = valueOf(flags, 'max-age', 'seconds');
  if (maxAge !== undefined) {
    if (!/^\d+$/.test(maxAge) || Number(maxAge) < 30) throw new Error('--max-age is in seconds and must be at least 30');
    input.maxAgeSec = Number(maxAge);
  }
  if (flag(flags, 'no-max-age') !== undefined) {
    if (maxAge !== undefined) throw new Error('Pass --max-age or --no-max-age, not both.');
    input.maxAgeSec = 0;
  }
  // --to none: nowhere, its alerts on its page only
  const to = flag(flags, 'to') === undefined ? null : listOf(flags, 'to');
  if (to) input.to = to.length === 1 && to[0].toLowerCase() === 'none' ? [] : to;
  if (Object.keys(input).length === 0) throw new Error(`Nothing to change: pass ${UPDATE_FLAGS.map((f) => `--${f}`).join(', ')}.`);
  return input;
}

async function updateAlert(args: string[]): Promise<unknown> {
  const [ref, ...raw] = args;
  if (!ref || ref.startsWith('--')) throw new Error('Missing the alert (name or id): contract-dev alert update <name> --when "<rule>".');
  const input = updateInput(raw);
  const { item } = await resolveItem(ref, 'alert');
  const r = await runTool<Updated>(requireAuth(), 'update_alert', { alert: item.id, ...input });
  const name = r.alert?.name ?? item.name;
  if (r.type === 'activity') {
    console.log(`Updated alert "${name}" (${item.id}).`);
    if (r.alert?.each) for (const line of settingsLines(r.alert as unknown as ReportView, {})) console.log(line);
    return r;
  }
  const to = input.to as string[] | undefined;
  const parts = [
    input.when !== undefined ? `alerts when ${input.when}` : null,
    input.column !== undefined ? `on column ${input.column}` : null,
    input.each !== undefined ? `on ${input.each}` : null,
    input.answer !== undefined ? `answered by ${(input.answer as string[]).join(' or ')}` : null,
    input.match !== undefined ? ((input.match as string[]).length ? `matched on ${(input.match as string[]).join(', ')}` : 'matched on no field') : null,
    input.rows !== undefined ? (input.rows === 'none' ? 'counting every transaction' : `counting ${input.rows}`) : null,
    input.by !== undefined ? (input.by === 'none' ? 'judged as a whole' : `judged per ${input.by}`) : null,
    input.windowSec !== undefined ? `over ${flag(parseFlags(raw), 'for')}` : null,
    input.top !== undefined ? (input.top === 0 ? 'over the whole group' : `over its ${input.top} largest accounts`) : null,
    input.againAfter !== undefined ? (input.againAfter === 'none' ? 'no quiet period' : `none for the same account again for ${input.againAfter}`) : null,
    input.maxAgeSec !== undefined ? (input.maxAgeSec === 0 ? 'no stale line' : `stale past ${input.maxAgeSec}s`) : null,
    to !== undefined ? (to.length ? `sends to ${to.join(', ')}${item.source === 'table' ? `, on ${plural(r.alert?.rows ?? 0, 'open row')} and every row that opens` : ''}` : 'sends nowhere: its alerts show in the app') : null,
    input.name !== undefined ? `renamed from "${item.name}"` : null,
  ].filter(Boolean);
  console.log(`Updated "${name}": ${parts.join('; ')}.`);
  // a rule moved to another column reaches each row or contract as that column is next read
  const carried = (r as { carriedBy?: number }).carriedBy;
  if (carried === 0 && (item.source === 'table' || item.source === 'group')) console.log(`No ${item.source === 'table' ? 'open row' : 'contract'} carries it yet: each takes it at the next read, within a few minutes.`);
  return r;
}

async function renameAlert(args: string[]): Promise<unknown> {
  const [ref, name, ...more] = args;
  if (!name) throw new Error('Missing the new name: contract-dev alert rename <name> "<new name>".');
  if (more.length) throw new Error(`Unexpected "${more[0]}": quote a name with spaces.`);
  const { item } = await resolveItem(ref, 'alert');
  const r = await runTool<Updated>(requireAuth(), 'update_alert', { alert: item.id, name });
  console.log(`Renamed "${item.name}" to "${r.alert?.name ?? name}".`);
  return r;
}

async function toggleAlert(args: string[], action: 'pause' | 'resume'): Promise<unknown> {
  const { item } = await resolveItem(args[0], 'alert');
  const r = await runTool<Updated>(requireAuth(), 'update_alert', { alert: item.id, enabled: action === 'resume' });
  const verb = action === 'pause' ? 'Paused' : 'Resumed';
  if (item.source === 'table' || item.source === 'group') console.log(`${verb} "${item.name}" on ${plural(item.rows?.length ?? 0, item.source === 'table' ? 'open row' : 'contract')}.`);
  else if (action === 'pause') console.log(`Paused "${item.name}" — nothing sends until it is resumed.`);
  else console.log(item.source === 'report' ? `Resumed "${item.name}" — it sends on every new match from now.` : `Resumed "${item.name}" — warming up until the next reading.`);
  return r;
}

async function deleteAlerts(args: string[]): Promise<unknown[]> {
  if (!args.length) throw new Error('Missing the alert (name or id): contract-dev alert lists them.');
  const { items } = await loadAll(requireAuth());
  // every name resolves before anything is deleted, so a typo deletes nothing
  const picked = args.map((ref) => matchItem(items, ref, 'alert'));
  const out: unknown[] = [];
  for (const item of picked) {
    out.push(await runTool(requireAuth(), 'delete_alert', { alert: item.id }));
    if (item.source === 'table') console.log(`Deleted row threshold "${item.name}" and its alert on ${plural(item.rows?.length ?? 0, 'open row')}.`);
    else if (item.source === 'group') console.log(`Deleted "${item.name}" and its alert on ${plural(item.rows?.length ?? 0, 'contract')} of ${item.tag}.`);
    else console.log(`Deleted alert "${item.name}" (${item.id}) and its history.`);
  }
  return out;
}

// ── show (ack and unack are refused: NO_ACK) ──

/**
 * An alert set up by its name or id; null when the word is neither, so the caller can read it as the id of one that
 * fired (`alert fired` prints them). A name on the reports' list, or two alerts of one name, is still refused here.
 */
function alertOrNull(loaded: Loaded, ref: string): SendItem | null {
  try {
    return matchItem(loaded.items, ref, 'alert');
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('No alert matches')) return null;
    throw e;
  }
}

/** What an id nothing matches is told: it is neither an alert set up nor one that fired. */
const neither = (ref: string): Error => new Error(`No alert matches "${ref}": \`contract-dev alert\` lists the alerts set up, \`contract-dev alert fired\` what fired.`);
const notFound = (e: unknown): boolean => e instanceof ApiRequestError && (e.status === 404 || e.status === 400);

async function showAlert(args: string[]): Promise<unknown> {
  const [ref, ...rest] = args;
  if (!ref) throw new Error('Missing the alert (name or id): contract-dev alert lists them.');
  const loaded = await loadAll(requireAuth());
  const item = alertOrNull(loaded, ref);
  if (item) return await showItem(item, loaded, rest);
  // one that fired, in full
  try {
    return await showIncident([ref, ...rest]);
  } catch (e) {
    if (notFound(e)) throw neither(ref);
    throw e;
  }
}

const wantsHelp = (args: string[]): boolean => args.some((a) => ['help', '-h', '--help'].includes(a));

export async function alertsCommand(args: string[] = []): Promise<unknown> {
  const [sub, ...rest] = args;
  if (sub !== undefined && sub !== 'create' && wantsHelp(rest)) {
    showHelp(HELP);
    return;
  }
  switch (sub) {
    case undefined:
    case 'list':
    case 'ls':
      return await listItems('alert', rest);
    case 'fired':
      return await listFired(rest);
    case 'create':
    case 'new':
      if (wantsHelp(rest) || rest.length === 0) {
        showHelp(HELP);
        return;
      }
      return await createAlert(rest);
    case 'add':
      throw new Error(goneVerb('alert', 'add', 'create', rest));
    case 'show':
      return await showAlert(rest);
    case 'update':
    case 'edit':
      return await updateAlert(rest);
    case 'set':
      throw new Error(goneVerb('alert', 'set', 'update', rest));
    case 'rename':
      return await renameAlert(rest);
    case 'pause':
      return await toggleAlert(rest, 'pause');
    case 'resume':
      return await toggleAlert(rest, 'resume');
    case 'delete':
    case 'remove':
    case 'rm':
      return await deleteAlerts(rest);
    case 'ack':
    case 'unack':
      throw new Error(NO_ACK);
    case 'run':
    case 'send':
      throw new Error('An alert sends when something happens or when its condition is met, never on demand. A report runs now: `contract-dev report run <name>`.');
    case 'help':
    case '-h':
    case '--help':
      showHelp(HELP);
      return;
    default:
      // `alerts --status Alerting`: the list's flags with no subcommand
      if (sub.startsWith('--')) {
        // until 6.0.0 `alerts --last 7d` listed what fired: said where it went, not read as a filter on the alerts set up
        if (['--last', '--limit', '--since', '--until', '--open'].some((f) => args.some((a) => a === f || a.startsWith(`${f}=`))))
          throw new Error('What fired is `contract-dev alert fired` now (6.0.0): `contract-dev alert` lists the alerts set up. Say: contract-dev alert fired ' + args.join(' '));
        return await listItems('alert', args);
      }
      throw unknownCommand('alert', sub, ['list', 'fired', 'create', 'show', 'update', 'rename', 'pause', 'resume', 'delete']);
  }
}
