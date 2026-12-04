#!/usr/bin/env node
import { USERS_OUTSIDE_READS } from './commands/_switches';
import { goneNoun, refuseTagWord, SINGULAR } from './commands/gone';
import { cliVersion } from './version';
import { loginCommand, logoutCommand, whoamiCommand } from './commands/login';
import { workspaceCommand } from './commands/workspace';
import { watchCommand, unwatchCommand, renameCommand, contractsCommand } from './commands/watch';
import { metricsCommand, trackCommand } from './commands/metrics';
import { channelsCommand } from './commands/monitor';
import { alertsCommand } from './commands/alerts';
import { reportsCommand } from './commands/reports';
import { statusCommand } from './commands/status';
import { holdersCommand } from './commands/holders';
import { txCommand, addressCommand, blockCommand, walletCommand, sourceCommand } from './commands/explorer';
import { findCommand, describeCommand } from './commands/ask';
import { whoCommand, readCommand } from './commands/questions';
import { queryCommand } from './commands/query';
import { groupCommand, factoryCommand } from './commands/group';
import { walletsCommand } from './commands/wallets';
import { usersCommand } from './commands/users';
import { tableCommand } from './commands/table';
import { overviewCommand } from './commands/overview';
import { goneCommand, goneNotify, goneQuestion, goneVerb } from './commands/gone';
import { toolCommand } from './commands/tool';
import { refreshGuideIfStale, refreshInstalledSkills, skillsCommand } from './commands/skills';
import { extractTargetFlags } from './target';
import { sendCommandReport } from './telemetry';
import { DEFAULT_API_URL, resolveAuth } from './credentials';
import { nearest, showHelp, unknownCommand } from './commands/_help';
import { COMMAND_FLAGS, FLAG_NAMES, RAW_FLAGS } from './commands/_flagNames';
import { flagsUnused } from './commands/_args';

// said only while users are read outside the workspace (./commands/_switches USERS_OUTSIDE_READS)
const TRACK_HELP = `  contract-dev user track <Group> --top <N>
                                          Track a group's largest (user track alone: who is tracked)
`;

/** Every command, for the nearest one to a word nothing answers to. */
const COMMANDS = ['login', 'logout', 'whoami', 'workspace', 'status', 'overview', 'watch', 'unwatch', 'rename', 'contract', 'wallet', 'factory', 'group', 'table', 'metric', 'user', 'holders', 'query', 'find', 'describe', 'who', 'read', 'tx', 'address', 'block', 'source', 'alert', 'report', 'channel', 'tool', 'skill', 'help', 'version'];

/**
 * A flag no command has is a typo, refused before anything runs: left alone it was dropped in silence, and the command
 * ran as if it had not been typed (a mistyped window flag read the default window). The names are every flag the source knows
 * (commands/_flagNames.ts FLAG_NAMES); a flag another command takes is refused from the command's own list (COMMAND_FLAGS),
 * which is wider than what it takes and never narrower, so the rest is said after it ran (unusedFlagsLine).
 */
export function refuseMistypedFlags(args: string[]): void {
  const cmd = args[0];
  const own = cmd !== undefined && Object.prototype.hasOwnProperty.call(COMMAND_FLAGS, cmd) ? COMMAND_FLAGS[cmd] : null;
  const help = cmd && COMMANDS.includes(cmd) ? `contract-dev ${cmd} help` : 'contract-dev help';
  for (const a of args) {
    if (!a.startsWith('--') || a.length < 3) continue;
    const name = a.slice(2).split('=')[0];
    if (EVERYWHERE.has(name)) continue;
    // no command previews (6.0.0): said once here, since a flag dropped in silence saved the thing all the same
    if (name === 'preview') throw new Error(`--preview is gone: every command saves what it makes at once, and its delete removes it. Try: ${help}`);
    if (!FLAG_NAMES.has(name)) {
      const near = (own && nearest(name, [...own])) ?? nearest(name, [...FLAG_NAMES]);
      throw new Error(`Unknown flag --${name}.${near ? ` Did you mean --${near}?` : ''} Try: ${help}`);
    }
    // a flag another command takes: refused here, before this one runs as if it had not been typed
    if (own && !own.has(name)) throw new Error(`Unknown flag --${name} for contract-dev ${cmd}. Try: ${help}`);
  }
}

