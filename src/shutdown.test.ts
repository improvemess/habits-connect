import { afterEach, describe, expect, it, vi } from 'vitest';
import { createShutdown } from './shutdown.js';

describe('createShutdown', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('closes the server and exits once the running requests are done', () => {
    let finish: () => void = () => undefined;
    const exit = vi.fn();
    const beforeClose = vi.fn();
    const close = vi.fn((done?: () => void) => {
      finish = done ?? finish;
    });
    const shutdown = createShutdown({ server: { close } as never, beforeClose, exit });

    shutdown();
    shutdown();

    expect(beforeClose).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(exit).not.toHaveBeenCalled();
    finish();
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('exits after the timeout when a request does not end', () => {
    vi.useFakeTimers();
    const exit = vi.fn();
    const shutdown = createShutdown({
      server: { close: vi.fn() } as never,
      timeoutMs: 100,
      exit,
    });

    shutdown();
    vi.advanceTimersByTime(100);

    expect(exit).toHaveBeenCalledWith(0);
  });
});
