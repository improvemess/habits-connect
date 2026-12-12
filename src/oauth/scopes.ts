export const SCOPE_READ = 'habits-share:read';
export const SCOPE_MANAGE = 'habits-share:manage';
/** Recording entries. Never granted unless the user ticks its own box on the consent page. */
export const SCOPE_WRITE = 'habits-share:write';
/** Granted when a client requests no scope. Never contains `SCOPE_WRITE`. */
export const DEFAULT_SCOPES: readonly string[] = [SCOPE_READ, SCOPE_MANAGE];
export const SUPPORTED_SCOPES: readonly string[] = [...DEFAULT_SCOPES, SCOPE_WRITE];