/** The flags every command line takes, read before the command is. */
const EVERYWHERE: ReadonlySet<string> = new Set(['json', 'workspace', 'help', 'version']);

/**
 * What a command that ran says about a flag it never looked at (a flag its command takes, on a form of it that does
 * not): one line on stderr, so the output and --json stay whole. Null when every flag was used.
 */
export function unusedFlagsLine(args: string[]): string | null {
  const unused = flagsUnused(args, RAW_FLAGS).filter((k) => !EVERYWHERE.has(k));
  if (unused.length === 0) return null;
  const cmd = args[0] && COMMANDS.includes(args[0]) ? `contract-dev ${args[0]} help` : 'contract-dev help';
  return `Note: ${unused.map((k) => `--${k}`).join(', ')} had no effect here. Try: ${cmd}`;
}

const HELP = `contract.dev — your contracts, from the command line

Account:
  contract-dev login                      Connect the CLI to your contract.dev account (try: login help)
  contract-dev whoami                     Which account and workspace the CLI acts as
  contract-dev workspace [<sub>]          The workspace the CLI acts on: its brief on the protocol and what it holds;
                                          brief writes the brief, use switches workspace (try: workspace help)
  contract-dev logout                     Revoke the key and delete the saved credentials
  contract-dev status                     The workspace at a glance: contracts, transactions, alerts

Watch contracts:
  contract-dev watch <address>            Watch a mainnet contract (try: watch help)
  contract-dev watch <address> <address>… [--group <name>]   Watch several at once, tagged into a group
  contract-dev contract                   List watched contracts; contract show <contract> for one at a glance
  contract-dev watch wallet <address> [--chain <id>] [--group <name>]   Watch a wallet (an address with no code); wallet lists them
  contract-dev rename <address> <name>    Rename a watched contract or wallet
  contract-dev contract set-abi <address> --abi <file>   Name a contract's methods and events, ahead of the explorer's ABI
  contract-dev unwatch <address> [<address>…]   Stop watching one or several contracts or wallets
  contract-dev factory <address>          The contracts a factory deployed; --watch --group <name> watches the new ones (try: factory help)

Groups:
  contract-dev group show <group>         A group's rules, table columns, alerts and members (try: group help)
  contract-dev group add <group> <address|name>…   Put watched contracts in a group; group remove takes them out, still watched
  contract-dev group rule add <group> --factory <addr> | --registry <addr> --function "…"
                                          Keep the group filled: every contract the factory deploys or the registry lists
  contract-dev group name-pattern <group> "<pattern>"   Name every member from its own reads: "{token0().symbol()} pool"
  contract-dev group column add <group> --label "…" --read "totalAssets()"   A column on its table, read on every member

Tables (rows kept current, and the things inside contracts: withdrawal rounds, loans, requests):
  contract-dev table list                 Every table, hidden ones too (try: table help)
  contract-dev table create "<name>" --on <contract|group:<g>> --each <Event> [--field "vol=usd(…)"] [--by … --measure …]
                                          A row per event, one step: the events kept underneath, the question asked of
                                          them and asked again while the table is open
  contract-dev table create "<name>" --on table:"<table>" [the query's flags]
                                          Built on another table's rows (its own --where carried in) or
                                          a metric's records
  contract-dev table show <table>         Its rows now; for a table of things, openings and closings, how long rows stay open
  contract-dev table create "<name>" --on <contract|group:<g>> --each <Event> --id <field> [--closes <Event>] [--count <Event>] [--hidden]
                                          A row per thing the event announces, read live, its whole history read

Overview (the first page the app opens on: a board of what you pin):
  contract-dev overview                   What is pinned: figures, graphs and tables, in order (try: overview help)
  contract-dev metric pin "<metric>" [--graph]   A metric as a figure, or as a graph; metric unpin takes it off
  contract-dev table pin "<table>" [--rows <n>] [--sort "<column>"] [--columns "<A>, <B>…"]
                                          A table's top rows; user pin ["<Group>"] does the same for the users

Metrics:
  contract-dev metric                     List the metrics (try: metric help)
  contract-dev metric create "<name>" --on <what> --call "<read>"… | --each <Event>…
                                          A STATE metric (a balance, a supply, a view, read every minute) or an ACTIVITY
                                          metric (added up from events); on a contract, group:<group> or table:"<table>"
  contract-dev metric show <id|name>      Its readings or records · update · rename · pause · resume · delete
  contract-dev metric export <id|label>   A metric's history as CSV or JSON

Data (<contract> is an address or a watched contract's name):
  contract-dev user                       Who uses the protocol: one row per user, ranked by value (try: user help)
  contract-dev user create <Group> --who <Event>.<field> [--sum <Label>=<Event>.<field>] [--rank <Label>]
                                          Make a group of users, whole; user show <0x…> reads one user
${USERS_OUTSIDE_READS ? TRACK_HELP : ''}  contract-dev holders <contract>         A token's holders (try: holders help)

Ask (the one question command is query; scope is --on <contract | group:<group> | workspace>, else everything):
  contract-dev query <events|transactions|transfers|wallets|contracts|table|metric> …
                                          A question answered once, in the same words as table create: --on, --each,
                                          --last or --since launch, --where, --show, --sort, --by with --sum, --count or
                                          several --measure, --having, --breakdown, --total (try: query help)
  contract-dev query events --on <ref> --each <Event> [--last 7d | --since launch]
                                          The events themselves through formulas over a recent window, or their whole
                                          history: by week, sizes, top wallets
  contract-dev find <query>               What a name points at: contracts (by name, address or kind: pools, vaults,
                                          tokens), groups, metrics, alerts, reports, destinations
  contract-dev describe <contract>        What a contract is: kinds, standards, owner, its events and write
                                          functions
  contract-dev who <address|ENS|name>     Who it is
  contract-dev read <contract> <function> [<arg>…]   Call a view function, now or --at a past time (try: read help)

Explorer (any address on a supported chain):
  contract-dev tx <hash>                  A transaction: outcome, decoded call, fees, transfers, logs
  contract-dev address <0x…>              Balance, identity and recent transactions; a Chainlink feed's reading
  contract-dev block <number>             A block and its transactions
  contract-dev wallet <0x…>               Tokens; --approvals, --txs
  contract-dev source <contract>          Verified source; --out <dir> writes the files

Alerts (a message when something happens, or when a condition is met — try: alert help):
  contract-dev alert                      Every alert set up: type, name, when it sends, status
  contract-dev alert create ["<name>"] --on <contract> --each <Event> --message "<text>" [--when …]
                                          A message when something happens (once per block)
  contract-dev alert create ["<name>"] --on metric:"<metric>" --when "value < 25000"
                                          A message when a condition is met, and the all-clear; --on <contract> --silence
                                          for one going quiet, --failures for its calls failing, --overdue --each <Open>
                                          --answer <Close> for one left unanswered; --on table:"<table>" --column <label>
                                          for every open row; --on group:<group> --column <key> for every contract of a
                                          group; --on users:<Group> for a group of users
  contract-dev alert show <name>          Its settings and history · update · rename · pause · resume · delete
  contract-dev alert fired [--last 7d]    What fired, newest first; alert show <id> for one in full

Reports (a table of figures on a schedule — try: report help):
  contract-dev report                     Every report: name, when it sends, status
  contract-dev report create "<name>" --row <line>… [--table …] --columns 24h [--day <weekday> | --every 1h]   The lines you name, on a schedule
                                          --row metric:"<name>" any metric; --row "metric:<name>=<clauses>" one made for it
  contract-dev report show <name>         Its settings and runs · update · rename · pause · resume · delete · run (now)

Destinations:
  contract-dev channel                    Where alerts and reports go (try: channel help)

Agents:
  contract-dev tool list                  The platform's tools, the ones an agent calls: name, scope, title
  contract-dev tool show <name>           A tool's description and its input schema
  contract-dev tool run <name> --input '<json>'   Run one; the result as JSON, a refusal exits 1 (try: tool help)
  contract-dev skill install              Teach Claude Code, Codex, Cursor and other agents this CLI (try: skill help)
  contract-dev skill status               Where the agent skill is installed, and its version

Everything is made with create, changed with update and removed with delete (a contract: watch, rename, unwatch).
A command renamed in 6.0.0 answers with the command to use instead.

Global flags:
  --json                                  Print the command's result as JSON instead of text
  --workspace <id|slug>                   Act on a named workspace instead of the one the login is bound to (contract.dev staff)
  --version                               Print the CLI version
  contract-dev help                       Show this help
`;

