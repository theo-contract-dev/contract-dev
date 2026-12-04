// `contract-dev user`: who uses the protocol. A workspace's users are worked out on the server from its history
// and live reads and shown on the Users page; this command makes the groups of them, says who is tracked, lists
// them in the table language, and imports address lists.
//
// REWORDED 2026-11-28 (6.0.0). Until then a workspace had "one definition" written whole (users define, users
// update), a group was a quoted phrase (--segment "Traders={Swaps} > 0; rank Volume") and who is tracked was
// another (--track "Traders top 800"), each line replacing the rest. Theo, who built it, had to ask how the tracked
// number is set. Now a group is made in one command whose flags say what it is (user create Traders --who
// Swap.sender --sum Volume=Swap.amount --rank Volume), tracking is its own (user track Traders --top 100) and
// changes one group at a time, and the old words are gone, not kept as other names. The server still keeps a
// definition in its own clauses: ./_usersWords turns these flags into them and back.
import { readFileSync } from 'fs';
import { parseFlags, flag, flagAll, onlyFlags, type ParsedFlags } from './_args';
import { requireAuth } from '../credentials';
import { runTool } from '../tools';
import { byUnit, cell, columnsTable, coverageLine } from './_print';
import { DASH } from '../view';
import { clausesFromFlags, printRows } from './query';
import { pinCommand } from './overview';
import { NO_OUTSIDE_READS, USERS_OUTSIDE_READS } from './_switches';
import { goneVerb } from './gone';
import { GROUP_TYPES, autoCountLabel, clauseLabel, countClause, countFlag, countOf, groupClause, impliedRule, isImpliedRule, labelOf, parseGroup, ruleRefs, shell, sumClause, sumFlag, trackClause, trackGroup, whoClause, whoEvent, type Group, type GroupType } from './_usersWords';
import { showHelp, unknownCommand } from './_help';

// the parts of the help that are of the outside reads (./_switches USERS_OUTSIDE_READS), said only while they are on
const TRACKING_HELP = `Tracking:
  contract-dev user track                 The tracked users: who is named, how many are in, of how many the plan
                                          allows
  contract-dev user track <Group> [--top <N>] [--by <Label>]
                                          Track a group: its largest N by its rank (or by the label named), or
                                          all of it with no --top. Changes that group and leaves the others
  contract-dev user track <0x…>…          Track these addresses themselves (they are kept in a group called
                                          Watchlist, which is taken first)
  contract-dev user untrack <Group|0x…>… Stop tracking a group, or these addresses

`;
const HOLDINGS_HELP = `  contract-dev user list [<Group>] --holdings
                                          What the group's tracked users have here against elsewhere, over the
                                          ones whose wallets were read: where their money is (with you, in other
                                          protocols, idle in wallets, owed), the users one by one, who is new or
                                          gone quiet, the tokens, protocols, chains and apps they use elsewhere,
                                          and the front ends what they do with you came through
`;
const TYPES_HELP_WITH_READS = `--type    the kind of user it is of, said outright (nothing is guessed from its numbers). It decides how its users
          are judged, which --activity then takes the states of, and what is looked up about its tracked users
          outside the workspace's own contracts:
            traders   they do something, and do it elsewhere too. Judged each against its own usual pace between
                      actions: Active, Slowing (silent for twice its usual gap), Quiet (three times), Returned.
                      Looked up: where else they trade, and what they hold.
            holders   they hold something (LPs, lenders, lockers). Judged on what each holds, the number --rank
                      names: Holding, Added, Shrinking (half its highest of the last 30 days, or less), Left.
                      Looked up: what they hold elsewhere. Their trades are not asked for.
            other     neither (voters, claimers). Judged by pace, like traders. Nothing is looked up elsewhere:
                      what they do here is the whole of it.
          A user in two groups gets whatever either asks for. A group made by hand (user import) is looked up
          in full.
`;
const TYPES_HELP = `--type    the kind of user it is of, said outright (nothing is guessed from its numbers). It decides how its users
          are judged, which --activity then takes the states of:
            traders   they do something. Judged each against its own usual pace between actions: Active, Slowing
                      (silent for twice its usual gap), Quiet (three times), Returned.
            holders   they hold something (LPs, lenders, lockers). Judged on what each holds, the number --rank
                      names: Holding, Added, Shrinking (half its highest of the last 30 days, or less), Left.
            other     neither (voters, claimers). Judged by pace, like traders.
`;
const TRACKED_HELP = `Tracked users are the ones the workspace looks at outside its own contracts: once a day, what each holds everywhere
and where each trades, as its groups' types ask (user list --holdings), and each group's page lists them. An address
that is a contract and not a wallet (a vault, a router) has its holdings read but not its trades. The plan sets how many there can be: 25 free, 1,000
team, 5,000 enterprise. Addresses tracked themselves are taken first, then the groups in the order they were
tracked; a group larger than the room left gives its largest. With nothing tracked by name, the set is the top of
each ranked group, taking turns.

`;

