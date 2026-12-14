import { vi } from 'vitest';
import { ShareCipherService, ShareContextService } from '@improvemess/lib-habits-share';
import type { ShareEntry } from '../vault/share-entry.js';

/** A fake habits-server with one really encrypted joint habit. */

const KEY = Buffer.alloc(32, 9);
export const JOINT_ID = 'SENTINELJOINTID';
export const MEMBER_NAME = 'SENTINELMEMBERNAME';
export const MEMBER_FINGERPRINT = 'SENTINELMEMBERFINGERPRINT';
/** The day with a result: two of three members did it. */
export const JOINT_DAY = '2026-02-02';

export const jointShare: ShareEntry = {
  shareId: 'j',
  serverBaseUrl: 'https://habits.example.com',
  readerToken: 'SENTINELJOINTTOKEN',
  key: KEY.toString('base64url'),
  addedAt: '2026-01-01T00:00:00.000Z',
  source: 'grant',
};

export function jointFetch(): typeof fetch {
  const cipher = ShareCipherService.createInstance();
  const context = ShareContextService.createInstance();
  const meta = {
    v: 1,
    name: 'Steps',
    color: 1,
    freqNum: 1,
    freqDen: 1,
    type: 'YES_NO',
    historyStart: '2026-01-01',
    joint: {
      id: JOINT_ID,
      since: '2026-01-01',
      createdBy: MEMBER_FINGERPRINT,
      rev: 1,
      updatedAt: 1,
      by: MEMBER_FINGERPRINT,
      cheatDays: '',
      firstWeekday: 2,
      members: [
        { fp: MEMBER_FINGERPRINT, server: 'https://habits.example.com', name: MEMBER_NAME },
      ],
    },
  };
  const entry = {
    v: 1,
    state: 'UNKNOWN',
    joint: { done: false, doneCount: 2, memberCount: 3 },
  };
  return vi.fn<typeof fetch>(() =>
    Promise.resolve(
      Response.json({
        status: 'active',
        revision: 1,
        meta: cipher.sealText(KEY, JSON.stringify(meta), context.metadataAad(jointShare.shareId)),
        entries: [
          {
            date: JOINT_DAY,
            data: cipher.sealText(
              KEY,
              JSON.stringify(entry),
              context.entryAad(jointShare.shareId, JOINT_DAY),
            ),
            updatedAt: 'x',
            deviceId: 'd',
          },
        ],
      }),
    ),
  );
}