export { cliVersion };

/**
 * `monitor …`, retired in 4.4.0 (2026-11-08): what was a monitor is an alert on a condition, made and changed with
 * `alerts` (`notify` from 4.4.0 until 6.0.0). The old line is answered with the alerts one.
 */
const ALERTS_FOR: Record<string, string> = {
  list: 'alert',
  ls: 'alert',
  create: 'alert create …',
  add: 'alert create …',
  update: 'alert update <name> …',
  set: 'alert update <name> …',
  show: 'alert show <name>',
  pause: 'alert pause <name>',
  resume: 'alert resume <name>',
  delete: 'alert delete <name>',
  rename: 'alert rename <name> "<new name>"',
};

function retired(cmd: string, rest: string[]): never {
  const sub = rest[0] && !rest[0].startsWith('-') ? rest[0] : 'list';
  const instead = ALERTS_FOR[sub] ?? 'alert help';
  throw new Error(`\`contract-dev ${cmd}\` is now \`contract-dev alert\`: a monitor is an alert on a condition. Use \`contract-dev ${instead}\` (try: contract-dev alert help).`);
}

// Dispatch one invocation; returns whatever the command returns (what --json prints).
export async function run(args: string[]): Promise<unknown> {
  // 6.0.0: a group of contracts is group:<name>; the old word is refused with the line in the new one
  refuseTagWord(args);
  const [cmd, ...rest] = args;
  // 6.0.0: a thing's command is its noun, singular; the plural is answered with the same line in the singular
  if (cmd !== undefined && Object.prototype.hasOwnProperty.call(SINGULAR, cmd)) throw new Error(goneNoun(cmd, rest));

  switch (cmd) {
    case 'login':
      return await loginCommand(rest);
    case 'logout':
      return await logoutCommand(rest);
    case 'whoami':
      return await whoamiCommand(rest);
    case 'workspace':
      return await workspaceCommand(rest);
    case 'status':
      return await statusCommand(rest);
    case 'overview':
      return await overviewCommand(rest);
    case 'watch':
      return await watchCommand(rest);
    case 'contract':
      return await contractsCommand(rest);
    case 'user':
      return await usersCommand(rest);
    case 'unwatch':
      return await unwatchCommand(rest);
    case 'rename':
      return await renameCommand(rest);
    case 'metric':
      return await metricsCommand(rest);
    case 'track':
      return await trackCommand(rest);
    case 'untrack':
      throw new Error(goneVerb('metric', 'untrack', 'delete', rest).replace('`contract-dev metric untrack`', '`contract-dev untrack`'));
    // two commands for what the workspace sends since 6.0.0 (2026-11-30), a page each in the app: the alerts (set up,
    // and what they opened under `alert fired`) and the reports
    case 'alert':
      return await alertsCommand(rest);
    case 'report':
      return await reportsCommand(rest);
    case 'monitors':
    case 'monitor':
      return retired(cmd, rest);
    // what fired was `incidents` before it was `alerts`; it is `alert fired` now
    case 'incidents':
    case 'incident':
      throw new Error('`contract-dev incidents` is gone (6.0.0): what fired is `contract-dev alert fired`; one in full is `contract-dev alert show <id>`.');
    case 'channel':
      return await channelsCommand(rest);
    // 6.0.0: one command each for the alerts and the reports; the old line is answered with the one that replaced it
    case 'notify':
    case 'notification':
    case 'notifications':
      throw new Error(goneNotify(rest));
    case 'events':
    case 'event':
    case 'history':
      // 5.0.0: one question command; the old line is answered with its query events equivalent
      throw new Error(goneQuestion(cmd, rest));
    case 'holders':
      return await holdersCommand(rest);
    case 'tx':
      return await txCommand(rest);
    case 'address':
      return await addressCommand(rest);
    case 'block':
      return await blockCommand(rest);
    case 'wallet':
      // the watched wallets, as `contract` lists the watched contracts; an address after it is the explorer's read of any wallet
      return rest[0] !== undefined && /^0x/i.test(rest[0]) ? await walletCommand(rest) : await walletsCommand(rest);
    case 'source':
      return await sourceCommand(rest);
    case 'find':
      return await findCommand(rest);
    case 'describe':
      return await describeCommand(rest);
    case 'group':
      return await groupCommand(rest);
    case 'table':
      return await tableCommand(rest);
    case 'factory':
      return await factoryCommand(rest);
    case 'tool':
      return await toolCommand(rest);
    case 'who':
      return await whoCommand(rest);
    case 'query':
      return await queryCommand(rest);
    case 'read':
      return await readCommand(rest);
    case 'skill':
      return await skillsCommand(rest);
    case 'version':
    case '--version':
    case '-v':
    case '-V': {
      const version = cliVersion();
      console.log(`contract-dev ${version}`);
      return { version };
    }
    case 'help':
    case '-h':
    case '--help':
    case undefined:
      showHelp(HELP);
      return;
    default:
      throw unknownCommand('', cmd, COMMANDS);
  }
}

