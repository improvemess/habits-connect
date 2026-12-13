export interface ShareEntry {
  shareId: string;
  serverBaseUrl: string;
  readerToken: string;
  key: string;
  addedAt: string;
  label?: string;
  /** Shares only arrive as grants from friends. */
  source: 'grant';
  /**
   * The friendship (on `serverBaseUrl`) whose grant brought the share: links it to the friend's
   * pinned entry. Absent for grants applied before this field existed.
   */
  friendId?: string;
  /** Id of the sharer's key (generation) this entry's `key` belongs to; set for grants. */
  keyId?: string;
  /** Counts key rotations of the share; a higher revision replaces a lower one. */
  revision?: number;
  /** Own write requests the owner undid (final), so that an older answer cannot come back. */
  undoneRequestIds?: string[];
}

/** Validates a share entry. */
export function isShareEntry(value: unknown): value is ShareEntry {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const v = value as Record<string, unknown>;
  return (
    typeof v['shareId'] === 'string' &&
    typeof v['serverBaseUrl'] === 'string' &&
    typeof v['readerToken'] === 'string' &&
    typeof v['key'] === 'string' &&
    typeof v['addedAt'] === 'string' &&
    (v['label'] === undefined || typeof v['label'] === 'string') &&
    v['source'] === 'grant' &&
    (v['friendId'] === undefined || typeof v['friendId'] === 'string') &&
    (v['keyId'] === undefined || typeof v['keyId'] === 'string') &&
    (v['revision'] === undefined ||
      (typeof v['revision'] === 'number' &&
        Number.isSafeInteger(v['revision']) &&
        v['revision'] >= 0)) &&
    (v['undoneRequestIds'] === undefined ||
      (Array.isArray(v['undoneRequestIds']) &&
        v['undoneRequestIds'].every((id) => typeof id === 'string')))
  );
}
