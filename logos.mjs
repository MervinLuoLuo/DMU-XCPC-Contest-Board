// Deja los logos de las escuelas de este paquete como archivos locales.
//
// El tablero (assets/board-ui.js) sólo dibuja dos nombres dentro de assets/logos/: `<12 hex>.webp` y
// `icpc.webp`; el id lo busca por el nombre de la escuela en assets/logos/index.json. Las subidas del
// panel de Hydro viven en /xcpcio-school-logos/<64 hex>.png, un endpoint que un sitio estático no
// tiene — por eso no aparecían. Este script copia esas imágenes aquí con el nombre que el tablero pide.
//
//   node logos.mjs [carpeta]
//
// En la carpeta, cada imagen se nombra con la escuela (`大连海事大学.png`) o con su id
// (`6679674c38d9.png`). Se guarda siempre como `assets/logos/<12 hex>.webp`, que es el único nombre
// que el tablero pide; PNG y JPEG se convierten con ImageMagick (o cwebp).
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { execFileSync } from 'node:child_process';

const source = process.argv[2] || './logos-source';
const IMAGE = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);
const schoolKey = (name) => String(name).normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
// El id son los 12 primeros caracteres hexadecimales de la escuela (el paquete usa `school-<16 hex>`).
const idOf = (name) => createHash('sha256').update(name.normalize('NFKC').trim().replace(/\s+/g, ' ')).digest('hex').slice(0, 12);

const board = JSON.parse(await readFile('./data/contest.json', 'utf8'));
const schools = [...new Set(board.teams.map((team) => team.organization).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'));

if (!existsSync(source)) {
    console.log(`No existe la carpeta ${source}. Copia ahí las imágenes y vuelve a ejecutar.`);
    console.log('Escuelas de este paquete, y el nombre de archivo que acepta cada una:');
    for (const school of schools) console.log(`  ${school}\n     ${school}.png  o  ${idOf(school)}.png`);
    process.exit(0);
}

await mkdir('./assets/logos', { recursive: true });
const index = JSON.parse(await readFile('./assets/logos/index.json', 'utf8').catch(() => '{"names":{}}'));
index.names ||= {};

let added = 0;
for (const file of readdirSync(source)) {
    const path = join(source, file);
    const ext = extname(file).toLowerCase();
    if (!statSync(path).isFile() || !IMAGE.has(ext)) continue;
    const stem = basename(file, extname(file));
    const school = schools.find((name) => name === stem || idOf(name) === stem);
    if (!school) {
        console.log(`  omitido: ${file} (no es una escuela de este paquete)`);
        continue;
    }
    const id = idOf(school);
    const target = `./assets/logos/${id}.webp`;
    if (ext === '.webp') await copyFile(path, target);
    else convert(path, target);
    index.names[schoolKey(school)] = id;
    added++;
    console.log(`  ${school}  →  ${target}`);
}

await writeFile('./assets/logos/index.json', JSON.stringify(index));

/** A `.webp`, que es el nombre que el tablero pide. */
function convert(from, to) {
    const tools = [['cwebp', ['-quiet', from, '-o', to]], ['magick', [from, to]], ['convert', [from, to]]];
    for (const [bin, args] of tools) {
        try {
            execFileSync(bin, args, { stdio: 'ignore' });
            return;
        } catch { /* následující herramienta */ }
    }
    throw new Error(`no se pudo convertir ${from} a webp: instala cwebp (libwebp) o ImageMagick`);
}
console.log(`${added} 张校徽已写入 assets/logos/index.json`);
