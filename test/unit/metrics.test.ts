
import { trackCommand, metricsCommand } from '../../src/cli/commands/metrics';
import { mockApi, useEnvAuth, printed } from './_mockApi';

const VAULT = '0x1111111111111111111111111111111111111111';
const TOKEN = '0x2222222222222222222222222222222222222222';
const HOLDER = '0x3333333333333333333333333333333333333333';

const created = (body: any, id = 'm1') => ({
    status: 201,
    payload: { trackedMetric: { id, chainId: body.chainId, address: body.address, kind: body.kind, label: body.label ?? null, params: body.params ?? null, enabled: true }, created: true },
});

describe('track and untrack are gone (6.0.0): a metric is made one way', () => {
    useEnvAuth();

    it('track is refused with the metric create line that reads the same thing', async () => {
        const calls = mockApi({});
        await expect(trackCommand([VAULT, 'native-balance'])).rejects.toThrow(`contract-dev metric create "<name>" --on ${VAULT} --call "balance(self)"`);
        await expect(trackCommand(['Treasury', 'erc20-balance', '--token', 'eETH'])).rejects.toThrow(/metric create "<name>" --on Treasury --call "balanceOf\(self\) on <token>"/);
        await expect(trackCommand([VAULT, 'function', '--function', 'totalSupply() returns (uint256)'])).rejects.toThrow(/`contract-dev track` is gone \(6\.0\.0\).*--call "<view>"/);
        await expect(trackCommand(['formula', VAULT, '--label', 'Rate'])).rejects.toThrow(/`contract-dev track formula` is gone.*--call "<a>=<read>" --call "<b>=<read>" --value "<expr>"/);
        await expect(metricsCommand(['track', VAULT, 'native-balance'])).rejects.toThrow(/metric create/);
        // nothing is made on the way to the refusal
        expect(calls).toHaveLength(0);
    });

    it('the other older spellings each say the line to use', async () => {
        mockApi({});
        await expect(metricsCommand(['define', 'Supply', '--on', 'steth', '--call', 'totalSupply()'])).rejects.toThrow('Say: contract-dev metric create Supply --on steth --call "totalSupply()"');
        await expect(metricsCommand(['untrack', 'm1'])).rejects.toThrow('Say: contract-dev metric delete m1');
        await expect(metricsCommand(['group', 'Held', '--on', 'group:markets', '--column', 'held'])).rejects.toThrow(/metric create "<name>" --on group:<group> --column <key>/);
        await expect(metricsCommand(['table', 'Open', '--on', 'table:Loans'])).rejects.toThrow(/metric create "<name>" --on table:"<table>"/);
        await expect(metricsCommand(['monitor', 'Fees', '--name', 'Spike', '--when', 'total(1h) > 5'])).rejects.toThrow(/alert create "<name>" --on metric:"<metric>" --when "<formula>"/);
        await expect(metricsCommand(['events'])).rejects.toThrow(/Say: contract-dev metric --kind activity/);
    });
});

