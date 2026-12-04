import { alertInputs, alertsCommand, updateInput } from '../../src/cli/commands/alerts';
import { reportArgs, reportsCommand } from '../../src/cli/commands/reports';
import { compareItems, matchItem, monitorItem, reportItem } from '../../src/cli/commands/_sends';
import { run } from '../../src/cli/index';
import { mockApi, useEnvAuth, printed } from './_mockApi';

const channels = [
    { id: 'ch1', kind: 'telegram', enabled: true, label: null, target: '-100123' },
    { id: 'ch2', kind: 'slack', enabled: true, label: '#alerts', target: 'Acme' },
];

const monitor = (over: Record<string, unknown> = {}) => ({
    id: 'inv1',
    name: 'Treasury low',
    kind: null,
    exprAst: {},
    exprText: 'balance >= 25000',
    warnExprAst: null,
    warnExprText: null,
    alertsWhen: { critical: 'Below 25,000', warning: null },
    maxInputAgeSec: null,
    enabled: true,
    snoozedUntil: null,
    notifyAll: false,
    channelIds: ['ch1'],
    status: 'ok',
    statusSince: null,
    lastEvalAt: null,
    inputs: [],
    openIncident: null,
    lastIncidentAt: null,
    ...over,
});

const report = (over: Record<string, unknown> = {}) => ({
    id: 'rep1',
    name: 'Daily report',
    enabled: true,
    scope: { kind: 'workspace' },
    cadence: 'daily',
    weekday: null,
    hour: 9,
    timezone: 'UTC',
    rows: [],
    origin: 'cli',
    nextRunAt: null,
    lastRunAt: null,
    createdAt: '2026-10-01T00:00:00.000Z',
    channels: [channels[1]],
    lastRun: null,
    each: null,
    ...over,
});

describe('alerts and reports: the app’s types and statuses', () => {
    test('a value monitor is an alert on a condition; Active, Alerting (a crossed warning line too), No data, Paused; nowhere to send is not a status', () => {
        expect(monitorItem(monitor() as any, channels as any)).toMatchObject({ type: 'alert', trigger: 'condition', status: 'Active', when: 'alerts when below 25,000', sendsTo: ['-100123'] });
        expect(monitorItem(monitor({ status: 'breached' }) as any, channels as any).status).toBe('Alerting');
        expect(monitorItem(monitor({ status: 'warning' }) as any, channels as any).status).toBe('Alerting');
        expect(monitorItem(monitor({ status: 'stale' }) as any, channels as any).status).toBe('No data');
        expect(monitorItem(monitor({ channelIds: [] }) as any, channels as any)).toMatchObject({ status: 'Active', sendsTo: [] });
        expect(monitorItem(monitor({ enabled: false, status: 'breached' }) as any, channels as any).status).toBe('Paused');
    });

    test('an event monitor reads as an alert on something happening: Active, never Alerting', () => {
        const item = monitorItem(monitor({ kind: 'eventFired', status: 'breached', alertsWhen: { critical: 'Emitted', warning: null } }) as any, channels as any);
        expect(item).toMatchObject({ type: 'alert', trigger: 'event', status: 'Active', when: 'Emitted' });
    });

    test('a scheduled report is a report, an each-time one an alert on something happening; Active or Paused', () => {
        expect(reportItem(report() as any)).toMatchObject({ type: 'report', status: 'Active', when: 'daily 09:00 UTC', sendsTo: ['#alerts'] });
        const each = { kind: 'event', subject: 'Swap', metricId: null, metricName: null, when: 'value >= 10000', message: 'x', digestMinutes: 60 };
        expect(reportItem(report({ cadence: 'each', each, channels: [] }) as any)).toMatchObject({ type: 'alert', trigger: 'event', status: 'Active', when: 'each Swap when value >= 10000 (digest every 1h)' });
        expect(reportItem(report({ enabled: false }) as any).status).toBe('Paused');
    });

    test('the list puts what needs a look first, then by name', () => {
        const items = [reportItem(report({ name: 'B' }) as any), monitorItem(monitor({ name: 'Z', status: 'breached' }) as any, channels as any), reportItem(report({ name: 'A', enabled: false }) as any)];
        expect(items.sort(compareItems).map((i) => i.name)).toEqual(['Z', 'B', 'A']);
    });

    test('a name resolves on its own list; one on the other list is told where it is; two of a name ask for an id', () => {
        const items = [reportItem(report({ id: 'r1', name: 'Swaps' }) as any), monitorItem(monitor({ id: 'm1', name: 'swaps' }) as any, channels as any), monitorItem(monitor({ id: 'm2', name: 'Twin' }) as any, channels as any), monitorItem(monitor({ id: 'm3', name: 'twin' }) as any, channels as any)];
        // the same name on both lists is two different things: each command finds its own
        expect(matchItem(items, 'Swaps', 'report').id).toBe('r1');
        expect(matchItem(items, 'Swaps', 'alert').id).toBe('m1');
        expect(matchItem(items, 'r1', 'report').type).toBe('report');
        expect(() => matchItem(items, 'r1', 'alert')).toThrow('"Swaps" is a report, not an alert: use `contract-dev report` (try: contract-dev report help).');
        expect(() => matchItem(items, 'Twin', 'report')).toThrow('"Twin" is an alert, not a report: use `contract-dev alert` (try: contract-dev alert help).');
        expect(() => matchItem(items, 'Twin', 'alert')).toThrow(/2 alerts are named "Twin" — use an id: m2, m3/);
        expect(() => matchItem(items, 'Nope', 'alert')).toThrow('No alert matches "Nope" (run `contract-dev alert`).');
        expect(() => matchItem(items, 'Nope', 'report')).toThrow('No report matches "Nope" (run `contract-dev report`).');
    });
});

