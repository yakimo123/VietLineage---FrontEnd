// Sandbox callbacks: attach to BE 8080, or create an isolated BE/FE test runtime.
// Credentials stay in the ignored BE .env.
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (!process.argv.includes('--start') && !process.argv.includes('--stop'))
  throw new Error('Use --start [--attach] or --stop for SePay Sandbox callbacks.');
const frontend = fileURLToPath(new URL('../..', import.meta.url));
const backend = path.resolve(process.env.SEPAY_BACKEND_DIRECTORY || 'E:/SEP_490');
const runtime = path.join(backend, 'target', 'sepay-sandbox');
const envPath = path.join(backend, '.env');
// Attach callbacks to the developer's existing BE without creating a second database.
const attach = process.argv.includes('--attach');
const apiOrigin = attach ? 'http://127.0.0.1:8080' : 'http://127.0.0.1:18081';
const bankOrigin = 'https://bankhub-api-sandbox.sepay.vn';
const eventsPath = '/api/v1/integrations/sepay/bank-events';
const ipnPath = '/api/v1/integrations/sepay/ipn';
const email = 'fe-sepay-sandbox@example.test';
const password = 'TestVietLineage2026!'; // Public fictional test account, never use elsewhere.
const jobs = [];
let proxy;
let control;
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  proxy?.close();
  control?.close();
  for (const job of jobs.toReversed()) job.kill();
  process.exit();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