async function main() {
  const raw = process.argv.slice(2);
  // --json anywhere on the line: the command runs silently and its result prints as JSON.
  const json = raw.includes('--json');
  const noJson = raw.filter((a) => a !== '--json');
  // `channel add slack --workspace <name>` names a SLACK workspace (commands/monitor addSlack), not the staff
  // override, which stripped it before the command saw it (2026-10-28)
  const args = noJson[0] === 'channel' ? noJson : extractTargetFlags(noJson);
  const realLog = console.log;
  if (json) console.log = () => {};
  // after an upgrade, the agent skill this CLI installed is brought up to its version (a line on stderr)
  if (!['skills', 'skill', 'login', 'logout', 'help', '--help', '-h', 'version', '--version', '-v', '-V', undefined].includes(args[0])) {
    try {
      refreshInstalledSkills();
      // once a day, the server's guide: a tool added since reaches the agent without a new CLI
      await refreshGuideIfStale();
    } catch {
      // never in the way of the command
    }
  }
  // after the output, the command's outcome goes to the server for the command centre (./telemetry)
  const startedAt = Date.now();
  try {
    refuseMistypedFlags(args);
    const result = await run(args);
    if (json) {
      console.log = realLog;
      console.log(JSON.stringify(result ?? { ok: true }, null, 2));
    }
    const unused = unusedFlagsLine(args);
    if (unused) console.error(unused);
    await sendCommandReport(args, raw, { ok: true, ms: Date.now() - startedAt });
  } catch (err) {
    console.log = realLog;
    const message = err instanceof Error ? err.message : String(err);
    // A tool's refusal carries a code (NOT_WATCHED, AMBIGUOUS, …) that a script can branch on.
    const code = (err as { code?: unknown } | null)?.code ?? (err as { payload?: { code?: unknown } } | null)?.payload?.code;
    if (json) console.log(JSON.stringify({ error: message, ...(typeof code === 'string' ? { code } : {}) }, null, 2));
    console.error(`Error: ${message}`);
    // past the plan's limit: where to raise it, under the server's sentence (on stderr, so --json stays whole)
    if (code === 'UPGRADE_REQUIRED') console.error(upgradeLine(resolveAuth()?.apiUrl ?? DEFAULT_API_URL));
    await sendCommandReport(args, raw, { ok: false, error: message, code: typeof code === 'string' ? code : undefined, ms: Date.now() - startedAt });
    process.exit(1);
  }
}

/** What a refusal past the plan's limit adds: a bigger plan in Settings, or the team for more than any plan offers. */
export function upgradeLine(apiUrl: string): string {
  return `Upgrade at ${apiUrl.replace(/\/+$/, '')}/settings, or contact the team for more than your plan allows.`;
}

if (require.main === module) {
  main();
}
