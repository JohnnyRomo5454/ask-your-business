import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

/** A static host like any other: it knows nothing of the page, and compresses what is text. */
const FOLDER = '/some/folder/';
const DIST = join(import.meta.dirname, '..', 'dist');
const TYPES: Readonly<Record<string, string>> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.txt': 'text/plain' };

createServer((request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');
  if (pathname === '/') {
    response.writeHead(200).end('ready');
    return;
  }
  const file = pathname === FOLDER ? 'index.html' : normalize(pathname.slice(FOLDER.length));
  if (!pathname.startsWith(FOLDER) || file.startsWith('..')) {
    response.writeHead(404).end();
    return;
  }
  readFile(join(DIST, file)).then((body) => {
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    const text = extname(file) !== '.woff2';
    response.writeHead(200, { 'content-type': type, ...(text ? { 'content-encoding': 'gzip' } : {}) }).end(text ? gzipSync(body) : body);
  }, () => response.writeHead(404).end());
}).listen(Number(process.argv[2] ?? 4173));
