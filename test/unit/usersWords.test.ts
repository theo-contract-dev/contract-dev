import { autoCountLabel, countClause, countFlag, groupClause, impliedRule, isImpliedRule, parseGroup, ruleRefs, shell, sumClause, sumFlag, trackClause, trackGroup, whoClause } from '../../src/cli/commands/_usersWords';

// The flags of `contract-dev user` against the clauses the server keeps: each way, and back.
describe('users words', () => {
    test('a count and a sum are written label first, and sent the way the server keeps them', () => {
        expect(countClause('Swaps=Swap')).toBe('Swap:Swaps');
        expect(countClause('LP deposits=Deposited on owner')).toBe('Deposited:"LP deposits" on owner');
        expect(sumClause('Volume=Swap.amount')).toBe('Swap.amount:Volume');
        expect(sumClause('Volume=abs(Swap.amount0) token 0xabc show usd')).toBe('abs(Swap.amount0):Volume token 0xabc show usd');
        // a sum over event data is the server's own form already
        expect(sumClause('Volume=from table:Swaps; value usd')).toBe('Volume=from table:Swaps; value usd');
        expect(sumClause('Volume=each Swap; value usd(abs(amount0), c0)')).toBe('Volume=each Swap; value usd(abs(amount0), c0)');
        expect(() => countClause('Swap')).toThrow('write it <Label>=<Event>');
        expect(() => sumClause('Volume=amount')).toThrow('after the = goes the event and the field');
        // and back, for user show
        expect(countFlag('Deposited:"LP deposits" on owner')).toBe('LP deposits=Deposited on owner');
        expect(sumFlag('abs(Swap.amount0):Volume token 0xabc show usd')).toBe('Volume=abs(Swap.amount0) token 0xabc show usd');
        expect(sumFlag('Volume=from table:Swaps; value usd')).toBe('Volume=from table:Swaps; value usd');
    });

    test('--on narrows a who line that does not say its own scope, ahead of a where', () => {
        expect(whoClause('Swap.sender', undefined)).toBe('Swap.sender');
        expect(whoClause('Swap.sender', 'group:Pools')).toBe('Swap.sender on group:Pools');
        expect(whoClause('Swap.signer() where id in Pools', 'PoolManager')).toBe('Swap.signer() on PoolManager where id in Pools');
        expect(whoClause('Swap.sender on Router', 'group:Pools')).toBe('Swap.sender on Router');
        expect(() => whoClause('sender', undefined)).toThrow('write it <Event>.<field>');
    });

    test('a group with no rule of its own is in once it did any of its events', () => {
        expect(autoCountLabel('Swap')).toBe('Swaps');
        expect(autoCountLabel('Deposited')).toBe('Deposited events');
        expect(impliedRule(['Swaps'])).toBe('{Swaps} > 0');
        expect(impliedRule(['Deposits', 'Withdrawals'])).toBe('{Deposits} + {Withdrawals} > 0');
        expect(isImpliedRule('{Deposits} + {Withdrawals} > 0')).toBe(true);
        expect(isImpliedRule('{Volume} > 1000000')).toBe(false);
        expect(ruleRefs('{Swaps} > 0 and {Volume} > {Swaps} * 10')).toEqual(['Swaps', 'Volume']);
    });

    test('a group goes to the server as one clause and reads back the same', () => {
        const g = { name: 'LPs', when: '{LP now} >= 1', show: ['LP now', 'LP net'], rank: 'LP now', type: 'holders' as const };
        expect(groupClause(g)).toBe('LPs={LP now} >= 1; show LP now, LP net; rank LP now; type holders');
        expect(parseGroup(groupClause(g))).toEqual(g);
        // a clause from before groups said their type is kept as the server holds it
        expect(parseGroup('LPs={Deposits} > 0; rank Net; judge position Net')).toEqual({ name: 'LPs', when: '{Deposits} > 0', rank: 'Net', judge: 'position Net' });
        expect(parseGroup('Whales={Volume} > 1000000')).toEqual({ name: 'Whales', when: '{Volume} > 1000000' });
    });

    test('a tracked line names its group, whatever follows it', () => {
        expect(trackClause({ group: 'Traders', top: 100 })).toBe('Traders top 100');
        expect(trackClause({ group: 'Voters', top: 20, by: 'Votes' })).toBe('Voters top 20 by Votes');
        expect(trackClause({ group: 'Partners' })).toBe('Partners');
        expect(trackGroup('Traders top 100')).toBe('Traders');
        expect(trackGroup('Large LPs top 40 by LP net')).toBe('Large LPs');
        expect(trackGroup('"Stand by" top 5')).toBe('Stand by');
        expect(shell('Swaps=Swap')).toBe('Swaps=Swap');
        expect(shell('Net={A} - {B}')).toBe('"Net={A} - {B}"');
    });
});
