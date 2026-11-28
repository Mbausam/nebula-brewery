// A tiny static file server for the game. ES modules will not load from file://, so the game
// needs to be served; any static server will do, and this one needs nothing installed but Node.
//
//   node tools/serve.mjs          → http://localhost:8080  (and your address on the local network,
//   node tools/serve.mjs 3000     → http://localhost:3000    for trying it on a phone over Wi-Fi)

import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { networkInterfaces } from 'node:os';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.bin': 'application/octet-stream',
    '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

/** Start serving the project folder. Port 0 picks a free one. Resolves to { server, port, url, close }. */
export function serve(port = 8080, root = ROOT) {
    const server = createServer((req, res) => {
        const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        let file = normalize(join(root, path));
        if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }      /* stay inside the project */
        try {
            let st = statSync(file);
            if (st.isDirectory()) { file = join(file, 'index.html'); st = statSync(file); }
            res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
            createReadStream(file).pipe(res);
        } catch {
            res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
        }
    });
    return new Promise((ok, fail) => {
        server.once('error', fail);
        server.listen(port, () => {
            const p = server.address().port;
            ok({ server, port: p, url: `http://127.0.0.1:${p}/`, close: () => new Promise((r) => server.close(r)) });
        });
    });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    const { port } = await serve(+process.argv[2] || 8080);
    console.log(`Nebula Brewery  →  http://localhost:${port}`);
    for (const list of Object.values(networkInterfaces()))
        for (const n of list || []) if (n.family === 'IPv4' && !n.internal) console.log(`on your network →  http://${n.address}:${port}`);
}
