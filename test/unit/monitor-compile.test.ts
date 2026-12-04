import { parseDuration, backtestLines } from '../../src/cli/commands/monitor';
import { alertInputs, alertsCommand } from '../../src/cli/commands/alerts';
import { mockApi, useEnvAuth, printed } from './_mockApi';

// An alert on a contract going quiet, failing or left unanswered: the flags become one create_alert input
// (6.0.0, 2026-12-01; create_monitor until then), and the server's answer prints as the composer shows it.
const SENDER = '0xd6ad03f7d331750a4cca95203e5a1b43c2d2cfac';
const TX = (c: string) => `0x${c.repeat(64)}`;

const firing = (c: string, at: string, value: string) => ({ txHash: TX(c), at, blockNumber: 23_000_000, from: SENDER, args: { from: '0x1111…1111', to: '0x2222…2222', value } });
const ok = (result: unknown) => ({ payload: { ok: true, result, ms: 40 } });

describe('alert create: the words of a condition on a contract', () => {
    it('parseDuration: minutes, hours, days, weeks, seconds; a minute to 30 days', () => {
        expect(parseDuration('90m')).toBe(5400);
        expect(parseDuration('24h')).toBe(86_400);
        expect(parseDuration('3d')).toBe(259_200);
        expect(parseDuration('1w')).toBe(604_800);
        expect(parseDuration('120 sec')).toBe(120);
        expect(parseDuration('6 hours')).toBe(21_600);
        expect(() => parseDuration('30s')).toThrow(/between 1 minute and 30 days/);
        expect(() => parseDuration('31d')).toThrow(/between 1 minute and 30 days/);
        expect(() => parseDuration('soon')).toThrow(/--for must be a duration like 90m, 24h or 3d/);
    });

    it('alertInputs carries only what was given, each flag as the input of its name; backtestLines caps the firings at three', () => {
        expect(alertInputs(['--on', 'wq', '--overdue', '--each', 'WithdrawalRequested', '--answer', 'WithdrawalClaimed', '--match', 'requestId', '--for', '7d'])).toEqual([{ on: 'wq', mode: 'overdue', each: 'WithdrawalRequested', answer: ['WithdrawalClaimed'], match: ['requestId'], windowSec: 604_800 }]);
        expect(alertInputs(['Quiet', '--on', 'steth', '--silence', '--each', 'Submitted', '--to', 'ch1'])).toEqual([{ name: 'Quiet', on: 'steth', mode: 'silence', each: 'Submitted', to: ['ch1'] }]);
        expect(alertInputs(['--on', 'steth', '--failures', '--rows', '{method} == "swap"', '--by', 'method', '--when', 'failed >= 5', '--for', '1h', '--chain', '1'])).toEqual([{ on: 'steth', chainId: 1, mode: 'failures', rows: '{method} == "swap"', by: 'method', when: 'failed >= 5', windowSec: 3600 }]);
        // on a group the person typed it: the many-at-once check is passed
        expect(alertInputs(['--on', 'group:Lido', '--silence', '--each', 'Upgraded'])[0]).toMatchObject({ on: 'group:Lido', confirmMany: true });
        expect(() => alertInputs(['--on', 'steth', '--silence', '--failures'])).toThrow('Pick one of --silence, --failures or --overdue.');
        expect(() => alertInputs(['--on', 'steth', '--silence', 'Swap'])).toThrow(/Unexpected "Swap"|--silence takes no value/);
        // calls are not collected: no alert on a method
        expect(() => alertInputs(['--on', 'steth', '--silence', '--method', 'submit'])).toThrow('calls are not collected');
        expect(() => alertInputs(['--each', 'Swap', '--silence'])).toThrow(/Missing --on \(what the alert is on\)/);
        const many = { window: '7d', matches: 1, recent: [firing('a', '2026-10-12T03:19:00.000Z', '1'), firing('b', '2026-10-12T03:19:00.000Z', '2'), firing('c', '2026-10-12T03:19:00.000Z', '3'), firing('d', '2026-10-12T03:19:00.000Z', '4')] };
        expect(backtestLines(many)).toHaveLength(4);
        expect(backtestLines(many)[0]).toBe('  backtest:    Would have fired 1 time in 7 days');
        expect(backtestLines({ window: '7d', matches: 0, recent: [] })).toEqual(['  backtest:    Would have fired 0 times in 7 days']);
        expect(backtestLines(null)).toEqual(['  backtest:    unavailable']);
    });

    it('a capped replay says it read the newest events only, not the whole week', () => {
        expect(backtestLines({ window: '7d', matches: 2, recent: [], scanned: 20_000, capped: true })[0]).toBe('  backtest:    Would have fired 2 times in the newest 20,000 events read (less than 7 days: the week holds more)');
    });
});

