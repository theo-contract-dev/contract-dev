import { alertsCommand } from '../../src/cli/commands/alerts';
import { showIncident } from '../../src/cli/commands/incidents';
import { alertsCommand as alertsCmd } from '../../src/cli/commands/alerts';
import { mockApi, useEnvAuth, printed } from './_mockApi';

describe('alert fired: what fired, and one of them in full', () => {
    useEnvAuth();

    // list_alerts' answer: the totals, then the rows (words: what a default monitor or an event alert printed)
    const fired = (alerts: Record<string, unknown>[], over: Record<string, unknown> = {}) => ({ payload: { ok: true, result: { days: 30, total: alerts.length, open: alerts.filter((a) => !a.resolvedAt).length, byLevel: {}, byAlert: {}, alerts, more: 0, ...over }, ms: 1 } });
    const rows = [
        { id: 'inc1', invariantId: 'inv1', level: 'alert', peakLevel: 'alert', openedAt: '2026-09-16T10:00:00Z', resolvedAt: null, status: 'Alerting', chainId: 1, address: '0x1111111111111111111111111111111111111111', alert: 'Treasury floor', words: null },
        { id: 'inc0', invariantId: 'inv2', level: 'warning', peakLevel: 'warning', openedAt: '2026-09-10T10:00:00Z', resolvedAt: '2026-09-10T11:00:00Z', status: 'Cleared', chainId: 1, address: '0x1111111111111111111111111111111111111111', alert: 'Big transfers', words: 'Transfer fired.' },
    ];
    // what `alert show <id>` and `alert ack <id>` read first: the alerts set up, none of which the id names
    const none = {
        'GET /api/mainnet/invariants': () => ({ payload: { invariants: [] } }),
        'GET /api/mainnet/reports': () => ({ payload: { reports: [], catalogue: {} } }),
        'GET /api/cli/alert-channels': () => ({ payload: { channels: [] } }),
    };

    it('fired passes --last (as days), --since and --until, --open and --limit; prints the totals, then Alerting, Cleared or Sent', async () => {
        const calls = mockApi({ 'POST /api/mainnet/tools/list_fired_alerts': () => fired(rows, { byAlert: { 'Treasury floor': 1, 'Big transfers': 1 } }) });
        await alertsCommand(['fired', '--last', '30d', '--limit', '10']);
        expect(calls[0].body.input).toEqual({ days: 30, limit: 10 });
        const out = printed();
        expect(out[0]).toBe('2 alerts fired in the last 30 days · 1 alerting');
        expect(out[1]).toBe('By alert: Treasury floor 1 · Big transfers 1');
        // one table, a header over it, like every other list
        expect(out[2]).toMatch(/^Id +Level +Opened \(UTC\) +Status +Alert$/);
        expect(out[3]).toMatch(/^inc1 +alert +2026-09-16 10:00 +Alerting +Treasury floor {2}\[chain 1 0x1111…1111\]$/);
        expect(out[4]).toMatch(/^inc0 +warning +2026-09-10 10:00 +Cleared 2026-09-10 11:00 +Big transfers — Transfer fired\./);
        await alertsCommand(['fired', '--since', '2026-09-01', '--until', '2026-09-15', '--open']);
        expect(calls[1].body.input).toEqual({ from: '2026-09-01', to: '2026-09-15', open: true, limit: 100 });
        await expect(alertsCommand(['fired', '--days', '7'])).rejects.toThrow('--days is gone: say --last <n>d (contract-dev alert help).');
        await expect(alertsCommand(['fired', '--last', '1h'])).rejects.toThrow(/whole days/);
        await expect(alertsCommand(['fired', '--last', '7d', '--since', '2026-09-01'])).rejects.toThrow(/Give --last .* or --since/);
        await expect(alertsCommand(['fired', '--limit', '500'])).rejects.toThrow('--limit is how many to list, 1 to 200.');
    });

    it('fired says so when nothing did', async () => {
        mockApi({ 'POST /api/mainnet/tools/list_fired_alerts': () => fired([], { days: 7 }) });
        await alertsCommand(['fired']);
        expect(printed()[0]).toBe('No alerts fired in the last 7 days.');
    });

    it('fired says Sent for something that happened, as the app does', async () => {
        mockApi({ 'POST /api/mainnet/tools/list_fired_alerts': () => fired([{ id: 'inc7', invariantId: 'inv7', level: 'alert', peakLevel: 'alert', openedAt: '2026-09-20T08:00:00Z', resolvedAt: '2026-09-20T08:00:00Z', status: 'Sent', chainId: 1, address: null, alert: 'Large swaps', words: 'Swap of $120k' }], { days: 7, open: 0 }) });
        await alertsCommand(['fired']);
        const out = printed();
        expect(out[0]).toBe('1 alert fired in the last 7 days · 0 alerting');
        expect(out[2]).toMatch(/^inc7 +alert +2026-09-20 08:00 +Sent +Large swaps — Swap of \$120k$/);
    });

    it('an older server sends no status: a row cleared the moment it opened is Sent, the rest Cleared or Alerting', async () => {
        const old = [
            { id: 'inc7', level: 'alert', openedAt: '2026-09-20T08:00:00.000Z', resolvedAt: '2026-09-20T08:00:00.000Z', ackedAt: null, alert: 'Large swaps', words: 'Swap of $120k' },
            { id: 'inc1', level: 'alert', openedAt: '2026-09-16T10:00:00.000Z', resolvedAt: null, ackedAt: null, alert: 'Treasury floor', words: null },
            { id: 'inc0', level: 'warning', openedAt: '2026-09-10T10:00:00.000Z', resolvedAt: '2026-09-10T11:00:00.000Z', ackedAt: null, alert: 'Big transfers', words: null },
        ];
        mockApi({ 'POST /api/mainnet/tools/list_fired_alerts': () => fired(old, { days: 30, open: 1 }) });
        await alertsCommand(['fired']);
        const out = printed();
        expect(out[2]).toMatch(/^inc7 +alert +2026-09-20 08:00 +Sent +Large swaps/);
        expect(out[3]).toMatch(/^inc1 +alert +2026-09-16 10:00 +Alerting +Treasury floor$/);
        expect(out[4]).toMatch(/^inc0 +warning +2026-09-10 10:00 +Cleared 2026-09-10 11:00 +Big transfers$/);
    });

    it('show prints evidence per input and every delivery', async () => {
        mockApi({
            'GET /api/mainnet/incidents/inc1': () => ({
                payload: {
                    incident: {
                        id: 'inc1', kind: 'breach', openedAt: '2026-09-16T10:00:00Z', resolvedAt: null, level: 'alert', peakLevel: 'alert', alertedAt: '2026-09-16T10:01:00Z',
                        openInputs: { bal: { raw: '0x01', at: '2026-09-16T10:00:00Z', block: '0x10' } },
                        alertInputs: null,
                        ackedAt: '2026-09-16T10:30:00Z', ackedBy: { name: 'Theo', email: null }, notifyCount: 2,
                        deliveries: [
                            { id: 'd1', round: 0, status: 'sent', attempts: 1, lastError: null, sentAt: '2026-09-16T10:00:05Z', channel: { id: 'ch1', kind: 'telegram', label: null } },
                            { id: 'd2', round: 1, status: 'failed', attempts: 3, lastError: 'chat not found', sentAt: null, channel: { id: 'ch2', kind: 'discord_bot', label: '#alerts' } },
                        ],
                        invariant: { id: 'inv1', name: 'Treasury floor', exprText: 'bal >= 25000', warnExprText: null, inputs: [{ alias: 'bal', trackedOnchainValue: { id: 'm1', chainId: 1, address: '0x1111111111111111111111111111111111111111', kind: 'nativeBalance', label: 'Bal', lastValue: 24000 } }] },
                    },
                },
            }),
        });
        await showIncident(['inc1']);
        const out = printed().join('\n');
        // the app's words (2026-12-03): no acknowledging, no escalation, messages rather than notifications
        expect(out).toMatch(/Alerting — opened 2026-09-16T10:00:00Z, entered critical 2026-09-16T10:01:00Z/);
        expect(out).not.toMatch(/acked|escalated|episode|notification/);
        expect(out).toMatch(/bal {21} raw 0x01 @ block 0x10 {3}now 24,000/);
        expect(out).toMatch(/messages sent: 2/);
        expect(out).toMatch(/message 1 {2}sent {6}telegram ch1 {2}sent 2026-09-16T10:00:05Z/);
        expect(out).toMatch(/message 2 {2}failed {4}discord_bot #alerts {2}error: chat not found/);
    });

    it('a default monitor episode prints its words in the list; `alert show <id>` reads the one that fired when the id is no alert set up', async () => {
        mockApi({
            ...none,
            'POST /api/mainnet/tools/list_fired_alerts': () => fired([{ id: 'inc9', invariantId: 'b1', level: 'alert', peakLevel: 'alert', openedAt: '2026-09-27T09:00:00Z', resolvedAt: null, ackedAt: null, chainId: 1, address: '0x2222222222222222222222222222222222222222', alert: 'Revert spike', words: 'Reverting 6.7% of transactions in the last hour, 24h rate 1.1%' }], { days: 7 }),
            'GET /api/mainnet/incidents/nope': () => ({ status: 404, payload: { error: 'Not found' } }),
            'GET /api/mainnet/incidents/inc9': () => ({
                payload: {
                    incident: {
                        id: 'inc9', kind: 'breach', openedAt: '2026-09-27T09:00:00Z', resolvedAt: null, level: 'alert', peakLevel: 'alert', alertedAt: null,
                        openInputs: { builtin: 'revertRate', chainId: 1, address: '0x2222222222222222222222222222222222222222', label: 'Router', at: '2026-09-27T09:00:00Z', sentence: 'Reverting 6.7% of transactions in the last hour, 24h rate 1.1%', detail: '8 of 120 reverted', reading: { rate: 0.067, failed: 8, total: 120 }, txHashes: ['0xabc', '0xdef'] },
                        alertInputs: null, ackedAt: null, ackedBy: null, notifyCount: 1, deliveries: [],
                        invariant: { id: 'b1', name: 'Revert spike', exprText: 'The share…', warnExprText: null, inputs: [] },
                    },
                },
            }),
        });
        await alertsCommand(['fired']);
        expect(printed()[2]).toMatch(/Revert spike — Reverting 6\.7% of transactions in the last hour, 24h rate 1\.1% {2}\[chain 1 0x2222…2222\]$/);
        await alertsCommand(['show', 'inc9']);
        const out = printed().join('\n');
        expect(out).toMatch(/contract: chain 1 0x2222222222222222222222222222222222222222 \(Router\)/);
        expect(out).toMatch(/reading: {2}Reverting 6\.7%/);
        expect(out).toMatch(/8 of 120 reverted/);
        expect(out).toMatch(/rate {20} 0\.067/);
        expect(out).toMatch(/tx: 0xabc, 0xdef/);
        expect(out).toMatch(/Revert spike {2}\(fired inc9, alert b1\)/);
        await expect(alertsCommand(['show', 'nope'])).rejects.toThrow('No alert matches "nope": `contract-dev alert` lists the alerts set up, `contract-dev alert fired` what fired.');
    });

    it('ack / unack are refused: alerts send once when they start and once when they clear (2026-12-03)', async () => {
        const calls = mockApi({});
        await expect(alertsCmd(['ack', 'inc1'])).rejects.toThrow('Alerts are not acknowledged any more');
        await expect(alertsCmd(['unack', 'inc1'])).rejects.toThrow('Alerts are not acknowledged any more');
        expect(calls).toHaveLength(0);
    });
});
