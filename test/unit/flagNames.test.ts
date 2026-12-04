import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { flagNamesFile, scanCommandFlags, scanFlags, scanRawFlags } from '../support/scanFlags';
import { nearest, unknownCommand } from '../../src/cli/commands/_help';

const root = join(__dirname, '..', '..', 'src', 'cli');

describe('the flag names the CLI knows', () => {
    it('are the ones its source reads and writes: run `npx ts-node test/support/genFlagNames.ts` after adding a flag', () => {
        expect(readFileSync(join(root, 'commands', '_flagNames.ts'), 'utf8')).toBe(flagNamesFile(scanFlags(root), scanCommandFlags(root), scanRawFlags(root)));
    });

    it('a word nothing answers to is said one way, with the nearest word that does', () => {
        expect(nearest('shwo', ['list', 'show', 'create'])).toBe('show');
        expect(nearest('bogus', ['list', 'show', 'create'])).toBeNull();
        expect(unknownCommand('alert', 'shwo', ['list', 'show']).message).toBe('Unknown command: contract-dev alert shwo. Did you mean "show"? Try: contract-dev alert help');
        expect(unknownCommand('', 'alrt', ['alert', 'report']).message).toBe('Unknown command: contract-dev alrt. Did you mean "alert"? Try: contract-dev help');
    });
});
