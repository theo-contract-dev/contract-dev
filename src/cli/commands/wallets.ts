// `contract-dev watch wallet <address>` and the `wallets` noun (2026-10-18): a watched WALLET is an
// address with no code — a treasury, a deployer, a market maker — watched on one chain like a
// contract, through the same watchlist API (accountType 'wallet'). Its page is /wallets/<chain>/<address>;
// its activity (the transactions it sent and received, its transfers in and out) answers to
// `query transactions|transfers|wallets --on <name>` like a contract's. A group holds contracts
// or wallets, never both.
import { parseFlags, flag, requirePositional } from './_args';
import { requireChain } from '../data';
import { apiRequest, requireAuth } from '../credentials';
import { runTool } from '../tools';
import { aboutFlag, addToBrief, sayBrief, type BriefAdded } from '../about';
import { describeAccount, parseChainId, type WatchedAccount } from './watch';
import { goneCommand } from './gone';
import { showHelp, unknownCommand } from './_help';
import { table } from '../view';

const HELP = `contract-dev wallet — the wallets you watch (addresses with no code) beside your contracts

Usage:
  contract-dev watch wallet <address> [--chain <id|name>] [--name <label>] [--group <name>] [--about "<role>"]
                                                       Watch a wallet on one chain; --group puts it in a group of wallets;
                                                       --about adds a line on its role to the workspace's brief (an agent
                                                       gives it, or --no-about in a setup)
  contract-dev wallet [--chain <id>]                   List watched wallets
  contract-dev rename <address> <name> [--chain <id>]  Rename a watched wallet (clears with "")
  contract-dev unwatch <address> [--chain <id>]        Stop watching it (its alerts and metrics go with it)
  contract-dev wallet <0x…> [--approvals | --txs]      Any wallet's tokens, watched or not (the explorer)

A wallet is watched per (chain, address): watch it on another chain with a second call. Its dashboard is
/wallets/<chain>/<address>. Its activity reads like a contract's: \`contract-dev query transactions --on <name>\`
(sent and received), \`query transfers --on <name> --out\` (what left it). A balance alert is a tracked
balance(self) with \`contract-dev alert create\`. A group holds contracts or wallets, never both.
A contract (an address with code) is refused here: watch it with \`contract-dev watch <address>\`.
`;

interface Detection {
  accountType: 'contract' | 'wallet';
  detectedName: string | null;
  labelName?: string | null;
}

async function addWallet(args: string[]): Promise<WatchedAccount & { brief?: BriefAdded }> {
  const flags = parseFlags(args);
  const positional = flags._ as string[];
  const address = requirePositional(positional, 0, 'address');
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error(`Not an address: ${address}`);
  const chainId = requireChain(flags, address);
  const name = flag(flags, 'name');
  const group = flag(flags, 'group');
  if (group === 'true') throw new Error('--group needs a name');
  const about = aboutFlag(flags, group !== undefined ? `the ${group} group` : 'this wallet');

  const auth = requireAuth();
  const detected = await apiRequest<Detection>(auth, 'POST', '/api/mainnet/accounts/detect', { chainId, address, accountType: 'wallet' });
  if (detected.accountType === 'contract') {
    throw new Error(`${address} has code on chain ${chainId} — it's a contract. Watch it with \`contract-dev watch ${address} --chain ${chainId}\`.`);
  }
  const label = (name && name !== 'true' ? name.trim() : '') || detected.labelName || detected.detectedName || undefined;
  if (group !== undefined) {
    // the tool tags it too, under the one-kind-per-group rule
    const r = await runTool<{ account?: WatchedAccount; created?: boolean; brief?: BriefAdded }>(auth, 'watch_wallet', { chainId, address, ...(label ? { name: label } : {}), group, ...(about ? { about } : {}) });
    const account = r.account!;
    console.log(`${r.created ? 'Watching' : 'Updated'} ${describeAccount(account)} on chain ${account.chainId} · in ${group}`);
    sayBrief(r.brief);
    return r.brief ? { ...account, brief: r.brief } : account;
  }
  const payload = await apiRequest<{ account: WatchedAccount; created: boolean }>(auth, 'POST', '/api/mainnet/accounts', {
    chainId,
    address,
    accountType: 'wallet',
    ...(label ? { name: label } : {}),
  });
  console.log(`${payload.created ? 'Watching' : 'Updated'} ${describeAccount(payload.account)} on chain ${payload.account.chainId}`);
  const brief = await addToBrief(auth, [payload.account.name || address], about);
  return brief ? { ...payload.account, brief } : payload.account;
}

async function listWallets(args: string[]): Promise<WatchedAccount[]> {
  const flags = parseFlags(args);
  const chainRaw = flag(flags, 'chain');
  const query = chainRaw ? `&chainId=${parseChainId(chainRaw, '--chain')}` : '';
  const auth = requireAuth();
  const { accounts } = await apiRequest<{ accounts: WatchedAccount[] }>(auth, 'GET', `/api/mainnet/accounts?accountType=wallet${query}`);
  const wallets = (accounts ?? []).filter((a) => a.accountType === 'wallet');
  if (!wallets.length) {
    console.log('No watched wallets.');
    return [];
  }
  for (const line of table(wallets, [
    { header: 'Chain', value: (w) => String(w.chainId) },
    { header: 'Address', value: (w) => w.address },
    { header: 'Name', value: (w) => w.name ?? '' },
  ]))
    console.log(line);
  return wallets;
}

/** `contract-dev watch wallet <address> …` */
export async function watchWalletCommand(args: string[]): Promise<WatchedAccount | void> {
  if (args[0] === undefined || args[0] === 'help' || args[0] === '-h' || args[0] === '--help') {
    showHelp(HELP);
    return;
  }
  return await addWallet(args);
}

/**
 * `contract-dev wallet`: the list. 6.0.0 (2026-12-01): a wallet is started, named and stopped with the words a
 * contract uses (`watch wallet`, `rename`, `unwatch`); the second spellings under `wallet` are refused with them.
 */
export async function walletsCommand(args: string[]): Promise<unknown> {
  const [sub, ...rest] = args;
  const said = rest.join(' ');
  switch (sub) {
    case undefined:
    case 'list':
      return await listWallets(sub === undefined ? args : rest);
    case 'add':
    case 'watch':
      throw new Error(goneCommand(`wallet ${sub}`, `watch wallet ${said || '<address> --chain <id>'}`, 'a wallet is watched with watch wallet.'));
    case 'rename':
      throw new Error(goneCommand('wallet rename', `rename ${said || '<address> <name>'}`, 'a wallet is renamed with rename, as a contract is.'));
    case 'remove':
    case 'rm':
    case 'unwatch':
      throw new Error(goneCommand(`wallet ${sub}`, `unwatch ${said || '<address>'}`, 'a wallet stops being watched with unwatch, as a contract does.'));
    case 'help':
    case '-h':
    case '--help':
      showHelp(HELP);
      return;
    default:
      if (sub.startsWith('--')) return await listWallets(args);
      throw unknownCommand('wallet', sub, ['list']);
  }
}