const HELP = `contract-dev user — who uses the protocol, and what each one holds and has done

A user is one address across every watched contract. A GROUP is a kind of user: the traders, the LPs, a list of
partners. You make a group by saying who is in it and what to measure of them${USERS_OUTSIDE_READS ? ', then say how many of it to track' : ''}.

  contract-dev user create Traders --type traders --who Swap.sender --sum "Volume=Swap.amount token 0x… show usd" --rank Volume
${USERS_OUTSIDE_READS ? '  contract-dev user track Traders --top 100\n' : ''}  contract-dev user list Traders --sort "{Volume}" --limit 20
  contract-dev user show 0x1234…

Groups:
  contract-dev user create <Group> --type traders|holders|other [--who <Event>.<field>]… [--on <contract|group:<group>>]
                            [--count <Label>=<Event>]… [--sum "<Label>=<Event>.<field> [token <token>] [show usd]"]…
                            [--column "<Label>=<view>(<args>)…"]… [--formula "<Label>=<expr>"]… [--status "<Label>: …"]…
                            [--rank <Label>] [--when "<rule>"] [--show "<Label>, <Label>"] [--detail "<Label>, <Label>"]
                                          Make a group, whole: what kind of user it is of, who is in it, what is
                                          measured of them, what they are ranked by. Everything it needs is made with it
  contract-dev user update <Group> [the same flags] [--remove <Label>]…
                                          Change a group: add a number, change its rank, its type or its rule;
                                          --remove takes one of its numbers out
  contract-dev user delete <name>…        Take out a group; or a number, by its label; or an event's --who line,
                                          by the event's name
  contract-dev user import <file|0x…>… --as <Group> [--replace]
                                          A group made by hand: a file of addresses in any layout, or the
                                          addresses themselves. Each becomes a user and is in the group, whether
                                          or not it has used a watched contract

${USERS_OUTSIDE_READS ? TRACKING_HELP : ''}Alerts and reports on users are made where every alert and report is:
  contract-dev alert create "<name>" --on users:<Group> --when "<rule>" …   (contract-dev alert help)
  contract-dev report create "<name>" --users <Group> --day monday …        (contract-dev report help)

Reading:
  contract-dev user [list] [<Group>] [--activity <state>] [--kind wallet|contract|exchange] [the query's flags]
                                          The users: a group that ranks its users lists them largest first by its
                                          own number, else most recently seen. --activity narrows a group to its
                                          users in one state (the quiet traders, the LPs that left); --where,
                                          --sort, --by with --measure, --total and --limit as in contract-dev query,
                                          over every user of the group (--total "{Volume}" is the whole group's)
${USERS_OUTSIDE_READS ? HOLDINGS_HELP : ''}  contract-dev user summary [<Group>]    Each group at once (or the one named): its users, its new ones, the number
                                          it ranks by added up across the group, the share of it the ten largest
                                          hold, its largest users, and its biggest single actions of the last 7 days
  contract-dev user show                  Everything made: who a user is, the numbers, the groups with their
                                          counts${USERS_OUTSIDE_READS ? ', and the tracked users' : ''}
  contract-dev user show <0x address> [--event <Event>] [--order recent|oldest|largest|smallest] [--page <n>]
                                          One user: its numbers, each by contract, what it did here, its rank in
                                          each ranked group, what it has with you against elsewhere, and elsewhere
                                          every protocol its money sits in, its wallet and the apps it uses.
                                          --event lists one event of its actions, fifty a page; --order largest or
                                          smallest ranks them by the amount each carried (with --event)
  contract-dev user refresh               Work the rows out again now

What a group is made of:

${USERS_OUTSIDE_READS ? TYPES_HELP_WITH_READS : TYPES_HELP}--who     the event field that holds the user: an address the event declares (--who Swap.sender). One line an
          event; several events make one group (--who Deposit.owner --who Withdraw.owner). Read the source for
          which field owns the position (not the signer: a deposit made for someone, a keeper, a router); nothing
          is matched by name. The account that sent the transaction is "<Event>.signer()".
          The event is every watched contract's by that name. --on narrows the group to one contract or one
          contract group (--on group:Pools, --on 0x…), and its counts and sums with it.
          With no --when, a user is in the group once it has done any of these at least once.
--count   how many of an event name the user: --count Swaps=Swap. One is made for each --who event that has none
          (Swaps for Swap), since the group's rule reads it.
--sum     one of an event's number fields added up: --sum Volume=Swap.amount. After it: "token <token>" says what
          the amount counts in (a 0x address, self, or a view each contract answers with it, like asset()), "show
          usd" prices it, "decimals <n>" scales it: --sum "Deposited=Deposit.assets token asset() show usd".
          A signed field (what a swap took and gave) nets out when added up: abs(<Event>.<field>) adds each event
          by its size, which is a volume: --sum "Volume=abs(Swap.amount0) token 0x… show usd".
          A figure worked out per event (each swap priced in its own pool's tokens) is a sum over event data, in
          metric create's words: --sum "Volume=each Swap; read c0=poolById(bytes32).out0.key.currency0 on 0x…
          with id; fixed c0; value usd(abs(amount0), c0)", or from a table that keeps it already:
          --sum "Volume=usd from table:Swaps" (a table's field, in a table column's own words). "field <name>=<expr>" names a step the value then uses, so
          an event with no token amount in it can still be priced.
--column  a view read with the user as an argument (user()), on each contract in its scope the user has used, added
          up: --column "Supplied=convertToAssets(balanceOf(user())); on group:Vaults; token asset(); show usd".
          "on" one named contract (a pool with getUserAccountData, a lens) reads every user there.
          A holding kept per thing inside a contract (a share of each price range, a balance per market or token
          id: balanceOf(owner, id)) is read per thing instead, once for each thing the user's events name:
          --column "LP now=each Transfer.id; read bal=balanceOf(address,uint256) with user(), id();
          read t=tokenOf(uint256) with id(); fixed t; value usd(bal, t)". The things are the values that field
          takes in the events that name the user (the event needs a --who line); each is read now on the contract
          that emitted it, user() the user and id() the thing, in a sum over event data's words (read, fixed,
          field, value), and the values are added up. It is what the user holds today, however long ago it was
          built up, where deposits less withdrawals reach only as far back as the history.
--formula an expression over the other numbers by label in braces, and the built-in ones ({Transactions}, {In},
          {Out}, {First activity}, {Last activity}, {Contracts}): --formula "Net={Deposited} - {Withdrawn}; show usd".
          "show pct" prints a value already in percent, so a change is (a / b - 1) * 100.
          A formula may read a FIGURE OVER A PERIOD, worked out from every action kept for the user:
            count(Swap, 7d)            how many of an event in the last 7 days
            sum(Volume, 7d)            a sum column's amount over the last 7 days
            count(Swap, 7d, 7d)        a third word ends the period that far back: the 7 days before those
            usual(Volume, 7d)          the user's own average per 7 days, over its history before the current 7
            hoursSince(Swap)           since its last such event (daysSince in days; no event: its last action)
            usualGap()                 its own usual gap between actions, in hours
            ago({LP now}, 7d)          a column as it stood that long ago
            peak({LP now}, 30d)        the most a column was over the period
          --formula "Volume 7d=sum(Volume, 7d)"
          --formula "Vs 30d peak=({LP now} / peak({LP now}, 30d) - 1) * 100; show pct"
          Periods are 1h to 90d. Such a column is worked out when users are read, not kept on their rows: it
          shows on the group's page and sorts there, and an alert's rule names it ({Volume 7d} < 1000), but a
          group cannot rank by it (--rank) or be cut by it (--when), and user list cannot --sort or --total by
          it. It is a dash where the history kept is too short for it.
--status  a category: the first option whose rule holds; one with no rule, last, is the rest:
          --status "Tier: Whale={Volume} > 1000000; Other".
--rank    the number the group's users are ranked by, largest first (one of its own, or Transactions, In, Out,
          Contracts). With none it ranks by nothing and lists its users most recently active first (user update
          <Group> --rank none takes a rank off).
--when    the rule a user is in the group by, over numbers by label in braces. Only for a group cut from numbers
          that are there already: contract-dev user create Whales --when "{Volume} > 1000000" --rank Volume.
--show    the numbers the group's page shows, in order. With none: the ones made with it.
--detail  numbers a user's page shows for the group that its list does not, in order (as a table's --detail).
          A sum over a table's field may end in "by <field>" (a sum written from scratch in "; by <field>") to keep it apart by a field of its records too: a
          user's page then shows its parts now against before (--sum "Volume=usd from table:Swaps by id"). When the
          field holds a table's row ids, "by <field> in table:<name>" names each part for its row and links it
          (--sum "LP deposited=each Deposited; …; field pool=keccak(k0, k1, kf, ks, kh); value …; by pool in table:Pools").

${USERS_OUTSIDE_READS ? TRACKED_HELP : ''}New, Active and Dormant are groups every workspace has (first activity in the last 24 hours; last activity in the
last 7 days; none for longer). Event counts and sums reach as far back as the workspace's history; a --column is
the chain now. Add --json for everything.
`;

/** The group the addresses tracked themselves are kept in. */
const WATCHLIST = 'Watchlist';
const BUILT_IN_GROUPS = ['New', 'Active', 'Dormant'];
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
const uniq = (list: string[]): string[] => list.filter((x, i) => list.findIndex((y) => same(x, y)) === i);

/** The server's own words for a group, in the command's: a note or a refusal that says "segment" would name a thing this command has no word for. */
const said = (text: string): string =>
  text
    .replace(/\bsegments\b/g, 'groups')
    .replace(/\bsegment\b/g, 'group')
    .replace(/\bSegments\b/g, 'Groups')
    .replace(/\bSegment\b/g, 'Group')
    .replace(/define_users priority names it\./g, 'contract-dev user track <Group> --top <N> names it.')
    .replace(/\bdefine_users\b/g, 'contract-dev user create');

/** A tool's answer, its refusals reworded. */
async function tool<T = Record<string, unknown>>(name: string, input: Record<string, unknown>): Promise<T> {
  try {
    return await runTool<T>(requireAuth(), name, input);
  } catch (e) {
    if (e instanceof Error) e.message = said(e.message);
    throw e;
  }
}

const sayState = (r: Record<string, unknown>): void => {
  if (typeof r.pending === 'string') console.log(said(r.pending));
  else if (typeof r.users === 'number') console.log(`${r.users.toLocaleString('en-US')} user${r.users === 1 ? '' : 's'}${typeof r.reads === 'number' ? ` · ${r.reads.toLocaleString('en-US')} read${r.reads === 1 ? '' : 's'} made` : ''}`);
  for (const n of [...((r.defineNotes as string[] | undefined) ?? []), ...((r.notes as string[] | undefined) ?? [])]) console.log(said(n));
  if (typeof r.url === 'string') console.log(r.url);
};

/** What the workspace has made, as describe_users answers it. */
interface Made {
  who: string[];
  counts: string[];
  sums: string[];
  columns: string[];
  formulas: string[];
  statuses: string[];
  /** The groups a rule makes, read back from the server's clauses. */
  groups: Group[];
  /** The groups made by hand: lists of addresses. */
  lists: string[];
  /** Every number's label, the built-in ones among them. */
  labels: string[];
  /** The tracked set's lines as kept, in order; empty when nothing is tracked by name. */
  tracked: string[];
  raw: Record<string, unknown>;
}

async function made(): Promise<Made> {
  const r = await tool('describe_users', {});
  const words = (r.words ?? {}) as Record<string, string[] | undefined>;
  const list = (key: string): string[] => (Array.isArray(words[key]) ? (words[key] as string[]) : []);
  const numbers = { counts: list('counts'), sums: list('sums'), columns: list('columns'), formulas: list('formulas'), statuses: list('statuses') };
  const own = [
    ...numbers.counts.map((c) => clauseLabel('count', c)),
    ...numbers.sums.map((c) => clauseLabel('sum', c)),
    ...numbers.columns.map((c) => clauseLabel('column', c)),
    ...numbers.formulas.map((c) => clauseLabel('formula', c)),
    ...numbers.statuses.map((c) => clauseLabel('status', c)),
  ].filter((l): l is string => !!l);
  return {
    who: Array.isArray(r.who) ? (r.who as string[]) : [],
    ...numbers,
    groups: list('segments').flatMap((c) => parseGroup(c) ?? []),
    lists: ((r.segments as { name: string; source?: string }[] | undefined) ?? []).filter((s) => s.source === 'list').map((s) => s.name),
    labels: [...own, ...((r.builtIn as string[] | undefined) ?? [])],
    tracked: Array.isArray(r.priority) ? (r.priority as string[]) : [],
    raw: r,
  };
}

type Found = { kind: 'rule'; group: Group } | { kind: 'list'; name: string } | { kind: 'built-in'; name: string } | null;
function findGroup(m: Made, name: string): Found {
  const rule = m.groups.find((g) => same(g.name, name));
  if (rule) return { kind: 'rule', group: rule };
  const list = m.lists.find((l) => same(l, name));
  if (list) return { kind: 'list', name: list };
  const builtIn = BUILT_IN_GROUPS.find((b) => same(b, name));
  return builtIn ? { kind: 'built-in', name: builtIn } : null;
}
const groupNames = (m: Made): string => {
  const names = [...m.groups.map((g) => g.name), ...m.lists];
  return names.length > 0 ? `Groups: ${names.join(', ')}.` : 'No group is made yet: contract-dev user create <Group> --who <Event>.<field>.';
};