describe('metrics / untrack', () => {
    useEnvAuth();

    const metrics = [
        { id: 'm1', chainId: 1, address: VAULT, kind: 'nativeBalance', label: 'Treasury · Native balance', params: null, enabled: true, lastValue: 12.5, liveValue: 13 },
        { id: 'm2', chainId: 8453, address: TOKEN, kind: 'totalSupply', label: 'Supply', params: { decimals: 6 }, enabled: false, lastValue: 1000000, liveValue: null },
        { id: 'm3', chainId: 1, address: TOKEN, kind: 'totalSupply', label: 'Supply', params: null, enabled: true, lastValue: null },
    ];

    it('list passes filters through and prints the live value over the stored one', async () => {
        const calls = mockApi({ 'GET /api/mainnet/tracked-metrics': () => ({ payload: { trackedMetrics: metrics } }) });
        await metricsCommand(['--address', VAULT, '--chain', '1']);
        expect(calls[0].path).toBe(`/api/mainnet/tracked-metrics?address=${VAULT}&chainId=1`);
        const out = printed();
        expect(out[0]).toMatch(/^m1 {2}nativeBalance/);
        expect(out[0]).toMatch(/ 13$/);
        expect(out[1]).toMatch(/1,000,000 {2}\(paused\)$/);
        expect(out[2]).toMatch(/—$/); // no reading yet = unknown, not zero
        expect(calls).toHaveLength(1); // a narrowed list is tracked values only
    });

    it('list is one list of both kinds, state and activity, from list_metrics', async () => {
        const rows = [
            { source: 'tracked', id: 'm1', name: 'stETH supply', kind: 'state', listed: true, enabled: true, pinned: false, on: 'Lido stETH', reads: 'totalSupply()', unit: null, chainId: 1 },
            { source: 'custom', id: 'e1', name: 'Swap fees', kind: 'activity', listed: true, enabled: true, pinned: false, on: 'Uniswap v3', reads: 'Swap', unit: 'usd', chainId: null },
            { source: 'custom', id: 'e2', name: 'Outstanding', kind: 'state', listed: false, enabled: true, pinned: false, on: 'Wildcat markets', reads: 'Outstanding of Loans', unit: 'usd', chainId: null },
        ];
        const calls = mockApi({ 'POST /api/mainnet/tools/list_metrics': (c) => ({ payload: { ok: true, result: { metrics: c.body.input.kind ? rows.filter((r) => r.kind === c.body.input.kind) : rows }, ms: 1 } }) });
        const r = (await metricsCommand([])) as unknown[];
        expect(calls.map((c) => c.path)).toEqual(['/api/mainnet/tools/list_metrics']);
        const out = printed();
        expect(out[0]).toMatch(/^Kind +Name +On +Reads +Unit +Id$/);
        expect(out[1]).toMatch(/^state {5}stETH supply .*Lido stETH .*totalSupply\(\) .*m1$/);
        expect(out[2]).toMatch(/^activity {2}Swap fees .*Uniswap v3 .*Swap .*usd +e1$/);
        expect(out[3]).toMatch(/e2 {2}\(hidden\)$/);
        expect(r).toHaveLength(3);
        // --kind narrows it on the server; the old filters by address still list tracked values alone
        await metricsCommand(['--kind', 'activity']);
        expect(calls[1].body.input).toEqual({ kind: 'activity' });
        await expect(metricsCommand(['--kind', 'other'])).rejects.toThrow(/state .* or activity/);
    });

    it('show resolves by label and fetches the series', async () => {
        const calls = mockApi({
            'POST /api/mainnet/tools/list_metrics': () => ({ payload: { ok: true, result: { metrics: [{"source":"tracked","id":"m1","name":"Treasury · Native balance","kind":"state","listed":true,"enabled":true,"pinned":false,"on":"Treasury","reads":"Coin balance","unit":null,"chainId":1}] }, ms: 1 } }),
            'GET /api/mainnet/tracked-metrics': () => ({ payload: { trackedMetrics: metrics } }),
            'GET /api/mainnet/tracked-metrics/m1/series': () => ({
                payload: { trackedMetric: metrics[0], points: [{ at: '2026-09-15T00:00:00Z', value: 12.5, blockNumber: 100 }], prev: null },
            }),
        });
        await metricsCommand(['show', 'treasury · native balance', '--last', '7d']);
        expect(calls.map((c) => c.path)).toEqual(['/api/mainnet/tools/list_metrics', '/api/mainnet/tracked-metrics?include=unlisted', '/api/mainnet/tracked-metrics/m1/series?range=7d']);
        expect(printed().join('\n')).toMatch(/2026-09-15T00:00:00Z {2}.*12\.5 {2}block 100/);
        await expect(metricsCommand(['show', 'm1', '--last', '2d'])).rejects.toThrow(/takes 24h \(1d\), 7d \(1w\), 30d, 90d/);
        await expect(metricsCommand(['show', 'm1', '--range', '7d'])).rejects.toThrow('--range is gone: say --last <n>d, or --since launch for all of it (contract-dev metric help).');
    });

    it('an ambiguous label demands an id', async () => {
        mockApi({ 'GET /api/mainnet/tracked-metrics': () => ({ payload: { trackedMetrics: metrics } }), 'POST /api/mainnet/tools/list_metrics': () => ({ payload: { ok: true, result: { metrics: [] }, ms: 1 } }) });
        await expect(metricsCommand(['pause', 'Supply'])).rejects.toThrow(/2 metrics are labelled "Supply".*m2, m3/);
        // a name no tracked value has is looked for among every metric, and said to be missing as one
        await expect(metricsCommand(['pause', 'nope'])).rejects.toThrow(/No metric matches "nope"/);
    });

    it('rename / pause / resume / decimals PATCH the right fields', async () => {
        const calls = mockApi({
            'GET /api/mainnet/tracked-metrics': () => ({ payload: { trackedMetrics: metrics } }),
            'PATCH /api/mainnet/tracked-metrics/m2': (c) => ({ payload: { trackedMetric: { ...metrics[1], ...c.body, params: c.body.decimals !== undefined ? { decimals: c.body.decimals } : metrics[1].params } } }),
        });
        await metricsCommand(['rename', 'm2', 'USDC', 'supply']);
        await metricsCommand(['resume', 'm2']);
        await metricsCommand(['pause', 'm2']);
        await metricsCommand(['decimals', 'm2', '6']);
        await metricsCommand(['decimals', 'm2', 'clear']);
        expect(calls.filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([
            { label: 'USDC supply' },
            { enabled: true },
            { enabled: false },
            { decimals: 6 },
            { decimals: null },
        ]);
        await expect(metricsCommand(['decimals', 'm2', '40'])).rejects.toThrow(/between 0 and 36/);
    });

    it('delete goes through the one tool, whichever kind the metric is', async () => {
        const calls = mockApi({ 'POST /api/mainnet/tools/delete_metric': (c) => ({ payload: { ok: true, result: { deleted: true, name: c.body.input.metric }, ms: 1 } }) });
        await metricsCommand(['delete', 'm1']);
        await metricsCommand(['rm', 'Supply']);
        expect(calls.map((c) => c.body.input)).toEqual([{ metric: 'm1' }, { metric: 'Supply' }]);
    });
});