describe('alert create and reports create: the trigger’s own module', () => {
    test('a report: the name becomes --name, the rest passes through; a trigger is refused toward update', () => {
        expect(reportArgs(['Hourly swaps', '--every', '1h', '--row', 'eventCount:Swap', '--to', 'telegram'])).toEqual(['create', '--name', 'Hourly swaps', '--every', '1h', '--row', 'eventCount:Swap', '--to', 'telegram']);
        expect(reportArgs(['Weekly', '--row', 'transactions', '--day', 'friday'])).toEqual(['create', '--name', 'Weekly', '--row', 'transactions', '--day', 'friday']);
        expect(() => reportArgs(['x', '--on-event', 'Swap'])).toThrow(/is an alert on an event/);
    });

    test('an activity alert: each flag is the create_alert input of its name; the kind is the server\'s to read', () => {
        expect(alertInputs(['Large swaps', '--on', 'steth', '--each', 'Swap', '--read', 't0=token0()', '--value', 'usd(amount, t0)', '--where', 'amount > 0', '--when', 'value >= 10000', '--message', '{value}']))
            .toEqual([{ name: 'Large swaps', on: 'steth', each: 'Swap', reads: [{ name: 't0', call: 'token0()' }], value: 'usd(amount, t0)', where: 'amount > 0', when: 'value >= 10000', message: '{value}' }]);
        expect(alertInputs(['--on', 'metric:Swap size (USD)', '--when', 'value >= 10000', '--message', 'm'])).toEqual([{ name: 'Each time: Swap size (USD)', on: 'metric:Swap size (USD)', when: 'value >= 10000', message: 'm' }]);
        expect(alertInputs(['Repaid', '--on', 'table:Loans', '--happens', 'finished', '--message', 'Loan {id} repaid'])).toEqual([{ name: 'Repaid', on: 'table:Loans', happens: 'finished', message: 'Loan {id} repaid' }]);
        expect(alertInputs(['Left', '--on', 'group:Wildcat markets', '--happens', 'left', '--when', '--message', 'm'])).toEqual([{ name: 'Left', on: 'group:Wildcat markets', happens: 'left', when: 'true', message: 'm' }]);
        expect(() => alertInputs(['x', '--on', 'table:Loans', '--happens', 'sometimes', '--message', 'm'])).toThrow('--happens is opened, finished, joined, left or both (got "sometimes").');
        // calls are not collected; --call is a read everywhere else (metric create)
        expect(() => alertInputs(['--on', 'group:pools', '--method', 'pause()', '--message', 'paused'])).toThrow(/function call are not available/);
        expect(() => alertInputs(['--on', 'group:pools', '--call', 'pause()', '--message', 'paused'])).toThrow(/--read "name=call\(\)"/);
        expect(() => alertInputs(['x', '--on', 'steth', '--each', 'Swap', '--message', 'm', '--digest', '1h'])).toThrow(/once per block/);
    });

    test('the triggers before 6.0.0 are refused with the --on line that replaced them', () => {
        expect(() => alertInputs(['x', '--on-value', 'Treasury', '--message', 'm'])).toThrow('--on-value is gone (6.0.0): what an alert is on is --on. Say --on metric:"Treasury" --message "…"');
        expect(() => alertInputs(['x', '--metric', 'Swap size', '--message', 'm'])).toThrow('Say --on metric:"Swap size" --message "…"');
        expect(() => alertInputs(['x', '--on-row', 'Loans:finished', '--message', 'm'])).toThrow('Say --on table:"Loans" --happens finished --message "…"');
        expect(() => alertInputs(['x', '--on-member', 'Pools', '--message', 'm'])).toThrow('Say --on group:"Pools" --message "…"');
        expect(() => alertInputs(['x', '--on-event', 'Swap', '--message', 'm'])).toThrow('Say --each Swap');
        expect(() => alertInputs(['x', '--scope', 'steth', '--each', 'Swap', '--message', 'm'])).toThrow('Say --on steth');
        expect(() => alertInputs(['x', '--on', 'metric:v', '--when', 'value < 1', '--warn', 'value < 2'])).toThrow(/one line/);
    });

    test('an update: each flag is the update_alert input of its name; what it is on is set when it is made', () => {
        expect(updateInput(['--when', 'value < 1', '--message', 'm', '--happens', 'Both', '--to', 'a,b', '--max-age', '60'])).toEqual({ when: 'value < 1', message: 'm', happens: 'both', to: ['a', 'b'], maxAgeSec: 60 });
        expect(updateInput(['--no-max-age', '--to', 'none'])).toEqual({ maxAgeSec: 0, to: [] });
        // an alert on users: how many accounts (all: the whole group) and its quiet period (none drops it)
        expect(updateInput(['--top', 'all', '--again-after', 'none'])).toEqual({ top: 0, againAfter: 'none' });
        expect(updateInput(['--top', '50', '--again-after', '7d'])).toEqual({ top: 50, againAfter: '7d' });
        expect(() => updateInput(['--remind'])).toThrow('Alerts no longer remind');
        expect(() => updateInput(['--top', 'some'])).toThrow('--top takes a whole number, or all');
        expect(() => updateInput(['--value', 'amount'])).toThrow('--value is set when the alert is made. alert update takes --name');
        // the rule of every kind changes in place: a column, a silence or overdue alert's events and stretch, a failures alert's rows
        expect(updateInput(['--each', 'Mint', '--for', '2h'])).toEqual({ each: 'Mint', windowSec: 7200 });
        expect(updateInput(['--column', 'Health factor', '--when', 'value < 1.1'])).toEqual({ column: 'Health factor', when: 'value < 1.1' });
        expect(updateInput(['--answer', 'Claimed', '--match', 'none', '--rows', 'none', '--by', 'method'])).toEqual({ answer: ['Claimed'], match: [], rows: 'none', by: 'method' });
        expect(() => updateInput(['--every', '1h'])).toThrow('--every is set when the alert is made');
        expect(() => updateInput(['--no-digest'])).toThrow(/once per block/);
    });
});

