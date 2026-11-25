// TEST ONLY: a loopback, in-memory stand-in for the private evidence bucket (S3 path style) of a
// fresh isolated H2 backend, so event-finance proofs can be checked end to end without touching
// the Docker MinIO. No disk, no relay, signatures are not checked, never part of the Vite bundle.
// Start: VIETLINEAGE_LOCAL_TEST_STORAGE=true node tests/support/local-object-store.mjs
// Backend: STORAGE_S3_ENDPOINT=http://127.0.0.1:18083, STORAGE_S3_PATH_STYLE=true,
// STORAGE_PRIVATE_BUCKET=vl-finance-h2-test, STORAGE_PRIVATE_BUCKET_CONFIRMED=true and
// throwaway STORAGE_ACCESS_KEY_ID / STORAGE_SECRET_ACCESS_KEY made for that run only.
import http from 'node:http';
import { createHash } from 'node:crypto';

if (process.env.VIETLINEAGE_LOCAL_TEST_STORAGE !== 'true')
  throw new Error('Explicit VIETLINEAGE_LOCAL_TEST_STORAGE=true is required.');
const port = 18083;
const host = `127.0.0.1:${port}`;
const bucket = 'vl-finance-h2-test';
// Owned loopback FE origins of the live runner (see tests/support/live-backend.ts).
const origins = new Set(
  ['5210', '5211', '5220'].flatMap((p) => [`http://127.0.0.1:${p}`, `http://localhost:${p}`]),
);
const limit = 5 * 1024 * 1024;
const objects = new Map();
/** What happened, without signed query strings: method, key and answer only. */
const journal = [];

const xml = (body) => `<?xml version="1.0" encoding="UTF-8"?>${body}`;
const fail = (response, status, code) =>
  response
    .writeHead(status, { 'Content-Type': 'application/xml' })
    .end(xml(`<Error><Code>${code}</Code><Message>${code}</Message></Error>`));
const tag = (body) => `"${createHash('md5').update(body).digest('hex')}"`;
function store(key, body, type) {
  if (objects.size >= 200) objects.delete(objects.keys().next().value);
  const item = { body, type, etag: tag(body), modified: new Date() };
  objects.set(key, item);
  return item;
}
function allowCors(request, response) {
  const origin = request.headers.origin;
  if (!origin || !origins.has(origin)) return false;
  response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Vary', 'Origin');
  response.setHeader('Access-Control-Allow-Methods', 'GET, PUT');
  response.setHeader('Access-Control-Allow-Headers', 'content-type');
  response.setHeader('Access-Control-Expose-Headers', 'ETag');
  return true;
}

http
  .createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    if (request.headers.host !== host) return fail(response, 403, 'AccessDenied');
    const url = new URL(request.url ?? '/', `http://${host}`);
    if (request.method === 'GET' && url.pathname === '/__journal') {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      return response.end(JSON.stringify(journal));
    }
    const cors = allowCors(request, response);
    if (request.method === 'OPTIONS') return response.writeHead(cors ? 204 : 403).end();
    const [, name, ...rest] = url.pathname.split('/');
    const key = decodeURIComponent(rest.join('/'));
    if (name !== bucket || !key.startsWith('private/event-finance/'))
      return fail(response, 404, 'NoSuchKey');
    const note = (status) => {
      journal.push({
        method: request.method,
        key,
        status,
        browser: Boolean(request.headers.origin),
      });
      if (journal.length > 500) journal.shift();
    };
    const chunks = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) request.destroy();
      else chunks.push(chunk);
    });
    request.on('end', () => {
      const body = Buffer.concat(chunks);
      if (request.method === 'PUT') {
        const copy = request.headers['x-amz-copy-source'];
        if (copy) {
          const source = decodeURIComponent(String(copy)).replace(/^\//, '');
          const from = objects.get(source.slice(bucket.length + 1));
          if (!source.startsWith(`${bucket}/`) || !from) {
            note(404);
            return fail(response, 404, 'NoSuchKey');
          }
          const match = request.headers['x-amz-copy-source-if-match'];
          if (match && match !== from.etag) {
            note(412);
            return fail(response, 412, 'PreconditionFailed');
          }
          const item = store(key, from.body, from.type);
          note(200);
          response.writeHead(200, { 'Content-Type': 'application/xml' });
          return response.end(
            xml(
              `<CopyObjectResult><LastModified>${item.modified.toISOString()}</LastModified><ETag>${item.etag}</ETag></CopyObjectResult>`,
            ),
          );
        }
        if (!body.length) {
          note(400);
          return fail(response, 400, 'MissingContent');
        }
        const item = store(
          key,
          body,
          request.headers['content-type'] ?? 'application/octet-stream',
        );
        note(200);
        response.writeHead(200, { ETag: item.etag });
        return response.end();
      }
      if (request.method === 'GET' || request.method === 'HEAD') {
        const item = objects.get(key);
        if (!item) {
          note(404);
          return request.method === 'HEAD'
            ? response.writeHead(404).end()
            : fail(response, 404, 'NoSuchKey');
        }
        const match = request.headers['if-match'];
        if (match && match !== item.etag) {
          note(412);
          return fail(response, 412, 'PreconditionFailed');
        }
        const disposition = url.searchParams.get('response-content-disposition');
        note(200);
        response.writeHead(200, {
          'Content-Type': item.type,
          'Content-Length': item.body.length,
          ETag: item.etag,
          'Last-Modified': item.modified.toUTCString(),
          ...(disposition ? { 'Content-Disposition': disposition } : {}),
        });
        return response.end(request.method === 'HEAD' ? undefined : item.body);
      }
      note(405);
      return fail(response, 405, 'MethodNotAllowed');
    });
  })
  .listen(port, '127.0.0.1', () =>
    console.log(`Test evidence store ready on loopback:${port}; files stay in memory only.`),
  );
