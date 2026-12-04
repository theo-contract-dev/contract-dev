// Shared by the data commands (activity, methods, flows, users, …): the window flag,
// naming a watched contract by address or by name, and the app's address book. Each command
// reads the same routes the dashboard pages do, so the CLI and the app always agree.
import { lastFlag, lastWindow, parseLast } from './last';
import { apiRequest, ResolvedAuth } from './credentials';
import { flag, ParsedFlags } from './commands/_args';
import { parseChainId, WatchedAccount } from './commands/watch';
import { chainLabel } from './view';

/** The windows the dashboard offers. A Free workspace reads 7 days of history, a Team one a year; the server clamps longer asks. */
export const RANGES = ['24h', '7d', '30d', '90d'] as const;
export type Range = (typeof RANGES)[number];

export function parseRange<T extends string>(flags: ParsedFlags, allowed: readonly T[], fallback: T, help = 'alert'): T {
  // --last <window> (5.0.0), one of the windows the route serves, never rounded; --range is refused with it
  if (flag(flags, 'range') !== undefined) throw new Error(`--range is gone: say --last <window>, one of ${allowed.join(', ')} (contract-dev ${help} help).`);
  const raw = lastFlag(flags);
  if (raw === undefined) return fallback;
  const windows: Record<number, string> = {};
  for (const w of allowed) windows[parseLast(w)] = w;
  return lastWindow(raw, windows, 'this window') as T;
}

/** A line saying the server answered for a shorter window than asked — the plan's limit — or nothing. */
export function servedRangeNote(requested: string, served: string | null | undefined): string | null {
  if (!served || served === requested) return null;
  return `Showing ${served}: this workspace's plan keeps ${served} of history.`;
}

export function chainFlag(flags: ParsedFlags): number | undefined {
  const raw = flag(flags, 'chain');
  return raw === undefined ? undefined : parseChainId(raw, '--chain');
}

/** The sentence that asks for the chain: an address is on every chain, so nothing is assumed. */
export const sayChain = (what: string): string => `Say which chain ${what} is on: --chain arbitrum (or ethereum, base, 8453, …).`;

/**
 * The chain to read an address on (2026-10-23): --chain, else the one chain this workspace
 * watches it on. Never a default: the same address is on every chain, so one the workspace does
 * not watch, or watches on several chains, asks for --chain (an Arbitrum wallet read on Ethereum
 * looked like a real answer).
 */
export async function chainOf(auth: ResolvedAuth, address: string, chainId: number | undefined): Promise<number> {
  if (chainId !== undefined) return chainId;
  const lower = address.toLowerCase();
  const chains = Array.from(new Set((await workspaceContracts(auth)).filter((c) => c.address.toLowerCase() === lower).map((c) => c.chainId)));
  if (chains.length === 1) return chains[0];
  if (chains.length > 1) throw new Error(`${address} is watched on ${chains.map(chainLabel).join(' and ')}: say which with --chain.`);
  throw new Error(sayChain(address));
}

/** --chain, required: for what has no chain of its own to go by (a block number, a contract being watched). */
export function requireChain(flags: ParsedFlags, what: string): number {
  const chainId = chainFlag(flags);
  if (chainId === undefined) throw new Error(sayChain(what));
  return chainId;
}

/** --limit, a positive whole number up to `max`. */
export function limitFlag(flags: ParsedFlags, fallback: number, max = 500): number {
  const raw = flag(flags, 'limit');
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`--limit must be a positive whole number (got: ${raw})`);
  return Math.min(n, max);
}