async function freePort(port) {
  await new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.once('error', () =>
      reject(new Error(`Port ${port} is already in use; no existing process was stopped.`)),
    );
    listener.listen(port, '127.0.0.1', () => listener.close(resolve));
  });
}
async function launch(command, args, label, env = {}) {
  const output = await fs.open(path.join(runtime, `${label}.log`), 'a');
  const errors = await fs.open(path.join(runtime, `${label}-error.log`), 'a');
  const job = spawn(command, args, {
    cwd: frontend,
    windowsHide: true,
    env: { ...process.env, ...env },
    stdio: ['ignore', output.fd, errors.fd],
  });
  jobs.push(job);
  job.once('error', () => {
    console.error(`${label} could not start.`);
    void stop();
  });
  job.once('exit', (code) => {
    if (!stopping) {
      console.error(`${label} stopped (${code}); closing owned helpers.`);
      void stop();
    }
  });
  await output.close();
  await errors.close();
  return job;
}
async function request(url, options = {}) {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    ...options,
  });
  return { response, body: await response.json().catch(() => null) };
}
async function waitFor(url, accept = (response) => response.ok, limit = 300) {
  for (let i = 0; i < limit; i++) {
    try {
      const result = await request(url);
      if (accept(result.response, result.body)) return result.body;
    } catch {
      /* starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('A local Sandbox helper did not become ready. Check its local logs.');
}
async function main() {
  const ports = attach ? [18086, 18087, 4040] : [18081, 18082, 1026, 18086, 18087, 5176, 4040];
  for (const port of ports) await freePort(port);
  await fs.mkdir(runtime, { recursive: true });
  const controlKey = crypto.randomBytes(32).toString('hex');
  await fs.writeFile(path.join(runtime, 'control-key'), controlKey);
  control = http.createServer((incoming, outgoing) => {
    if (
      incoming.method !== 'POST' ||
      incoming.url !== '/stop' ||
      incoming.headers['x-control-key'] !== controlKey
    ) {
      outgoing.writeHead(404).end();
      return;
    }
    outgoing
      .writeHead(200, { 'Content-Type': 'application/json' })
      .end('{"stopped":true}', () => void stop());
  });
  await new Promise((resolve) => control.listen(18087, '127.0.0.1', resolve));
  const raw = await fs.readFile(envPath, 'utf8');
  const settings = Object.fromEntries(
    raw
      .split(/\r?\n/)
      .filter((line) => /^DONATION_SEPAY_[A-Z_]+=/.test(line))
      .map((line) => {
        const position = line.indexOf('=');
        return [
          line.slice(0, position),
          line
            .slice(position + 1)
            .trim()
            .replace(/^(['"])(.*)\1$/, '$2'),
        ];
      }),
  );
  if (
    settings.DONATION_SEPAY_BASE_URL !== bankOrigin ||
    !settings.DONATION_SEPAY_CLIENT_ID?.startsWith('BH-SB-') ||
    !settings.DONATION_SEPAY_CLIENT_SECRET
  )
    throw new Error('Valid Sandbox credentials must be configured in the ignored BE .env.');
  settings.DONATION_SEPAY_ENABLED = 'true';
  settings.DONATION_SEPAY_WORKER_ENABLED = 'true';
  console.log(
    attach
      ? 'ATTACH: callbacks target the existing BE 8080. Continue using FE 5173.'
      : 'ISOLATED: use FE 5176 and BE 18081. For existing FE 5173 / BE 8080, use --attach --start.',
  );
  if (
    attach &&
    (!settings.DONATION_SEPAY_EVENTS_SECRET_KEY || !settings.DONATION_SEPAY_IPN_API_KEY)
  )
    throw new Error('Attach requires the existing BE callback keys in the ignored .env.');
  if (!settings.DONATION_SEPAY_EVENTS_SECRET_KEY) {
    settings.DONATION_SEPAY_EVENTS_SECRET_KEY = crypto.randomBytes(32).toString('hex');
    const line = `DONATION_SEPAY_EVENTS_SECRET_KEY=${settings.DONATION_SEPAY_EVENTS_SECRET_KEY}`;
    await fs.writeFile(
      envPath,
      /^DONATION_SEPAY_EVENTS_SECRET_KEY=.*$/m.test(raw)
        ? raw.replace(/^DONATION_SEPAY_EVENTS_SECRET_KEY=.*$/m, line)
        : `${raw.trimEnd()}\r\n${line}\r\n`,
    );
  }
  if (!attach) {
    await launch(process.execPath, ['tests/support/local-mailbox.mjs'], 'mailbox', {
      VIETLINEAGE_LOCAL_TEST_MAILBOX: 'true',
    });
    const jar = path.join(backend, 'target', 'sepay-build', 'project-0.0.1-SNAPSHOT.jar');
    await fs.access(jar);
    const java = process.env.JAVA_HOME
      ? path.join(process.env.JAVA_HOME, 'bin', 'java.exe')
      : 'java';
    const dbPath = path.join(runtime, 'data').replaceAll('\\', '/');
    await launch(
      java,
      [
        '-jar',
        jar,
        '--spring.profiles.active=default',
        '--server.address=127.0.0.1',
        '--server.port=18081',
        `--spring.datasource.url=jdbc:h2:file:${dbPath};DB_CLOSE_ON_EXIT=FALSE;MODE=PostgreSQL`,
        '--spring.datasource.driver-class-name=org.h2.Driver',
        '--spring.datasource.username=sa',
        '--spring.datasource.password=',
        '--spring.jpa.hibernate.ddl-auto=update',
        '--spring.flyway.enabled=false',
        '--spring.h2.console.enabled=false',
        '--spring.mail.host=127.0.0.1',
        '--spring.mail.port=1026',
        '--spring.mail.username=fe-sender@example.test',
        '--spring.mail.properties.mail.smtp.auth=false',
        '--spring.mail.properties.mail.smtp.starttls.enable=false',
        '--spring.mail.properties.mail.smtp.starttls.required=false',
        '--app.donation.sepay.enabled=true',
        '--logging.level.com.company.project=WARN',
        '--logging.level.org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration=ERROR',
      ],
      'backend',
      settings,
    );
  }
  await waitFor(`${apiOrigin}/actuator/health`);
  // Empty payloads only: confirm auth/config without creating an event or transaction.
  for (const [route, header, key] of [
    [eventsPath, 'X-Secret-Key', settings.DONATION_SEPAY_EVENTS_SECRET_KEY],
    [ipnPath, 'Authorization', `Apikey ${settings.DONATION_SEPAY_IPN_API_KEY}`],
  ]) {
    const probe = await request(`${apiOrigin}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [header]: key },
      body: '{}',
    });
    if (probe.response.status !== 400)
      throw new Error(
        `Callback configuration does not match BE ${apiOrigin} (${probe.response.status}).`,
      );
  }
  const sameSecret = (actual, expected) => {
    if (typeof actual !== 'string' || !expected) return false;
    const a = Buffer.from(actual);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };
  proxy = http.createServer(async (incoming, outgoing) => {
    const route = incoming.url;
    if (incoming.method !== 'POST' || ![eventsPath, ipnPath].includes(route)) {
      outgoing.writeHead(404).end();
      return;
    }
    const event = route === eventsPath;
    const expected = event
      ? settings.DONATION_SEPAY_EVENTS_SECRET_KEY
      : settings.DONATION_SEPAY_IPN_API_KEY
        ? `Apikey ${settings.DONATION_SEPAY_IPN_API_KEY}`
        : '';
    const supplied = incoming.headers[event ? 'x-secret-key' : 'authorization'];
    if (!sameSecret(supplied, expected)) {
      outgoing.writeHead(401).end();
      return;
    }
    if (!/^application\/json(?:\s*;|$)/i.test(incoming.headers['content-type'] || '')) {
      outgoing.writeHead(415).end();
      return;
    }
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of incoming) {
        size += chunk.length;
        if (size > 131072) {
          outgoing.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const response = await fetch(`${apiOrigin}${route}`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(7000),
        headers: {
          'Content-Type': 'application/json',
          [event ? 'X-Secret-Key' : 'Authorization']: supplied,
        },
        body: Buffer.concat(chunks),
      });
      outgoing
        .writeHead(response.status, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        })
        .end(Buffer.from(await response.arrayBuffer()));
    } catch {
      if (!outgoing.headersSent) outgoing.writeHead(502).end();
    }
  });
  proxy.requestTimeout = 10_000;
  proxy.headersTimeout = 5000;
  await new Promise((resolve) => proxy.listen(18086, '127.0.0.1', resolve));
  await launch(
    'ngrok',
    [
      'http',
      'http://127.0.0.1:18086',
      '--inspect=false',
      '--log=stdout',
      '--log-format=json',
      '--log-level=warn',
    ],
    'ngrok',
  );
  const tunnels = await waitFor('http://127.0.0.1:4040/api/tunnels', (_, value) =>
    value?.tunnels?.some((item) => item.public_url?.startsWith('https://')),
  );
  const tunnel = tunnels.tunnels.find((item) => item.public_url?.startsWith('https://'));
  const publicOrigin = new URL(tunnel.public_url).origin;
  const token = await request(`${bankOrigin}/v1/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${settings.DONATION_SEPAY_CLIENT_ID}:${settings.DONATION_SEPAY_CLIENT_SECRET}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  });
  if (!token.response.ok || typeof token.body?.access_token !== 'string')
    throw new Error('Sandbox authentication failed.');
  const authorization = `Bearer ${token.body.access_token}`;
  const current = await request(`${bankOrigin}/v1/webhook`, {
    headers: { Authorization: authorization },
  });
  const oldUrl = current.body?.data?.webhook_url;
  const previous = await fs
    .readFile(path.join(runtime, 'runtime.json'), 'utf8')
    .then(JSON.parse)
    .catch(() => ({}));
  if (oldUrl && oldUrl !== `${publicOrigin}${eventsPath}` && oldUrl !== previous.eventsUrl)
    throw new Error(
      'An existing provider webhook points elsewhere; preserved without overwriting.',
    );
  const webhook = await request(`${bankOrigin}/v1/webhook`, {
    method: 'POST',
    headers: { Authorization: authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      webhook_url: `${publicOrigin}${eventsPath}`,
      auth_type: 'SECRET_KEY',
      secret_key: settings.DONATION_SEPAY_EVENTS_SECRET_KEY,
      active: 1,
      allow_events: [
        'BANK_ACCOUNT_LINKED',
        'BANK_ACCOUNT_REACTIVATED',
        'BANK_ACCOUNT_UNLINKED',
        'BANK_ACCOUNT_INACTIVATED',
      ],
    }),
  });
  if (!webhook.response.ok || webhook.body?.data?.webhook_url !== `${publicOrigin}${eventsPath}`)
    throw new Error(`Sandbox webhook setup failed (${webhook.response.status}).`);
  const verified = await request(`${bankOrigin}/v1/webhook`, {
    headers: { Authorization: authorization },
  });
  if (verified.body?.data?.webhook_url !== `${publicOrigin}${eventsPath}`)
    throw new Error('Sandbox webhook read-back did not match.');
  let clan;
  if (!attach) {
    async function call(route, method = 'GET', body, access) {
      const result = await request(`${apiOrigin}/api/v1${route}`, {
        method,
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(access ? { Authorization: `Bearer ${access}` } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return result;
    }
    const registration = await call('/auth/register', 'POST', {
      email,
      password,
      fullName: 'Owner thử SePay Sandbox',
    });
    if (![201, 409].includes(registration.response.status))
      throw new Error(`Local fixture registration failed (${registration.response.status}).`);
    let session = await call('/auth/login', 'POST', { email, password });
    if (session.response.status === 403) {
      if (registration.response.status === 409)
        await call('/auth/resend-verification-otp', 'POST', { email });
      const message = await waitFor(
        `http://127.0.0.1:18082/otp?email=${encodeURIComponent(email)}`,
        (response, body) => response.ok && /^\d{6}$/.test(body?.otp),
      );
      const confirmation = await call('/auth/verify-email', 'POST', { email, otp: message.otp });
      if (!confirmation.response.ok) throw new Error('Local test email verification failed.');
      session = await call('/auth/login', 'POST', { email, password });
    }
    if (!session.response.ok)
      throw new Error('Local fixture login failed; existing account was preserved.');
    const access = session.body.data.accessToken;
    const catalogue = await call('/clans?page=0&size=100', 'GET', undefined, access);
    clan = catalogue.body?.data?.content?.find((item) => item.code === 'SEPAYLOCAL');
    if (!clan) {
      const created = await call(
        '/clans',
        'POST',
        {
          code: 'SEPAYLOCAL',
          name: 'Dòng họ thử SePay Sandbox',
          description: 'Dữ liệu hư cấu trong H2 riêng, không có tiền thật.',
        },
        access,
      );
      if (!created.response.ok) throw new Error('Could not create the local test clan.');
      clan = created.body.data;
    }
    const ownership = await call(`/clans/${clan.id}/roles`, 'GET', undefined, access);
    if (!ownership.response.ok) throw new Error('Local test clan ownership was not verified.');
    const bankStatus = await call(`/clans/${clan.id}/bank-hub`, 'GET', undefined, access);
    if (bankStatus.body?.data?.enabled !== true || bankStatus.body?.data?.environment !== 'SANDBOX')
      throw new Error('The local BE did not load Sandbox configuration.');
    await launch(
      process.execPath,
      [
        'node_modules/vite/bin/vite.js',
        '--host',
        '127.0.0.1',
        '--port',
        '5176',
        '--strictPort',
        '--mode',
        'h2',
      ],
      'frontend',
      { API_PROXY_TARGET: apiOrigin },
    );
    await waitFor('http://127.0.0.1:5176');
  }
  const status = {
    ready: true,
    mode: attach ? 'ATTACH' : 'ISOLATED',
    backend: apiOrigin,
    frontend: attach ? 'http://127.0.0.1:5173' : 'http://127.0.0.1:5176',
    publicOrigin,
    ipnUrl: `${publicOrigin}${ipnPath}`,
    eventsUrl: `${publicOrigin}${eventsPath}`,
    eventsConfigured: true,
    ipnKeyConfigured: Boolean(settings.DONATION_SEPAY_IPN_API_KEY),
    clanId: clan?.id ?? null,
    fixtureEmail: attach ? null : email,
    processId: process.pid,
    helpers: jobs.map((job) => job.pid),
  };
  await fs.writeFile(path.join(runtime, 'runtime.json'), JSON.stringify(status, null, 2));
  console.log(JSON.stringify(status, null, 2));
  console.log(
    `${attach ? 'Callbacks attached to existing BE' : 'Sandbox ready'}. Keep this runner open; Ctrl+C closes only its owned helpers.`,
  );
}
async function stopRunning() {
  const key = await fs.readFile(path.join(runtime, 'control-key'), 'utf8');
  const result = await request('http://127.0.0.1:18087/stop', {
    method: 'POST',
    headers: { 'X-Control-Key': key },
  });
  if (!result.response.ok)
    throw new Error('The owned Sandbox runner did not accept the stop request.');
  console.log('Stopped the owned SePay Sandbox runner.');
}
(process.argv.includes('--stop') ? stopRunning() : main()).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
  void stop();
});
