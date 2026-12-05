// THROWAWAY SPIKE (BKB-224). Local image server for device spikes.
// Run: node image-server.mjs [port] [scenario]   then   adb -s <serial> reverse tcp:<port> tcp:<port>
// Serves /img/<n>.<ext> where ext is jpg, png, webp or gif. The query is ignored, so
// `?n=<unique>` defeats image-library caches. `?delay=<ms>` delays the response.
// Needs ImageMagick (`magick`) and `cwebp` on PATH to generate the sample files once.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const port = Number(process.argv[2] ?? 8099);
// The scene fetches /scenario: `once` or `feed`, plus options such as `tap=off` (S3).
const scenario = process.argv[3] ?? 'once';
const dir = join(tmpdir(), 'bkb-spike-images');
mkdirSync(dir, { recursive: true });

const samples = {
  jpg: ['-size', '1200x900', 'plasma:fractal', '-quality', '85'],
  png: ['-size', '400x300', 'plasma:fractal', '-depth', '8'],
  gif: ['-size', '240x180', 'plasma:fractal', '-colors', '64'],
};

function generate() {
  for (const [ext, args] of Object.entries(samples)) {
    const file = join(dir, `sample.${ext}`);
    if (!existsSync(file)) execFileSync('magick', [...args, file]);
  }
  const webp = join(dir, 'sample.webp');
  if (!existsSync(webp))
    execFileSync('cwebp', ['-q', '80', '-quiet', join(dir, 'sample.jpg'), '-o', webp]);
}

const types = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
generate();
const files = Object.fromEntries(
  Object.keys(types).map((ext) => [ext, readFileSync(join(dir, `sample.${ext}`))]),
);
let served = 0;

createServer((request, response) => {
  const url = new URL(request.url, 'http://x');
  const ext = url.pathname.split('.').pop();
  if (url.pathname === '/scenario') {
    response.writeHead(200).end(scenario);
    return;
  }
  if (!types[ext]) {
    response
      .writeHead(url.pathname === '/count' ? 200 : 404)
      .end(url.pathname === '/count' ? String(served) : '');
    return;
  }
  served++;
  const delay = Number(url.searchParams.get('delay') ?? 0);
  setTimeout(() => {
    response.writeHead(200, {
      'Content-Type': types[ext],
      'Content-Length': files[ext].length,
      'Cache-Control': 'public, max-age=60',
    });
    response.end(files[ext]);
  }, delay);
}).listen(port, '127.0.0.1', () => console.log(`image server on ${port}, files in ${dir}`));
