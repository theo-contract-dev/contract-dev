import { run, cliVersion } from '../../src/cli/index';
import { mockApi, useEnvAuth } from './_mockApi';

describe('entrypoint', () => {
    useEnvAuth();

    it('--version reports the package version and returns it for --json', async () => {
        const version = cliVersion();
        expect(version).toMatch(/^\d+\.\d+\.\d+/);
        expect(await run(['--version'])).toEqual({ version });
    });

    it('noun aliases route to the same commands', async () => {
        const calls = mockApi({
            'GET /api/mainnet/accounts': () => ({ payload: { accounts: [] } }),
            'POST /api/mainnet/tools/list_metrics': () => ({ payload: { ok: true, result: { metrics: [] }, ms: 1 } }),
            'GET /api/mainnet/invariants': () => ({ payload: { invariants: [] } }),
            'GET /api/mainnet/reports': () => ({ payload: { reports: [], catalogue: {} } }),
            'GET /api/cli/alert-channels': () => ({ payload: { channels: [] } }),
        });
        await run(['contract', 'list']);
        await run(['metric', 'list']);
        // `alert` and `report` are the nouns of `alerts` and `reports`: each reads the three stores its list is made of
        await run(['alert']);
        await run(['report']);
        const lists = ['/api/mainnet/invariants', '/api/mainnet/reports', '/api/cli/alert-channels'];
        expect(calls.map((c) => c.path.split('?')[0])).toEqual(['/api/mainnet/accounts', '/api/mainnet/tools/list_metrics', ...lists, ...lists]);
    });
});

describe('6.0.0: one verb for each thing done, and the old word answers with the new line', () => {
    useEnvAuth();

    it('create, update and delete are the verbs; add, set, define and remove are refused before anything is sent', async () => {
        const calls = mockApi({});
        const refused: Array<[string[], string]> = [
            [['alert', 'add', 'Low', '--on', 'metric:Supply', '--when', 'value < 5'], 'Say: contract-dev alert create Low --on metric:Supply --when "value < 5"'],
            [['alert', 'set', 'Low', '--when', 'value < 4'], 'Say: contract-dev alert update Low --when "value < 4"'],
            [['report', 'add', 'Daily', '--row', 'transactions'], 'Say: contract-dev report create Daily --row transactions'],
            [['report', 'set', 'Daily', '--at', '9'], 'Say: contract-dev report update Daily --at 9'],
            [['metric', 'define', 'Supply', '--on', 'steth', '--call', 'totalSupply()'], 'Say: contract-dev metric create Supply --on steth --call "totalSupply()"'],
            [['user', 'remove', 'Traders'], 'Say: contract-dev user delete Traders'],
            [['untrack', 'm1'], 'Say: contract-dev metric delete m1'],
            [['watch', 'list'], 'Say: contract-dev contract'],
            [['contract', 'add', '0x1111111111111111111111111111111111111111'], 'Say: contract-dev watch 0x1111111111111111111111111111111111111111'],
            [['contract', 'remove', 'Vault'], 'Say: contract-dev unwatch Vault'],
            [['wallet', 'add', '0x1111111111111111111111111111111111111111', '--chain', '1'], 'Say: contract-dev watch wallet 0x1111111111111111111111111111111111111111 --chain 1'],
            [['wallet', 'rename', '0x1111111111111111111111111111111111111111', 'Treasury'], 'Say: contract-dev rename 0x1111111111111111111111111111111111111111 Treasury'],
            [['wallet', 'remove', '0x1111111111111111111111111111111111111111'], 'Say: contract-dev unwatch 0x1111111111111111111111111111111111111111'],
            [['query', 'data', 'Swaps', '--by', 'sender'], 'Say: contract-dev query table Swaps --by sender'],
            [['group', 'monitor', 'add', 'vaults', '--name', 'x'], 'Say: contract-dev alert create "<name>" --on group:vaults --column <key> --when "<formula>"'],
            [['metric', 'monitor', 'Fees', '--name', 'Spike'], 'Say: contract-dev alert create "<name>" --on metric:"<metric>" --when "<formula>"'],
            [['track', 'Vault', 'native-balance'], 'Say: contract-dev metric create "<name>" --on Vault --call "balance(self)"'],
        ];
        for (const [args, line] of refused) await expect(run(args)).rejects.toThrow(line);
        expect(calls).toHaveLength(0);
    });

    test('a command is its noun, singular: the plural is refused with the same line, before anything is sent', async () => {
        const calls = mockApi({});
        await expect(run(['alerts', 'create', 'Low', '--on', 'metric:Supply', '--when', 'value < 5'])).rejects.toThrow('`contract-dev alerts` is `contract-dev alert` now (6.0.0: every command is its noun, singular). Say: contract-dev alert create Low --on metric:Supply --when "value < 5"');
        for (const [plural, one] of [['reports', 'report'], ['metrics', 'metric'], ['contracts', 'contract'], ['users', 'user'], ['wallets', 'wallet'], ['channels', 'channel'], ['skills', 'skill'], ['groups', 'group'], ['tables', 'table']])
            await expect(run([plural])).rejects.toThrow(`Say: contract-dev ${one}`);
        await expect(run(['watch', 'wallets', '0x1111111111111111111111111111111111111111'])).rejects.toThrow('Say: contract-dev watch wallet 0x1111111111111111111111111111111111111111');
        expect(calls).toHaveLength(0);
    });

    test('the word tag: is refused anywhere in a line, with the same line in group:', async () => {
        await expect(run(['query', 'events', '--on', 'tag:Pools', '--each', 'Swap'])).rejects.toThrow('`tag:` is `group:` now (6.0.0)');
        await expect(run(['query', 'events', '--on', 'tag:Pools', '--each', 'Swap'])).rejects.toThrow('Say: contract-dev query events --on group:Pools --each Swap');
        await expect(run(['user', 'create', 'Traders', '--who', 'Swap.sender on tag:Pools'])).rejects.toThrow('"Swap.sender on group:Pools"');
        await expect(run(['report', 'create', 'Daily', '--row', 'transactions@tag:Pools'])).rejects.toThrow('transactions@group:Pools');
        await expect(run(['table', 'create', 'X', '--on=tag:"Wildcat markets"'])).rejects.toThrow('--on=group:');
    });
});
