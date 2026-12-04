import { cliWords, inCommandWords, inFlagWords } from '../../src/cli/flagWords';

// A refusal from the server names the tool's inputs; at the terminal it says the flags you typed (2026-12-03).
describe('a refusal in the words you typed', () => {
    it('turns input names into flags, a name that is never English everywhere', () => {
        expect(inFlagWords('top and againAfter are for an alert on users; "X" is not one.')).toBe('--top and --again-after are for an alert on users; "X" is not one.');
        expect(inFlagWords('maxAgeSec is 30 seconds or more, or 0 to drop it.')).toBe('--max-age is 30 seconds or more, or 0 to drop it.');
        expect(inFlagWords('Give rows (the whole list) or addRows/removeRows, not both.')).toBe('Give --row (the whole list) or --add-row/--remove-row, not both.');
        expect(inFlagWords('An interval report needs everyMinutes: any whole number of minutes from 1 to 10080.')).toBe('An interval report needs --every: any whole number of minutes from 1 to 10080.');
        expect(inFlagWords('X is a wallet: say which chain it is read on (chainId).')).toBe('X is a wallet: say which chain it is read on (--chain).');
        expect(inFlagWords('input.remind: not an argument of this tool')).toBe('--remind: not an argument of this tool');
    });

    it('takes a plain word for a name only where a name stands', () => {
        expect(inFlagWords('measure folds groups: pass by too.')).toBe('--measure folds groups: pass --by too.');
        expect(inFlagWords('when: the line is a number in the metric\'s unit, like value > 50000.')).toBe('--when: the line is a number in the metric\'s unit, like value > 50000.');
        expect(inFlagWords('Say what changes: name, when, message, happens, maxAgeSec, top, againAfter or to.')).toBe('Say what changes: --name, --when, --message, --happens, --max-age, --top, --again-after or --to.');
        // English stays English
        expect(inFlagWords('It alerts when the value is below its line, by contract, to the team.')).toBe('It alerts when the value is below its line, by contract, to the team.');
        expect(inFlagWords('This workspace reads the last 30 days.')).toBe('This workspace reads the last 30 days.');
        expect(inFlagWords('a table whose rows a view lists reads no events')).toBe('a table whose rows a view lists reads no events');
    });

    it('leaves quoted values, braces, calls and flags alone, and inputs the CLI fills itself', () => {
        expect(inFlagWords('No alert is called "maxAgeSec when".')).toBe('No alert is called "maxAgeSec when".');
        expect(inFlagWords('when: compare with another column as it is (value < {maxAgeSec}).')).toBe('--when: compare with another column as it is (value < {maxAgeSec}).');
        expect(inFlagWords('--max-age is in seconds')).toBe('--max-age is in seconds');
        expect(inFlagWords('when they agree, call again with confirmMany: true.')).toBe('when they agree, call again with confirmMany: true.');
        // the workspace's own names are never inputs, however they are cased
        expect(inFlagWords('No table is called "x". Tables: Pools (cm1), veFABLES locks (cm2), stETH holders (cm3).')).toBe('No table is called "x". Tables: Pools (cm1), veFABLES locks (cm2), stETH holders (cm3).');
        expect(inFlagWords('No group is called x. Groups: maxAgeTable, aTokens or cbBTC.')).toBe('No group is called x. Groups: maxAgeTable, aTokens or cbBTC.');
    });

    it('says a tool the refusal names as its command, when the server sends it', () => {
        expect(inCommandWords('for another column, create_metric makes a new one.', { create_metric: 'contract-dev metric create' })).toBe('for another column, `contract-dev metric create` makes a new one.');
        expect(inCommandWords('create_metric makes one.', null)).toBe('create_metric makes one.');
        expect(cliWords('maxAgeSec: see read_contract', 'update_alert', { read_contract: 'contract-dev read' })).toBe('--max-age: see `contract-dev read`');
    });
});

describe('sentences the terminal says its own way', () => {
    it('a group is --on group:<group>; a list of inputs is the list of flags', () => {
        expect(inFlagWords('reads run on every contract in scope, and 900 is more than 200. Narrow with group, chainId or kind.')).toBe('reads run on every contract in scope, and 900 is more than 200. Narrow with --on group:<group>, --chain or --kind.');
        expect(inFlagWords('40 contracts at 90 times is 3,600 rows; 2,000 is the most one answer reads. Narrow with group, chainId or kind, or a coarser every.')).toBe('40 contracts at 90 times is 3,600 rows; 2,000 is the most one answer reads. Narrow with --on group:<group>, --chain or --kind, or a coarser --every.');
        expect(inFlagWords('Pass name, description, statuses, formulas, columns, finished, events, tokens, foundLabel, sort, rowPage, rowName, detail or listed: there is nothing to change.')).toMatch(/^Nothing to change: pass --name, --description, --column, .* --show or --hide\.$/);
    });

  it('takes a listed word for a name inside its list only', () => {
    expect(cliWords('each is not taken by a failures alert. It takes: when, rows, by, windowSec.', 'update_alert')).toBe(
      '--each is not taken by a failures alert. It takes: --when, --rows, --by, --for.',
    );
  });
});
