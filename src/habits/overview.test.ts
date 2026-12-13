import { describe, expect, it, vi } from 'vitest';
import { ShareReaderService, type ShareConfig } from '@improvemess/lib-habits-share';
import { createHabitOverview, type DetailedListItem } from './overview.js';

const share: ShareConfig = {
  shareId: 'a',
  label: 'Water',
  serverBaseUrl: 'https://habits.example.com',
  readerToken: 'token',
  key: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8',
};

function entry(date: string, value: number): object {
  return { date, state: 'VALUE', value, updatedAt: `${date}T10:00:00Z`, deviceId: 'd' };
}

async function list(today: string): Promise<DetailedListItem | undefined> {
  vi.spyOn(ShareReaderService.prototype, 'readShareOrFail').mockResolvedValue({
    status: 'active',
    revision: 1,
    metadata: { name: 'Water', unit: 'l', target: 2, targetType: 'AT_LEAST' },
    entries: [entry('2026-02-01', 1.5), entry('2026-02-02', 2)],
  } as never);
  const items: DetailedListItem[] = await createHabitOverview(fetch).listShares([share], today);
  return items[0];
}

describe('list of the detailed overview', () => {
  it('adds the target and the entry of the asked day', async () => {
    expect(await list('2026-02-02')).toMatchObject({
      target: 2,
      targetType: 'AT_LEAST',
      todayState: 'VALUE',
      todayValue: 2,
      currentStreakDays: 2,
    });
  });

  it('says NONE for a day without an entry and keeps the streak', async () => {
    const item = await list('2026-02-03');

    expect(item).toMatchObject({ todayState: 'NONE', currentStreakDays: 2 });
    expect(item?.todayValue).toBeUndefined();
  });
});
