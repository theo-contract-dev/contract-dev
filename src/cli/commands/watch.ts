import { goneCommand } from './gone';
import { readFileSync } from 'node:fs';
import { showContract } from './inspect';
import { parseFlags, flag, requirePositional, type ParsedFlags } from './_args';
import { requireChain } from '../data';
import { apiRequest, requireAuth, ResolvedAuth } from '../credentials';
import { runTool } from '../tools';
import { aboutFlag, addToBrief, sayBrief, type BriefAdded } from '../about';
import { fmtInt, plural, table } from '../view';
import { watchWalletCommand } from './wallets';
import { showHelp, unknownCommand } from './_help';

const HELP = `contract-dev watch — watch mainnet contracts (and wallets) on your workspace's dashboard

Usage:
  contract-dev watch <address> [flags]                 Watch a contract
  contract-dev watch wallet <address> [--chain <id>] [--name <label>] [--group <name>] [--about "<role>"]
                                                       Watch a wallet — an address with no code (try: wallet help)
  contract-dev watch <address>[=<name>]… [--chain <id>] [--group <name>] [--about "<role>"]
                                                       Watch several at once, each named, tagged into a group when one is named
  contract-dev contract [--chain <id>]                 List watched contracts: chain, address, name
  contract-dev rename <address> <name> [--chain <id>]  Rename a watched contract (clears with "")
  contract-dev contract set-abi <address> --abi <file> Set the ABI on a contract already watched (--clear removes it)
  contract-dev unwatch <address> [<address>…] [--chain <id>]   Stop watching one or several contracts (name or address)
  contract-dev contract show <address|name>            One contract at a glance: what it is, what it holds, its last 24h

Flags (watch <address>):
  --chain <id>     Chain the contract lives on, always said: an address is on every chain.
                   Names work: ethereum, arbitrum, base, optimism, polygon, bnb, monad, …
  --about "<role>" One or two sentences on what it does in the protocol, read from its source;
                   added to the workspace's brief (contract-dev workspace) under its name, or
                   the group's. An agent gives it, or --no-about in a setup that ends by
                   writing the whole brief; a person at a terminal may leave both out.
  --name <label>   Display name. Omit to use the app's name for the address, else the
                   token's name(), else its verified name; change it later with rename.
  --abi <file>     ABI for a contract the explorer holds no verified source for, or names
                   wrongly (a diamond verified with no events): a JSON array, or a Foundry /
                   Hardhat artifact (out/X.sol/X.json), or \`-\` to read stdin. Names its methods,
                   events and reverts across the app. Read ahead of the explorer's ABI, which
                   adds only what yours lacks. Change it later with \`contract set-abi\`, or in the app.

Flags (contract set-abi <address>):
  --abi <file>     The ABI to store, same two shapes as above; \`-\` reads stdin.
  --clear          Remove the stored ABI instead; the explorer's is read without it.
  --chain <id>     Disambiguate a contract watched on several chains.

Several addresses (or one with --group) go through the watch_contracts tool in one call: each is
detected, a wallet is skipped, and the rest are tagged into --group when one is named. Name each
one where it stands: 0xae7a…fE84=stETH, or "0x889e…F9B1=Withdrawal Queue" in quotes when the name
has spaces; an address with no name takes the explorer's. --abi goes with one address only.

  contract-dev watch 0xae7ab96520de3a18e5e111b5eaab095312d7fe84=stETH "0x889edc2edab5f40e902b864ad4d7ade8e412f9b1=Withdrawal Queue" --group Lido
\`contract-dev factory <address> --watch --group <name>\` does the same for everything a factory deployed.

Contracts are watched per (chain, address) — \`--chain\` disambiguates one watched
on several chains. Watched contracts appear on the home map and /contracts.
Requires \`contract-dev login\`.
`;