describe('alert create on a contract, through create_alert', () => {
    useEnvAuth();

    it('--overdue sends create_alert and prints the sentence and the id: saving replays nothing', async () => {
        const created = { type: 'condition', kind: 'overdue', alert: { id: 'inv9', name: 'Withdrawal unclaimed', kind: 'unanswered', status: 'warming' }, sentence: 'WithdrawalRequested not followed by WithdrawalClaimed within 7 days, matched on requestId', backtest: null, notes: [] };
        const calls = mockApi({ 'POST /api/mainnet/tools/create_alert': () => ok(created) });
        const result = await alertsCommand(['create', 'Withdrawal unclaimed', '--on', 'wq', '--overdue', '--each', 'WithdrawalRequested', '--answer', 'WithdrawalClaimed', '--match', 'requestId', '--for', '7d', '--to', '#alerts']);
        expect(calls.map((c) => c.path)).toEqual(['/api/mainnet/tools/create_alert']);
        expect(calls[0].body).toEqual({ input: { name: 'Withdrawal unclaimed', on: 'wq', mode: 'overdue', each: 'WithdrawalRequested', answer: ['WithdrawalClaimed'], match: ['requestId'], windowSec: 604_800, to: ['#alerts'] } });
        expect(printed()).toEqual([created.sentence, 'Created alert "Withdrawal unclaimed" (inv9).']);
        expect(result).toEqual(created);
    });

    it('--silence prints the backtest; --remind is refused; a refusal comes back in the server\'s words', async () => {
        const calls = mockApi({ 'POST /api/mainnet/tools/create_alert': () => ok({ type: 'condition', kind: 'silence', alert: { id: 'inv10', name: 'No Submitted on Lido: stETH' }, sentence: 'Submitted has not been seen for 6 hours', backtest: { window: '7d', occurrences: 3, lastSeenAt: null } }) });
        await alertsCommand(['create', '--on', 'steth', '--silence', '--each', 'Submitted', '--for', '6h', '--to', 'telegram']);
        expect(calls[0].body).toEqual({ input: { on: 'steth', mode: 'silence', each: 'Submitted', windowSec: 21_600, to: ['telegram'] } });
        expect(printed()).toEqual(['Submitted has not been seen for 6 hours', '  backtest:    Seen 3 times in 7 days', 'Created alert "No Submitted on Lido: stETH" (inv10).']);
        await expect(alertsCommand(['create', '--on', 'steth', '--silence', '--each', 'Submitted', '--remind'])).rejects.toThrow('Alerts no longer remind');

        mockApi({ 'POST /api/mainnet/tools/create_alert': () => ({ status: 403, payload: { ok: false, error: 'This workspace has used all of its monitors.', code: 'UPGRADE_REQUIRED' } }) });
        await expect(alertsCommand(['create', '--on', 'steth', '--silence', '--each', 'Transfer'])).rejects.toThrow('This workspace has used all of its monitors.');
    });

    it('on a group: one alert on each contract, said as a set', async () => {
        const set = {
            type: 'condition',
            kind: 'silence',
            monitors: 3,
            sentence: 'Upgraded is emitted',
            created: [
                { id: 'a1', name: 'Upgrade · stETH', contract: 'stETH' },
                { id: 'a2', name: 'Upgrade · wstETH', contract: 'wstETH' },
                { id: 'a3', name: 'Upgrade · Withdrawal Queue', contract: 'Withdrawal Queue' },
            ],
            failed: [],
            skippedCount: 2,
            skipped: [{ contract: 'GateSeal', reason: 'no ABI known' }],
        };
        const calls = mockApi({ 'POST /api/mainnet/tools/create_alert': () => ok(set) });
        const result = await alertsCommand(['create', 'Upgrade', '--on', 'group:Lido', '--silence', '--each', 'Upgraded']);
        expect(calls[0].body).toEqual({ input: { name: 'Upgrade', on: 'group:Lido', mode: 'silence', each: 'Upgraded', confirmMany: true } });
        expect(printed()).toEqual(['Upgraded is emitted', 'Created 3 alerts in Lido, one on each contract that has it.', 'Left out 2 contracts that do not have it.', '  no ABI known: GateSeal']);
        expect(result).toEqual(set);
    });
});

