// `node test-data.mjs`: the converter matches the package it was built from.
import { existsSync, readFileSync } from 'node:fs';
import { unzip } from './cdp/zip.js';
import { buildBoardDocument, collectFiles, parseRelTime } from './cdp/data-source.js';

// Cada paquete registrado en data/contests.json (el zip guardado junto a su documento).
const registered = JSON.parse(readFileSync('data/contests.json', 'utf8'));
assert(registered.length > 0, 'hay al menos un concurso registrado');
const entries = await unzip(readFileSync('data/dmu-2026.zip'));
const files = collectFiles(entries);
const document = buildBoardDocument(files);
const { contest } = document;

assert(contest.problem_quantity === files.problems.length, 'número de columnas');
assert(document.teams.length === files.teams.length, 'número de equipos');
assert(document.submissions.length === files.submissions.length, 'número de envíos');
assert(contest.start_time === Date.parse(files.state.started) / 1000, 'hora de inicio');
// El motor cobra `contest.penalty` SEGUNDOS por envío rechazado (su valor por defecto es 1200).
assert(contest.penalty === parseRelTime(files.contest.penalty_time) / 1000, 'penalización en segundos');

// El motor otorga medallas por puesto: tantas plazas como equipos premiados en el paquete.
for (const tier of ['gold', 'silver', 'bronze']) {
    const awarded = files.awards.find((award) => award.id === `${tier}-medal`).team_ids.length;
    assert(contest.medal.all[tier] === awarded, `medallas ${tier}`);
}
// Las medallas son de los puestos oficiales: un equipo no oficial (打星) nunca recibe una.
// Un equipo no oficial (打星) no recibe medalla en ningún tablero.
assert(contest.medal.all.hydroAwards.unofficialMedals === false, 'nadie no oficial recibe medalla');
const officialIds = new Set(files.teams.filter((team) => team.group_ids.includes('official')).map((team) => String(team.id)));
for (const tier of ['gold', 'silver', 'bronze']) {
    const awarded = files.awards.find((award) => award.id === `${tier}-medal`).team_ids.map(String);
    assert(awarded.every((id) => officialIds.has(id)), `${tier}: solo equipos oficiales`);
}
assert(contest.medal.all.hydroAwards.firstSolve === files.awards.some((award) => award.id.startsWith('first-to-solve-')), 'primera sangre');

// Cada envío citado tiene una columna y un veredicto válidos.
// Accept is the board's own status; every other verdict is passed through unchanged.
const verdicts = new Set(files.judgements.map((judgement) => judgement.judgement_type_id));
const boardStatus = (verdict) => (verdict === 'AC' || verdict === 'CORRECT' ? 'CORRECT' : verdict);
for (const submission of document.submissions) {
    assert(submission.problem_id >= 0 && submission.problem_id < contest.problem_quantity, 'problema fuera de rango');
    assert(submission.timestamp >= 0, 'envío antes de empezar');
    assert(document.teams.some((team) => team.team_id === submission.team_id), 'equipo desconocido');
    if (submission.status === 'PENDING') continue;
    assert([...verdicts].some((verdict) => boardStatus(verdict) === submission.status), `veredicto ${submission.status}`);
}

// La página publicada no debe pedir el índice de concursos de XCPCIO (eso es la ruta `/`, que no
// dibuja el tablero): el tablero vive en board/scoreboard/ y `/` sólo redirige.
const page = readFileSync('board/scoreboard/index.html', 'utf8');
assert(page.includes('"component": "board"') || page.includes("component: 'board'"), 'componente board en la configuración');
assert(page.includes('board/scoreboard') || page.includes('../../assets/'), 'rutas relativas del tablero');
const entryPoint = readFileSync('index.html', 'utf8');
assert(entryPoint.includes('board/scoreboard/'), 'la portada redirige al tablero');
// Nombre e icono del sitio en las dos páginas publicadas.
for (const file of ['index.html', 'board/scoreboard/index.html', 'index.html']) {
    const html = readFileSync(file, 'utf8');
    assert(html.includes('<title>DMU XCPC Board</title>'), `título en ${file}`);
}
// El icono del sitio es assets/Site-Logo.svg, en el tablero y en la portada que redirige.
assert(readFileSync('board/scoreboard/index.html', 'utf8').includes('assets/Site-Logo.svg'), 'icono en el tablero');
assert(readFileSync('index.html', 'utf8').includes('assets/Site-Logo.svg'), 'icono en la portada');
assert(readFileSync('assets/Site-Logo.svg', 'utf8').includes('<svg'), 'Site-Logo.svg existe');