// The unified shape returned by the app's watchlist API: a contract or a wallet (accountType),
// each watched per (chain, address). The contract commands filter to contracts; `wallets`
// (./wallets) is the wallet side; rename and unwatch take either.
export interface WatchedAccount {
  id: string;
  chainId: number;
  chainIds: number[];
  address: string;
  accountType: 'contract' | 'wallet';
  name: string | null;
  contractType?: string | null;
  /** What the app detected it to be: erc20, erc4626, erc721, a proxy standard… */
  standards?: string[] | null;
}

interface Detection {
  accountType: 'contract' | 'wallet';
  detectedName: string | null;
  /** the app's own name for the address, offered ahead of the detected one (as the modal does) */
  labelName?: string | null;
  /** contracts: the explorer holds a verified ABI */
  hasAbi?: boolean;
  contractType: string | null;
}

// Chains by name as well as by id — the names the app uses, plus the usual short forms.
export const CHAIN_NAMES: Record<string, number> = {
  ethereum: 1, eth: 1, mainnet: 1,
  arbitrum: 42161, arb: 42161,
  avalanche: 43114, avax: 43114,
  sepolia: 11155111,
  base: 8453,
  optimism: 10, op: 10,
  polygon: 137, matic: 137,
  bnb: 56, bsc: 56,
  monad: 143,
  hyperevm: 999, hyperliquid: 999, hype: 999,
  plasma: 9745,
  arc: 5042,
  robinhood: 4663,
  unichain: 130,
  megaeth: 4326,
  linea: 59144,
  fraxtal: 252,
  blast: 81457,
  sei: 1329,
  celo: 42220,
  sonic: 146,
  stable: 988,
  mantle: 5000,
  gnosis: 100, xdai: 100,
  worldchain: 480, world: 480,
  berachain: 80094, bera: 80094,
  abstract: 2741,
  katana: 747474,
  ink: 57073,
  scroll: 534352,
  morph: 2818,
  soneium: 1868,
  zksync: 324, era: 324,
  flare: 14,
  tempo: 4217,
  boba: 288,
  rootstock: 30, rsk: 30,
  opbnb: 204,
  mode: 34443,
  citrea: 4114,
  zetachain: 7000, zeta: 7000,
};

