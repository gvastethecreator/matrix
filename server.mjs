import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist');
const port = Number.parseInt(process.env.PORT || '20778', 10);
const host = process.env.HOST || '127.0.0.1';
const mimeTypes = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.jpg', 'image/jpeg'],
  ['.json', 'application/json; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
]);

if (!existsSync(path.join(root, 'index.html'))) {
  throw new Error('Missing dist/index.html. Run `pnpm build` first.');
}

createServer((request, response) => {
  const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
  const relativePath = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  if (relativePath === 'es') {
    response.writeHead(301, { location: '/es/' + url.search });
    response.end();
    return;
  }
  let filePath = path.resolve(root, relativePath === 'es/' ? 'es/index.html' : relativePath || 'index.html');
  if (!filePath.startsWith(`${root}${path.sep}`) || !existsSync(filePath)) {
    filePath = path.join(root, 'index.html');
  }

  response.writeHead(200, {
    'content-type': mimeTypes.get(path.extname(filePath)) || 'application/octet-stream',
    'x-content-type-options': 'nosniff',
  });
  createReadStream(filePath).pipe(response);
}).listen(port, host, () => {
  console.log(`Matrix available at http://${host}:${port}`);
});