/** The one name a command is given; a name of several words goes in quotes. */
function nameOf(flags: ParsedFlags, command: string, example: string): string {
  const given = flags._ as string[];
  if (given.length === 0) throw new Error(`Missing the group: contract-dev user ${command} ${example}.`);
  if (given.length > 1) throw new Error(`user ${command} takes one group; "${given.join(' ')}" is ${given.length} words (a name with a space goes in quotes).`);
  return given[0].trim();
}

const GROUP_FLAGS = ['type', 'who', 'on', 'count', 'sum', 'column', 'formula', 'status', 'rank', 'when', 'show', 'detail', 'value', 'json'] as const;

const TYPE_MEANS = 'traders (its users do something, and trade elsewhere too: judged by how often they act; where else they trade and what they hold is looked up), holders (they hold something: judged by what they hold; what they hold elsewhere is looked up) or other (neither: judged by how often they act; nothing is looked up elsewhere)';

/** The flag a group said how it is judged with before it said its type: refused with the word to use. */
function noJudge(flags: ParsedFlags): void {
  if (flags.judge !== undefined) throw new Error(`--judge is gone: a group says what it is of with --type, ${TYPE_MEANS}.`);
}

/** The group's type as given: one of the three, or nothing when the flag is not there. */
function typeOf(flags: ParsedFlags): GroupType | undefined {
  const given = value(flags, 'type');
  if (given === undefined) return undefined;
  const type = GROUP_TYPES.find((t) => t === given.trim().toLowerCase());
  if (!type) throw new Error(`--type takes ${TYPE_MEANS}.`);
  return type;
}

/** A flag's values, each needing one. */
function values(flags: ParsedFlags, name: string): string[] {
  const got = flagAll(flags, name);
  if (got.includes('true')) throw new Error(`--${name} needs a value (contract-dev user help shows its form).`);
  return got;
}
function value(flags: ParsedFlags, name: string): string | undefined {
  const got = flag(flags, name);
  if (got === 'true') throw new Error(`--${name} needs a value (contract-dev user help shows its form).`);
  return got;
}

/** The numbers a command makes: the server's clauses for them, and their labels in the order given. */
function numbersOf(flags: ParsedFlags): { input: Record<string, string[]>; labels: string[]; counts: { event: string; label: string }[] } {
  const counts = values(flags, 'count').map(countClause);
  const sums = values(flags, 'sum').map(sumClause);
  const columns = values(flags, 'column');
  const formulas = values(flags, 'formula');
  const statuses = values(flags, 'status');
  const labels = [
    ...counts.map((c) => clauseLabel('count', c)),
    ...sums.map((c) => clauseLabel('sum', c)),
    ...columns.map((c) => labelOf(c, 'column')),
    ...formulas.map((c) => labelOf(c, 'formula')),
    ...statuses.map((c) => labelOf(c, 'status')),
  ].filter((l): l is string => !!l);
  const input: Record<string, string[]> = {};
  if (counts.length) input.counts = counts;
  if (sums.length) input.sums = sums;
  if (columns.length) input.columns = columns;
  if (formulas.length) input.formulas = formulas;
  if (statuses.length) input.statuses = statuses;
  return { input, labels, counts: counts.flatMap((c) => countOf(c) ?? []) };
}

/** The who lines a command gives, under its --on. */
function whoOf(flags: ParsedFlags): string[] {
  const on = value(flags, 'on');
  const who = values(flags, 'who').map((w) => whoClause(w, on));
  if (on && who.length === 0) throw new Error('--on narrows the --who lines given with it: add one (--who Swap.sender --on group:Pools).');
  return who;
}

/**
 * The count each of these events' users are told by: one given now, else one the workspace has, else one made here
 * (Swaps for Swap). A group with no rule of its own reads them: a user is in it once it did any of these.
 */
function countsFor(events: string[], m: Made, numbers: ReturnType<typeof numbersOf>): string[] {
  const have = m.counts.flatMap((c) => countOf(c) ?? []);
  return events.map((event) => {
    const known = numbers.counts.find((c) => c.event === event) ?? have.find((c) => c.event === event);
    if (known) return known.label;
    const label = autoCountLabel(event);
    numbers.input.counts = [...(numbers.input.counts ?? []), `${event}:${/\s/.test(label) ? `"${label}"` : label}`];
    return label;
  });
}

/** A rule's numbers must be there: the one missing is named, with the ones that are. */
function checkRule(rule: string, known: string[]): void {
  const missing = ruleRefs(rule).filter((ref) => !known.some((k) => same(k, ref)));
  if (missing.length > 0) throw new Error(`No number is called ${missing.join(' or ')}. You have: ${known.length ? known.join(', ') : 'none'}. Make one with --count or --sum on this command.`);
}

const listOf = (text: string | undefined): string[] | undefined =>
  text === undefined
    ? undefined
    : text
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);

/** A group as it now stands, in the command's own flags. */
function sayGroup(g: Group, indent = '  '): void {
  if (g.type) console.log(`${indent}Type        ${g.type}`);
  console.log(`${indent}In it when  ${g.when}`);
  if (g.rank) console.log(`${indent}Ranked by   ${g.rank}`);
  if (g.show?.length) console.log(`${indent}Shows       ${g.show.join(', ')}`);
  if (g.detail?.length) console.log(`${indent}Its page    ${g.detail.join(', ')}`);
}
const savedGroup = (r: Record<string, unknown>, name: string): Group | null => {
  const clauses = ((r.saved ?? {}) as { segments?: string[] }).segments ?? [];
  return clauses.flatMap((c) => parseGroup(c) ?? []).find((g) => same(g.name, name)) ?? null;
};

async function create(args: string[]): Promise<unknown> {
  const flags = parseFlags(args);
  noJudge(flags);
  onlyFlags(flags, 'user create', GROUP_FLAGS);
  const name = nameOf(flags, 'create', 'Traders --who Swap.sender');
  if (ADDRESS.test(name)) throw new Error(USERS_OUTSIDE_READS ? 'A group takes a name, not an address. To follow an address: contract-dev user track 0x….' : 'A group takes a name, not an address. A list of addresses is contract-dev user import 0x… --as <Group>.');
  const m = await made();
  const there = findGroup(m, name);
  if (there?.kind === 'rule') throw new Error(`${there.group.name} is made already: change it with contract-dev user update ${shell(there.group.name)}, or take it out first (contract-dev user delete ${shell(there.group.name)}).`);
  if (there?.kind === 'list') throw new Error(`${there.name} is a list of addresses already: add to it with contract-dev user import … --as ${shell(there.name)}, or pick another name.`);
  if (there?.kind === 'built-in') throw new Error(`${there.name} is a group every workspace has already (${BUILT_IN_GROUPS.join(', ')}); pick another name.`);
  const type = typeOf(flags);
  if (!type) throw new Error(`Missing --type (what kind of user ${name} is of): --type ${TYPE_MEANS}.`);
  const who = whoOf(flags);
  const numbers = numbersOf(flags);
  let when = value(flags, 'when');
  // the counts its events' users are told by come first on its page, in the order its who lines are given
  let told: string[] = [];
  if (when === undefined) {
    if (who.length === 0) throw new Error(`Say who is in ${name}: --who <Event>.<field> (the event field that names them: --who Swap.sender), or --when "<rule>" over numbers that are there already.`);
    told = countsFor(uniq(who.map(whoEvent)), m, numbers);
    when = impliedRule(told);
  } else checkRule(when, [...m.labels, ...numbers.labels]);
  const rank = value(flags, 'rank');
  if (type === 'holders' && !rank) throw new Error(`A group of holders is judged on what each holds: say which number that is with --rank <Label> (--rank Supplied).`);
  const own = uniq([...told, ...numbers.labels]);
  const detail = listOf(value(flags, 'detail'));
  const group: Group = { name, when, show: listOf(value(flags, 'show')) ?? (own.length > 0 ? own : undefined), ...(detail?.length ? { detail } : {}), ...(rank ? { rank } : {}), type };
  const worth = value(flags, 'value');
  const r = await tool('define_users', { mode: 'update', ...(who.length ? { who } : {}), ...numbers.input, segments: [groupClause(group)], ...(worth !== undefined ? { value: worth } : {}) });
  console.log(`Created ${name}`);
  sayGroup(savedGroup(r, name) ?? group);
  if (USERS_OUTSIDE_READS) console.log(`Track its largest: contract-dev user track ${shell(name)} --top 100`);
  sayState(r);
  return r;
}