export async function workspaceContracts(auth: ResolvedAuth): Promise<WatchedAccount[]> {
  const { accounts } = await apiRequest<{ accounts: WatchedAccount[] }>(auth, 'GET', '/api/mainnet/accounts?accountType=contract');
  return (accounts ?? []).filter((a) => a.accountType === 'contract');
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
export const isAddress = (s: string | null | undefined): boolean => !!s && ADDRESS.test(s);

const describe = (a: WatchedAccount) => `${a.name ?? a.address} (${chainLabel(a.chainId)} ${a.address})`;

/**
 * One watched contract from what a person would type: its address, or its name as the
 * workspace shows it ("Lido: stETH", or any unambiguous part of it, "steth"). --chain picks
 * between the same address on two chains.
 */
export function matchContract(contracts: WatchedAccount[], ref: string, chainId?: number): WatchedAccount {
  const onChain = contracts.filter((c) => chainId === undefined || c.chainId === chainId);
  const pick = (found: WatchedAccount[], how: string): WatchedAccount | null => {
    if (found.length === 1) return found[0];
    if (found.length > 1) {
      throw new Error(
        `${how} matches ${found.length} watched contracts: ${found.map(describe).join('; ')}. Use the address${chainId === undefined ? ', or --chain' : ''}.`,
      );
    }
    return null;
  };

  if (isAddress(ref)) {
    const lower = ref.toLowerCase();
    const hit = pick(onChain.filter((c) => c.address.toLowerCase() === lower), ref);
    if (hit) return hit;
    throw new Error(`${ref} is not watched in this workspace${chainId !== undefined ? ` on ${chainLabel(chainId)}` : ''}. Watch it with \`contract-dev watch ${ref}\`.`);
  }

  const q = ref.trim().toLowerCase();
  if (!q) throw new Error('Name a contract: its address or its name in the workspace.');
  const named = onChain.filter((c) => c.name);
  // Exact name first, then a whole word of it ("steth" is Lido: stETH, not Lido: wstETH), then any part.
  const word = new RegExp(`(^|[^a-z0-9])${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`);
  const hit =
    pick(named.filter((c) => c.name!.toLowerCase() === q), `"${ref}"`) ??
    pick(named.filter((c) => word.test(c.name!.toLowerCase())), `"${ref}"`) ??
    pick(named.filter((c) => c.name!.toLowerCase().includes(q)), `"${ref}"`);
  if (hit) return hit;
  throw new Error(`No watched contract is called "${ref}". \`contract-dev contract\` lists them.`);
}

export async function resolveContract(auth: ResolvedAuth, ref: string | undefined, chainId?: number): Promise<WatchedAccount> {
  // a flag with no contract before it (`holders --limit 5`) is said plainly, not left to fail on a missing word
  if (typeof ref !== 'string' || !ref.trim()) throw new Error("Missing the contract: an address or a watched contract's name (`contract-dev contract` lists them).");
  return matchContract(await workspaceContracts(auth), ref, chainId);
}

// ── the app's address book ────────────────────────────────────────────────

const LABEL_BATCH = 200; // GET /api/mainnet/labels takes up to 200 items

/**
 * Names for addresses, from the same book the app labels its tables with (watched contracts,
 * your renames, well-known protocols). Keys are `chainId:address`, lower-case. A failed lookup
 * leaves the addresses unnamed rather than failing the command.
 */
export async function lookupNames(
  auth: ResolvedAuth,
  items: Array<{ chainId: number; address: string | null | undefined }>,
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const keys = Array.from(
    new Set(items.filter((i) => isAddress(i.address)).map((i) => `${i.chainId}:${i.address!.toLowerCase()}`)),
  );
  for (let i = 0; i < keys.length; i += LABEL_BATCH) {
    const batch = keys.slice(i, i + LABEL_BATCH);
    try {
      const res = await apiRequest<{ book?: Record<string, { name: string | null }> }>(
        auth,
        'GET',
        `/api/mainnet/labels?items=${batch.join(',')}`,
      );
      for (const [key, entry] of Object.entries(res.book ?? {})) if (entry?.name) names.set(key.toLowerCase(), entry.name);
    } catch {
      // unnamed is fine
    }
  }
  return names;
}

export const nameKey = (chainId: number, address: string | null | undefined): string => `${chainId}:${(address ?? '').toLowerCase()}`;
