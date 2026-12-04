import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flagNamesFile, scanCommandFlags, scanFlags, scanRawFlags } from './scanFlags';

const root = join(__dirname, '..', '..', 'src', 'cli');
const names = scanFlags(root);
writeFileSync(join(root, 'commands', '_flagNames.ts'), flagNamesFile(names, scanCommandFlags(root), scanRawFlags(root)));
console.log(`${names.length} flag names written.`);
