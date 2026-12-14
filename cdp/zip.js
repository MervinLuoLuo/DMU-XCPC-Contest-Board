// Contest packages are ZIP archives served as plain files (GitHub Pages has no server code), so the
// browser reads them here. Stored and deflated entries only, which is what lib/cdp.ts writes.
import { buildBoardDocument, collectFiles } from './data-source.js';

/** Unpack a ZIP (central directory at the end of the file) into `[path, text]` pairs. */
export async function unzip(buffer) {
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
        if (!name.endsWith('/')) entries.push([name, await decode(data, method)]);
        at += 46 + nameLength + extraLength + commentLength;
    }
    return entries;
}

async function decode(data, method) {
    if (method === 0) return new TextDecoder().decode(data);
    if (method !== 8) throw new Error(`压缩包使用了不支持的压缩方式 ${method}`);
    // DecompressionStream inflates raw DEFLATE, which is what ZIP stores.
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(stream).text();
}

/** Fetch and unpack a package, then project it for the board. */
export async function loadContest(url) {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`无法读取 ${url}（HTTP ${response.status}）`);
    return buildBoardDocument(collectFiles(await unzip(await response.arrayBuffer())));
}
