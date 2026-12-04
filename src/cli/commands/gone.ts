// The question commands folded into `query` in 5.0.0: `events` and `history` are refused with the `query events` line
// that asks the same thing, built from what was typed (a contract, --group, --event, --window, the rest as they were).

/** A flag's value as it would be typed again: quoted when it holds a space or a shell character. */
const quoted = (v: string): string => (/^[A-Za-z0-9_.:@/+-]+$/.test(v) ? v : `"${v.replace(/(["\\$`])/g, '\\$1')}"`);

/** The windows the old commands took, as the --last or the start the new one takes. */
const WINDOW: Record<string, string[]> = { '1h': ['--last', '1h'], '24h': ['--last', '24h'], '7d': ['--last', '7d'], '30d': ['--last', '30d'], '90d': ['--last', '90d'], '365d': ['--last', '365d'], '1y': ['--since', 'launch'], all: ['--since', 'launch'] };

/** `contract-dev events …` or `contract-dev history …` as its `contract-dev query events …` line, with why. */
export function goneQuestion(cmd: string, args: string[]): string {
  const history = cmd === 'history';
  const out: string[] = ['contract-dev', 'query', 'events'];
  const rest: string[] = [];
  let windowSet = false;
  let on: string | null = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const eq = a.startsWith('--') && a.includes('=') ? a.indexOf('=') : -1;
    const name = a.startsWith('--') ? (eq > 0 ? a.slice(2, eq) : a.slice(2)) : null;
    const value = (): string => (eq > 0 ? a.slice(eq + 1) : (args[++i] ?? ''));
    if (name === null) {
      if (!on && !['help', '-h'].includes(a)) on = a;
      continue;
    }
    if (name === 'group') on = `group:${value()}`;
    else if (name === 'contract') on = value();
    else if (name === 'event') rest.push('--each', quoted(value()));
    else if (name === 'window' || name === 'range') {
      const w = WINDOW[value().trim().toLowerCase()];
      if (w) {
        rest.push(...w);
        windowSet = true;
      }
    } else if (name === 'since') {
      rest.push('--since', quoted(value()));
      windowSet = true;
    } else {
      // a flag with a value keeps it; a switch (--asc, --count, --once) stands alone
      const next = eq > 0 ? a.slice(eq + 1) : args[i + 1];
      const takes = eq > 0 || (next !== undefined && !next.startsWith('--'));
      rest.push(`--${name}`, ...(takes ? [quoted(value())] : []));
    }
  }
  if (on) out.push('--on', quoted(on));
  // a history read the whole life by default
  if (history && !windowSet) rest.push('--since', 'launch');
  const line = [...out, ...rest].join(' ');
  return `contract-dev ${cmd} is gone (5.0.0): every question is contract-dev query. Say: ${line}  (contract-dev query help).`;
}

/**
 * Flags gone in 5.0.0, refused where a person types them with the word that replaced them:
 * `--group is gone: say --on group:<group> (contract-dev metric help).` `gone` maps a flag to what to say instead.
 */
export function refuseGoneFlags(args: string[], gone: Record<string, string>, help: string): void {
  for (const a of args) {
    if (!a.startsWith('--')) continue;
    const name = a.slice(2).split('=')[0];
    if (Object.prototype.hasOwnProperty.call(gone, name)) throw new Error(`--${name} is gone: say ${gone[name]} (contract-dev ${help} help).`);
  }
}

/** The scope and window words every metric command left behind (5.0.0). */
export const METRIC_GONE: Record<string, string> = {
  group: '--on group:<group>',
  contract: '--on <contract>',
  event: '--each <Event>',
  table: '--on table:"<table>"',
  history: '--last <n>d',
  days: '--last <n>d',
  range: '--last <n>d, or --since launch for all of it',
};

/**
 * A verb renamed in 6.0.0 (2026-11-30): every thing is made with `create`, changed with `update` and removed with
 * `delete`, whatever it is (an alert, a report, a metric, a table, a group of users). The old verb is refused with
 * the same line under the new one, built from what was typed.
 */
export function goneVerb(noun: string, old: string, now: string, rest: string[]): string {
  const line = ['contract-dev', noun, now, ...rest.map((w) => (w.startsWith('--') ? w : quoted(w)))].join(' ');
  return `\`contract-dev ${noun} ${old}\` is \`contract-dev ${noun} ${now}\` now (6.0.0: every thing is made with create, changed with update and removed with delete). Say: ${line}`;
}

/**
 * A thing's command is its noun, singular (6.0.0, 2026-12-01): `alert`, `report`, `metric`, `contract`, as `group` and
 * `table` always were. The plural is refused with the same line in the singular, never kept as a second spelling.
 */
export const SINGULAR: Record<string, string> = {
  alerts: 'alert', reports: 'report', metrics: 'metric', contracts: 'contract', users: 'user', wallets: 'wallet',
  channels: 'channel', skills: 'skill', groups: 'group', tables: 'table', workspaces: 'workspace', tools: 'tool',
};