describe('alert create: several events', () => {
    useEnvAuth();

    it('several --each make one alert each, side by side, one line each; a failed one does not stop the rest', async () => {
        const calls = mockApi({
            'POST /api/mainnet/tools/create_alert': (c) =>
                c.body.input.each === 'Nope'
                    ? { status: 404, payload: { ok: false, error: 'No contract in Lido can take this monitor.', code: 'NONE_FIT' } }
                    : ok({ type: 'condition', kind: 'silence', monitors: 2, sentence: `${c.body.input.each} is emitted`, created: [{ id: 'a', name: 'x', contract: 'A' }, { id: 'b', name: 'y', contract: 'B' }], failed: [], skippedCount: 5, skipped: [] }),
        });
        const out: any = await alertsCommand(['create', 'Control', '--on', 'group:Lido', '--silence', '--each', 'Upgraded', '--each', 'Paused', '--each', 'Nope']);
        expect(calls.map((c) => c.body.input.each).sort()).toEqual(['Nope', 'Paused', 'Upgraded']);
        expect(calls.find((c) => c.body.input.each === 'Paused')!.body.input).toEqual({ name: 'Control · Paused', on: 'group:Lido', mode: 'silence', each: 'Paused', confirmMany: true });
        expect(printed()).toEqual(['Upgraded: 2 alerts · left out 5', 'Paused: 2 alerts · left out 5', 'Nope: not created — No contract in Lido can take this monitor.']);
        expect(out).toHaveLength(3);
    });

    it('when every event fails, each reason is said once, as the error; an activity alert follows one event', async () => {
        mockApi({ 'POST /api/mainnet/tools/create_alert': (c) => ({ status: 400, payload: { ok: false, error: `No contract in Uniswap v3 can take this monitor: no ${c.body.input.each} event.`, code: 'NONE_FIT' } }) });
        await expect(alertsCommand(['create', '--on', 'group:Uniswap v3', '--silence', '--each', 'Upgraded', '--each', 'Paused'])).rejects.toThrow(
            'Upgraded: No contract in Uniswap v3 can take this monitor: no Upgraded event.\nPaused: No contract in Uniswap v3 can take this monitor: no Paused event.',
        );
        expect(printed()).toEqual([]);
        mockApi({ 'POST /api/mainnet/tools/create_alert': () => ({ status: 403, payload: { ok: false, error: 'This workspace has used all of its monitors.', code: 'UPGRADE_REQUIRED' } }) });
        await expect(alertsCommand(['create', '--on', 'pool', '--silence', '--each', 'Mint', '--each', 'Burn'])).rejects.toThrow(/^This workspace has used all of its monitors\.$/);
        expect(() => alertInputs(['--on', 'pool', '--each', 'Mint', '--each', 'Burn', '--message', 'm'])).toThrow('An alert on something happening follows one event: make one alert for each.');
    });
});

describe('--when, one formula', () => {
    useEnvAuth();

    it('a metric with --when goes to create_alert as it was written; --warn is refused', async () => {
        const calls = mockApi({ 'POST /api/mainnet/tools/create_alert': () => ok({ type: 'condition', kind: 'metric', alert: { id: 'm1', name: 'Treasury low', rule: 'treasury >= 25000' } }) });
        await alertsCommand(['create', 'Treasury low', '--on', 'metric:Treasury', '--when', 'value < 25000', '--to', '#alerts', '--max-age', '600']);
        expect(calls[0].body.input).toEqual({ name: 'Treasury low', on: 'metric:Treasury', when: 'value < 25000', maxAgeSec: 600, to: ['#alerts'] });
        expect(printed()).toEqual(['Created alert "Treasury low" (m1): alerts when value < 25000.', 'First verdict on the next reading.']);
        await expect(alertsCommand(['create', 'Treasury low', '--on', 'metric:Treasury', '--when', 'value < 25000', '--warn', 'value < 30000'])).rejects.toThrow('An alert on a condition has one line: --when.');
        await expect(alertsCommand(['create', 'X', '--on', 'metric:Treasury', '--when', 'value < 1', '--max-age', '5'])).rejects.toThrow(/at least 30/);
        await expect(alertsCommand(['create', 'X', '--on', 'metric:Fees', '--when', 'total(1h) > 1', '--level', 'loud'])).rejects.toThrow('--level takes critical or warning.');
        await expect(alertsCommand(['create', 'X', '--on', 'metric:Fees', '--when', 'total(1h) > 1', '--per', 'some'])).rejects.toThrow(/--per takes total/);
        await expect(alertsCommand(['create', 'X', '--on', 'metric:Fees', '--below', '5'])).rejects.toThrow('--below is not taken by alert create (try: alert help).');
        expect(calls).toHaveLength(1);
    });
});
