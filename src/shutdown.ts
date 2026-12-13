import type { Server } from 'node:http';

/** Below the grace time of the container runtime, so the process still ends by itself. */
const SHUTDOWN_TIMEOUT_MS = 2500;

export interface ShutdownOptions {
  server: Pick<Server, 'close'>;
  /** Runs before the server closes, for example to stop timers. */
  beforeClose?: () => void;
  timeoutMs?: number;
  exit?: (code: number) => void;
}

/**
 * Returns a signal handler that stops accepting connections, lets running requests finish and then
 * exits. A request that is still running after the timeout is cut off.
 */
export function createShutdown(options: ShutdownOptions): () => void {
  const exit = options.exit ?? ((code: number): void => process.exit(code));
  let started = false;
  return (): void => {
    if (started) {
      return;
    }
    started = true;
    options.beforeClose?.();
    const deadline = setTimeout(() => exit(0), options.timeoutMs ?? SHUTDOWN_TIMEOUT_MS);
    deadline.unref();
    options.server.close(() => {
      clearTimeout(deadline);
      exit(0);
    });
  };
}