describe('alerts and reports against the API', () => {
    useEnvAuth();
    const base = {
        'GET /api/mainnet/invariants': () => ({ payload: { invariants: [monitor({ status: 'breached', openIncident: { id: 'inc7', openedAt: '2026-11-06T00:00:00Z', level: 'critical', peakLevel: 'critical' } })] } }),
        'GET /api/mainnet/reports': () => ({ payload: { reports: [report()], catalogue: {}, quota: null } }),
        'GET /api/cli/alert-channels': () => ({ payload: { channels } }),
    };

    test('each lists its own with the app’s words; alerts --type and --status narrow', async () => {
        mockApi(base);
        const alerts = (await run(['alert'])) as any[];
        expect(alerts.map((i) => [i.type, i.name, i.status])).toEqual([['alert', 'Treasury low', 'Alerting']]);
        expect(printed()[0]).toMatch(/^Type\s+Name\s+When\s+Status\s+Latest\s+Id$/);
        expect(printed()[1]).toMatch(/^Condition alert\s+Treasury low\s+alerts when below 25,000\s+Active · Alerting/);
        const reports = (await run(['report'])) as any[];
        expect(reports.map((i) => [i.type, i.name, i.status])).toEqual([['report', 'Daily report', 'Active']]);
        expect(printed()[2]).toMatch(/^Name\s+When\s+Status\s+Latest\s+Id$/);
        expect(((await alertsCommand(['list', '--type', 'condition'])) as any[]).map((i) => i.name)).toEqual(['Treasury low']);
        expect(await alertsCommand(['--type', 'activity'])).toEqual([]);
        expect(((await alertsCommand(['--status', 'alerting'])) as any[]).map((i) => i.name)).toEqual(['Treasury low']);
        await expect(alertsCommand(['list', '--type', 'report'])).rejects.toThrow('--type is activity or condition (got "report"). The reports are `contract-dev report`.');
        await expect(reportsCommand(['--status', 'alerting'])).rejects.toThrow('--status is one of Active, Paused (got "alerting").');
    });

    test('ack and unack are refused; only a report runs on demand (send is its alias)', async () => {
        const calls = mockApi({
            ...base,
            'PATCH /api/mainnet/incidents/inc7': () => ({ payload: { ok: true } }),
            'POST /api/mainnet/reports/rep1/run': () => ({ payload: { run: { id: 'run1', status: 'queued', text: null } } }),
        });
        await expect(alertsCommand(['ack', 'Treasury low'])).rejects.toThrow('Alerts are not acknowledged any more');
        await expect(alertsCommand(['unack', 'Treasury low'])).rejects.toThrow('Alerts are not acknowledged any more');
        expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
        await expect(alertsCommand(['run', 'Treasury low'])).rejects.toThrow(/never on demand. A report runs now: `contract-dev report run <name>`/);
        await expect(reportsCommand(['send', 'Treasury low'])).rejects.toThrow('"Treasury low" is an alert, not a report');
        await expect(alertsCommand(['pause', 'Daily report'])).rejects.toThrow('"Daily report" is a report, not an alert');
        await reportsCommand(['run', 'Daily report']);
        expect(calls.some((c) => c.method === 'POST' && c.path === '/api/mainnet/reports/rep1/run')).toBe(true);
    });

    test('alert create with --each sends create_alert, and says what it made in the report\'s words', async () => {
        const calls = mockApi({
            ...base,
            'POST /api/mainnet/tools/create_alert': (c: any) => ({ payload: { ok: true, result: { type: 'activity', kind: 'event', alert: report({ id: 'rep9', name: c.body.input.name, cadence: 'each', channels: [], each: { kind: 'event', subject: 'Swap', metricId: null, metricName: null, when: 'true', message: c.body.input.message, digestMinutes: null } }) }, ms: 5 } }),
        });
        await expect(run(['alert', 'create', 'Swaps', '--group', 'pools', '--each', 'Swap', '--message', '{value}'])).rejects.toThrow('--group is gone: say --on group:<group> (contract-dev alert help).');
        await expect(run(['alert', 'create', 'Swaps', '--on', 'group:pools', '--event', 'Swap', '--message', '{value}'])).rejects.toThrow('--event is gone: say --each <Event> (contract-dev alert help).');
        await expect(run(['alert', 'create', 'report', 'Swaps', '--row', 'transactions'])).rejects.toThrow('A report is made with `contract-dev report create "<name>" …` (try: report help).');
        await run(['alert', 'create', 'Swaps', '--on', 'group:pools', '--each', 'Swap', '--message', '{value}']);
        const post = calls.find((c) => c.method === 'POST');
        expect(post?.path).toBe('/api/mainnet/tools/create_alert');
        expect(post?.body).toEqual({ input: { name: 'Swaps', on: 'group:pools', each: 'Swap', message: '{value}' } });
        expect(printed()[0]).toBe('Created alert "Swaps" (rep9).');
        expect(printed()).toContain('It sends on every new match from now; the history never sends.');
    });

    test('update on an activity alert sends update_alert; pause and resume say what they did', async () => {
        const each = report({ id: 'rep9', name: 'Repaid loans', cadence: 'each', each: { kind: 'row', subject: 'Loans', on: 'finished', when: 'true', message: 'Loan {id} repaid', digestMinutes: null } });
        const calls = mockApi({
            ...base,
            'GET /api/mainnet/reports': () => ({ payload: { reports: [report(), each], catalogue: {}, quota: null } }),
            'POST /api/mainnet/tools/update_alert': (c: any) => ({ payload: { ok: true, result: { updated: true, type: 'activity', alert: { ...each, ...(c.body.input.enabled !== undefined ? { enabled: c.body.input.enabled } : {}) } }, ms: 5 } }),
        });
        await alertsCommand(['update', 'Repaid loans', '--when', '{Principal} > 1000', '--happens', 'both']);
        expect(calls.filter((c) => c.method === 'POST').at(-1)?.body).toEqual({ input: { alert: 'rep9', when: '{Principal} > 1000', happens: 'both' } });
        expect(printed()[0]).toBe('Updated alert "Repaid loans" (rep9).');
        await alertsCommand(['pause', 'Repaid loans']);
        await alertsCommand(['resume', 'Repaid loans']);
        expect(printed().slice(-2)).toEqual(['Paused "Repaid loans" — nothing sends until it is resumed.', 'Resumed "Repaid loans" — it sends on every new match from now.']);
    });
});

