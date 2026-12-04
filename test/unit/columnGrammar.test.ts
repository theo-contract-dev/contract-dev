// One grammar for a column (2026-12-01): `Label=<what> <clauses>`, the same on a table and on a users group, with the
// older forms still read. Pure: the flags are parsed, nothing is sent.
import { parseFlags } from '../../src/cli/commands/_args';
import { columnsFrom, labelled } from '../../src/cli/commands/table';
import { sumClause } from '../../src/cli/commands/_usersWords';

describe('column grammar', () => {
    test('a table column takes its label first, as a users column does, and reads the same as the older form', () => {
        const now = columnsFrom(parseFlags(['--count', 'Queued=WithdrawalQueued on expiry', '--sum', 'Requested=WithdrawalQueued.normalizedAmount on expiry token asset()']));
        const old = columnsFrom(parseFlags(['--count', 'WithdrawalQueued:Queued on expiry', '--sum', 'WithdrawalQueued.normalizedAmount:Requested on expiry token asset()']));
        expect(now).toEqual(old);
    });

    test("a table's field over a window reads the same in both forms", () => {
        const now = columnsFrom(parseFlags(['--sum', 'Fees 7d=feeusd from table:Swaps last 7d', '--count', 'Swaps 7d=from table:Swaps last 7d']));
        const old = columnsFrom(parseFlags(['--sum', 'feeusd:Fees 7d from table:Swaps last 7d', '--count', 'Swaps 7d from table:Swaps last 7d']));
        expect(now).toEqual(old);
    });

    test("a where clause's == is never the label's =", () => {
        expect(labelled('Posted on epoch where epoch == {Next epoch}').label).toBeNull();
        const [col] = columnsFrom(parseFlags(['--sum', 'Posted=Bribed.amount on poolId where epoch == {Next epoch}']));
        expect(col).toMatchObject({ label: 'Posted', event: 'Bribed', field: 'amount', where: 'epoch == {Next epoch}' });
    });

    test("a users group's sum over a table's field goes to the server in the table's words", () => {
        expect(sumClause('Volume=usd from table:Swaps by id')).toBe('Volume=usd from table:Swaps by id');
        expect(sumClause('Volume=Swap.amount token 0xabc show usd')).toBe('Swap.amount:Volume token 0xabc show usd');
    });
});
