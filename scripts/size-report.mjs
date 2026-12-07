// Prints raw and gzip sizes of the built files. In GitHub Actions it also writes them to the job summary.
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Every file of each build: the two entries (index, plugin) share chunks.
const files = ['vue3', 'vue2'].flatMap(build =>
  readdirSync(join(root, 'dist', build))
    .filter(name => /\.(js|css)$/.test(name))
    .sort()
    .map(name => `dist/${build}/${name}`),
);
const kb = n => `${(n / 1024).toFixed(1)} kB`;

const rows = files.map(file => {
  const content = readFileSync(join(root, file));
  return `| \`${file}\` | ${kb(content.length)} | ${kb(gzipSync(content, { level: 9 }).length)} |`;
});
const table = ['| File | Size | Gzip |', '|---|---|---|', ...rows].join('\n');

console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Bundle size\n\n${table}\n`);