describe('alerts: a row threshold (2026-11-08)', () => {
    useEnvAuth();
    const row = (id: string, n: string, status: string) =>
        monitor({ id, name: `Motion unopposed · Easy Track · ${n}`, status, notifyAll: true, channelIds: [], params: { tagTableId: 't1', tagTableMonitorId: 'tm1', tagTableItemId: `i${n}` }, alertsWhen: { critical: 'Objections below 1', warning: null }, lastIncidentAt: status === 'breached' ? '2026-11-08T10:00:00Z' : null });
    const base = {
        'GET /api/mainnet/invariants': () => ({ payload: { invariants: [monitor(), row('r1', '1210', 'breached'), row('r2', '1211', 'ok')] } }),
        'GET /api/mainnet/reports': () => ({ payload: { reports: [], catalogue: {}, quota: null } }),
        'GET /api/cli/alert-channels': () => ({ payload: { channels } }),
    };

    test('alert create --on table: --column sends create_alert with --to; a refusal comes back in the server\'s words', async () => {
        const calls = mockApi({ ...base, 'POST /api/mainnet/tools/create_alert': () => ({ payload: { ok: true, result: { type: 'condition', kind: 'table rows', table: { id: 't1', name: 'Easy Track motions' }, alert: { id: 'tm1', name: 'Motion unopposed', words: 'Motion unopposed: objections below 1', rows: 2 } }, ms: 9 } }) });
        await alertsCommand(['create', 'Motion unopposed', '--on', 'table:"Easy Track motions"', '--column', 'Objections', '--when', 'value < 1']);
        expect(calls.find((c) => c.path.endsWith('create_alert'))?.body).toEqual({ input: { name: 'Motion unopposed', on: 'table:"Easy Track motions"', column: 'Objections', when: 'value < 1' } });
        expect(printed()[0]).toBe('Created row threshold "Motion unopposed" (tm1) on Easy Track motions: Motion unopposed: objections below 1.');
        expect(printed()[1]).toBe('2 open rows carry it now; each row opened from now gets it, each row finished loses it.');
        await alertsCommand(['create', 'X', '--on', 'table:Loans', '--column', 'Health', '--when', 'value < 1', '--to', '#alerts']);
        expect(calls.filter((c) => c.path.endsWith('create_alert'))[1]?.body.input.to).toEqual(['#alerts']);
        await expect(alertsCommand(['create', 'X', '--on', 'table:Loans', '--column', 'Health', '--when', 'value < 1', '--remind'])).rejects.toThrow('Alerts no longer remind');
    });

    test('its rows list as one line, Alerting while any row is; delete sends delete_alert on the rule', async () => {
        const calls = mockApi({ ...base, 'POST /api/mainnet/tools/delete_alert': () => ({ payload: { ok: true, result: { deleted: true, name: 'Motion unopposed', type: 'condition' }, ms: 4 } }) });
        const all = (await alertsCommand(['list'])) as any[];
        expect(all.map((i) => [i.name, i.status, i.source])).toEqual([['Motion unopposed', 'Alerting', 'table'], ['Treasury low', 'Active', 'monitor']]);
        expect(all[0].when).toBe('alerts when objections below 1 · 2 open rows, 1 alerting');
        await alertsCommand(['delete', 'Motion unopposed']);
        expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ input: { alert: 'tm1' } });
        expect(printed().at(-1)).toBe('Deleted row threshold "Motion unopposed" and its alert on 2 open rows.');
    });
});

