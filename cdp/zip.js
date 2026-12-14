// Contest packages are ZIP archives served as plain files (GitHub Pages has no server code), so the
// browser reads them here. Stored and deflated entries only, which is what lib/cdp.ts writes.
import { buildBoardDocument, collectFiles } from './data-source.js';

/**
 * Raw DEFLATE for packing in Node; the browser only ever reads packages, so this stays null there
 * (the caller falls back to stored entries).
 */
let deflateRaw = () => null;
if (typeof process !== 'undefined' && process.versions?.node) {
    const { deflateRawSync } = await import('node:zlib');
    deflateRaw = (bytes) => deflateRawSync(bytes);
}

/** Unpack a ZIP (central directory at the end of the file) into `[path, text]` pairs. */
export async function unzip(buffer) {
    return (await unzipBytes(buffer)).map(([name, bytes]) => [name, new TextDecoder().decode(bytes)]);
}

/** The same, keeping each entry as bytes: images are copied, not read as text. */
export async function unzipBytes(buffer) {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = -1;
    for (let at = bytes.byteLength - 22; at >= Math.max(0, bytes.byteLength - 65557); at--) {
        if (view.getUint32(at, true) === 0x06054b50) { end = at; break; }
    }
    if (end < 0) throw new Error('不是有效的 ZIP 压缩包');
    const entries = [];
    let at = view.getUint32(end + 16, true);
    for (let left = view.getUint16(end + 10, true); left > 0 && view.getUint32(at, true) === 0x02014b50; left--) {
        const method = view.getUint16(at + 10, true);
        const compressed = view.getUint32(at + 20, true);
        const nameLength = view.getUint16(at + 28, true);
        const extraLength = view.getUint16(at + 30, true);
        const commentLength = view.getUint16(at + 32, true);
        const local = view.getUint32(at + 42, true);
        const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        const data = bytes.subarray(start, start + compressed);
        if (!name.endsWith('/')) entries.push([name, await inflate(data, method)]);
        at += 46 + nameLength + extraLength + commentLength;
    }
    return entries;
}

async function inflate(data, method) {
    if (method === 0) return new Uint8Array(data);
    if (method !== 8) throw new Error(`压缩包使用了不支持的压缩方式 ${method}`);
    // DecompressionStream inflates raw DEFLATE, which is what ZIP stores.
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Fetch and unpack a package, then project it for the board. */
export async function loadContest(url) {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`无法读取 ${url}（HTTP ${response.status}）`);
    return buildBoardDocument(collectFiles(await unzip(await response.arrayBuffer())));
}

/**
 * Build a ZIP from `[path, text]` pairs, deflated when that helps. It replaces a package in data/,
 * which keeps only the entries this project reads.
 */
export function zipEntries(entries) {
    const encoder = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const [path, text] of entries) {
        const name = encoder.encode(path);
        const data = encoder.encode(typeof text === 'string' ? text : JSON.stringify(text));
        const crc = crc32(data);
        const deflated = deflateRaw(data);
        const method = deflated && deflated.length < data.length ? 8 : 0;
        const payload = method === 8 ? deflated : data;
        const local = new Uint8Array(30 + name.length + payload.length);
        const lv = new DataView(local.buffer);
        lv.setUint32(0, 0x04034b50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(6, 0x0800, true);          // UTF-8 names
        lv.setUint16(8, method, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, payload.length, true);
        lv.setUint32(22, data.length, true);
        lv.setUint16(26, name.length, true);
        local.set(name, 30);
        local.set(payload, 30 + name.length);
        const central = new Uint8Array(46 + name.length);
        const cv = new DataView(central.buffer);
        cv.setUint32(0, 0x02014b50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0x0800, true);
        cv.setUint16(10, method, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, payload.length, true);
        cv.setUint32(24, data.length, true);
        cv.setUint16(28, name.length, true);
        cv.setUint32(42, offset, true);
        central.set(name, 46);
        locals.push(local);
        centrals.push(central);
        offset += local.length;
    }
    const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    const parts = [...locals, ...centrals, end];
    const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) { out.set(part, at); at += part.length; }
    return out;
}

let table;
function crc32(bytes) {
    if (!table) {
        table = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            table[n] = c >>> 0;
        }
    }
    let crc = 0xffffffff;
    for (const byte of bytes) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}
