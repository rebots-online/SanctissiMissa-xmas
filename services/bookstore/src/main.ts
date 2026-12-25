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

const shutdown = () => {
  server.close(() => {
    repo.close();
    process.exit(0);
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