describe('alert create --overdue', () => {
    test('is one create_alert input, the mode its flag', () => {
        expect(alertInputs(['Unclaimed', '--on', 'wq', '--overdue', '--each', 'WithdrawalRequested', '--answer', 'WithdrawalClaimed', '--for', '7d'])).toEqual([{ name: 'Unclaimed', on: 'wq', mode: 'overdue', each: 'WithdrawalRequested', answer: ['WithdrawalClaimed'], windowSec: 604_800 }]);
    });
});

describe('alert update on a row threshold', () => {
    useEnvAuth();
    test('--to re-points the rule and every row through update_alert; --to none sends nowhere', async () => {
        const row = monitor({ id: 'r1', name: 'Loan at risk · Pool · 7', params: { tagTableId: 't1', tagTableMonitorId: 'tm1' }, alertsWhen: { critical: 'Below 1.1', warning: null } });
        const calls = mockApi({
            'GET /api/mainnet/invariants': () => ({ payload: { invariants: [row] } }),
            'GET /api/mainnet/reports': () => ({ payload: { reports: [], catalogue: {}, quota: null } }),
            'GET /api/cli/alert-channels': () => ({ payload: { channels } }),
            'POST /api/mainnet/tools/update_alert': () => ({ payload: { ok: true, result: { updated: true, type: 'condition', alert: { id: 'tm1', name: 'Loan at risk', rows: 1, destinations: 1 } }, ms: 4 } }),
        });
        await alertsCommand(['update', 'Loan at risk', '--to', '#alerts']);
        expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ input: { alert: 'tm1', to: ['#alerts'] } });
        expect(printed().at(-1)).toBe('Updated "Loan at risk": sends to #alerts, on 1 open row and every row that opens.');
        await alertsCommand(['update', 'Loan at risk', '--to', 'none']);
        expect(calls.filter((c) => c.method === 'POST')[1]?.body).toEqual({ input: { alert: 'tm1', to: [] } });
    });
});