async function update(args: string[]): Promise<unknown> {
  const flags = parseFlags(args);
  noJudge(flags);
  onlyFlags(flags, 'user update', [...GROUP_FLAGS, 'remove']);
  const name = nameOf(flags, 'update', 'Traders --rank Volume');
  const m = await made();
  const there = findGroup(m, name);
  if (!there) throw new Error(`No group is called ${name}. ${groupNames(m)}`);
  if (there.kind === 'list') throw new Error(`${there.name} is a list of addresses: who is in it changes with contract-dev user import … --as ${shell(there.name)} [--replace]; a list has no rule or rank to change.`);
  if (there.kind === 'built-in') throw new Error(`${there.name} is a group every workspace has, as it is. Make one of your own: contract-dev user create <Group> --who <Event>.<field>.`);
  const g = there.group;
  const who = whoOf(flags);
  const numbers = numbersOf(flags);
  const remove = values(flags, 'remove');
  const gone = (label: string) => remove.some((r) => same(r, label));
  const told = who.length > 0 ? countsFor(uniq(who.map(whoEvent)), m, numbers) : [];
  const notes: string[] = [];
  let when = value(flags, 'when');
  if (when !== undefined) checkRule(when, [...m.labels, ...numbers.labels]);
  else if (told.length > 0 && isImpliedRule(g.when)) when = impliedRule(uniq([...ruleRefs(g.when), ...told]));
  else {
    when = g.when;
    if (told.length > 0) notes.push(`Who is in ${g.name} is still its own rule (${g.when}): say --when to change it.`);
  }
  const rank = value(flags, 'rank');
  const type = typeOf(flags);
  const given = listOf(value(flags, 'show'));
  // its page keeps what it showed and takes what is added: with no list of its own it showed the numbers its rule reads
  const added = uniq([...told, ...numbers.labels]);
  const shown = given ?? (added.length > 0 || remove.length > 0 ? uniq([...(g.show ?? ruleRefs(g.when)), ...added]).filter((l) => !gone(l)) : g.show);
  // a type said now replaces what stood for one before groups said theirs (the server's older judge clause)
  // what only a user's page shows: the list given replaces the old one; a number taken out leaves it too
  const detail = (listOf(value(flags, 'detail')) ?? g.detail)?.filter((l) => !gone(l));
  const next: Group = { name: g.name, when, ...(shown?.length ? { show: shown } : {}), ...(detail?.length ? { detail } : {}), ...((rank ?? g.rank) && rank !== 'none' ? { rank: rank ?? g.rank } : {}), ...((type ?? g.type) ? { type: type ?? g.type } : {}), ...(!type && g.judge ? { judge: g.judge } : {}) };
  if (next.type === 'holders' && !next.rank) throw new Error(`A group of holders is judged on what each holds: say which number that is with --rank <Label>.`);
  const worth = value(flags, 'value');
  if (who.length === 0 && Object.keys(numbers.input).length === 0 && remove.length === 0 && worth === undefined && groupClause(next) === groupClause(g)) {
    throw new Error(`Nothing to change: pass a number to add (--sum Fees=Swap.fee), what its user page shows (--detail Fees), its rank (--rank Volume), its type (--type holders), its rule (--when "…"), or --remove <Label>.`);
  }
  const r = await tool('define_users', { mode: 'update', ...(who.length ? { who } : {}), ...numbers.input, segments: [groupClause(next)], ...(remove.length ? { remove } : {}), ...(worth !== undefined ? { value: worth } : {}) });
  console.log(`Updated ${g.name}`);
  sayGroup(savedGroup(r, g.name) ?? next);
  for (const n of notes) console.log(n);
  sayState(r);
  return r;
}

/** Take out a group (a rule's, or a list), a number by its label, or an event's who line. */
async function remove(args: string[]): Promise<unknown> {
  const flags = parseFlags(args);
  onlyFlags(flags, 'user delete', ['json']);
  const names = (flags._ as string[]).map((n) => n.trim()).filter(Boolean);
  if (names.length === 0) throw new Error('Missing what to delete: a group (contract-dev user delete Traders), a number by its label, or an event to drop its --who line.');
  const m = await made();
  const own = m.labels.filter((l) => !((m.raw.builtIn as string[] | undefined) ?? []).includes(l));
  const events = uniq(m.who.map(whoEvent));
  const lists: string[] = [];
  const rest: string[] = [];
  const done: string[] = [];
  for (const name of names) {
    const there = findGroup(m, name);
    const number = own.find((l) => same(l, name));
    const event = events.find((e) => same(e, name));
    if (there?.kind === 'built-in') throw new Error(`${there.name} is a group every workspace has; it cannot be taken out.`);
    if (there && number) throw new Error(`${name} is both a group and a number, and taking it out by name would take both. Nothing was removed.`);
    if (there?.kind === 'list') {
      lists.push(there.name);
      done.push(`${there.name} (a list)`);
    } else if (there?.kind === 'rule') {
      rest.push(there.group.name);
      done.push(`${there.group.name} (a group)`);
    } else if (number) {
      rest.push(number);
      done.push(`${number} (a number)`);
    } else if (event) {
      rest.push(event);
      done.push(`${event} (its --who line)`);
    } else throw new Error(`Nothing is called ${name}. ${groupNames(m)}${own.length ? ` Numbers: ${own.join(', ')}.` : ''}`);
  }
  let r: Record<string, unknown> = {};
  // a list's line of the tracked set goes with it, ahead of the list (a rule group's the server drops itself)
  const tracked = m.tracked.filter((line) => !lists.some((l) => same(l, trackGroup(line))));
  if (rest.length > 0 || tracked.length !== m.tracked.length) r = await tool('define_users', { mode: 'update', ...(rest.length ? { remove: rest } : {}), ...(tracked.length !== m.tracked.length ? { priority: tracked } : {}) });
  for (const list of lists) r = await tool('import_users', { segment: list, remove: true });
  console.log(`Removed ${done.join(', ')}`);
  sayState(r);
  return r;
}

/** The tracked users: how many are in of how many the plan allows, and each line as it fared. */
function sayTracked(raw: Record<string, unknown>): void {
  const set = raw.prioritySet as { users?: number; limit?: number; lines?: string[]; declared?: boolean } | undefined;
  if (!set || typeof set.users !== 'number') return;
  console.log(`Tracked users: ${set.users.toLocaleString('en-US')} of ${Number(set.limit).toLocaleString('en-US')}`);
  for (const line of set.lines ?? []) console.log(`  ${said(line)}`);
  if (!set.declared) console.log('  Nothing is tracked by name: the top of each ranked group, taking turns. Name one: contract-dev user track <Group> --top 100');
}

async function track(args: string[]): Promise<unknown> {
  const flags = parseFlags(args);
  onlyFlags(flags, 'user track', ['top', 'by', 'json']);
  const given = (flags._ as string[]).map((n) => n.trim()).filter(Boolean);
  const m = await made();
  if (given.length === 0) {
    if (flag(flags, 'top') !== undefined || flag(flags, 'by') !== undefined) throw new Error('Missing the group: contract-dev user track Traders --top 100.');
    sayTracked(m.raw);
    if (typeof m.raw.url === 'string') console.log(m.raw.url);
    return m.raw;
  }
  const others = (group: string) => m.tracked.filter((line) => !same(trackGroup(line), group));
  const wasNamed = m.tracked.length > 0;
  const before = 'Until now the top of every ranked group was tracked, taking turns. From here only what is tracked by name is.';
  if (given.some((g) => ADDRESS.test(g))) {
    // addresses themselves: kept in one group of their own, which the set takes first
    if (!given.every((g) => ADDRESS.test(g))) throw new Error('Track addresses or a group in one command, not both: contract-dev user track 0x… 0x…, then contract-dev user track Traders --top 100.');
    if (flag(flags, 'top') !== undefined || flag(flags, 'by') !== undefined) throw new Error('--top and --by go with a group; addresses given themselves are all tracked.');
    if (m.groups.some((g) => same(g.name, WATCHLIST))) throw new Error(`${WATCHLIST} is a group with a rule here, so addresses cannot be kept in it. Put them in a list of your own and track that: contract-dev user import 0x… --as Followed, then contract-dev user track Followed.`);
    const added = await tool('import_users', { segment: WATCHLIST, addresses: given.map((g) => g.toLowerCase()) });
    const first = m.tracked[0] !== undefined && same(trackGroup(m.tracked[0]), WATCHLIST);
    const r = first ? added : await tool('define_users', { mode: 'update', priority: [WATCHLIST, ...others(WATCHLIST)] });
    console.log(`Tracking ${given.length === 1 ? given[0] : `${given.length} addresses`} · ${Number(added.total).toLocaleString('en-US')} in ${WATCHLIST}`);
    if (!wasNamed) console.log(before);
    sayTracked((await made()).raw);
    sayState(first ? added : r);
    return r;
  }
  if (given.length > 1) throw new Error(`user track takes one group at a time; "${given.join(' ')}" is ${given.length} words (a name with a space goes in quotes).`);
  const there = findGroup(m, given[0]);
  if (!there) throw new Error(`No group is called ${given[0]}. ${groupNames(m)}`);
  const name = there.kind === 'rule' ? there.group.name : there.name;
  const top = value(flags, 'top');
  if (top !== undefined && !/^[1-9][\d,]*$/.test(top)) throw new Error('--top takes a whole number: --top 100.');
  const by = value(flags, 'by');
  const line = trackClause({ group: name, ...(top !== undefined ? { top: Number(top.replace(/,/g, '')) } : {}), ...(by ? { by } : {}) });
  // its own line changes where it stands; a group tracked for the first time goes after the ones there
  const at = m.tracked.findIndex((l) => same(trackGroup(l), name));
  const lines = at >= 0 ? m.tracked.map((l, i) => (i === at ? line : l)) : [...m.tracked, line];
  const r = await tool('define_users', { mode: 'update', priority: lines });
  console.log(`Tracking ${name}${top !== undefined ? `, its largest ${Number(top.replace(/,/g, '')).toLocaleString('en-US')}${by ? ` by ${by}` : ''}` : ', all of it'}`);
  if (!wasNamed) console.log(before);
  sayTracked((await made()).raw);
  sayState(r);
  return r;
}

