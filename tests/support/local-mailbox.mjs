// TEST ONLY: no relay, no real recipients, no disk mailbox, never part of the Vite bundle.
// Used with a fresh loopback H2 backend and SMTP auth/TLS disabled ONLY on that local instance.
import net from 'node:net';
import http from 'node:http';

if (process.env.VIETLINEAGE_LOCAL_TEST_MAILBOX !== 'true')
  throw new Error('Explicit VIETLINEAGE_LOCAL_TEST_MAILBOX=true is required.');
const allowed = (email) => /^fe-[a-z0-9-]+@example\.test$/.test(email);
const mailbox = new Map();
let connections = 0;
const smtp = net.createServer((socket) => {
  connections += 1;
  socket.on('close', () => {
    connections -= 1;
  });
  if (connections > 16) return socket.destroy();
  socket.on('error', () => {});
  socket.setTimeout(10_000, () => socket.destroy());
  let buffer = '';
  let recipient = '';
  let collecting = false;
  let body = '';
  socket.write('220 loopback-test-mailbox ESMTP\r\n');
  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    if (buffer.length + body.length > 131072) return socket.destroy();
    let newline;
    while ((newline = buffer.indexOf('\r\n')) >= 0) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 2);
      if (collecting) {
        if (line !== '.') {
          body += `${line}\n`;
          continue;
        }
        collecting = false;
        const otp = body.match(/Your verification code is:\s*(\d{6})\b/)?.[1];
        if (!otp || !allowed(recipient)) {
          socket.write('554 Unrecognized test message\r\n');
          continue;
        }
        if (mailbox.size >= 100 && !mailbox.has(recipient))
          mailbox.delete(mailbox.keys().next().value);
        mailbox.set(recipient, { otp, receivedAt: Date.now() });
        body = '';
        socket.write('250 Test message captured in memory\r\n');
      } else if (/^(EHLO|HELO)\b/i.test(line)) socket.write('250 loopback-test-mailbox\r\n');
      else if (/^MAIL FROM:/i.test(line)) {
        recipient = '';
        socket.write('250 OK\r\n');
      } else if (/^RCPT TO:/i.test(line)) {
        const value = line.match(/<([^>]+)>/)?.[1]?.toLowerCase() ?? '';
        if (!allowed(value)) socket.write('550 Only fe-*@example.test fixtures accepted\r\n');
        else {
          recipient = value;
          socket.write('250 OK\r\n');
        }
      } else if (/^DATA$/i.test(line) && recipient) {
        collecting = true;
        body = '';
        socket.write('354 End with dot\r\n');
      } else if (/^QUIT$/i.test(line)) socket.end('221 Bye\r\n');
      else if (/^(RSET|NOOP)\b/i.test(line)) socket.write('250 OK\r\n');
      else socket.write('502 Unsupported test command\r\n');
    }
  });
});
const web = http.createServer((request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Type', 'application/json');
  if (request.headers.host !== '127.0.0.1:18082') {
    response.writeHead(403).end('{}');
    return;
  }
  const url = new URL(request.url ?? '/', 'http://127.0.0.1:18082');
  const email = url.searchParams.get('email') ?? '';
  const message = mailbox.get(email);
  if (
    request.method !== 'GET' ||
    url.pathname !== '/otp' ||
    !allowed(email) ||
    !message ||
    Date.now() - message.receivedAt > 300_000
  ) {
    response.writeHead(404).end('{}');
    return;
  }
  response.end(JSON.stringify(message));
});
smtp.listen(1026, '127.0.0.1', () =>
  console.log('Test SMTP ready on loopback:1026 (fictional fe-*@example.test only).'),
);
web.listen(18082, '127.0.0.1', () =>
  console.log('Test mailbox reader ready on loopback:18082; messages never logged or saved.'),
);
