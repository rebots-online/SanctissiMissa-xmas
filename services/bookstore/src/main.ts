import { loadCatalog } from './catalog.ts';
import { loadConfig } from './config.ts';
import { BookstoreRepository } from './repository.ts';
import { RevenueCatClient } from './revenuecat.ts';
import { createBookstoreServer } from './server.ts';

const config = loadConfig();
const catalog = loadCatalog(config.catalogPath);
const repo = new BookstoreRepository(config.sqlitePath);
const rc = new RevenueCatClient({
  projectId: config.revenueCatProjectId,
  secretKey: config.revenueCatSecretKey,
});

const server = createBookstoreServer({ config, catalog, repo, rc });
server.listen(config.port, config.host, () => {
  console.log(`SanctissiMissa Bookstore service listening on http://${config.host}:${config.port}`);
});

let shuttingDown = false;
const shutdown = async (): Promise<void> => {
  if (shuttingDown) return;
  shuttingDown = true;
  // Stop scheduling immediately, and await both the worker's in-flight sync
  // and active HTTP connections before closing SQLite.
  const workerStopped = server.stopWebhookWorker();
  const httpClosed = new Promise<void>((resolve, reject) => {
    server.close((err) => err ? reject(err) : resolve());
  });
  const results = await Promise.allSettled([workerStopped, httpClosed]);
  if (results.some((result) => result.status === 'rejected')) {
    console.error(JSON.stringify({ event: 'bookstore_shutdown_failed' }));
    process.exitCode = 1;
  }
  repo.close();
};
const requestShutdown = () => {
  void shutdown().catch(() => {
    console.error(JSON.stringify({ event: 'bookstore_shutdown_failed' }));
    process.exitCode = 1;
  });
};
process.on('SIGINT', requestShutdown);
process.on('SIGTERM', requestShutdown);