export function goneNoun(plural: string, rest: string[]): string {
  const one = SINGULAR[plural];
  const line = ['contract-dev', one, ...rest.map((w) => (w.startsWith('--') ? w : quoted(w)))].join(' ');
  return `\`contract-dev ${plural}\` is \`contract-dev ${one}\` now (6.0.0: every command is its noun, singular). Say: ${line}`;
}

/** A command folded into another in 6.0.0, refused with where it went. */
export function goneCommand(old: string, now: string, why: string): string {
  return `\`contract-dev ${old}\` is gone (6.0.0): ${why} Say: contract-dev ${now}`;
}

/**
 * `contract-dev notify …`, gone in 6.0.0 (2026-11-30): the alerts and the reports are a command each, as they are a
 * page each in the app. The old line is refused with the line that replaced it, built from what was typed.
 */
export function goneNotify(args: string[]): string {
  const said = (words: string[]): string => words.map((w) => (w.startsWith('--') && !w.includes('=') ? w : w.startsWith('--') ? `${w.slice(0, w.indexOf('=') + 1)}${quoted(w.slice(w.indexOf('=') + 1))}` : quoted(w))).join(' ');
  const [sub, ...rest] = args;
  let line: string;
  if (sub === undefined || sub === 'list' || sub === 'ls' || sub.startsWith('--')) {
    // the list: --type said which half; without it, both
    const flags = sub === undefined || sub === 'list' || sub === 'ls' ? rest : args;
    const out: string[] = [];
    let type: string | null = null;
    for (let i = 0; i < flags.length; i++) {
      const a = flags[i];
      if (a === '--type') type = (flags[++i] ?? '').toLowerCase();
      else if (a.startsWith('--type=')) type = a.slice(7).toLowerCase();
      else out.push(a);
    }
    const tail = out.length ? ` ${said(out)}` : '';
    line = type?.startsWith('report') ? `contract-dev report${tail}` : type?.startsWith('alert') ? `contract-dev alert${tail}` : `contract-dev alert${tail} (the alerts) or contract-dev report${tail} (the reports)`;
  } else if (['add', 'create', 'new'].includes(sub)) {
    const [type, ...more] = rest;
    const tail = more.length ? ` ${said(more)}` : ' …';
    if (type === 'report' || type === 'reports') line = `contract-dev report create${tail}`;
    else if (['alert', 'alerts', 'update', 'updates', 'monitor', 'monitors'].includes(type ?? '')) line = `contract-dev alert create${tail}`;
    else line = 'contract-dev alert create … (a message when something happens, or when a condition is met) or contract-dev report create … (figures on a schedule)';
  } else if (sub === 'run' || sub === 'send') line = `contract-dev report run${rest.length ? ` ${said(rest)}` : ' <name>'}`;
  else if (sub === 'ack') line = 'nothing: alerts are not acknowledged any more, each sends once when it starts and once when it clears';
  else if (['show', 'set', 'edit', 'rename', 'pause', 'resume', 'delete', 'remove', 'rm'].includes(sub)) {
    const tail = rest.length ? ` ${said(rest)}` : ' <name>';
    line = `contract-dev alert ${sub}${tail} (an alert) or contract-dev report ${sub}${tail} (a report)`;
  } else line = 'contract-dev alert help, or contract-dev report help';
  return `contract-dev notify is gone (6.0.0): alerts and reports are a command each. Say: ${line}`;
}

/**
 * `query monitors`, `query alerts` and `query reports`, gone in 6.0.0 (2026-11-30): each asked a list that has a
 * command of its own, so there was two of everything. Refused with that command.
 */
export function goneQueryRows(noun: string): string | null {
  const now: Record<string, string> = {
    monitors: 'the alerts set up are contract-dev alert [--type activity|condition] [--status Alerting|No data|Active|Paused]',
    alerts: 'what fired is contract-dev alert fired [--last <n>d | --since <date> [--until <date>]] [--open] (the alerts set up: contract-dev alert)',
    reports: 'the reports are contract-dev report [--status Active|Paused]',
  };
  return now[noun] ? `contract-dev query ${noun} is gone (6.0.0): ${now[noun]}.` : null;
}

/** Where the word `tag:` stands in a value as a scope: `tag:Pools`, `on tag:Vaults`, `transactions@tag:Pools`, `--on=tag:X`. */
const TAG_WORD = /(^|[\s@=;])tag:(?=\S)/;

/**
 * `tag:` is `group:` since 6.0.0 (2026-12-01, Theo: the app, the docs and the `group` command all say group; only this
 * prefix said tag, and some commands took both). A line that says it anywhere is refused before it runs, with the same
 * line in the new word. The server still reads `tag:` (older CLIs send it, saved definitions carry it); nothing prints it.
 */
export function refuseTagWord(args: string[]): void {
  if (!args.some((a) => TAG_WORD.test(a))) return;
  const line = ['contract-dev', ...args.map((a) => a.replace(new RegExp(TAG_WORD.source, 'g'), '$1group:')).map((w) => (w.startsWith('--') ? w : quoted(w)))].join(' ');
  throw new Error(`\`tag:\` is \`group:\` now (6.0.0): a group of contracts is said group:<name>, as the app and the docs say it. Say: ${line}`);
}