// El enlace al repositorio está en el pie del carril lateral, y el logo de la marca sale del
// mismo archivo que el icono (Logo.svg ya no está en el proyecto).
const board = readFileSync('board/scoreboard/index.html', 'utf8');
assert(board.includes('DMU-XCPC-Contest-Board'), 'enlace al repositorio en la página');
assert(!/href="[^"]*Logo\.svg"/.test(board.replace(/Site-Logo\.svg/g, '')) && !/src="[^"]*Logo\.svg"/.test(board.replace(/Site-Logo\.svg/g, '')), 'sin referencias a Logo.svg');
assert(board.includes('assets/Site-Logo.svg'), 'logo de la marca');

// Los logos viven en assets/logos/, con el nombre de la escuela: así se ve a quién pertenece cada
// uno y se puede sustituir a mano. index.json dice qué archivo es de cada nombre.
const logos = JSON.parse(readFileSync('assets/logos/index.json', 'utf8'));
for (const [name, file] of Object.entries(logos.names)) {
    assert(existsSync(`assets/logos/${file}.webp`), `logo de ${name}`);
}

// Cada concurso de la lista tiene su documento y su zip, y el documento se puede volver a generar
// desde el zip con el mismo número de equipos y envíos (así un paquete nunca queda a medias).
for (const entry of registered) {
    const stored = JSON.parse(readFileSync(`data/${entry.slug}.json`, 'utf8'));
    const rebuilt = buildBoardDocument(collectFiles(await unzip(readFileSync(`data/${entry.slug}.zip`))));
    assert(stored.teams.length === rebuilt.teams.length, `${entry.slug}: equipos guardados`);
    assert(stored.submissions.length === rebuilt.submissions.length, `${entry.slug}: envíos guardados`);
    assert(stored.contest.contest_name === entry.title, `${entry.slug}: título guardado`);
}

// El paquete de sólo feed (ICPC Tools) no trae awards: no se inventan medallas, y sus grupos
// (participants / observers) se resuelven a official / unofficial.
const safewind = JSON.parse(readFileSync('data/safewind-cup.json', 'utf8'));
assert(safewind.teams.every((team) => team.group.length === 1), 'feed: cada equipo en un grupo');
assert(safewind.teams.some((team) => team.group[0] === 'unofficial'), 'feed: equipos 打星 marcados');
// Este paquete sí premia: un juego de plazas por tablero (group-1 打星, group-2 正式). El tablero
// principal usa las plazas del oficial, y el tablero 打星 tiene las suyas.
assert(safewind.contest.medal.unofficial.gold === 1, 'feed: plazas del tablero 打星');
// Todos los tableros del paquete llegan al documento: 大一队伍 y 女生队伍 son tableros propios.
const dmu = JSON.parse(readFileSync('data/dmu-2026.json', 'utf8'));
const dmuGroups = new Set(Object.keys(dmu.contest.group));
assert(dmuGroups.has('official') && dmu.contest.group.official === '正式参赛', 'dmu: el tablero oficial conserva su nombre');
assert(dmuGroups.has('unofficial'), 'dmu: tablero 打星');
assert([...dmuGroups].some((id) => dmu.contest.group[id].includes('大一')), 'dmu: tablero 大一队伍');
assert([...dmuGroups].some((id) => dmu.contest.group[id].includes('女生')), 'dmu: tablero 女生队伍');
for (const id of dmuGroups) assert(dmu.contest.medal[id], `dmu: premios del tablero ${id}`);
// El paquete da plazas para todo el concurso; un tablero que no menciona (大一队伍, 女生队伍) se queda
// sin medallas en vez de heredarlas.
for (const id of dmuGroups) {
    if (id === 'official') continue;
    const counts = dmu.contest.medal[id];
    assert(counts.gold === 0 && counts.silver === 0 && counts.bronze === 0, `dmu: ${id} sin medallas`);
}

// Los premios de primera sangre no se listan: el tablero ya los marca en cada casilla.
assert(!safewind.contest.medal.all.hydroSpecialAwards.some((award) => /首杀|first/i.test(award.name)), 'feed: sin premios de primera sangre');
// Aunque el paquete premie el tablero 打星, aquí esos equipos no reciben medalla.
assert(safewind.contest.medal.unofficial.hydroAwards.unofficialMedals === false, 'feed: 打星 sin medalla');
assert(safewind.contest.medal.official.gold === 1, 'feed: plazas del tablero 正式');
assert(safewind.contest.medal.all.bronze === safewind.contest.medal.official.bronze, 'feed: principal = oficial');


function assert(condition, label) {
    if (!condition) throw new Error(`falló: ${label}`);
    console.log(`ok: ${label}`);
}