async function untrack(args: string[]): Promise<unknown> {
  const flags = parseFlags(args);
  onlyFlags(flags, 'user untrack', ['json']);
  const given = (flags._ as string[]).map((n) => n.trim()).filter(Boolean);
  if (given.length === 0) throw new Error('Missing the group or addresses to stop tracking: contract-dev user untrack Traders, or contract-dev user untrack 0x….');
  const m = await made();
  const addresses = given.filter((g) => ADDRESS.test(g)).map((g) => g.toLowerCase());
  const groups = given.filter((g) => !ADDRESS.test(g));
  let lines = m.tracked;
  for (const name of groups) {
    if (!lines.some((l) => same(trackGroup(l), name))) throw new Error(`${name} is not tracked by name. ${lines.length ? `Tracked: ${lines.join(' · ')}.` : 'Nothing is: the top of each ranked group is tracked, taking turns.'}`);
    lines = lines.filter((l) => !same(trackGroup(l), name));
  }
  let r: Record<string, unknown> = {};
  let left: number | null = null;
  if (addresses.length > 0) {
    if (!m.lists.some((l) => same(l, WATCHLIST))) throw new Error('No address is tracked by itself. One tracked as part of a group stays while the group is: contract-dev user untrack <Group>.');
    const dropped = await tool('import_users', { segment: WATCHLIST, addresses, drop: true });
    left = Number(dropped.total ?? 0);
    r = dropped;
    // the last one out: the list goes, and its line with it
    if (left === 0) lines = lines.filter((l) => !same(trackGroup(l), WATCHLIST));
  }
  if (lines.length !== m.tracked.length) r = await tool('define_users', { mode: 'update', priority: lines });
  if (left === 0) r = await tool('import_users', { segment: WATCHLIST, remove: true });
  console.log(`Stopped tracking ${[...groups, ...(addresses.length ? [addresses.length === 1 ? addresses[0] : `${addresses.length} addresses`] : [])].join(', ')}`);
  sayTracked((await made()).raw);
  sayState(r);
  return r;
}

/** Everything made, in the words it is made with: who a user is, the numbers, the groups, the tracked users. */
function sayMade(m: Made, counts: Map<string, number>): void {
  const flagLine = (name: string, text: string) => console.log(`  --${name} ${shell(text)}`);
  console.log('A user is:');
  for (const w of m.who) flagLine('who', w);
  if (m.counts.length + m.sums.length + m.columns.length + m.formulas.length + m.statuses.length > 0) {
    console.log('Numbers:');
    for (const c of m.counts) flagLine('count', countFlag(c));
    for (const c of m.sums) flagLine('sum', sumFlag(c));
    for (const c of m.columns) flagLine('column', c);
    for (const c of m.formulas) flagLine('formula', c);
    for (const c of m.statuses) flagLine('status', c);
  }
  const users = (name: string): string => (counts.has(name) ? ` · ${counts.get(name)!.toLocaleString('en-US')} user${counts.get(name) === 1 ? '' : 's'}` : '');
  if (m.groups.length + m.lists.length > 0) console.log('Groups:');
  for (const g of m.groups) console.log(`  ${g.name}${users(g.name)} · ${g.type ? `type ${g.type}` : 'no type said (contract-dev user update <Group> --type …)'} · when ${g.when}${g.rank ? ` · rank ${g.rank}` : ''}${g.show?.length ? ` · show ${g.show.join(', ')}` : ''}`);
  for (const l of m.lists) console.log(`  ${l}${users(l)} · a list of addresses`);
  if (typeof m.raw.value === 'string' && m.raw.value) console.log(`Value: ${m.raw.value}`);
}

const usd = (v: unknown): string => cell(byUnit(v, 'usd'));

/** What the figures cover: the window the event counts and sums reach back over, with the result's own words on it. */
const sayCoverage = (r: Record<string, unknown>): void => {
  const c = r.coverage as { coverage?: string; why?: string } | undefined;
  const line = coverageLine(c);
  // whole as of the last pass: what it says is how far back the event sums reach
  if (c?.coverage === 'complete' && c.why) console.log(line ? `${line} · ${c.why}` : c.why);
  else if (line) console.log(line);
};
/** The states --activity takes: the three every workspace has, then a group's own by how its users are judged (what they do; what they hold). */
const ACTIVITY_WORDS = ['New', 'Active', 'Dormant', 'Slowing', 'Quiet', 'Returned', 'Holding', 'Added', 'Shrinking', 'Left'];

/** What the states asked for mean, as the result words them: "Quiet = silent for more than 3 of its own usual gaps". */
const sayActivity = (r: Record<string, unknown>, only?: string[]): void => {
  const means = Object.entries((r.activityMeans ?? {}) as Record<string, string>).filter(([name]) => !only || only.includes(name));
  if (means.length > 0) console.log(means.map(([name, what]) => `${name} = ${what}`).join(' · '));
};
const count = (v: unknown): string => Number(v ?? 0).toLocaleString('en-US');

interface LineWords {
  token: string | null;
  chain: string;
  pool?: string;
  kind?: string;
  amount: number;
  usd: number | null;
}
interface HoldWords {
  where: string;
  positions?: string[];
  usd: number | null;
  lines?: LineWords[];
  moreLines?: number;
}
interface AppWords {
  app: string;
  actions: string[];
  users?: number;
  transactions: number;
  usd: number;
  lastUsed?: number | null;
}

const lineRow = (l: LineWords, indent = ''): string[] => [`${indent}${l.token ?? DASH}`, [l.kind, l.pool].filter(Boolean).join(' · ') || DASH, l.chain, cell(byUnit(l.amount, undefined)), usd(l.usd)];
const appRow = (a: AppWords, withUsers: boolean): string[] => [a.app, a.actions.join(', '), ...(withUsers ? [count(a.users)] : []), count(a.transactions), usd(a.usd), ...(withUsers ? [] : [a.lastUsed ? cell(byUnit(a.lastUsed, 'time')) : DASH])];

/** One user here and elsewhere: what it has in each, its positions here and the front ends it came through, then every other place its money sits and every other app it uses. */
function sayHolding(raw: unknown): void {
  if (typeof raw === 'string') {
    console.log(`\nHoldings: ${raw}`);
    return;
  }
  const h = raw as
    | {
        readAt?: number;
        protocolHere?: string;
        hereUsd?: number | null;
        elsewhereUsd?: number | null;
        shareHerePct?: number | null;
        walletOnly?: string;
        here?: { positions?: LineWords[]; frontEnds?: AppWords[] };
        elsewhere?: { walletUsd?: number; inProtocolsUsd?: number | null; debtUsd?: number | null; holds?: HoldWords[]; apps?: AppWords[]; recent?: { time: number; chain: string; type: string; app?: string; usd: number | null; moved: string[] }[] };
        transactionsSince?: number | null;
      }
    | undefined;
  if (!h) return;
  const here = h.protocolHere ?? 'Here';
  const since = h.transactionsSince ? ` · since ${cell(byUnit(h.transactionsSince, 'time'))}` : '';
  console.log(`\nHere and elsewhere · ${here} ${h.hereUsd == null ? 'unknown (no dollar position read here: not zero)' : usd(h.hereUsd)}${h.walletOnly ? '' : ` · Elsewhere ${usd(h.elsewhereUsd)}${h.shareHerePct != null ? ` · Share here ${h.shareHerePct.toFixed(1)}%` : ''}`} · Read ${cell(byUnit(h.readAt, 'time'))}`);
  if (h.walletOnly) console.log(h.walletOnly);
  const positions = h.here?.positions ?? [];
  if (positions.length > 0) {
    console.log(`\nPositions in ${here}`);
    for (const line of columnsTable(['Token', 'Position', 'Chain', 'Amount', 'Value'], positions.map((l) => lineRow(l)), '  ')) console.log(line);
  }
  const frontEnds = h.here?.frontEnds ?? [];
  if (frontEnds.length > 0) {
    console.log(`\nFront ends${since}`);
    for (const line of columnsTable(['App', 'Actions', 'Transactions', 'Volume', 'Last used'], frontEnds.map((a) => appRow(a, false)), '  ')) console.log(line);
  }
  const e = h.elsewhere ?? {};
  const holds = e.holds ?? [];
  if (holds.length > 0) {
    console.log(`\nHolds elsewhere · Wallet ${usd(e.walletUsd)} · In protocols ${usd(e.inProtocolsUsd)} · Debt ${usd(e.debtUsd)}`);
    const rows: string[][] = [];
    for (const p of holds) {
      rows.push([p.where, (p.positions ?? []).join(', ') || DASH, '', '', usd(p.usd)]);
      for (const l of p.lines ?? []) rows.push(lineRow(l, '  '));
      if (p.moreLines) rows.push([`  … ${p.moreLines} more`, '', '', '', '']);
    }
    for (const line of columnsTable(['Where', 'Positions', 'Chain', 'Amount', 'Value'], rows, '  ')) console.log(line);
  }
  const apps = e.apps ?? [];
  if (apps.length > 0) {
    console.log(`\nApps elsewhere${since}`);
    for (const line of columnsTable(['App', 'Actions', 'Transactions', 'Volume', 'Last used'], apps.map((a) => appRow(a, false)), '  ')) console.log(line);
  }
  const recent = e.recent ?? [];
  if (recent.length > 0) {
    console.log('\nTransactions elsewhere');
    for (const line of columnsTable(['When', 'Action', 'App', 'Chain', 'Moved', 'Value'], recent.map((m) => [cell(byUnit(m.time, 'time')), m.type, m.app ?? DASH, m.chain, m.moved.join(' · ') || DASH, usd(m.usd)]), '  ')) console.log(line);
  }
}

