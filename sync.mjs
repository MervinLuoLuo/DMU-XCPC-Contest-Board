// Deploys CDP packages. Each package becomes `data/<slug>.json` (the board document the page loads)
// plus a `data/<slug>.zip` copy, and `data/contests.json` lists them in the order the sidebar shows.
//
//   node sync.mjs                      重建全部已登记的包（用 data/ 里保存的 .zip）
//   node sync.mjs 名.cdp.zip ...       加入或更新这些包
//   node sync.mjs --remove 名          从榜单中移除
//
// Adding a package: `node sync.mjs Safewind-Cup.zip` (the slug comes from the file name);
// `node sync.mjs cdp.zip --slug dmu-2026` names it explicitly.
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { unzip, unzipBytes, zipEntries } from './cdp/zip.js';
import { buildBoardDocument, collectFiles } from './cdp/data-source.js';

const DATA = './data';
const LIST = `${DATA}/contests.json`;
await mkdir(DATA, { recursive: true });

/**
 * The organizations' own logos are inside the package (`organizations/<id>/logo.*`). They are kept in
 * assets/logos/ named after the school, which is how the board finds one: it looks the school's name
 * up in assets/logos/index.json and loads `<that name>.webp`.
 *
 * A file already there is left alone: a logo dropped in by hand is the one to show.
 */
async function installOrganizationLogos(zip, document) {
    const entries = (await unzipBytes(zip)).filter(([name]) => /\/organizations\/[^/]+\/logo\.[a-z]+$/i.test(name));
    if (!entries.length) return;
    const byOrg = new Map(entries.map(([name, bytes]) => [name.split('/').at(-2), { name, bytes }]));
    const index = JSON.parse(await readFile('./assets/logos/index.json', 'utf8').catch(() => '{"names":{}}'));
    index.names ||= {};
    const schoolOfOrg = new Map(document.teams.map((team) => [String(team.tag?.[0] || '').replace('hydro:school:', ''), team.organization]));
    let added = 0;
    for (const [org, school] of schoolOfOrg) {
        const logo = byOrg.get(org);
        if (!logo || !school) continue;
        const name = school.normalize('NFKC').trim().replace(/\s+/g, ' ');
        const target = `./assets/logos/${name}.webp`;
        if (existsSync(target)) { index.names[schoolKey(name)] = name; continue; }
        const ext = logo.name.split('.').at(-1).toLowerCase();
        const tmp = `./assets/logos/.${name}.${ext}`;
        await writeFile(tmp, logo.bytes);
        try {
            execFileSync('magick', [tmp, target], { stdio: 'ignore' });
        } catch {
            execFileSync('convert', [tmp, target], { stdio: 'ignore' });
        } finally {
            await rm(tmp, { force: true });
        }
        index.names[schoolKey(name)] = name;
        added++;
    }
    await writeFile('./assets/logos/index.json', JSON.stringify({ source: 'contest package', names: index.names }, null, 1));
    if (added) console.log(`  ${added} 个校徽已写入 assets/logos/`);
}

/** File name → a stable slug that survives on any file system and in a URL. */
const slugOf = (file) => basename(file, '.zip').replace(/\.cdp$/i, '')
    .normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'contest';

const list = existsSync(LIST) ? JSON.parse(await readFile(LIST, 'utf8')) : [];
const bySlug = new Map(list.map((entry) => [entry.slug, entry]));

/** The key a school's logo is looked up by (the board normalises the same way). */
const schoolKey = (name) => String(name).normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

async function deploy(path, slug, title) {
    const zip = await readFile(path);
    const entries = await unzip(zip);
    const document = buildBoardDocument(collectFiles(entries));
    await writeFile(`${DATA}/${slug}.json`, JSON.stringify(document));
    // Keep only what the conversion reads. A package also carries team photos and a contest logo —
    // sometimes most of its size — which this project never draws; the original stays where it is.
    // The JSON collections are the package proper; the feed is the fallback for packages that ship
    // only that. Keep one shape, whichever this package has, so the rebuild reads the same thing.
    const collections = entries.filter(([name]) => /^(contest|state|judgement-types|problems|groups|organizations|teams|submissions|judgements|awards)\.json$/.test(String(name).split('/').at(-1)));
    const dataEntries = collections.length ? collections : entries.filter(([name]) => String(name).endsWith('event-feed.ndjson'));
    await writeFile(`${DATA}/${slug}.zip`, zipEntries(dataEntries));
    // The sidebar's second line: when it ran and how many teams took part.
    const day = new Date(document.contest.start_time * 1000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
    const entry = { slug, title: title || document.contest.contest_name,
        subtitle: `${day} · ${document.teams.length} 队` };
    bySlug.set(slug, entry);
    await installOrganizationLogos(zip, document);
    const { contest } = document;
    console.log(`  ${path} → data/${slug}.json：${entry.title}，${contest.problem_quantity} 题，${document.teams.length} 队，${document.submissions.length} 次提交`);
    return entry;
}

const args = process.argv.slice(2);
const removeAt = args.indexOf('--remove');
if (removeAt >= 0) {
    const slug = args[removeAt + 1];
    bySlug.delete(slug);
    await rm(`${DATA}/${slug}.json`, { force: true });
    await rm(`${DATA}/${slug}.zip`, { force: true });
    console.log(`已移除 ${slug}`);
} else if (args.length) {
    // Each argument is a package; `--slug <name>` next after it names it explicitly.
    const slugAt = args.indexOf('--slug');
    const explicit = slugAt >= 0 ? args[slugAt + 1] : null;
    const paths = args.filter((arg, index) => arg !== '--slug' && index !== slugAt + 1);
    for (const path of paths) {
        const slug = explicit || slugOf(path);
        console.log(`部署 ${path} → ${slug}`);
        await deploy(path, slug, bySlug.get(slug)?.title);
    }
} else {
    // No arguments: rebuild every registered package from its saved copy. The list is the source of
    // truth, so a package whose zip is missing is reported instead of silently dropped.
    for (const entry of list) {
        const zipPath = `${DATA}/${entry.slug}.zip`;
        if (!existsSync(zipPath)) { console.log(`跳过 ${entry.slug}：缺少 ${zipPath}`); bySlug.delete(entry.slug); continue; }
        console.log(`重建 ${entry.slug}`);
        await deploy(zipPath, entry.slug, entry.title);
    }
}

// The sidebar order: the order already listed wins, new packages go last.
const ordered = list.map((entry) => bySlug.get(entry.slug)).filter(Boolean);
for (const entry of bySlug.values()) if (!ordered.some((item) => item.slug === entry.slug)) ordered.push(entry);
await writeFile(LIST, JSON.stringify(ordered, null, 2));
console.log(`data/contests.json：${ordered.map((entry) => entry.title).join('、') || '（空）'}`);
