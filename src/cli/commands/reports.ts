// `contract-dev report` — the reports: tables of figures sent on a schedule. A command of its own
// since 6.0.0 (2026-11-30), as the app's Reports page is a page of its own: until then it was half of
// `notify`, with the alerts. The list, the name resolved on it and the hand-off to ./report (which
// builds, changes and runs a report) are shared with `alerts` in ./_sends.
import { goneVerb } from './gone';
import { reportCommand } from './report';
import { deleteItems, flagsOnly, has, listItems, positionals, renameItem, resolveItem, showItem, toggleItem, tokens, untokens, UPDATE_TRIGGERS } from './_sends';
import { showHelp, unknownCommand } from './_help';

const HELP = `contract-dev report — tables of figures sent on a schedule

Usage:
  contract-dev report [list] [--status Active|Paused]     Every report: name, when it sends, status, latest run

  contract-dev report create "<name>" [--row <line>]… [--table "<table>[ | …]"]…
                             --columns 24h[,7d,30d] [--compare] [--at <hour>] [--day <weekday>] [--tz <zone>]
                             [--every 1m|10m|1h|6h] [--only-when "<expr>"] [--scope <scope>] [--to <dest>…]
                              A report has only the lines it is given (--row, --table): there is no ready-made one
    --row <line>              A line, in order; repeat for more: activeWallets · newWallets · transactions ·
                              revertedShare · volumeInUsd · volumeOutUsd · alertsOpened · eventCount:<Event> ·
                              metric:"<name>" (any metric, state or activity) ·
                              "metric:<name>=<clauses>" (one made for this report: on steth; call totalSupply()) ·
                              "formula:<Label>=<expr>[; call <name>=<call>]…" · <line>@<scope> for its own scope
    --table "<table> | sort <col> | top <n> | days <n> | where <expr> | columns a,b"
                              A table of rows under the lines, up to 3; "<name>=<clauses>" makes one for this report
    --users <Group>           A group of users' week under the lines (repeat for more; they count among the 3
                              tables): its new users and how many came back, which of its largest accounts are
                              gone or at risk, and who is new and large. It reads
                              the group as it stands over the last week, so it belongs on a weekly report
    --columns <w>,<w>…        The windows every line prints (1m at the least, the plan's history at the most)
    --compare                 Add the change against the window before
    --at <hour> --day <day>   Daily at an hour (9 unless said), weekly on a day; --tz <zone> the clock it reads
    --every <interval>        Every N minutes on the UTC clock instead; --only-when sends only when it holds
    --scope <scope>           workspace (default) · group:<group> · one watched contract

  contract-dev report show <name>                        Its settings and its runs
  contract-dev report update <name> [--row …] [--columns …] [--at …] [--to <dest>…] …
                                                          Change it: the flags it was made with, and --add-row,
                                                          --remove-row, --no-tables, --always
  contract-dev report rename <name> "<new name>"
  contract-dev report pause <name> / resume <name>
  contract-dev report delete <name>…
  contract-dev report run <name>                         Now, off its schedule

<name> is the report's name or id. Status: Active (running) or Paused. Where one sends is in
\`report show <name>\`.

Destinations (--to): channel ids, labels ("#alerts") or kinds (telegram) from \`contract-dev channel\`. Optional:
without one it still runs, and every run shows on its page in the app.

A message each time something happens, or when a condition is met, is an alert: contract-dev alert help.

Examples:
  contract-dev report create "Daily" --row metric:"Swap volume" --row metric:"Swap fees" --row newWallets \\
    --table "Swaps | sort {Amount} | top 5 | days 1" --columns 24h --compare --to "#general"
  contract-dev report create "Morning" --row transactions --row metric:"Treasury ETH" --columns 24h,7d --at 9
  contract-dev report create "Hourly swaps" --every 1h --row eventCount:Swap --columns 1h --to telegram
  contract-dev report run "Morning"
  contract-dev report pause "Hourly swaps"
`;

/** `report create "<name>" …` as ./report's create takes it: the name as --name, the flags as they are. A trigger is an alert's. */
export function reportArgs(rest: string[]): string[] {
  const ts = tokens(rest);
  if (has(ts, ...UPDATE_TRIGGERS)) throw new Error('A message each time something happens is an alert on an event: `contract-dev alert create … --each <Event> --message "…"` (try: alert help).');
  if (has(ts, 'remind')) throw new Error('--remind is for an alert on a condition: a report sends on its schedule.');
  const [name, ...more] = positionals(ts);
  if (more.length) throw new Error(`Unexpected "${more[0]}": a report takes its name, then flags (try: report help).`);
  return ['create', ...(name ? ['--name', name] : []), ...untokens(flagsOnly(ts))];
}

async function setReport(args: string[]): Promise<unknown> {
  const [ref, ...rest] = args;
  const { item } = await resolveItem(ref, 'report');
  if (rest.includes('--remind') || rest.includes('--no-remind')) throw new Error(`--remind is for an alert on a condition: "${item.name}" is a report.`);
  return await reportCommand(['update', item.id, ...rest]);
}

async function showReport(args: string[]): Promise<unknown> {
  const [ref, ...rest] = args;
  const { item, loaded } = await resolveItem(ref, 'report');
  return await showItem(item, loaded, rest);
}

async function runReport(args: string[]): Promise<unknown> {
  const { item } = await resolveItem(args[0], 'report');
  return await reportCommand(['run', item.id]);
}

const wantsHelp = (args: string[]): boolean => args.some((a) => ['help', '-h', '--help'].includes(a));

export async function reportsCommand(args: string[] = []): Promise<unknown> {
  const [sub, ...rest] = args;
  if (sub !== undefined && sub !== 'create' && wantsHelp(rest)) {
    showHelp(HELP);
    return;
  }
  switch (sub) {
    case undefined:
    case 'list':
    case 'ls':
      return await listItems('report', rest);
    case 'add':
      throw new Error(goneVerb('report', 'add', 'create', rest));
    case 'create':
    case 'new':
      if (wantsHelp(rest) || rest.length === 0) {
        showHelp(HELP);
        return;
      }
      return await reportCommand(reportArgs(rest));
    case 'show':
      return await showReport(rest);
    case 'set':
      throw new Error(goneVerb('report', 'set', 'update', rest));
    case 'update':
    case 'edit':
      return await setReport(rest);
    case 'rename':
      return await renameItem('report', rest);
    case 'pause':
      return await toggleItem('report', rest, 'pause');
    case 'resume':
      return await toggleItem('report', rest, 'resume');
    case 'delete':
    case 'remove':
    case 'rm':
      return await deleteItems('report', rest);
    case 'run':
    case 'send':
      return await runReport(rest);
    case 'help':
    case '-h':
    case '--help':
      showHelp(HELP);
      return;
    default:
      // `reports --status Paused`: the list's flags with no subcommand
      if (sub.startsWith('--')) return await listItems('report', args);
      throw unknownCommand('report', sub, ['list', 'create', 'show', 'update', 'rename', 'pause', 'resume', 'delete', 'run']);
  }
}