/** What a group's read users have here against elsewhere, what they hold and use elsewhere, and the front ends what they do here came through. */
function sayHoldings(r: Record<string, unknown>, segment: string | undefined): void {
  const read = Number(r.usersRead ?? 0);
  type Holder = { user: string; usd: number };
  const e = (r.elsewhere ?? {}) as {
    walletUsd?: number;
    inProtocolsUsd?: number;
    debtUsd?: number;
    tokens?: { token: string | null; chain: string; holders: number; usd: number | null }[];
    protocols?: { protocol: string; users: number; usd: number; positions: string[]; largestHolders?: Holder[] }[];
    idle?: { byChain?: { chain: string; users: number; usd: number }[]; tokens?: { token: string; holders: number; usd: number | null; chains: { chain: string; usd: number | null }[]; largestHolders?: Holder[] }[] };
    chains?: { chain: string; users: number; usd: number }[];
    apps?: AppWords[];
  };
  // who has the most of a thing, the first three: the address whole (it is what the next question is asked with)
  const holders = (list: Holder[] | undefined): string => (list ?? []).slice(0, 3).map((h) => `${h.user} ${usd(h.usd)}`).join(' · ') || DASH;
  console.log(`Holdings${segment ? ` · ${segment}` : ''} · ${count(read)} users read${r.usersInGroup != null ? ` of ${count(r.usersInGroup)}` : ''}${read > 0 ? ` · ${String(r.protocolHere ?? 'Here')} ${usd(r.hereUsd)} · Elsewhere ${usd(r.elsewhereUsd)} (wallets ${usd(e.walletUsd)}, in protocols ${usd(e.inProtocolsUsd)}, debt ${usd(e.debtUsd)})` : ''}`);
  if (typeof r.note === 'string') console.log(r.note);
  const since = r.transactionsSince ? ` · since ${cell(byUnit(r.transactionsSince, 'time'))}` : '';
  // every dollar the read users have, in exactly one of four places
  type Place = { usd?: number; users?: number; largest?: { name: string; usd: number }[] };
  const money = r.whereTheMoneyIs as { withYou?: Place; inOtherProtocols?: Place; idleInWallets?: Place; owed?: Place } | undefined;
  if (money && read > 0) {
    console.log('\nWhere their money is');
    const line = (label: string, p: Place | undefined): string[] => [label, usd(p?.usd), count(p?.users), (p?.largest ?? []).map((x) => `${x.name} ${usd(x.usd)}`).join(' · ') || DASH];
    for (const out of columnsTable(['Place', 'Dollars', 'Users', 'Largest'], [line(`With ${String(r.protocolHere ?? 'you')}`, money.withYou), line('In other protocols', money.inOtherProtocols), line('Idle in wallets', money.idleInWallets), line('Owed', money.owed)], '  ')) console.log(out);
  }
  const people = (r.priorityUsers ?? []) as { user: string; hereUsd: number | null; elsewhereUsd: number | null; shareHerePct: number | null; mostElsewhere?: { where: string; usd: number }; groups: string[]; lastActive: number | null }[];
  if (people.length > 0) {
    console.log('\nTracked users · most elsewhere first');
    // what a user has here that cannot be put in dollars is unknown, said as the word: a dash was read as nothing
    const known = (v: number | null): string => (v == null ? 'unknown' : usd(v));
    const rows = people.map((u) => [u.user, known(u.hereUsd), u.elsewhereUsd == null ? 'not read' : usd(u.elsewhereUsd), u.shareHerePct == null ? DASH : `${u.shareHerePct.toFixed(1)}%`, u.mostElsewhere ? `${u.mostElsewhere.where} ${usd(u.mostElsewhere.usd)}` : DASH, u.groups.join(', ') || DASH, u.lastActive ? cell(byUnit(u.lastActive, 'time')) : DASH]);
    for (const out of columnsTable(['User', 'Here', 'Elsewhere', 'Share here', 'Most elsewhere', 'Groups', 'Last activity'], rows, '  ')) console.log(out);
    if (r.morePriorityUsers) console.log(`  … ${count(r.morePriorityUsers)} more (--json for all)`);
  }
  type Named = string | { user: string; groups?: string[]; lastActive?: number | null; hereUsd?: number | null; elsewhereUsd?: number | null; columns?: Record<string, number> };
  const days = r.lastDays as { days?: number; newPriorityUsers?: Named[]; goneQuiet?: Named[]; biggestActions?: { user: string; event: string; of: string; usd: number; time: number; tx: string }[] } | undefined;
  if (days && read > 0) {
    console.log(`\nLast ${days.days ?? 7} days · ${count((days.newPriorityUsers ?? []).length)} new tracked users · ${count((days.goneQuiet ?? []).length)} gone quiet (no activity here in them)`);
    // each with what it is: its groups, when it was last active, its figures here, what it has here and elsewhere
    const who = (label: string, list: Named[] | undefined): void => {
      if (!list || list.length === 0) return;
      const rows = list.map((x) => (typeof x === 'string' ? [x, DASH, DASH, DASH, DASH, DASH] : [x.user, (x.groups ?? []).join(', ') || DASH, x.lastActive ? cell(byUnit(x.lastActive, 'time')) : DASH, Object.entries(x.columns ?? {}).map(([k, v]) => `${k} ${cell(byUnit(v, undefined))}`).join(' · ') || DASH, x.hereUsd == null ? 'unknown' : usd(x.hereUsd), x.elsewhereUsd == null ? 'not read' : usd(x.elsewhereUsd)]));
      for (const out of columnsTable([label, 'Groups', 'Last activity', 'Here', 'Here in dollars', 'Elsewhere'], rows, '  ')) console.log(out);
    };
    who('New tracked users', days.newPriorityUsers);
    who('Gone quiet', days.goneQuiet);
    const moves = days.biggestActions ?? [];
    if (moves.length > 0) for (const out of columnsTable(['Biggest actions', 'User', 'Amount', 'When', 'Transaction'], moves.map((m) => [`${m.event} (${m.of})`, m.user, usd(m.usd), cell(byUnit(m.time, 'time')), m.tx]), '  ')) console.log(out);
  }
  const idleChains = e.idle?.byChain ?? [];
  if (idleChains.length > 0) {
    console.log('\nIdle in wallets by chain');
    for (const line of columnsTable(['Chain', 'Users', 'Idle'], idleChains.map((c) => [c.chain, count(c.users), usd(c.usd)]), '  ')) console.log(line);
  }
  const idleTokens = e.idle?.tokens ?? [];
  if (idleTokens.length > 0) {
    console.log('\nIdle in wallets by token · every chain together');
    for (const line of columnsTable(['Token', 'Holders', 'Idle', 'Chains', 'Largest holders'], idleTokens.map((t) => [t.token, count(t.holders), usd(t.usd), t.chains.map((c) => `${c.chain} ${usd(c.usd)}`).join(', ') || DASH, holders(t.largestHolders)]), '  ')) console.log(line);
  }
  const tokens = idleTokens.length > 0 ? [] : (e.tokens ?? []);
  if (tokens.length > 0) {
    console.log('\nTokens elsewhere');
    for (const line of columnsTable(['Token', 'Chain', 'Holders', 'Held'], tokens.map((t) => [t.token ?? DASH, t.chain, count(t.holders), usd(t.usd)]), '  ')) console.log(line);
  }
  const protocols = e.protocols ?? [];
  if (protocols.length > 0) {
    console.log('\nProtocols elsewhere');
    for (const line of columnsTable(['Protocol', 'Positions', 'Users', 'Held', 'Largest holders'], protocols.map((p) => [p.protocol, p.positions.join(', '), count(p.users), usd(p.usd), holders(p.largestHolders)]), '  ')) console.log(line);
  }
  const apps = e.apps ?? [];
  if (apps.length > 0) {
    console.log(`\nApps elsewhere${since}`);
    for (const line of columnsTable(['App', 'Actions', 'Users', 'Transactions', 'Volume'], apps.map((a) => appRow(a, true)), '  ')) console.log(line);
  }
  const frontEnds = (r.frontEndsHere ?? []) as AppWords[];
  if (frontEnds.length > 0) {
    console.log(`\nFront ends${since}`);
    for (const line of columnsTable(['App', 'Actions', 'Users', 'Transactions', 'Volume'], frontEnds.map((a) => appRow(a, true)), '  ')) console.log(line);
  }
  const chains = e.chains ?? [];
  if (chains.length > 0) {
    console.log('\nChains elsewhere · wallets and protocols together');
    for (const line of columnsTable(['Chain', 'Users', 'Held'], chains.map((c) => [c.chain, count(c.users), usd(c.usd)]), '  ')) console.log(line);
  }
  if (typeof r.url === 'string') console.log(`\n${r.url}`);
}

