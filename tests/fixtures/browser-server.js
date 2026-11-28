import { openDatabase } from '../../server/db.js';
import { createApp } from '../../server/app.js';
import { fakeIdentityProvider } from './identity.js';
if (process.env.NODE_ENV === 'production')
  throw new Error('The browser test fixture must never run in production');
const db = openDatabase(':memory:'),
  provider = fakeIdentityProvider();
const app = createApp(db, { authProvider: provider, ownerEmail: 'owner@browser.test' });
// Mailbox is a test-only endpoint on a loopback-only fixture server, not an application route.
const server = (await import('node:http')).createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/__test/mail') {
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        code: provider.code(
          url.searchParams.get('email'),
          url.searchParams.get('type') || 'verify',
        ),
      }),
    );
    return;
  }
  app(req, res);
});
server.listen(Number(process.env.PORT) || 3100, '127.0.0.1');
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () =>
    server.close(() => {
      db.close();
      process.exit(0);
    }),
  );
