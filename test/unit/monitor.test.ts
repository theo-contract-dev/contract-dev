import { monitorCommand, monitorsCommand, channelsCommand, resolveChannelIds, findChannel } from '../../src/cli/commands/monitor';
import { alertsCommand } from '../../src/cli/commands/alerts';
import { mockApi, useEnvAuth, printed } from './_mockApi';

const VAULT = '0x1111111111111111111111111111111111111111';

const metrics = [
    { id: 'm1', chainId: 1, address: VAULT, kind: 'nativeBalance', label: 'Treasury · Native balance', params: null, enabled: true, lastValue: 30000 },
    { id: 'm2', chainId: 1, address: VAULT, kind: 'functionResult', label: 'Vault reserves', params: null, enabled: true, lastValue: 100 },
    { id: 'm3', chainId: 1, address: VAULT, kind: 'functionResult', label: 'Vault liabilities', params: null, enabled: true, lastValue: 90 },
];
const channels = [
    { id: 'ch1', kind: 'telegram', enabled: true, label: null, target: '-100123' },
    { id: 'ch2', kind: 'discord_bot', enabled: true, label: '#alerts', target: 'Acme' },
    { id: 'ch3', kind: 'discord_bot', enabled: true, label: '#ops', target: 'Acme' },
];
const invariant = (body: any, id = 'inv1') => ({
    id,
    name: body.name ?? 'Treasury · Native balance',
    exprAst: body.exprAst,
    exprText: 'treasury_native_balance >= 25000',
    warnExprAst: body.warnExprAst ?? null,
    warnExprText: body.warnExprAst ? 'treasury_native_balance >= 30000' : null,
    enabled: true,
    status: 'warming',
    channelIds: body.channelIds ?? [],
    inputs: (body.inputs ?? []).map((i: any) => ({ ...i, trackedOnchainValue: metrics.find((m) => m.id === i.trackedOnchainValueId) })),
    snoozedUntil: body.snoozedUntil ?? null,
    maxInputAgeSec: body.maxInputAgeSec ?? null,
    notifyAll: false,
});

describe('alert create on a metric (create_alert; add_value_monitor until 2026-12-01)', () => {
    useEnvAuth();

    const ok = (result: unknown) => ({ payload: { ok: true, result, ms: 7 } });
    const made = { type: 'condition', kind: 'metric', alert: { id: 'inv1', name: 'Floor', rule: 'treasury_native_balance >= 25000' } };

    it('--when goes as written, with --to, --name and --max-age; another value, the previous reading and a reading a while ago are formulas too', async () => {
        const calls = mockApi({ 'POST /api/mainnet/tools/create_alert': () => ok(made) });
        await alertsCommand(['create', 'Floor', '--on', 'metric:Treasury · Native balance', '--when', 'value < 25000', '--to', 'telegram,#alerts', '--max-age', '900']);
        expect(calls.map((c) => c.path)).toEqual(['/api/mainnet/tools/create_alert']);
        expect(calls[0].body.input).toEqual({ name: 'Floor', on: 'metric:Treasury · Native balance', when: 'value < 25000', to: ['telegram', '#alerts'], maxAgeSec: 900 });
        expect(printed()[0]).toBe('Created alert "Floor" (inv1): alerts when value < 25000.');
        await alertsCommand(['create', 'A', '--on', 'metric:m3', '--when', 'value > {Vault reserves}']);
        await alertsCommand(['create', 'B', '--on', 'metric:m2', '--when', 'value < previous * 0.99']);
        await alertsCommand(['create', 'C', '--on', 'metric:m2', '--when', 'value < ago(24h) * 0.8']);
        expect(calls.slice(1).map((c) => c.body.input.when)).toEqual(['value > {Vault reserves}', 'value < previous * 0.99', 'value < ago(24h) * 0.8']);
    });

    it('refuses before calling: an empty --to, a short --max-age, a flag it does not take', async () => {
        const calls = mockApi({});
        await expect(alertsCommand(['create', 'X', '--on', 'metric:m1', '--when', 'value < 1', '--to'])).rejects.toThrow('--to needs a value.');
        await expect(alertsCommand(['create', 'X', '--on', 'metric:m1', '--when', 'value < 1', '--max-age', '5'])).rejects.toThrow(/at least 30/);
        await expect(alertsCommand(['create', 'X', '--on', 'metric:m1', '--below', '25000'])).rejects.toThrow('--below is not taken by alert create (try: alert help).');
        expect(calls).toHaveLength(0);
    });

    it('surfaces the server error (a rule it cannot read, the plan cap) verbatim', async () => {
        mockApi({ 'POST /api/mainnet/tools/create_alert': () => ({ status: 403, payload: { ok: false, error: 'This workspace is on Free and has used all 3 of its monitors.', code: 'UPGRADE_REQUIRED' } }) });
        await expect(alertsCommand(['create', 'X', '--on', 'metric:m1', '--when', 'value < 1'])).rejects.toThrow(/used all 3 of its monitors/);
    });
});


