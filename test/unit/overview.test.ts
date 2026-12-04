import { run } from '../../src/cli/index';
import { mockApi, useEnvAuth, printed } from './_mockApi';
import { overviewLines, takePin } from '../../src/cli/commands/overview';

// The overview's board: `overview` prints it, and the pin commands send pin_to_overview / unpin_from_overview what
// they were told. Each test pins the tool's input and a line or two of what is printed.
const ok = (result: unknown) => ({ payload: { ok: true, result, ms: 7 } });
const board = (over: Record<string, unknown> = {}) => ({
    figures: [{ as: 'figure', what: 'metric', name: 'TVL', url: 'https://app/metrics/m1' }],
    graphs: [],
    tables: [{ as: 'table', what: 'table', name: 'Pools', rows: 5, sort: 'Volume 7d', columns: ['Name', 'Volume 7d'], url: 'https://app/tables/t1' }],
    room: { figures: 5, graphs: 6, tables: 3 },
    layout: 'The board takes the left of the overview, the transactions running down the right.',
    url: 'https://app',
    ...over,
});

describe('overview', () => {
    useEnvAuth();

    test('overview lists each kind with how many it holds, then its pins in order', async () => {
        mockApi({ 'POST /api/mainnet/tools/describe_overview': () => ok(board()) });
        await run(['overview']);
        const out = printed();
        expect(out).toContain('Figures (1 of 6)');
        expect(out).toContain('  1. TVL');
        expect(out).toContain('Graphs (0 of 6)');
        expect(out).toContain('  1. Pools  (5 rows · by Volume 7d · Name, Volume 7d)');
    });

    test('an empty board says so and names the commands that fill it', () => {
        const lines = overviewLines(board({ figures: [], tables: [], room: { figures: 6, graphs: 6, tables: 4 } }) as never);
        expect(lines[0]).toContain('Nothing is pinned');
        expect(lines[1]).toContain('contract-dev metric pin');
    });

    test('metric pin sends the metric, the kind and the place', async () => {
        const calls = mockApi({ 'POST /api/mainnet/tools/pin_to_overview': () => ok({ pinned: true, as: 'graph', name: 'Swap volume', overview: board() }) });
        await run(['metric', 'pin', 'Swap', 'volume', '--graph', '--after', 'TVL']);
        expect(calls[0].body).toEqual({ input: { metric: 'Swap volume', as: 'graph', after: 'TVL' } });
        expect(printed()).toContain('Pinned Swap volume to the overview as a graph.');
    });

    test('table pin sends the rows, the ranking and the columns', async () => {
        const calls = mockApi({ 'POST /api/mainnet/tools/pin_to_overview': () => ok({ pinned: true, changed: true, as: 'table', name: 'Pools', overview: board() }) });
        await run(['table', 'pin', 'Pools', '--rows', '8', '--sort', 'Volume 7d', '--columns', 'Name, Volume 7d , Fees 7d', '--first']);
        expect(calls[0].body).toEqual({ input: { table: 'Pools', rows: 8, sort: 'Volume 7d', columns: ['Name', 'Volume 7d', 'Fees 7d'], first: true } });
        expect(printed()).toContain('Changed the pin of Pools on the overview as a table.');
    });

    test('user pin names a segment or none; unpin sends the same', async () => {
        const calls = mockApi({
            'POST /api/mainnet/tools/pin_to_overview': () => ok({ pinned: true, as: 'table', name: 'LPs', overview: board() }),
            'POST /api/mainnet/tools/unpin_from_overview': () => ok({ unpinned: true, name: 'Users', was: ['table'], overview: board() }),
        });
        await run(['user', 'pin', 'LPs', '--rows', '3']);
        await run(['user', 'unpin']);
        expect(calls[0].body).toEqual({ input: { users: true, segment: 'LPs', rows: 3 } });
        expect(calls[1].body).toEqual({ input: { users: true } });
        expect(printed()).toContain('Unpinned Users (table).');
    });

    test('--half makes a graph or a table share a row; a figure takes no width', async () => {
        const calls = mockApi({ 'POST /api/mainnet/tools/pin_to_overview': () => ok({ pinned: true, as: 'graph', name: 'Fees', overview: board() }) });
        await run(['metric', 'pin', 'Fees', '--graph', '--half']);
        await run(['table', 'pin', 'Pools', '--full']);
        expect(calls[0].body).toEqual({ input: { metric: 'Fees', as: 'graph', width: 'half' } });
        expect(calls[1].body).toEqual({ input: { table: 'Pools', width: 'full' } });
        await expect(run(['metric', 'pin', 'Fees', '--half'])).rejects.toThrow('--half and --full go with --graph');
        expect(overviewLines(board({ graphs: [{ as: 'graph', what: 'metric', name: 'Fees', width: 'half', url: 'u' }] }) as never)).toContain('  1. Fees  (half width)');
    });

    test('metric unpin takes off both pins, or the one named', async () => {
        const calls = mockApi({ 'POST /api/mainnet/tools/unpin_from_overview': () => ok({ unpinned: true, name: 'TVL', was: ['graph'] }) });
        await run(['metric', 'unpin', 'TVL', '--graph']);
        expect(calls[0].body).toEqual({ input: { metric: 'TVL', as: 'graph' } });
    });

    test('a flag a pin does not take is refused, and so is a shape on a metric', async () => {
        mockApi({});
        await expect(run(['metric', 'pin', 'TVL', '--rows', '5'])).rejects.toThrow('Unknown flag --rows');
        await expect(run(['table', 'pin', 'Pools', '--rows', '50'])).rejects.toThrow('--rows takes a whole number from 1 to 10');
        await expect(run(['table', 'pin'])).rejects.toThrow('Missing the table');
    });

    test('--pin on metric create pins what was defined, once per kind asked', async () => {
        const calls = mockApi({
            'POST /api/mainnet/tools/create_metric': () => ok({ created: true, metric: { id: 'm9', name: 'Supply', kind: 'state', source: 'tracked', on: 'stETH' }, url: 'https://app/metrics/m9' }),
            'POST /api/mainnet/tools/pin_to_overview': (c) => ok({ pinned: true, as: c.body.input.as, name: 'Supply' }),
        });
        await run(['metric', 'create', 'Supply', '--on', 'steth', '--call', 'totalSupply()', '--pin', 'both']);
        expect(calls[0].body.input.pin).toBeUndefined();
        expect(calls.slice(1).map((c) => c.body)).toEqual([{ input: { metric: 'm9', as: 'figure' } }, { input: { metric: 'm9', as: 'graph' } }]);
        expect(printed()).toContain('Pinned Supply to the overview as a graph.');
    });

    test('takePin lifts --pin out of the arguments and leaves a following name alone', () => {
        expect(takePin(['Supply', '--pin', '--on', 'steth'], ['figure', 'graph', 'both'])).toEqual({ args: ['Supply', '--on', 'steth'], pin: 'true' });
        expect(takePin(['--pin', 'graph', 'Supply'], ['figure', 'graph', 'both'])).toEqual({ args: ['Supply'], pin: 'graph' });
        expect(takePin(['--pin', 'Pools', '--each', 'Swap'])).toEqual({ args: ['Pools', '--each', 'Swap'], pin: 'true' });
        expect(takePin(['Pools'])).toEqual({ args: ['Pools'], pin: null });
        expect(() => takePin(['--pin=chart'], ['figure', 'graph', 'both'])).toThrow('--pin takes figure, graph, both or nothing');
    });
});
