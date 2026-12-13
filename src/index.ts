import { config } from './config.js';
import { createApp } from './app.js';
import { createShutdown } from './shutdown.js';
import { startCleanup } from './vault/cleanup.js';
import { FileVaultStore } from './vault/file-vault-store.js';

const vaultStore = new FileVaultStore(config.dataDir);
const app = createApp({ vaultStore });
const cleanup = startCleanup({
  store: vaultStore,
  retentionDays: config.blobRetentionDays,
  intervalHours: config.cleanupIntervalHours,
});
const server = app.listen(config.port, () => {
  console.log(`Server running on port ${config.port}`);
});

// Node runs as PID 1 in the container, where a signal without a handler is ignored.
const shutdown = createShutdown({ server, beforeClose: () => cleanup.stop() });
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
