import type { VaultStore } from '../vault/vault-store.js';

/** Whether the user signed out all clients after this token or session was issued. */
export async function isRevoked(
  vaults: VaultStore,
  blobId: string,
  issuedAt: number,
): Promise<boolean> {
  const revokedAt = await vaults.getRevokedAt(blobId);
  return revokedAt !== undefined && issuedAt <= revokedAt;
}