export function parseChainId(raw: string, label: string): number {
  const byName = CHAIN_NAMES[raw.trim().toLowerCase()];
  if (byName) return byName;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${label} must be a chain id or a chain name (ethereum, arbitrum, avalanche, sepolia, …) — got: ${raw}`);
  }
  return value;
}

export function describeAccount(account: WatchedAccount): string {
  return account.name ? `${account.name} (${account.address})` : account.address;
}

// Resolve one watched account (a contract or a wallet) from an address (+ optional chain).
// Accounts are per-(chain, address), so --chain disambiguates. Shared by unwatch / rename and
// by the metric commands that name a subject; `kind` narrows to one side.
export async function findWatchedAccount(
  auth: ResolvedAuth,
  address: string,
  chainId: number | undefined,
  kind?: 'contract' | 'wallet',
): Promise<WatchedAccount> {
  const lower = address.toLowerCase();
  const { accounts } = await apiRequest<{ accounts: WatchedAccount[] }>(auth, 'GET', `/api/mainnet/accounts${kind ? `?accountType=${kind}` : ''}`);
  const matches = (accounts ?? []).filter(
    (a) => (kind === undefined || a.accountType === kind) && a.address.toLowerCase() === lower && (chainId === undefined || a.chainId === chainId),
  );
  if (matches.length === 0) {
    throw new Error(`No watched ${kind ?? 'contract or wallet'} found for ${address}${chainId !== undefined ? ` on chain ${chainId}` : ''}`);
  }
  if (matches.length > 1) {
    const chains = matches.map((m) => m.chainId).join(', ');
    throw new Error(`${address} is watched on chains ${chains}. Disambiguate with --chain.`);
  }
  return matches[0];
}

export async function watchCommand(args: string[]): Promise<unknown> {
  const [sub] = args;
  switch (sub) {
    case 'wallet':
      return await watchWalletCommand(args.slice(1));
    case 'wallets':
      throw new Error(goneCommand('watch wallets', `watch wallet ${args.slice(1).join(' ') || '<address> --chain <id>'}`, 'every command is its noun, singular.'));
    // 6.0.0: one word for each thing done to a contract. `watch <address>` starts, `unwatch` stops, `rename` names,
    // and `contracts` lists, shows and takes an ABI; the second spellings are answered with the first
    case 'list':
      throw new Error(goneCommand('watch list', 'contract', 'the watched contracts are listed by their own word.'));
    case 'add':
      throw new Error(goneCommand('watch add', `watch ${args.slice(1).join(' ') || '<address>'}`, 'watch takes the address itself.'));
    case 'rename':
      throw new Error(goneCommand('watch rename', `rename ${args.slice(1).join(' ') || '<address> <name>'}`, 'a contract is renamed with rename.'));
    case 'set-abi':
    case 'abi':
      throw new Error(goneCommand(`watch ${sub}`, `contract set-abi ${args.slice(1).join(' ') || '<address> --abi <file>'}`, 'an ABI is set under contracts.'));
    case 'remove':
    case 'rm':
      throw new Error(goneCommand(`watch ${sub}`, `unwatch ${args.slice(1).join(' ') || '<address>'}`, 'a contract stops being watched with unwatch.'));
    case 'help':
    case '-h':
    case '--help':
    case undefined:
      showHelp(HELP);
      return;
    default:
      return await addSubcommand(args);
  }
}

// --abi: a JSON array, or a Foundry / Hardhat artifact object carrying `abi`. Sent as compact
// array JSON; the API validates the fragments and stores it for the org.
//
// `-` reads stdin, so an artifact can be piped or narrowed on the way in:
//   contract-dev contract set-abi 0x… --abi -        < out/Thing.sol/Thing.json
//   jq '.abi' out/Thing.sol/Thing.json | contract-dev contract set-abi 0x… --abi -
// A file is the normal case. There is no flag that takes the ABI inline: a real one runs to
// tens of KB of braces and quotes, which no shell should be asked to carry.
function readAbiFile(file: string): string {
  let text: string;
  if (file === '-') {
    try {
      text = readFileSync(0, 'utf8');
    } catch (err) {
      throw new Error(`Could not read the ABI from stdin: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!text.trim()) throw new Error('No ABI on stdin. Pipe an artifact in, or pass --abi <file>.');
  } else {
    try {
      text = readFileSync(file, 'utf8');
    } catch (err) {
      throw new Error(`Could not read --abi file ${file}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const where = file === '-' ? 'The ABI on stdin' : `--abi file ${file}`;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${where} is not valid JSON`);
  }
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { abi?: unknown }).abi)
      ? (parsed as { abi: unknown[] }).abi
      : null;
  if (!arr || arr.length === 0) throw new Error(`${where} must be a JSON array, or an artifact with a non-empty "abi" array`);
  return JSON.stringify(arr);
}

/**
 * `contract-dev contract set-abi <address> --abi <file|-> [--chain <id>] [--clear]`
 *
 * The gap `watch --abi` left: that flag only ever applied to the call that STARTED the watch,
 * so a contract already being watched could only get an ABI through the app. This is the same
 * PATCH the app's settings panel sends.
 *
 * The server reads a pasted ABI AHEAD of the explorer's, which adds only what the paste lacks
 * (lib/map/abi getContractAbi, 2026-10-19). So this serves a contract the explorer holds no
 * verified source for, and a verified one it names wrongly (a diamond verified with no events).
 */