async function show(args: string[]): Promise<unknown> {
  const flags = parseFlags(args);
  const address = (flags._ as string[])[0];
  // signed in before anything is checked or asked
  requireAuth();
  if (address) {
    if (!/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error(`Not an address: ${address}`);
    onlyFlags(flags, 'user show', ['event', 'order', 'page', 'json']);
    // one event of its actions, by time or by size, a page at a time
    const event = flag(flags, 'event');
    const order = flag(flags, 'order');
    const pageNo = flag(flags, 'page');
    if (event === 'true') throw new Error('--event takes an event\'s name: --event Swap.');
    if (order !== undefined && !['recent', 'oldest', 'largest', 'smallest'].includes(order)) throw new Error('--order takes recent, oldest, largest or smallest.');
    if (pageNo !== undefined && !/^[1-9]\d*$/.test(pageNo)) throw new Error('--page takes a page number: --page 2.');
    const actionsAsk = event || order || pageNo ? { ...(event ? { event } : {}), ...(order ? { order } : {}), ...(pageNo ? { page: Number(pageNo) } : {}) } : null;
    const r = await tool('query_users', { user: address, ...(actionsAsk ? { actions: actionsAsk } : {}) });
    if (r.found === false) {
      console.log(String(r.note ?? 'Not a user here.'));
      return r;
    }
    console.log(`${r.name ? `${String(r.name)} · ` : ''}${String(r.user)}${r.kind ? ` · ${String(r.kind)}` : ''}`);
    console.log(`First activity ${cell(byUnit(r.firstSeen, 'time'))} · Last activity ${cell(byUnit(r.lastSeen, 'time'))} · ${Number(r.transactions).toLocaleString('en-US')} transactions${Number(r.failed) > 0 ? ` (${Number(r.failed)} failed)` : ''} · In ${cell(byUnit(r.usdIn, 'usd'))} · Out ${cell(byUnit(r.usdOut, 'usd'))}`);
    const segments = (r.segments as string[] | undefined) ?? [];
    if (segments.length > 0) console.log(`Groups: ${segments.join(', ')}`);
    sayCoverage(r);
    const units = (r.units ?? {}) as Record<string, string>;
    const figure = (label: string, v: unknown): string => cell(byUnit(v, units[label] === 'usd' ? 'usd' : undefined));
    const columns = Object.entries((r.columns ?? {}) as Record<string, unknown>);
    if (columns.length > 0) {
      console.log('\nHere');
      for (const line of columnsTable(['Column', 'Value'], columns.map(([label, v]) => [label, figure(label, v)]), '  ')) console.log(line);
    }
    for (const [label, parts] of Object.entries((r.byContract ?? {}) as Record<string, { contract: string; value: unknown }[]>)) {
      if (parts.length < 2) continue;
      console.log(`\n${label} by contract`);
      for (const line of columnsTable(['Contract', label], parts.map((p) => [p.contract, figure(label, p.value)]), '  ')) console.log(line);
    }
    const actions = (r.actions ?? []) as { time: number; action: string; contract: string; amount: number | null; amountOf?: string; tx: string }[];
    const paged = r.actionsPage as { event?: string; order?: string; page: number; pages: number; total: number } | undefined;
    const counts = Object.entries((r.actionCounts ?? {}) as Record<string, number>);
    if (counts.length > 0) console.log(`\nActions here: ${counts.map(([e, n]) => `${e} ${count(n)}`).join(' · ')}${typeof r.actionsCover === 'string' ? `\n${r.actionsCover}` : ''}`);
    if (actions.length > 0) {
      console.log(paged ? `\nActivity · ${paged.event ?? 'Every event'} · ${paged.order ?? 'recent'} · page ${count(paged.page)} of ${count(paged.pages)} · ${count(paged.total)} in all` : `\nActivity · latest ${count(actions.length)}`);
      const rows = actions.map((a) => [cell(byUnit(a.time, 'time')), a.action, a.contract, a.amountOf ? `${figure(a.amountOf, a.amount)} ${a.amountOf}` : DASH, a.tx]);
      for (const line of columnsTable(['When', 'Action', 'Contract', 'Amount', 'Transaction'], rows, '  ')) console.log(line);
    }
    const ranks = (r.ranks ?? []) as { segment: string; rank: number; of: number; by: string }[];
    if (ranks.length > 0) console.log(`\nRanks: ${ranks.map((k) => `${k.segment} #${count(k.rank)} of ${count(k.of)} by ${k.by}`).join(' · ')}`);
    sayHolding(r.holdings);
    if (typeof r.url === 'string') console.log(`\n${r.url}`);
    return r;
  }
  const m = await made();
  const r = m.raw;
  // every address the groups name is a user: wallets, and the contracts and exchanges among them, said apart
  const kinds = (r.kinds ?? {}) as Record<string, number>;
  const apart = [`${count(r.wallets ?? r.people)} wallets`, ...(kinds.contract ? [`${count(kinds.contract)} contracts`] : []), ...(kinds.exchange ? [`${count(kinds.exchange)} exchanges`] : [])];
  console.log(`Users · ${count(r.users)} (${apart.join(', ')}) · Active ${count(r.active)} · New ${count(r.new)}${r.valueUsd != null ? ` · ${String(r.value)} ${cell(byUnit(r.valueUsd, 'usd'))}` : ''}`);
  sayActivity(r);
  sayCoverage(r);
  if (m.who.length === 0) console.log('No group is made yet, so the workspace has no users: contract-dev user create <Group> --who <Event>.<field>.');
  else sayMade(m, new Map(((r.segments as { name: string; count: number }[] | undefined) ?? []).map((s) => [s.name, s.count] as const)));
  sayTracked(r);
  for (const n of (r.notes as string[] | undefined) ?? []) console.log(said(n));
  console.log(r.syncedAt ? `Worked out ${cell(byUnit(Date.parse(String(r.syncedAt)) / 1000, 'time'))}` : 'The rows are being worked out.');
  if (typeof r.url === 'string') console.log(r.url);
  return r;
}

async function list(args: string[]): Promise<unknown> {
  const flags = parseFlags(args);
  const input: Record<string, unknown> = clausesFromFlags(flags);
  // the group is named after the command: contract-dev user list Traders
  if (flags.segment !== undefined) throw new Error('--segment is gone: name the group after list (contract-dev user list Traders).');
  const groups = (flags._ as string[]).map((n) => n.trim()).filter(Boolean);
  if (groups.length > 1) throw new Error(`user list takes one group; "${groups.join(' ')}" is ${groups.length} words (a name with a space goes in quotes).`);
  const segment = groups[0];
  if (segment) input.segment = segment;
  const kind = flag(flags, 'kind');
  if (kind !== undefined) {
    if (!['wallet', 'contract', 'exchange'].includes(kind)) throw new Error('--kind takes wallet, contract or exchange.');
    input.kind = kind;
  }
  const activity = flag(flags, 'activity');
  if (activity !== undefined) {
    const known = ACTIVITY_WORDS.find((a) => a.toLowerCase() === activity.toLowerCase());
    if (!known) throw new Error(`--activity takes ${ACTIVITY_WORDS.join(', ')}.`);
    input.activity = known;
  }
  if (flag(flags, 'holdings') === 'true') {
    if (!USERS_OUTSIDE_READS) throw new Error(NO_OUTSIDE_READS);
    const h = await tool('query_users', { ...(segment ? { segment } : {}), holdings: true });
    sayHoldings(h, segment);
    return h;
  }
  const r = await tool('query_users', input);
  const matched = Number(r.matched ?? 0);
  const returned = Number(r.returned ?? 0);
  const grouped = r.grouped as { by: string[]; measure: string } | undefined;
  const total = Number(r.total ?? matched);
  // who the rows are of ("dormant users in LPs"), how many there are, and how many a --where kept of them
  const of = `${input.activity ? `${String(input.activity).toLowerCase()} ` : ''}user${total === 1 ? '' : 's'}${segment ? ` in ${segment}` : ''}`;
  const kept = input.where && matched !== total ? ` · ${matched.toLocaleString('en-US')} match --where` : '';
  console.log(grouped ? `${matched} group${matched === 1 ? '' : 's'} by ${grouped.by.join(', ')} · ${grouped.measure} · over ${total.toLocaleString('en-US')} ${of}` : `${total.toLocaleString('en-US')} ${of}${kept}${returned < matched ? ` · showing ${returned}` : ''}`);
  const columns = (r.columns as { key: string; label: string; unit?: string }[] | undefined) ?? [];
  const named = [input.sort, input.where, ...((input.by as string[] | undefined) ?? [])].filter((x): x is string => typeof x === 'string');
  // the user first, then the value and the definition's own columns ahead of the built-in figures
  const builtIn = new Set(['user', 'kind', 'firstSeen', 'lastSeen', 'transactions', 'failed', 'usdIn', 'usdOut', 'contracts', 'segments', 'name']);
  // a group's own columns first, in its order; otherwise the definition's
  const shown = Array.isArray(r.show) ? (r.show as string[]) : null;
  const own = shown ?? columns.map((c) => c.key).filter((k) => !builtIn.has(k) && k !== 'value');
  printRows((r.rows as Record<string, unknown>[] | undefined) ?? [], columns, named, grouped?.by ?? ['user', 'kind', ...own, 'lastSeen', 'transactions', 'usdIn', 'usdOut']);
  sayActivity(r);
  sayCoverage(r);
  const totals = r.totals as Record<string, number | null> | undefined;
  if (totals) console.log(`Totals: ${Object.entries(totals).map(([k, v]) => `${k} ${v == null ? '—' : cell(byUnit(v, columns.find((c) => c.key === k)?.unit))}`).join(' · ')}`);
  for (const n of (r.notes as string[] | undefined) ?? []) console.log(said(n));
  if (typeof r.url === 'string') console.log(r.url);
  return r;
}

interface GroupWords {
  group: string;
  users: number;
  newLast24h: number | null;
  rankedBy: { column: string; unit: string } | null;
  total: number | null;
  top10SharePct: number | null;
  top: { user: string; name?: string; figure: number | null; sharePct: number | null; lastActiveInGroup?: number | null; lastActive?: number | null }[];
  biggestActions: { days: number; unit: string; actions: { user: string; event: string; amount: number; time: number; tx: string; sameTransaction?: { event: string; amount: number } }[] } | null;
}

/** Each group at once: its size, the number it ranks by added up, how much of it its ten largest hold, its largest users and its biggest actions of the last days. */
async function summary(args: string[]): Promise<unknown> {
  const flags = parseFlags(args);
  onlyFlags(flags, 'user summary', ['json']);
  const named = (flags._ as string[])[0];
  const r = await tool('query_users', { summary: true, ...(named ? { segment: named } : {}) });
  if (r.defined === false) {
    console.log(String(r.note ?? 'The workspace has no users definition.'));
    return r;
  }
  console.log(`Users · ${count(r.users)} · ${count(r.wallets)} wallets · New ${count(r.newLast24h)} (24h) · Active ${count(r.activeLast7d)} (7d)`);
  sayActivity(r);
  sayCoverage(r);
  // a figure in its group's own unit: dollars, a share, or the column's number as it is
  const figure = (v: number | null, unit: string | undefined): string => (v == null ? DASH : unit === 'usd' ? usd(v) : unit === 'pct' ? `${v.toFixed(1)}%` : cell(byUnit(v, undefined)));
  for (const g of (r.groups ?? []) as GroupWords[]) {
    const unit = g.rankedBy?.unit;
    const head = [`${g.group} · ${count(g.users)} user${g.users === 1 ? '' : 's'}`, g.newLast24h != null ? `${count(g.newLast24h)} new (24h)` : null, g.rankedBy ? `ranked by ${g.rankedBy.column}${unit === 'usd' ? ' (dollars)' : ''}` : 'no rank: most recently active first', g.rankedBy && g.total != null ? `total ${figure(g.total, unit)}` : null, g.top10SharePct != null ? `top 10 hold ${g.top10SharePct.toFixed(1)}%` : null];
    console.log(`\n${head.filter(Boolean).join(' · ')}`);
    if (g.top.length > 0) {
      const label = g.rankedBy?.column ?? 'Figure';
      const rows = g.top.map((u) => [u.name ? `${u.name} · ${u.user}` : u.user, ...(g.rankedBy ? [figure(u.figure, unit), u.sharePct == null ? DASH : `${u.sharePct.toFixed(1)}%`] : []), (u.lastActiveInGroup ?? u.lastActive) ? cell(byUnit(u.lastActiveInGroup ?? u.lastActive, 'time')) : DASH]);
      // when it last did what the group is about (its last swap, its last lock): its last activity of any kind can be later
      for (const line of columnsTable(['Top users', ...(g.rankedBy ? [label, 'Share'] : []), `Last ${g.group === 'All users' ? 'activity' : 'in this group'}`], rows, '  ')) console.log(line);
    }
    const moves = g.biggestActions?.actions ?? [];
    if (moves.length > 0) {
      // an action with another of the same user's beside it in the transaction says so: a withdrawal with a deposit of like size moved a position
      const rows = moves.map((m) => [m.event, m.user, figure(m.amount, g.biggestActions!.unit), cell(byUnit(m.time, 'time')), m.sameTransaction ? `${m.sameTransaction.event} ${figure(m.sameTransaction.amount, g.biggestActions!.unit)}` : DASH, m.tx]);
      for (const line of columnsTable([`Biggest actions · ${g.biggestActions!.days}d · sized when they happened`, 'User', 'Amount', 'When', 'Same transaction', 'Transaction'], rows, '  ')) console.log(line);
    }
  }
  if (typeof r.note === 'string') console.log(`\n${r.note}`);
  if (typeof r.url === 'string') console.log(r.url);
  return r;
}

async function importList(args: string[]): Promise<unknown> {
  const flags = parseFlags(args);
  if (flags.segment !== undefined) throw new Error('--segment is now --as: contract-dev user import <file|0x…> --as Partners.');
  onlyFlags(flags, 'user import', ['as', 'replace', 'json']);
  const group = flag(flags, 'as');
  if (!group || group === 'true') throw new Error('Missing --as (the group the addresses make): --as Partners.');
  const given = flags._ as string[];
  if (given.length === 0) throw new Error('Give a file of addresses, or the addresses themselves.');
  const addresses = new Set<string>();
  for (const g of given) {
    if (ADDRESS.test(g)) {
      addresses.add(g.toLowerCase());
      continue;
    }
    let text: string;
    try {
      text = readFileSync(g, 'utf8');
    } catch {
      throw new Error(`${g} is not an address and not a file that can be read.`);
    }
    // any layout: one a line, a CSV column, a JSON list
    for (const m of text.match(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g) ?? []) addresses.add(m.toLowerCase());
  }
  if (addresses.size === 0) throw new Error('No 0x addresses found in what was given.');
  if (addresses.size > 20_000) throw new Error(`${addresses.size.toLocaleString('en-US')} addresses: a group takes 20,000 at most in one import.`);
  const r = await tool('import_users', { segment: group, addresses: Array.from(addresses), ...(flag(flags, 'replace') === 'true' ? { replace: true } : {}) });
  console.log(`${String(r.segment)} · ${Number(r.added).toLocaleString('en-US')} added · ${Number(r.total).toLocaleString('en-US')} in the group`);
  if (USERS_OUTSIDE_READS) console.log(`Track them: contract-dev user track ${shell(String(r.segment))}`);
  sayState(r);
  return r;
}

/** A word this command had before 6.0.0: said once where it went, not kept as another name for it. */
const MOVED: Record<string, string> = {
  define: 'user define is gone: a group is made whole in one command, contract-dev user create <Group> --who <Event>.<field> [--sum <Label>=<Event>.<field>] [--rank <Label>] (contract-dev user help).',
  segment: 'user segment is gone: contract-dev user delete <Group> takes a group out, whichever way it was made.',
  segments: 'users segment is gone: contract-dev user delete <Group> takes a group out, whichever way it was made.',
};

/** `contract-dev user <verb>` */
export async function usersCommand(args: string[]): Promise<unknown> {
  const [sub, ...rest] = args;
  switch (sub) {
    case undefined:
    case 'list':
      return await list(sub === undefined ? args : rest);
    case 'show':
    case 'describe':
      return await show(rest);
    case 'summary':
      return await summary(rest);
    case 'create':
      return await create(rest);
    case 'update':
      return await update(rest);
    case 'delete':
    case 'rm':
      return await remove(rest);
    case 'remove':
      throw new Error(goneVerb('user', 'remove', 'delete', rest));
    case 'track':
      if (!USERS_OUTSIDE_READS) throw new Error(NO_OUTSIDE_READS);
      return await track(rest);
    case 'untrack':
      if (!USERS_OUTSIDE_READS) throw new Error(NO_OUTSIDE_READS);
      return await untrack(rest);
    case 'alert':
    case 'alerts':
      // 6.0.0, before release: an alert on users is an alert, made and kept where every alert is
      throw new Error('An alert on users is made with `contract-dev alert create "<name>" --on users:<Group> --when "<rule>"`, and listed, paused and deleted with `contract-dev alert` (try: alert help).');
    case 'brief':
      throw new Error('A group\'s week is a line of a report: `contract-dev report create "<name>" --users <Group> --day monday` (try: report help).');
    case 'import':
      return await importList(rest);
    case 'pin':
      return await pinCommand('users', rest);
    case 'unpin':
      return await pinCommand('users', rest, true);
    case 'refresh':
    case 'sync': {
      const r = await tool('refresh_users', {});
      sayState(r);
      return r;
    }
    case 'help':
    case '-h':
    case '--help':
      showHelp(HELP);
      return;
    default:
      if (MOVED[sub]) throw new Error(MOVED[sub]);
      if (sub.startsWith('--')) return await list(args);
      if (ADDRESS.test(sub)) return await show(args);
      throw unknownCommand('user', sub, ['list', 'show', 'summary', 'create', 'update', 'delete', 'import', 'pin', 'unpin', 'refresh']);
  }
}

export default usersCommand;
