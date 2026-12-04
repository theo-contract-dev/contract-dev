import { run } from '../../src/cli/index';
import { alertsCommand } from '../../src/cli/commands/alerts';
import { reportsCommand } from '../../src/cli/commands/reports';
import { mockApi, useEnvAuth, printed } from './_mockApi';

// Questions about the users: each command sends query_users (or describe_users) what it was told, and prints the
// answer in words an agent cannot misread. Each test pins the tool's input and a line or two of what is printed.
const ok = (result: unknown) => ({ payload: { ok: true, result, ms: 7 } });
const USER = '0x3a53cc8a26691fd434f28dea2ce9a33d85730997';
const coverage = { window: null, coverage: 'complete', why: 'Event counts and sums cover the history the workspace keeps, the last 7 days.' };

describe('users', () => {
    useEnvAuth();

    test('user show says wallets apart from contracts, what active means and how far back the sums reach', async () => {
        mockApi({
            'POST /api/mainnet/tools/describe_users': () =>
                ok({
                    coverage,
                    defined: true,
                    who: ['Swap.signer() on PoolManager where id in Pools'],
                    words: { segments: ['Traders={Swaps} > 0; rank Volume'] },
                    users: 18372,
                    wallets: 16115,
                    kinds: { wallet: 16115, contract: 2257 },
                    active: 16289,
                    new: 2036,
                    activityMeans: { New: 'first activity here in the last 24 hours', Active: 'last activity here in the last 7 days', Dormant: 'no activity here in the last 7 days' },
                    segments: [{ name: 'Traders', count: 16289 }],
                    syncedAt: '2026-11-24T11:02:00.000Z',
                }),
        });
        await run(['user', 'show']);
        const out = printed().join('\n');
        expect(out).toContain('Users · 18,372 (16,115 wallets, 2,257 contracts) · Active 16,289 · New 2,036');
        // never "people": an agent read "(16,110 people)" as people with several addresses
        expect(out).not.toContain('people');
        expect(out).toContain('Active = last activity here in the last 7 days');
        expect(out).toContain('Event counts and sums cover the history the workspace keeps, the last 7 days.');
    });

    test('users summary sends summary (and the group named) and prints each group in its own unit', async () => {
        const calls = mockApi({
            'POST /api/mainnet/tools/query_users': () =>
                ok({
                    coverage,
                    dataset: 'users summary',
                    users: 18372,
                    wallets: 16115,
                    newLast24h: 2036,
                    activeLast7d: 16289,
                    groups: [
                        {
                            group: 'Traders',
                            users: 16289,
                            newLast24h: 1794,
                            rankedBy: { column: 'Volume', unit: 'usd' },
                            total: 67_020_000,
                            top10SharePct: 10.3,
                            top: [{ user: USER, figure: 2_210_000, sharePct: 3.3, lastActive: 1795500000 }],
                            biggestActions: { days: 7, unit: 'usd', actions: [{ user: '0x8839ecca30844b3dc994fca8f4afa060ae5b9372', event: 'Swap', amount: 250011.45, time: 1795400000, tx: '0xd17b' }] },
                        },
                        { group: 'Lockers', users: 316, newLast24h: 0, rankedBy: { column: 'FABLES locked', unit: 'number' }, total: 2703593.14, top10SharePct: 99.7, top: [], biggestActions: null },
                    ],
                }),
        });
        await run(['user', 'summary']);
        expect(calls[0].body).toEqual({ input: { summary: true } });
        const out = printed().join('\n');
        expect(out).toContain('Traders · 16,289 users · 1,794 new (24h) · ranked by Volume (dollars) · total $67.02M · top 10 hold 10.3%');
        // a group ranked in tokens carries no dollar sign
        expect(out).toMatch(/Lockers · 316 users · 0 new \(24h\) · ranked by FABLES locked · total 2,703,593/);
        expect(out).toContain('Biggest actions · 7d');
        await run(['user', 'summary', 'LPs']);
        expect(calls[1].body).toEqual({ input: { summary: true, segment: 'LPs' } });
    });

    test('--activity narrows a group, named after list, and the first line says who the rows are and how many a --where kept', async () => {
        const rows = (over: Record<string, unknown>) => ok({ coverage, dataset: 'users', columns: [{ key: 'user', label: 'User', kind: 'text' }], rows: [{ user: USER }], returned: 1, ...over });
        const calls = mockApi({ 'POST /api/mainnet/tools/query_users': (c: { body?: { input?: { where?: string } } }) => (c.body?.input?.where ? rows({ total: 16289, matched: 12 }) : rows({ total: 193, matched: 193, activityMeans: { Dormant: 'no activity here in the last 7 days' } })) });
        await run(['user', 'list', 'LPs', '--activity', 'dormant', '--limit', '1']);
        expect(calls[0].body).toEqual({ input: { segment: 'LPs', activity: 'Dormant', limit: 1 } });
        expect(printed().join('\n')).toContain('193 dormant users in LPs · showing 1');
        expect(printed().join('\n')).toContain('Dormant = no activity here in the last 7 days');
        await run(['user', 'list', 'Traders', '--where', '{Volume} > 500000']);
        expect(printed().join('\n')).toContain('16,289 users in Traders · 12 match --where · showing 1');
        await expect(run(['user', '--activity', 'sleeping'])).rejects.toThrow('--activity takes New, Active, Dormant, Slowing, Quiet, Returned, Holding, Added, Shrinking, Left.');
        // the flag it was is gone, and says where the group goes now
        await expect(run(['user', '--segment', 'LPs'])).rejects.toThrow('--segment is gone: name the group after list (contract-dev user list Traders).');
    });

    test('user show <address> --event --order asks one event of its actions by size', async () => {
        const calls = mockApi({
            'POST /api/mainnet/tools/query_users': () =>
                ok({
                    coverage,
                    user: USER,
                    found: true,
                    kind: 'Wallet',
                    firstSeen: 1794600000,
                    lastSeen: 1795500000,
                    transactions: 5119,
                    failed: 0,
                    usdIn: 0,
                    usdOut: 0,
                    segments: ['Active', 'Traders'],
                    columns: { Swaps: 5910, Volume: 2_210_000 },
                    units: { Swaps: 'count', Volume: 'usd' },
                    actions: [{ time: 1795404014, action: 'Swap', contract: 'Uniswap v4 PoolManager', amount: 18281.58, amountOf: 'Volume', tx: '0x2fbe' }],
                    actionsPage: { event: 'Swap', order: 'largest', page: 1, pages: 117, total: 5807 },
                    actionCounts: { Swap: 5807 },
                    actionsCover: 'Actions are the events still in the workspace\'s history; a count or sum in the columns may include older ones.',
                }),
        });
        await run(['user', 'show', USER, '--event', 'Swap', '--order', 'largest']);
        expect(calls[0].body).toEqual({ input: { user: USER, actions: { event: 'Swap', order: 'largest' } } });
        const out = printed().join('\n');
        expect(out).toContain('Actions here: Swap 5,807');
        expect(out).toContain('a count or sum in the columns may include older ones');
        expect(out).toContain('Activity · Swap · largest · page 1 of 117 · 5,807 in all');
        expect(out).toContain('$18,281.58 Volume');
        await expect(run(['user', 'show', USER, '--order', 'biggest'])).rejects.toThrow('--order takes recent, oldest, largest or smallest.');
    });

    // ── making groups and saying who is tracked (6.0.0) ──

    /** What the workspace has made, as describe_users answers it. */
    const madeWith = (over: Record<string, unknown> = {}) => ({
        coverage,
        defined: true,
        who: ['Swap.sender'],
        builtIn: ['Transactions', 'In', 'Out'],
        words: { counts: ['Swap:Swaps'], sums: ['Swap.amount:Volume show usd'], columns: [], formulas: [], statuses: [], segments: ['Traders={Swaps} > 0; show Swaps, Volume; rank Volume'] },
        segments: [
            { name: 'New', count: 3, source: 'built-in' },
            { name: 'Traders', count: 16289, source: 'rule' },
            { name: 'Partners', count: 12, source: 'list' },
        ],
        priority: [],
        prioritySet: { declared: false, users: 1000, limit: 1000, from: 'Not declared: the top of each ranked segment, taking turns (the value column with none ranked). define_users priority names it.' },
        users: 18372,
        wallets: 16115,
        kinds: { wallet: 16115 },
        active: 16289,
        new: 2036,
        syncedAt: '2026-11-24T11:02:00.000Z',
        ...over,
    });
    const saved = (segments: string[]) => ok({ saved: { segments }, users: 18372 });
    /** The inputs define_users was sent, in order. */
    const defined = (calls: { path: string; body: any }[]) => calls.filter((c) => c.path.endsWith('/define_users')).map((c) => c.body.input);

    test('user create makes a group whole: its who line, its numbers, a count for its rule, what it shows and its rank', async () => {
        const calls = mockApi({
            'POST /api/mainnet/tools/describe_users': () => ok(madeWith({ who: 'Not defined', words: {}, segments: [] })),
            'POST /api/mainnet/tools/define_users': () => saved(['Traders={Swaps} > 0; show Swaps, Volume; rank Volume']),
        });
        await run(['user', 'create', 'Traders', '--type', 'traders', '--who', 'Swap.sender', '--on', 'group:Pools', '--sum', 'Volume=abs(Swap.amount0) token 0xabc show usd', '--rank', 'Volume']);
        expect(defined(calls)).toEqual([
            {
                mode: 'update',
                who: ['Swap.sender on group:Pools'],
                // the count its rule reads is made with it, since nothing counted swaps yet
                counts: ['Swap:Swaps'],
                sums: ['abs(Swap.amount0):Volume token 0xabc show usd'],
                segments: ['Traders={Swaps} > 0; show Swaps, Volume; rank Volume; type traders'],
            },
        ]);
        const out = printed().join('\n');
        expect(out).toContain('Created Traders');
        expect(out).toContain('In it when  {Swaps} > 0');
        expect(out).toContain('Ranked by   Volume');
        // no tracked users while nothing is read of them outside the workspace: no line sends the reader to track
        expect(out).not.toContain('user track');
    });

    test('user create reads the count a group already has, takes two events as one group, and names a number its rule misses', async () => {
        const calls = mockApi({
            'POST /api/mainnet/tools/describe_users': () => ok(madeWith()),
            'POST /api/mainnet/tools/define_users': () => saved([]),
        });
        // Swap is counted already (Swaps): no second count; Deposited is not, and its name is no noun to add an s to
        await run(['user', 'create', 'Doers', '--type', 'other', '--who', 'Swap.sender', '--who', 'Deposited.owner']);
        expect(defined(calls)[0]).toEqual({ mode: 'update', who: ['Swap.sender', 'Deposited.owner'], counts: ['Deposited:"Deposited events"'], segments: ['Doers={Swaps} + {Deposited events} > 0; show Swaps, Deposited events; type other'] });
        // a group cut from numbers that are there: no who line, no new number, the page shows what its rule reads
        await run(['user', 'create', 'Whales', '--type', 'traders', '--when', '{Volume} > 1000000', '--rank', 'Volume']);
        expect(defined(calls)[1]).toEqual({ mode: 'update', segments: ['Whales={Volume} > 1000000; rank Volume; type traders'] });
        await expect(run(['user', 'create', 'Big', '--type', 'traders', '--when', '{Trades} > 10'])).rejects.toThrow('No number is called Trades. You have: Swaps, Volume, Transactions, In, Out.');
        await expect(run(['user', 'create', 'Traders', '--who', 'Swap.sender'])).rejects.toThrow('Traders is made already: change it with contract-dev user update Traders');
        await expect(run(['user', 'create', 'Idle', '--type', 'other'])).rejects.toThrow('Say who is in Idle: --who <Event>.<field>');
        // what kind of user it is of is said, never guessed
        await expect(run(['user', 'create', 'Idle', '--who', 'Swap.sender'])).rejects.toThrow('Missing --type (what kind of user Idle is of): --type traders');
        await expect(run(['user', 'create', 'Idle', '--type', 'whales', '--who', 'Swap.sender'])).rejects.toThrow('--type takes traders');
        await expect(run(['user', 'create', 'Savers', '--type', 'holders', '--who', 'Deposited.owner'])).rejects.toThrow('A group of holders is judged on what each holds');
        await expect(run(['user', 'create', 'Savers', '--type', 'holders', '--who', 'Deposited.owner', '--judge', 'position Net'])).rejects.toThrow('--judge is gone');
        await expect(run(['user', 'create', 'Large', 'LPs', '--type', 'holders', '--who', 'Swap.sender'])).rejects.toThrow('user create takes one group; "Large LPs" is 2 words');
    });

    test('user update changes one group and keeps the rest of it', async () => {
        const calls = mockApi({
            'POST /api/mainnet/tools/describe_users': () => ok(madeWith()),
            'POST /api/mainnet/tools/define_users': () => saved([]),
        });
        await run(['user', 'update', 'traders', '--sum', 'Fees=Swap.fee', '--rank', 'Fees']);
        expect(defined(calls)[0]).toEqual({ mode: 'update', sums: ['Swap.fee:Fees'], segments: ['Traders={Swaps} > 0; show Swaps, Volume, Fees; rank Fees'] });
        // a number taken out leaves its page too
        await run(['user', 'update', 'Traders', '--remove', 'Volume', '--rank', 'none']);
        expect(defined(calls)[1]).toEqual({ mode: 'update', segments: ['Traders={Swaps} > 0; show Swaps'], remove: ['Volume'] });
        // one more event widens the rule it was given, which read the counts of its events
        await run(['user', 'update', 'Traders', '--who', 'Vote.voter']);
        expect(defined(calls)[2]).toEqual({ mode: 'update', who: ['Vote.voter'], counts: ['Vote:Votes'], segments: ['Traders={Swaps} + {Votes} > 0; show Swaps, Volume, Votes; rank Volume'] });
        // a group made before groups said their type takes one, and the rest of it stays
        await run(['user', 'update', 'Traders', '--type', 'traders']);
        expect(defined(calls)[3]).toEqual({ mode: 'update', segments: ['Traders={Swaps} > 0; show Swaps, Volume; rank Volume; type traders'] });
        await expect(run(['user', 'update', 'Traders'])).rejects.toThrow('Nothing to change');
        await expect(run(['user', 'update', 'Partners', '--rank', 'Volume'])).rejects.toThrow('Partners is a list of addresses');
        await expect(run(['user', 'update', 'Lenders', '--rank', 'Volume'])).rejects.toThrow('No group is called Lenders. Groups: Traders, Partners.');
    });

    test('user delete takes out a group, a list, a number or an event by its name', async () => {
        const calls = mockApi({
            'POST /api/mainnet/tools/describe_users': () => ok(madeWith({ priority: ['Partners', 'Traders top 100'] })),
            'POST /api/mainnet/tools/define_users': () => saved([]),
            'POST /api/mainnet/tools/import_users': () => ok({ removed: 'Partners', addresses: 12 }),
        });
        await run(['user', 'delete', 'Traders', 'Volume']);
        expect(defined(calls)).toEqual([{ mode: 'update', remove: ['Traders', 'Volume'] }]);
        expect(printed().join('\n')).toContain('Removed Traders (a group), Volume (a number)');
        // a list's line of the tracked set goes ahead of the list itself
        await run(['user', 'delete', 'Partners']);
        expect(defined(calls)[1]).toEqual({ mode: 'update', priority: ['Traders top 100'] });
        expect(calls[calls.length - 1].body).toEqual({ input: { segment: 'Partners', remove: true } });
        await expect(run(['user', 'delete', 'Lenders'])).rejects.toThrow('Nothing is called Lenders. Groups: Traders, Partners. Numbers: Swaps, Volume.');
        await expect(run(['user', 'delete', 'Active'])).rejects.toThrow('Active is a group every workspace has');
    });

    test('tracking, holdings and where the money went are refused while users are not read outside the workspace', async () => {
        mockApi({});
        const off = 'What users hold and do outside your own contracts is not read at present, so there are no tracked users';
        await expect(run(['user', 'track'])).rejects.toThrow(off);
        await expect(run(['user', 'track', 'Traders', '--top', '100'])).rejects.toThrow(off);
        await expect(run(['user', 'untrack', 'Traders'])).rejects.toThrow(off);
        await expect(run(['user', 'list', 'Traders', '--holdings'])).rejects.toThrow(off);
        await expect(alertsCommand(['create', 'X', '--on', 'users:LPs', '--when', '{LP now} < 1', '--money-moved'])).rejects.toThrow('--money-moved is not taken');
    });

    test('an alert over users is made with alerts create --on users:<Group>, its rule written out; users alert points there', async () => {
        const calls = mockApi({
            'POST /api/mainnet/tools/create_alert': () => ok({ type: 'condition', kind: 'users', made: true, alert: { id: 'm1', name: 'LPs withdrawing' }, watches: 'When this holds for one of the 20 largest LPs: {LP now} <= 0.5 * peak({LP now}, 30d)', users: '20 largest LPs', accounts: 20, judged: 18, notJudged: 2, notEnoughHistoryFor: 2, holdsNowFor: 2, largest: [{ user: '0xabc', rank: 3, words: 'LP now $0 · LP now 30d peak $12.5k' }], url: 'https://app/alerts/m1' }),
        });
        await alertsCommand(['create', 'LPs withdrawing', '--on', 'users:LPs', '--when', '{LP now} <= 0.5 * peak({LP now}, 30d)', '--top', '20', '--again-after', '7d', '--to', '#growth']);
        expect(calls[calls.length - 1].body).toEqual({ input: { name: 'LPs withdrawing', on: 'users:LPs', when: '{LP now} <= 0.5 * peak({LP now}, 30d)', top: 20, againAfter: '7d', to: ['#growth'] } });
        const out = printed().join('\n');
        expect(out).toContain('Created alert "LPs withdrawing" (m1) on 20 largest LPs.');
        expect(out).toContain('It holds for 2 accounts now, of 20 (18 could be judged); those are not sent, only what changes from here on.');
        expect(out).toContain('#3 0xabc  LP now $0 · LP now 30d peak $12.5k');
        expect(out).toContain('Not enough history for 2 accounts');
        expect(out).toContain('Sends to #growth.');
        // the least there is: a name, the group and the rule
        await alertsCommand(['create', 'Traders stopped', '--on', 'users:Traders', '--when', 'hoursSince(Swap) > 48']);
        expect(calls[calls.length - 1].body).toEqual({ input: { name: 'Traders stopped', on: 'users:Traders', when: 'hoursSince(Swap) > 48' } });
        // no --top: the whole group, its size said; a rule that holds for a crowd is warned about
        mockApi({ 'POST /api/mainnet/tools/create_alert': () => ok({ type: 'condition', kind: 'users', made: true, alert: { id: 'm2', name: 'Traders quiet' }, users: 'All Traders', accounts: 18172, judged: 18172, holdsNowFor: 7147, warning: 'It holds for 7,147 accounts now. Each one that newly meets it sends a message. Add a size to the rule (and {Volume} >= 10000) or a top.' }) });
        await alertsCommand(['create', 'Traders quiet', '--on', 'users:Traders', '--when', '{State} == "Quiet"']);
        const all = printed().join('\n');
        expect(all).toContain('Created alert "Traders quiet" (m2) on All Traders (18,172 accounts).');
        expect(all).toContain('It holds for 7,147 accounts now. Each one that newly meets it sends a message.');
        await expect(alertsCommand(['create', 'X', '--on', 'users:LPs', '--when', '{LP now} < 1', '--top', 'many'])).rejects.toThrow('--top takes a whole number: --top 50.');
        await expect(alertsCommand(['create', 'X', '--on', 'users:LPs', '--when', '{LP now} < 1', '--again-after', 'a week'])).rejects.toThrow('--again-after takes a stretch from 1h to 90d');
        // what an alert over users does not take is the server's to say, as it says it to the assistant
        mockApi({ 'POST /api/mainnet/tools/create_alert': () => ({ status: 400, payload: { ok: false, error: 'column is not taken by an alert on users. It takes: when, top, againAfter, tellCurrent, moneyMoved.', code: 'INVALID' } }) });
        await expect(alertsCommand(['create', 'X', '--on', 'users:LPs', '--when', '{LP now} < 1', '--column', 'LP now'])).rejects.toThrow('column is not taken by an alert on users.');
        // the commands of a day (2026-11-29) say where the thing is made now
        await expect(run(['user', 'alert', 'LPs'])).rejects.toThrow('contract-dev alert create "<name>" --on users:<Group> --when "<rule>"');
        await expect(run(['user', 'alerts'])).rejects.toThrow('contract-dev alert');
        await expect(run(['user', 'brief', 'Traders'])).rejects.toThrow('contract-dev report create "<name>" --users <Group> --day monday');
    });

    test('a group\'s week goes on a report with --users, and is not a --table', async () => {
        const calls = mockApi({
            'GET /api/mainnet/reports': () => ({ payload: { reports: [], catalogue: {}, channels: [] } }),
            'POST /api/mainnet/reports': (c: { body: any }) => ({ payload: { report: { id: 'r1', name: c.body.name, scope: { kind: 'workspace' }, cadence: 'weekly', weekday: 1, hour: 8, timezone: 'UTC', rows: [], tables: c.body.tables, channels: [], channelIds: [], enabled: true } } }),
        });
        await reportsCommand(['create', 'Users weekly', '--users', 'Traders', '--users', 'LPs', '--day', 'monday', '--at', '8']);
        const sent = calls.find((c) => c.method === 'POST' && c.path === '/api/mainnet/reports')!.body;
        expect(sent).toMatchObject({ name: 'Users weekly', cadence: 'weekly', weekday: 1, hour: 8, tables: [{ table: 'users:Traders' }, { table: 'users:LPs' }] });
        await expect(reportsCommand(['create', 'X', '--table', 'users:Traders'])).rejects.toThrow("A group of users' week is --users Traders, not a --table.");
    });

    test('user import makes a group by hand with --as', async () => {
        const calls = mockApi({ 'POST /api/mainnet/tools/import_users': () => ok({ segment: 'Partners', added: 1, total: 13 }) });
        await run(['user', 'import', USER, '--as', 'Partners']);
        expect(calls[0].body).toEqual({ input: { segment: 'Partners', addresses: [USER] } });
        expect(printed().join('\n')).toContain('Partners · 1 added · 13 in the group');
        await expect(run(['user', 'import', USER, '--segment', 'Partners'])).rejects.toThrow('--segment is now --as');
    });

    test('user show prints what is made in the words it is made with, and the words that are gone say where they went', async () => {
        mockApi({ 'POST /api/mainnet/tools/describe_users': () => ok(madeWith()) });
        await run(['user', 'show']);
        const out = printed().join('\n');
        expect(out).toContain('  --who Swap.sender');
        expect(out).toContain('  --count Swaps=Swap');
        expect(out).toContain('  --sum "Volume=Swap.amount show usd"');
        expect(out).toContain('  Traders · 16,289 users · no type said (contract-dev user update <Group> --type …) · when {Swaps} > 0 · rank Volume · show Swaps, Volume');
        expect(out).toContain('  Partners · 12 users · a list of addresses');
        expect(out).toContain('Tracked users: 1,000 of 1,000');
        await expect(run(['user', 'define', '--who', 'Swap.sender'])).rejects.toThrow('user define is gone');
        await expect(run(['user', 'segment', 'remove', 'Partners'])).rejects.toThrow('user segment is gone');
        await expect(run(['user', 'update', 'Traders', '--track', 'Traders top 5'])).rejects.toThrow('Unknown flag --track for user update.');
    });
});