export async function setAbiCommand(args: string[]): Promise<WatchedAccount | void> {
  if (args[0] === 'help' || args[0] === '-h' || args[0] === '--help' || args[0] === undefined) {
    showHelp(HELP);
    return;
  }
  const flags = parseFlags(args);
  const positional = flags._ as string[];
  const address = requirePositional(positional, 0, 'address');
  const chainRaw = flag(flags, 'chain');
  const chainId = chainRaw === undefined ? undefined : parseChainId(chainRaw, '--chain');
  // A bare --flag comes back as the string 'true' from parseFlags, the way every other
  // boolean flag in the CLI reads it.
  const clear = flag(flags, 'clear') === 'true';
  const abiFile = flag(flags, 'abi');
  if (clear && abiFile) throw new Error('Pass --abi <file> or --clear, not both');
  if (!clear && !abiFile) throw new Error('Missing --abi: --abi <file> (or - for stdin), or --clear to remove the ABI.');
  // null clears the paste; the API then reads the explorer again for this contract.
  const abi = clear ? null : readAbiFile(abiFile as string);

  const auth = requireAuth();
  const target = await findWatchedAccount(auth, address, chainId);
  const { account } = await apiRequest<{ account: WatchedAccount }>(auth, 'PATCH', `/api/mainnet/accounts/${target.id}`, { abi });
  if (clear) console.log(`Removed the ABI on ${account.address}.`);
  else console.log(`ABI saved for ${account.address}. Its methods, events and reverts are named across the app.`);
  return account;
}

/** What the watch_contracts tool answers: a tally, with each address it skipped or could not watch. */
export interface WatchContractsResult {
  added: number;
  alreadyWatched: number;
  skipped: Array<{ address: string; reason: string }>;
  failed: Array<{ address: string; error: string }>;
  group: string | null;
  chainId: number;
  /** Given --about: whether its line went under the workspace's brief. */
  brief?: BriefAdded;
}

// Past this many addresses in one go, the tool wants it said twice.
const MANY = 25;

/** The tally on one line, then each skipped and failed address on its own. */
export function watchSummaryLines(r: WatchContractsResult): string[] {
  const skipped = r.skipped ?? [];
  const failed = r.failed ?? [];
  const lines = [`Watched ${fmtInt(r.added)} · already watched ${fmtInt(r.alreadyWatched)} · skipped ${fmtInt(skipped.length)} (not a contract) · failed ${fmtInt(failed.length)}`];
  for (const s of skipped) lines.push(`  skipped ${s.address} — ${s.reason}`);
  for (const f of failed) lines.push(`  failed ${f.address} — ${f.error}`);
  return lines;
}

// Several addresses, or one going into a group: one call to the watch_contracts tool, which
// detects each, skips wallets, tags the rest and answers with a tally.
/** `0xabc…=stETH` → the address and the name given with it; a bare address has none. */
export function splitNamed(arg: string): { address: string; name: string } {
  const m = /^(0x[0-9a-fA-F]{40})=([\s\S]*)$/.exec(arg.trim());
  return m ? { address: m[1], name: m[2].trim() } : { address: arg.trim(), name: '' };
}

async function watchMany(flags: ParsedFlags, args: string[], group: string | undefined, about: string | undefined): Promise<WatchContractsResult> {
  const chainId = requireChain(flags, args.length === 1 ? splitNamed(args[0]).address : 'each of these contracts');
  const name = flag(flags, 'name');
  const named = args.map(splitNamed);
  const addresses = named.map((n) => n.address);
  if (addresses.length > 1 && name !== undefined) throw new Error('--name names one contract; name several where they stand: 0xabc…=Name.');
  if (name !== undefined && name !== 'true' && !named[0].name) named[0].name = name;
  const names = named.map((n) => n.name);
  if (flag(flags, 'abi') !== undefined) throw new Error('--abi goes with one address; set it afterwards with `contract-dev contract set-abi`.');
  // the CLI is a person (or their agent) acting on purpose: the server's many-at-once check is for chat
  const r = await runTool<WatchContractsResult>(requireAuth(), 'watch_contracts', {
    chainId,
    addresses,
    ...(names.some(Boolean) ? { names } : {}),
    ...(group !== undefined ? { group } : {}),
    ...(addresses.length > MANY ? { confirmMany: true } : {}),
    // the tool adds the line under the brief itself, naming the group or each contract watched
    ...(about ? { about } : {}),
  });
  for (const line of watchSummaryLines(r)) console.log(line);
  sayBrief(r.brief);
  return r;
}

