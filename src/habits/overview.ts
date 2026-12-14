import {
  HabitOverviewService,
  HabitSummaryService,
  ShareReaderService,
  ShareSyncService,
  type DatedHabitEntry,
  type EntryDateRange,
  type HabitEntriesResult,
  type HabitJointStatus,
  type HabitListItem,
  type HabitMetadata,
  type ShareConfig,
} from '@improvemess/lib-habits-share';
import { friendOfShare, sharedByText } from '../shares/shared-by.js';
import type { VaultDocument } from '../vault/vault-document.js';

/**
 * A habit's entries with what the lib's result leaves out: the master data (unit, target, colour)
 * and the entries outside the asked period.
 */
export type HabitDetails = HabitEntriesResult & {
  metadata?: HabitMetadata | undefined;
  allEntries?: DatedHabitEntry[] | undefined;
};

/** What the list says about a habit beyond the lib's summary. */
export type DetailedListItem = HabitListItem & {
  target?: number | undefined;
  targetType?: string | undefined;
  targetUpper?: number | undefined;
  todayState?: DatedHabitEntry['state'] | 'NONE';
  todayValue?: number | undefined;
};

/** What the API and the tools say about a habit done together: no ids, names or fingerprints. */
export interface JointFields {
  joint: boolean;
  /** Absent if the sharer's phone has sent no result for today. */
  jointlyDoneToday?: boolean | undefined;
  missingMembers?: number | undefined;
}

export function jointFields(status: HabitJointStatus | undefined): JointFields {
  if (status === undefined) {
    return { joint: false };
  }
  const { doneToday, doneCount, memberCount } = status;
  return {
    joint: true,
    jointlyDoneToday: doneToday,
    missingMembers:
      doneCount === undefined || memberCount === undefined
        ? undefined
        : Math.max(0, memberCount - doneCount),
  };
}

class DetailedHabitOverview extends HabitOverviewService {
  constructor(private readonly source: ShareReaderService) {
    super(source, HabitSummaryService.createInstance());
  }

  /** As the lib's list, plus target and the entry of `today` (default: the current UTC date). */
  public override async listShares(
    shares: ShareConfig[],
    referenceDate?: string,
  ): Promise<DetailedListItem[]> {
    const today = referenceDate ?? new Date().toISOString().slice(0, 10);
    const reads = new Map<string, Awaited<ReturnType<ShareReaderService['readShareOrFail']>>>();
    const reader = this.keeping((shared, shareId) => reads.set(shareId, shared));
    const items = await HabitOverviewService.createInstance(reader).listShares(shares, today);
    return items.map((item) => {
      const shared = reads.get(item.shareId);
      if (shared === undefined) {
        return item;
      }
      const entry = shared.entries.find((e) => e.date === today);
      return {
        ...item,
        target: shared.metadata?.target,
        targetType: shared.metadata?.targetType,
        targetUpper: shared.metadata?.targetUpper,
        todayState: entry?.state ?? 'NONE',
        todayValue: entry?.value,
      };
    });
  }

  public override async getEntries(
    shares: ShareConfig[],
    shareIdOrLabel: string,
    since?: number,
    range?: EntryDateRange,
    referenceDate?: string,
  ): Promise<HabitDetails | undefined> {
    let metadata: HabitMetadata | undefined;
    let allEntries: DatedHabitEntry[] | undefined;
    const reader = this.keeping((shared) => {
      ({ metadata, entries: allEntries } = shared);
    });
    const result = await HabitOverviewService.createInstance(reader).getEntries(
      shares,
      shareIdOrLabel,
      since,
      range,
      referenceDate,
    );
    return result === undefined ? undefined : { ...result, metadata, allEntries };
  }

  /** Keeps what the lib reads anyway, instead of asking the habits-server twice. */
  private keeping(
    keep: (
      shared: Awaited<ReturnType<ShareReaderService['readShareOrFail']>>,
      shareId: string,
    ) => void,
  ): ShareReaderService {
    return {
      readShareOrFail: async (
        ...args: Parameters<ShareReaderService['readShareOrFail']>
      ): ReturnType<ShareReaderService['readShareOrFail']> => {
        const shared = await this.source.readShareOrFail(...args);
        keep(shared, args[0].shareId);
        return shared;
      },
    } as unknown as ShareReaderService;
  }
}

/** A habit overview service whose every outbound request goes through `fetchImpl`. */
export function createHabitOverview(fetchImpl: typeof fetch): HabitOverviewService {
  const sync = ShareSyncService.createInstance(fetchImpl);
  return new DetailedHabitOverview(ShareReaderService.createInstance(undefined, undefined, sync));
}

/** The lib's view of every share of a vault, with the name of the friend who shared it. */
export function toShareConfigs(doc: VaultDocument): ShareConfig[] {
  return doc.shares.map((entry) => ({
    shareId: entry.shareId,
    label: entry.label ?? entry.shareId,
    serverBaseUrl: entry.serverBaseUrl,
    readerToken: entry.readerToken,
    key: entry.key,
    sharedBy: sharedByText(friendOfShare(doc, entry)),
  }));
}

/** `revoked` and `stale-key` name the failures a user can act on; everything else is the lib's status. */
export function shareStatus(item: HabitListItem): string {
  switch (item.errorReason) {
    case 'access-revoked':
      return 'revoked';
    case 'stale-key':
    case 'reader-expired':
      return 'stale-key';
    case 'not-found':
    case 'other':
    case undefined:
      return item.status;
  }
}

/** Removes a share's secrets from a message, in case an upstream error echoes them. */
export function redactSecrets(message: string, shares: readonly ShareConfig[]): string {
  let out = message;
  for (const share of shares) {
    for (const secret of [share.readerToken, share.key]) {
      if (secret !== '') {
        out = out.split(secret).join('[redacted]');
      }
    }
  }
  return out;
}
