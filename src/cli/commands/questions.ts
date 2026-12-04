// Questions the platform's tools answer that have no dashboard command of their own: who an
// address is and a read of any function (a contract's whole history is `query events --since launch`). Each is one tool, called with its input built from
// flags; the answer prints as tables (./_print), and --json hands back the tool's own result.
import { parseFlags, flag, flagAll, type ParsedFlags } from './_args';
import { requireAuth } from '../credentials';
import { runTool } from '../tools';
import { chainFlag, limitFlag } from '../data';
import { printResult } from './_print';
import { showHelp } from './_help';

const HELP = `contract-dev who / read — answers the dashboard has no page for

Usage:
  contract-dev who <address|ENS|name> [--chain <id>] [--limit <n>]
                                       Who it is: its name, kind, the contracts it touches here
  contract-dev read <contract> <function> [<arg>…] [--chain <id>] [--decimals <n>] [--at <date|time> | --block <n>]
                                       Call a view function, now or at a past block: getUtilization, balanceOf 0x…

The biggest single events (deposits, swaps, liquidations) and who made them: \`contract-dev query events --on <contract>
--each <Name> --sort "<formula>"\` (try: contract-dev query help). A lending market's rates or utilisation:
\`contract-dev source <contract>\` for how it computes them, then \`contract-dev read\`.
A contract's whole history (every firing since launch) is \`contract-dev query events --on <contract> --each <Name> --since launch\`.

Examples:
  contract-dev who Wintermute
  contract-dev read "Withdrawal Queue" unfinalizedStETH --decimals 18
`;

const HELP_WORDS = ['help', '-h', '--help'];

const print = (result: unknown): void => {
  for (const line of printResult(result)) console.log(line);
};

function wordFlag(flags: ParsedFlags, name: string): string | undefined {
  const v = flag(flags, name);
  if (v === 'true') throw new Error(`--${name} needs a value`);
  return v === undefined ? undefined : v.trim();
}

export async function whoCommand(args: string[]): Promise<unknown> {
  if (!args.length || HELP_WORDS.includes(args[0])) return void showHelp(HELP);
  const flags = parseFlags(args);
  const who = (flags._ as string[]).join(' ').trim();
  if (!who) throw new Error('Say who: an address, an ENS name or a name, like contract-dev who Wintermute.');
  // what an address holds left with holdings and TVL (2026-10-22): say so rather than ignore the flag
  if (flag(flags, 'holdings') !== undefined) {
    throw new Error('--holdings is no longer offered. To read one balance: contract-dev read <token> balanceOf <address>.');
  }
  const input: Record<string, unknown> = { who };
  const chainId = chainFlag(flags);
  if (chainId !== undefined) input.chainId = chainId;
  if (flag(flags, 'limit') !== undefined) input.limit = limitFlag(flags, 10, 25);
  const r = await runTool(requireAuth(), 'describe_address', input);
  print(r);
  return r;
}

export async function readCommand(args: string[]): Promise<unknown> {
  if (!args.length || HELP_WORDS.includes(args[0])) return void showHelp(HELP);
  const flags = parseFlags(args);
  const [contract, fn, ...callArgs] = flags._ as string[];
  if (!contract || !fn) throw new Error('Missing the contract and function: contract-dev read <contract> <function> [<arg>…], like contract-dev read stETH getTotalPooledEther.');
  const call: Record<string, unknown> = { function: fn };
  if (callArgs.length) call.args = callArgs;
  const decimals = wordFlag(flags, 'decimals');
  if (decimals !== undefined) {
    const n = Number(decimals);
    if (!Number.isInteger(n) || n < 0 || n > 77) throw new Error(`--decimals must be a whole number 0–77 (got: ${decimals})`);
    call.decimals = n;
  }
  const input: Record<string, unknown> = { contract, calls: [call] };
  const chainId = chainFlag(flags);
  if (chainId !== undefined) input.chainId = chainId;
  const at = wordFlag(flags, 'at');
  const block = wordFlag(flags, 'block');
  if (at && block) throw new Error('Pick one: --at <time> or --block <n>.');
  if (at) input.at = at;
  if (block) {
    const n = Number(block);
    if (!Number.isInteger(n) || n < 0) throw new Error(`--block must be a block number (got: ${block})`);
    input.block = n;
  }
  const r = await runTool(requireAuth(), 'read_contract', input);
  print(r);
  return r;
}