// The modal's flow: detect first (type + name), then add with the result as hints so the
// server classifies once. A wallet is refused here, before any row exists.
async function addSubcommand(args: string[]): Promise<(WatchedAccount & { brief?: BriefAdded }) | WatchContractsResult> {
  const flags = parseFlags(args);
  const positional = flags._ as string[];
  requirePositional(positional, 0, 'address');
  const group = flag(flags, 'group');
  if (group === 'true') throw new Error('--group needs a name');
  // an agent says what it is watching (or that it is skipping) before anything is watched
  const about = aboutFlag(flags, positional.length > 1 ? 'these contracts' : group !== undefined ? `the ${group} group` : 'this contract');
  if (positional.length > 1 || group !== undefined) return await watchMany(flags, positional, group, about);
  const { address, name: inline } = splitNamed(positional[0]);
  // a contract is watched per chain, and an address is on every chain: the chain is always said (2026-10-23)
  const chainId = requireChain(flags, address);
  const name = flag(flags, 'name') ?? (inline || undefined);
  const abiFile = flag(flags, 'abi');
  const abi = abiFile ? readAbiFile(abiFile) : undefined;

  const auth = requireAuth();
  const detected = await apiRequest<Detection>(auth, 'POST', '/api/mainnet/accounts/detect', { chainId, address });
  if (detected.accountType !== 'contract') {
    throw new Error(`${address} has no code on chain ${chainId} — it's a wallet. Watch it with \`contract-dev watch wallet ${address} --chain ${chainId}\`.`);
  }
  if (detected.hasAbi === false && !abi) {
    console.log(
      `No ABI found for ${address}. Pass --abi <artifact.json> to read its events and build tables and metrics on it, or add it later with \`contract-dev contract set-abi ${address} --chain ${chainId} --abi <artifact.json>\`.`,
    );
  }

  const label = name?.trim() || detected.labelName || detected.detectedName || undefined;
  const payload = await apiRequest<{ account: WatchedAccount; created: boolean }>(auth, 'POST', '/api/mainnet/accounts', {
    chainId,
    address,
    accountType: 'contract',
    ...(detected.contractType ? { contractType: detected.contractType } : {}),
    ...(label ? { name: label } : {}),
    ...(abi ? { abi } : {}),
  });

  const account = payload.account;
  console.log(`${payload.created ? 'Watching' : 'Updated'} ${describeAccount(account)} on chain ${account.chainId}`);
  const brief = await addToBrief(auth, [account.name || address], about);
  return brief ? { ...account, brief } : account;
}

async function listSubcommand(args: string[]): Promise<WatchedAccount[]> {
  const flags = parseFlags(args);
  const chainRaw = flag(flags, 'chain');
  const query = chainRaw ? `&chainId=${parseChainId(chainRaw, '--chain')}` : '';

  const auth = requireAuth();
  const { accounts } = await apiRequest<{ accounts: WatchedAccount[] }>(auth, 'GET', `/api/mainnet/accounts?accountType=contract${query}`);
  const contracts = (accounts ?? []).filter((a) => a.accountType === 'contract');
  if (!contracts.length) {
    console.log('No watched contracts.');
    return [];
  }
  for (const line of table(contracts, [
    { header: 'Chain', value: (a) => String(a.chainId) },
    { header: 'Address', value: (a) => a.address },
    { header: 'Name', value: (a) => a.name ?? '' },
  ]))
    console.log(line);
  return contracts;
}

