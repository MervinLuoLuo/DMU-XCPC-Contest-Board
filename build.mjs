// Genera el sitio publicado. XCPCIO reserva la ruta `/` para su propio índice de concursos
// (pide index/contest_list.json) y sólo dibuja el tablero fuera de ella, así que el tablero vive
// en board/scoreboard/, como en el plugin (contest/<id>/scoreboard/xcpcio-plus); `/` redirige ahí.
// Uso: node build.mjs
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const DIR = 'board/scoreboard/';
const manifest = JSON.parse(await readFile('./assets/manifest.json', 'utf8'));
// El manifiesto trae rutas relativas a la raíz del plugin (assets/...): dentro de assets/ van sin prefijo.
const entry = (name) => name.replace(/^assets\//, '');
const page = (await readFile('./templates/index.html', 'utf8'))
    .replaceAll('{{ root }}', '../../')
    .replace('{{ css }}', entry(manifest.css))
    .replace('{{ js }}', entry(manifest.js))
    .replaceAll('{{', '').replaceAll('}}', '');

await mkdir(DIR, { recursive: true });
await writeFile(`${DIR}index.html`, page);
await writeFile('./index.html', `<!doctype html>
<meta charset="utf-8">
<title>DMU XCPC Board</title>
<link rel="canonical" href="./${DIR}">
<link rel="icon" href="./assets/Site-Logo.svg" type="image/svg+xml">
<script>location.replace('./${DIR}' + location.search + location.hash);</script>
<p>正在打开排名… <a href="./${DIR}">立即前往</a></p>
`);
console.log(`index.html → ${DIR} (assets/${entry(manifest.js)})`);
