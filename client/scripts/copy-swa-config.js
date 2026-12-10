// Static Web Apps reads staticwebapp.config.json from the uploaded folder, so
// the build copies it into dist/.
import { copyFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(projectRoot, 'staticwebapp.config.json');
const destination = resolve(projectRoot, 'dist', 'staticwebapp.config.json');

if (!existsSync(source)) throw new Error(`Missing source file: ${source}`);
copyFileSync(source, destination);
console.log('[build] copied staticwebapp.config.json into dist/');
