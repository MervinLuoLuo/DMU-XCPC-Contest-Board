// Deploys a CDP package: `node sync.mjs [path/to/cdp.zip]` unpacks it, writes the board document the
// page loads (data/contest.json) and keeps the package beside it for reference. `node build.mjs` then
// regenerates index.html. Both run before publishing; GitHub Pages serves the result as static files.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { unzip } from './cdp/zip.js';
import { buildBoardDocument, collectFiles } from './cdp/data-source.js';

const source = process.argv[2] || './cdp.zip';
const entries = await unzip(await readFile(source));
const files = collectFiles(entries);
const document = buildBoardDocument(files);
await mkdir('./data', { recursive: true });
await writeFile('./data/contest.json', JSON.stringify(document));
await writeFile('./data/contest.zip', await readFile(source));
const { contest_name, problem_quantity } = document.contest;
console.log(`${source} → data/contest.json：${contest_name}，${problem_quantity} 题，${document.teams.length} 队，${document.submissions.length} 次提交`);
