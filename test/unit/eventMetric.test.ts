import { parseRead, definitionFrom } from '../../src/cli/commands/eventMetric';
import { parseFlags } from '../../src/cli/commands/_args';

describe('event metric flags', () => {
  it('reads a plain call, an output, a target and arguments', () => {
    expect(parseRead('fee=fee()', new Set())).toEqual({ name: 'fee', call: 'fee()' });
    expect(parseRead('price=slot0().sqrtPriceX96', new Set())).toEqual({ name: 'price', call: 'slot0()', output: 'sqrtPriceX96' });
    expect(parseRead('dec=decimals() returns (uint8) on t0', new Set())).toEqual({ name: 'dec', call: 'decimals() returns (uint8)', on: 't0' });
    expect(parseRead('f=getFee(address,uint256) on 0x2222222222222222222222222222222222222222 with emitter(), if(a > 0, a, 0)', new Set(['f']))).toEqual({
      name: 'f',
      call: 'getFee(address,uint256)',
      on: '0x2222222222222222222222222222222222222222',
      args: ['emitter()', 'if(a > 0, a, 0)'],
      fixed: true,
    });
    expect(() => parseRead('fee()', new Set())).toThrow(/name=call/);
  });

  it('turns the define flags into the tool input, in order', () => {
    const flags = parseFlags(['Swap fees', '--each', 'Swap', '--read', 'fee=fee()', '--read', 't0=token0()', '--field', 'in0=if(amount0 > 0, amount0, 0)', '--value', 'usd(in0 * fee / 1000000, t0)', '--last', '7d', '--fixed', 't0']);
    expect(definitionFrom(flags)).toEqual({
      events: ['Swap'],
      reads: [{ name: 'fee', call: 'fee()' }, { name: 't0', call: 'token0()', fixed: true }],
      fields: [{ name: 'in0', expr: 'if(amount0 > 0, amount0, 0)' }],
      value: 'usd(in0 * fee / 1000000, t0)',
      history: 7,
    });
    expect(() => definitionFrom(parseFlags(['x', '--last', '400d']))).toThrow(/a year at most/);
    expect(() => definitionFrom(parseFlags(['x', '--last', '6h']))).toThrow(/whole days/);
    // --last 2w is 14 days
    expect(definitionFrom(parseFlags(['x', '--last', '2w'])).history).toBe(14);
  });

  it('a field "on <Event>" is for that event alone; a trailing "on" that names no counted event stays in the expression', () => {
    const d = definitionFrom(parseFlags(['x', '--event', 'BridgeStarted', '--event', 'CctpBridgeTransferStarted', '--field', 'amt=amount on BridgeStarted', '--field', 'amt=amountIn on CctpBridgeTransferStarted', '--field', 'tok=from']));
    expect(d.fields).toEqual([
      { name: 'amt', expr: 'amount', on: 'BridgeStarted' },
      { name: 'amt', expr: 'amountIn', on: 'CctpBridgeTransferStarted' },
      { name: 'tok', expr: 'from' },
    ]);
    // an update names no events: any name after "on" is taken as one, and the server checks it
    expect(definitionFrom(parseFlags(['x', '--field', 'amt=amountIn on CctpBridgeTransferStarted'])).fields).toEqual([{ name: 'amt', expr: 'amountIn', on: 'CctpBridgeTransferStarted' }]);
    expect(definitionFrom(parseFlags(['x', '--event', 'Swap', '--field', 'x=a on b'])).fields).toEqual([{ name: 'x', expr: 'a on b' }]);
  });

  it('--line says what one line of the split is', () => {
    const d = definitionFrom(parseFlags(['x', '--event', 'GardenRedistributed', '--split', 'index', '--line', 'an index']));
    expect(d.split).toBe('index');
    expect(d.line).toBe('an index');
  });
});

import { parseFormulaCall } from '../../src/cli/commands/eventMetric';

describe('formula calls', () => {
  it('reads decimals, a target and arguments', () => {
    expect(parseFormulaCall('pooled=getTotalPooledEther() decimals 18')).toEqual({ name: 'pooled', call: 'getTotalPooledEther()', decimals: 18 });
    expect(parseFormulaCall('bal=balanceOf(address) on 0x2222222222222222222222222222222222222222 with 0x3333333333333333333333333333333333333333 decimals 6')).toEqual({
      name: 'bal',
      call: 'balanceOf(address)',
      on: '0x2222222222222222222222222222222222222222',
      args: ['0x3333333333333333333333333333333333333333'],
      decimals: 6,
    });
    expect(parseFormulaCall('r=getReserves().reserve0')).toEqual({ name: 'r', call: 'getReserves()', output: 'reserve0' });
  });
});