// `contract-dev contract <verb>` — the noun form of watch / rename / unwatch.
export async function contractsCommand(args: string[]): Promise<unknown> {
  const [sub, ...rest] = args;
  switch (sub) {
    case undefined:
    case 'list':
      return await listSubcommand(sub === undefined ? args : rest);
    case 'add':
    case 'watch':
      throw new Error(goneCommand(`contracts ${sub}`, `watch ${rest.join(' ') || '<address>'}`, 'a contract is watched with watch.'));
    case 'rename':
      throw new Error(goneCommand('contract rename', `rename ${rest.join(' ') || '<address> <name>'}`, 'a contract is renamed with rename.'));
    case 'set-abi':
    case 'abi':
      return await setAbiCommand(rest);
    case 'remove':
    case 'rm':
    case 'unwatch':
      throw new Error(goneCommand(`contracts ${sub}`, `unwatch ${rest.join(' ') || '<address>'}`, 'a contract stops being watched with unwatch.'));
    case 'show':
    case 'info':
      return await showContract(rest);
    case 'help':
    case '-h':
    case '--help':
      showHelp(HELP);
      return;
    default:
      if (sub.startsWith('--')) return await listSubcommand(args);
      if (/^0x[0-9a-fA-F]{40}$/.test(sub)) throw new Error(goneCommand('contract <address>', `watch ${args.join(' ')}`, 'a contract is watched with watch.'));
      throw unknownCommand('contract', sub, ['list', 'show', 'set-abi']);
  }
}

// `contract-dev rename <address> <name>` — the same PATCH the register's rename uses, so
// the name lands in the org address book too (every AccountCell in the app agrees).
export async function renameCommand(args: string[]): Promise<WatchedAccount | void> {
  if (args[0] === 'help' || args[0] === '-h' || args[0] === '--help' || args[0] === undefined) {
    showHelp(HELP);
    return;
  }
  const flags = parseFlags(args);
  const positional = flags._ as string[];
  const address = requirePositional(positional, 0, 'address');
  // "" is a legitimate value here (clear the name), so don't go through requirePositional.
  if (positional.length < 2) throw new Error('Missing the new name: contract-dev rename <address> "<name>" ("" clears it).');
  const name = positional.slice(1).join(' ').trim();
  const chainRaw = flag(flags, 'chain');
  const chainId = chainRaw === undefined ? undefined : parseChainId(chainRaw, '--chain');

  const auth = requireAuth();
  const target = await findWatchedAccount(auth, address, chainId);
  const { account } = await apiRequest<{ account: WatchedAccount }>(auth, 'PATCH', `/api/mainnet/accounts/${target.id}`, {
    name,
  });
  if (account.name) console.log(`Renamed ${account.address} to "${account.name}".`);
  else console.log(`Cleared the name on ${account.address}.`);
  return account;
}

export async function unwatchCommand(args: string[]): Promise<{ ok: true; id: string; address: string; chainId: number } | void> {
  if (args[0] === 'help' || args[0] === '-h' || args[0] === '--help' || args[0] === undefined) {
    showHelp(HELP);
    return;
  }
  const flags = parseFlags(args);
  const address = requirePositional(flags._ as string[], 0, 'address');
  const chainRaw = flag(flags, 'chain');
  const chainId = chainRaw === undefined ? undefined : parseChainId(chainRaw, '--chain');

  const auth = requireAuth();
  const refs = flags._ as string[];
  if (refs.length > 1) {
    // several at once: every name is matched before anything is removed, and their alerts and state metrics go with them
    const r = await runTool<{ unwatched: { name: string; chainId: number; address: string; monitors: number; trackedValues: number }[]; failed: { contract: string; error: string }[] }>(auth, 'unwatch_contracts', {
      contracts: refs,
      ...(chainId !== undefined ? { chainId } : {}),
      // the person typed every name: past 25, the server asks whether they mean it, and they do (2026-10-28)
      confirmMany: true,
    });
    for (const u of r.unwatched) console.log(`Stopped watching ${u.name} (${u.address} on chain ${u.chainId})${u.monitors || u.trackedValues ? ` · removed ${plural(u.monitors, 'alert')} and ${plural(u.trackedValues, 'state metric')}` : ''}.`);
    for (const f of r.failed) console.log(`${f.contract}: ${f.error}`);
    return { ok: true, id: '', address: refs.join(','), chainId: chainId ?? 0 };
  }
  const target = await findWatchedAccount(auth, address, chainId);
  await apiRequest(auth, 'DELETE', `/api/mainnet/accounts/${target.id}`);
  console.log(`Stopped watching ${describeAccount(target)}.`);
  return { ok: true, id: target.id, address: target.address, chainId: target.chainId };
}