describe('channels / --to resolution', () => {
    useEnvAuth();

    it('matches id, label (with or without #), target, or a unique kind', () => {
        expect(resolveChannelIds(channels, ['ch1'])).toEqual(['ch1']);
        expect(resolveChannelIds(channels, ['alerts', '#OPS'])).toEqual(['ch2', 'ch3']);
        expect(resolveChannelIds(channels, ['-100123'])).toEqual(['ch1']);
        expect(resolveChannelIds(channels, ['telegram', 'telegram'])).toEqual(['ch1']); // deduped
        expect(() => resolveChannelIds(channels, ['discord'])).toThrow(/2 discord destinations — name one by label: #alerts, #ops/);
        expect(() => resolveChannelIds(channels, ['slack'])).toThrow(/No alert destination matches "slack"/);
        expect(() => resolveChannelIds(channels, [''])).toThrow(/at least one destination/);
    });

    it('disabled destinations are not offered, and say so when named', () => {
        const withDisabled = [...channels, { id: 'ch4', kind: 'slack', enabled: false, label: '#slack-ops', target: 'Acme' }];
        // the app has no switch to enable one again: the command does it
        expect(() => resolveChannelIds(withDisabled, ['#slack-ops'])).toThrow('"#slack-ops" is a disabled destination. Enable it first: contract-dev channel enable ch4');
        expect(() => resolveChannelIds(withDisabled, ['slack'])).toThrow(/No alert destination matches "slack"/);
    });

    it('channel lists the workspace destinations', async () => {
        mockApi({ 'GET /api/cli/alert-channels': () => ({ payload: { channels } }) });
        await channelsCommand();
        expect(printed()).toHaveLength(4);
        expect(printed()[0]).toMatch(/^Id +Kind +Label +Target$/);
        expect(printed()[2]).toMatch(/^ch2 {2}discord_bot {2}#alerts/);
    });
});

describe('channel add', () => {
    useEnvAuth();
    beforeEach(() => {
        process.env.CONTRACT_DEV_POLL_MS = '1';
    });
    afterEach(() => {
        delete process.env.CONTRACT_DEV_POLL_MS;
    });

    it('telegram prints the two links, then waits for the new chat to appear', async () => {
        let looks = 0;
        const joined = { id: 'ch9', kind: 'telegram', enabled: true, label: 'Ops chat', target: '-100999' };
        const calls = mockApi({
            'GET /api/cli/alert-channels': () => ({ payload: { channels: looks++ < 2 ? channels : [...channels, joined] } }),
            'POST /api/cli/alert-channels/telegram': () => ({ payload: { expiresAt: new Date(Date.now() + 60_000).toISOString(), directUrl: 'https://t.me/bot?start=tok', groupUrl: 'https://t.me/bot?startgroup=tok' } }),
        });
        const r = (await channelsCommand(['add', 'telegram'])) as { id: string };
        expect(r.id).toBe('ch9');
        expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
        const out = printed().join('\n');
        expect(out).toMatch(/a chat with the bot {3}https:\/\/t\.me\/bot\?start=tok/);
        expect(out).toMatch(/a group {15}https:\/\/t\.me\/bot\?startgroup=tok/);
        expect(out).toMatch(/Connected telegram Ops chat \(ch9\)/);
    });

    it('slack with no workspace connects one in the browser, then adds the channel by name', async () => {
        let looks = 0;
        const ws = { id: 'ins1', teamName: 'Acme', connectedAt: '2026-10-22T00:00:00Z' };
        const calls = mockApi({
            'GET /api/cli/slack': () => ({ payload: { available: true, workspaces: looks++ < 2 ? [] : [ws] } }),
            'POST /api/cli/slack': () => ({ payload: { url: 'https://slack.com/oauth/v2/authorize?state=s' } }),
            'GET /api/cli/slack/ins1/channels': () => ({ payload: { teamName: 'Acme', channels: [{ id: 'C1', name: 'alerts', isPrivate: false, isMember: false }] } }),
            'POST /api/cli/alert-channels': () => ({ status: 201, payload: { channel: { id: 'ch7', kind: 'slack', enabled: true, label: '#alerts', target: 'Acme' }, created: true } }),
        });
        await channelsCommand(['add', 'slack', '--channel', '#Alerts', '--no-browser']);
        expect(calls.find((c) => c.method === 'POST' && c.path === '/api/cli/alert-channels')?.body).toEqual({ kind: 'slack', installId: 'ins1', channelId: 'C1' });
        const out = printed().join('\n');
        expect(out).toMatch(/https:\/\/slack\.com\/oauth\/v2\/authorize\?state=s/);
        expect(out).toMatch(/Connected the Slack workspace Acme\./);
        expect(out).toMatch(/Added #alerts in Acme \(ch7\)/);
    });

    it('slack with a workspace and no channel lists the channels it can add', async () => {
        const calls = mockApi({
            'GET /api/cli/slack': () => ({ payload: { available: true, workspaces: [{ id: 'ins1', teamName: 'Acme', connectedAt: '2026-10-22T00:00:00Z' }] } }),
            'GET /api/cli/slack/ins1/channels': () => ({ payload: { teamName: 'Acme', channels: [{ id: 'C1', name: 'alerts', isPrivate: false, isMember: true }, { id: 'C2', name: 'treasury', isPrivate: true, isMember: true }] } }),
        });
        await channelsCommand(['add', 'slack']);
        expect(calls.some((c) => c.method === 'POST')).toBe(false);
        expect(printed()).toEqual(['Channels in Acme that can be added:', '  #alerts', '  #treasury  (private)', 'Add one with: contract-dev channel add slack --channel <name>']);
    });

    it('several connected Slack workspaces need --workspace, and an unknown channel says how to find it', async () => {
        mockApi({
            'GET /api/cli/slack': () => ({ payload: { available: true, workspaces: [{ id: 'a', teamName: 'Acme', connectedAt: '' }, { id: 'b', teamName: 'Beta', connectedAt: '' }] } }),
            'GET /api/cli/slack/b/channels': () => ({ payload: { teamName: 'Beta', channels: [] } }),
        });
        await expect(channelsCommand(['add', 'slack', '--channel', 'alerts'])).rejects.toThrow(/Several Slack workspaces are connected \(Acme, Beta\): name one with --workspace/);
        await expect(channelsCommand(['add', 'slack', '--workspace', 'beta', '--channel', 'alerts'])).rejects.toThrow(/No channel #alerts in Beta can be added.*\/invite @contract\.dev/);
        await expect(channelsCommand(['add', 'discord'])).rejects.toThrow(/Discord destinations can no longer be added\. Add one with contract-dev channel add telegram/);
        await expect(channelsCommand(['add', 'webhook'])).rejects.toThrow(/Webhook destinations can no longer be added/);
        await expect(channelsCommand(['add', 'email'])).rejects.toThrow('Email is added in the app, under Settings → Message destinations.');
    });
});

describe('monitors / monitor show / set / lifecycle', () => {
    useEnvAuth();

    const existing = invariant(
        {
            name: 'Treasury · Native balance',
            exprAst: { type: 'cmp', op: 'gte', lhs: { type: 'ref', alias: 'treasury_native_balance' }, rhs: { type: 'lit', num: '25000', den: '1' } },
            inputs: [{ alias: 'treasury_native_balance', trackedOnchainValueId: 'm1' }],
            channelIds: ['ch1'],
        },
        'inv1',
    );
    const list = { 'GET /api/mainnet/invariants': () => ({ payload: { invariants: [{ ...existing, openIncident: { id: 'inc1', openedAt: '2026-09-16T10:00:00Z', level: 'alert', peakLevel: 'alert' }, incidents30d: 1 }] } }) };

    it('monitors prints status, rule, the open episode and where each one sends', async () => {
        mockApi({ ...list, 'GET /api/cli/alert-channels': () => ({ payload: { channels } }) });
        await monitorsCommand();
        expect(printed()[0]).toMatch(/^warming {3}inv1 {2}Treasury · Native balance {2}— {2}treasury_native_balance >= 25000 {2}OPEN alert since 2026-09-16T10:00:00Z {2}sends to: telegram -100123$/);
        // destinations that cannot be listed just now are counted, never dropped
        mockApi(list);
        await monitorsCommand();
        expect(printed().pop()).toMatch(/ {2}sends to: 1 destination$/);
    });

    it('monitors and show say the rule the way it alerts when the server words it, not the healthy side it checks', async () => {
        const worded = { ...existing, exprText: 'tvl >= tvl 1h ago × 0.95', alertsWhen: { critical: 'TVL < TVL 1h ago × 0.95', warning: 'Below 30,000' } };
        mockApi({
            'GET /api/mainnet/invariants': () => ({ payload: { invariants: [worded, { ...worded, id: 'inv2', alertsWhen: { critical: 'Emitted', warning: null }, channelIds: [] }] } }),
            'GET /api/mainnet/invariants/inv1': () => ({ payload: { invariant: worded } }),
            'GET /api/cli/alert-channels': () => ({ payload: { channels } }),
        });
        await monitorsCommand();
        expect(printed()[0]).toMatch(/— {2}alerts when TVL < TVL 1h ago × 0\.95; warns when below 30,000 {2}sends to: telegram -100123$/);
        expect(printed()[1]).toMatch(/— {2}alerts when emitted {2}sends to: nobody$/);
        (console.log as jest.Mock).mockClear();
        await monitorCommand(['show', 'inv1']);
        expect(printed()).toEqual(expect.arrayContaining(['  alerts when: TVL < TVL 1h ago × 0.95', '  warns when:  Below 30,000']));
        expect(printed().join('\n')).not.toMatch(/tvl >= tvl/);
    });

    it('show resolves by name and prints inputs with live values, destinations, episodes', async () => {
        mockApi({
            ...list,
            'GET /api/mainnet/invariants/inv1': () => ({
                payload: { invariant: { ...existing, incidents: [{ id: 'inc1', openedAt: '2026-09-16T10:00:00Z', resolvedAt: null, level: 'alert', peakLevel: 'alert', ackedAt: null }] } },
            }),
            'GET /api/cli/alert-channels': () => ({ payload: { channels } }),
        });
        await monitorCommand(['show', 'treasury · native balance']);
        const out = printed().join('\n');
        expect(out).toMatch(/treasury_native_balance\s+=\s+30,000\s+Treasury · Native balance \(chain 1, 0x1111…1111, m1\)/);
        expect(out).toMatch(/sends to: telegram -100123/);
        // the app's History: each time it alerted, Alerting until it clears
        expect(out).toMatch(/alerted: 1 time \(newest first\)\n {4}inc1 {2}2026-09-16T10:00:00Z {2}Alerting/);
        expect(out).not.toMatch(/episodes|acked|OPEN/);
    });

    const reads = {
        ...list,
        'GET /api/mainnet/reports': () => ({ payload: { reports: [], catalogue: {}, quota: null } }),
        'GET /api/cli/alert-channels': () => ({ payload: { channels } }),
    };
    const updated = (c: any) => ({ payload: { ok: true, result: { updated: true, type: 'condition', alert: { id: 'inv1', name: c.body.input.name ?? 'Treasury · Native balance', enabled: c.body.input.enabled ?? true } }, ms: 5 } });

    it('update sends update_alert on the alert by its id: --when, --to and --max-age in one call', async () => {
        const calls = mockApi({ ...reads, 'POST /api/mainnet/tools/update_alert': updated });
        await alertsCommand(['update', 'Treasury · Native balance', '--when', 'value < 20000', '--to', '#ops', '--no-max-age']);
        expect(calls.filter((c) => c.method !== 'GET').map((c) => [c.path, c.body])).toEqual([['/api/mainnet/tools/update_alert', { input: { alert: 'inv1', when: 'value < 20000', maxAgeSec: 0, to: ['#ops'] } }]]);
        expect(printed().at(-1)).toBe('Updated "Treasury · Native balance": alerts when value < 20000; no stale line; sends to #ops.');
        await alertsCommand(['update', 'inv1', '--to', 'none']);
        expect(calls.filter((c) => c.method !== 'GET').at(-1)?.body).toEqual({ input: { alert: 'inv1', to: [] } });
    });

    it('update refuses before calling: nothing to change, a warning line, a flag set when the alert is made', async () => {
        const calls = mockApi(reads);
        await expect(alertsCommand(['update', 'inv1'])).rejects.toThrow(/Nothing to change/);
        await expect(alertsCommand(['update', 'inv1', '--warn', 'value < 30000'])).rejects.toThrow('An alert on a condition has one line: --when.');
        await expect(alertsCommand(['update', 'inv1', '--no-warn'])).rejects.toThrow('--no-warn is gone (6.0.0)');
        await expect(alertsCommand(['update', 'inv1', '--on', 'metric:Other'])).rejects.toThrow('--on is set when the alert is made. alert update takes --name');
        await expect(alertsCommand(['update', 'inv1', '--remind', '--no-remind'])).rejects.toThrow('Alerts no longer remind');
        expect(calls).toHaveLength(0);
    });

    it('rename / pause / resume / delete go through update_alert and delete_alert; snooze / unsnooze patch the alert', async () => {
        const calls = mockApi({
            ...reads,
            'POST /api/mainnet/tools/update_alert': updated,
            'POST /api/mainnet/tools/delete_alert': () => ({ payload: { ok: true, result: { deleted: true, name: 'Treasury floor', type: 'condition' }, ms: 5 } }),
            'PATCH /api/mainnet/invariants/inv1': (c) => ({ payload: { invariant: { ...existing, ...c.body } } }),
        });
        await alertsCommand(['rename', 'inv1', 'Treasury floor']);
        await alertsCommand(['pause', 'inv1']);
        await alertsCommand(['resume', 'inv1']);
        await monitorCommand(['snooze', 'inv1', '2h']);
        await monitorCommand(['unsnooze', 'inv1']);
        await alertsCommand(['delete', 'inv1']);
        const writes = calls.filter((c) => c.method !== 'GET');
        expect(writes.map((c) => [c.method, c.path.replace('/api/mainnet/', '')])).toEqual([
            ['POST', 'tools/update_alert'],
            ['POST', 'tools/update_alert'],
            ['POST', 'tools/update_alert'],
            ['PATCH', 'invariants/inv1'],
            ['PATCH', 'invariants/inv1'],
            ['POST', 'tools/delete_alert'],
        ]);
        expect(writes[0].body).toEqual({ input: { alert: 'inv1', name: 'Treasury floor' } });
        expect(writes[1].body).toEqual({ input: { alert: 'inv1', enabled: false } });
        expect(writes[2].body).toEqual({ input: { alert: 'inv1', enabled: true } });
        expect(new Date(writes[3].body.snoozedUntil).getTime()).toBeGreaterThan(Date.now() + 119 * 60_000);
        expect(writes[4].body).toEqual({ snoozedUntil: null });
        expect(writes[5].body).toEqual({ input: { alert: 'inv1' } });
        expect(printed()).toEqual(expect.arrayContaining(['Renamed "Treasury · Native balance" to "Treasury floor".', 'Paused "Treasury · Native balance" — nothing sends until it is resumed.', 'Deleted alert "Treasury · Native balance" (inv1) and its history.']));
        await expect(monitorCommand(['snooze', 'inv1', '2020-01-01'])).rejects.toThrow(/in the future/);
    });
});


describe('default monitors and destinations', () => {
    useEnvAuth();

    const CONTRACT = '0x4444444444444444444444444444444444444444';
    const builtin = {
        id: 'b1', kind: 'revertRate', name: 'Revert spike', exprAst: { type: 'builtin', kind: 'revertRate' }, exprText: 'The share of transactions…', warnExprAst: null, warnExprText: null,
        enabled: true, status: 'healthy', channelIds: [], inputs: [], snoozedUntil: null, maxInputAgeSec: null, notifyAll: true,
        params: { excluded: ['1:0x5555555555555555555555555555555555555555'] },
        subjects: [{ chainId: 1, address: CONTRACT, state: 'alerting', openIncidentId: 'inc9', level: 'alert', since: '2026-09-27T09:00:00Z', sentence: 'Reverting 6.7% of transactions in the last hour' }],
    };
    const channels = [
        { id: 'ch1', kind: 'telegram', enabled: true, label: null, target: '-100123' },
        { id: 'ch2', kind: 'discord_bot', enabled: false, label: '#alerts', target: 'Acme' },
    ];

    it('exclude adds the contract to the default monitor\'s excluded list; include takes it back out', async () => {
        const calls = mockApi({
            'GET /api/mainnet/invariants': () => ({ payload: { invariants: [builtin] } }),
            'PATCH /api/mainnet/invariants/b1': (c) => ({ payload: { invariant: { ...builtin, params: c.body.params } } }),
            'GET /api/mainnet/accounts': () => ({ payload: { accounts: [{ id: 'c5', chainId: 1, chainIds: [1], address: '0x5555555555555555555555555555555555555555', accountType: 'contract', name: null }] } }),
        });
        await monitorCommand(['exclude', 'revert-spike', CONTRACT, '--chain', 'ethereum']);
        expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ params: { excluded: ['1:0x5555555555555555555555555555555555555555', `1:${CONTRACT}`] } });
        expect(printed().at(-1)).toBe('Excluded 0x4444…4444 on chain 1 from Revert spike.');

        // no --chain: the chain the workspace watches it on
        await monitorCommand(['include', 'Revert spike', '0x5555555555555555555555555555555555555555']);
        expect(calls.filter((c) => c.method === 'PATCH').at(-1)!.body).toEqual({ params: { excluded: [] } });
    });

    it('exclude refuses a custom monitor and reports an already-excluded contract without a write', async () => {
        const rule = { ...builtin, id: 'r1', kind: null, name: 'Floor', params: null, subjects: undefined };
        const calls = mockApi({
            'GET /api/mainnet/invariants': () => ({ payload: { invariants: [builtin, rule] } }),
            'GET /api/mainnet/accounts': () => ({ payload: { accounts: [{ id: 'c5', chainId: 1, chainIds: [1], address: '0x5555555555555555555555555555555555555555', accountType: 'contract', name: null }] } }),
        });
        await expect(monitorCommand(['exclude', 'Floor', CONTRACT, '--chain', '1'])).rejects.toThrow(/custom monitor/);
        // not watched and no --chain: asked for, never assumed
        await expect(monitorCommand(['exclude', 'revert-spike', CONTRACT])).rejects.toThrow(`Say which chain ${CONTRACT} is on`);
        await monitorCommand(['exclude', 'revert-spike', '0x5555555555555555555555555555555555555555']);
        expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
        expect(printed().at(-1)).toMatch(/already excluded/);
    });

    it('show on a default monitor lists the contracts it covers and the excluded ones', async () => {
        mockApi({
            'GET /api/mainnet/invariants': () => ({ payload: { invariants: [builtin] } }),
            'GET /api/mainnet/invariants/b1': () => ({ payload: { invariant: { ...builtin, incidents: [] } } }),
            'GET /api/cli/alert-channels': () => ({ payload: { channels } }),
        });
        await monitorCommand(['show', 'dependency-failure'.replace('dependency-failure', 'revert-spike')]);
        const out = printed().join('\n');
        expect(out).toMatch(/sends to: every destination/);
        expect(out).toMatch(/covers: 1 contract\n {4}alerting {2}chain 1 {9}0x4444444444444444444444444444444444444444 {2}Reverting 6\.7%/);
        expect(out).toMatch(/excluded: 1:0x5555555555555555555555555555555555555555/);
    });

    it('channel test / disable / enable / remove act on one destination by id, label or kind', async () => {
        const calls = mockApi({
            'GET /api/cli/alert-channels': () => ({ payload: { channels } }),
            'POST /api/cli/alert-channels/ch1/test': () => ({ payload: { ok: true } }),
            'PATCH /api/cli/alert-channels/ch2': (c) => ({ payload: { channels: channels.map((ch) => (ch.id === 'ch2' ? { ...ch, enabled: c.body.enabled } : ch)) } }),
            'DELETE /api/cli/alert-channels/ch1': () => ({ payload: { channels: channels.slice(1) } }),
        });
        await channelsCommand(['test', 'telegram']);
        expect(printed().at(-1)).toBe('Test alert sent to telegram -100123.');
        await channelsCommand(['enable', '#alerts']);
        expect(calls.filter((c) => c.method === 'PATCH').at(-1)!.body).toEqual({ enabled: true });
        await channelsCommand(['remove', 'ch1']);
        expect(calls.some((c) => c.method === 'DELETE' && c.path === '/api/cli/alert-channels/ch1')).toBe(true);
        expect(() => findChannel(channels, 'nope')).toThrow(/No alert destination matches/);
    });
});