describe('the words an alert wears (shared with the app rail)', () => {
    const { ALERT_TYPE_WORD, eachTriggerWord, monitorTriggerWord, monitorTrigger } = require('../../src/cli/commands/_alertWords');
    test('type by trigger', () => {
        expect(ALERT_TYPE_WORD.event).toBe('Activity alert');
        expect(ALERT_TYPE_WORD.condition).toBe('Condition alert');
        expect(monitorTrigger({ kind: 'eventFired' })).toBe('event');
        expect(monitorTrigger({ kind: 'metricWindow' })).toBe('condition');
        expect(monitorTrigger({ kind: null })).toBe('condition');
    });
    test('an alert on something happening, by its trigger', () => {
        expect(eachTriggerWord({ kind: 'metricRecord' })).toBe('Event');
        expect(eachTriggerWord({ kind: 'value' })).toBe('Metric changed');
        expect(eachTriggerWord({ kind: 'row', on: 'opened' })).toBe('Row opened');
        expect(eachTriggerWord({ kind: 'row', on: 'finished' })).toBe('Row closed');
        expect(eachTriggerWord({ kind: 'row', on: 'both' })).toBe('Row opened or closed');
        expect(eachTriggerWord({ kind: 'member', on: 'joined' })).toBe('Joined group');
        expect(eachTriggerWord({ kind: 'member', on: 'left' })).toBe('Left group');
        expect(eachTriggerWord({ kind: 'call' })).toBe('Function call');
    });
    test('an alert on a condition, by its kind: one word for a threshold on any metric', () => {
        expect(monitorTriggerWord({ kind: null })).toBe('Metric threshold');
        expect(monitorTriggerWord({ kind: 'metricWindow' })).toBe('Metric threshold');
        expect(monitorTriggerWord({ kind: 'silence' })).toBe('Gone quiet');
        expect(monitorTriggerWord({ kind: 'unanswered' })).toBe('Overdue');
        expect(monitorTriggerWord({ kind: 'failures' })).toBe('Failing calls');
        expect(monitorTriggerWord({ kind: null, params: { tagTableMonitorId: 'ttm1' } })).toBe('Row threshold');
        expect(monitorTriggerWord({ kind: 'eventFired' })).toBe('Event');
    });
});
