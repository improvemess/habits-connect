import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  toTsv,
  tsvCell,
  type EntryDateRange,
  type HabitEntryItem,
  type HabitListItem,
  type ShareConfig,
} from '@improvemess/lib-habits-share';
import { findHabit, type HabitSearch } from '../../habits/find-habit.js';
import { jointFields, type HabitDetails, type JointFields } from '../../habits/overview.js';
import {
  listHabits,
  loadShares,
  pendingDays,
  readHabit,
  type LoadedShares,
  type ShareProblem,
} from '../../habits/read.js';
import { SCOPE_MANAGE, SCOPE_READ, SCOPE_WRITE } from '../../oauth/scopes.js';
import type { VaultBlob } from '../../shares/share-management.js';
import { VaultDecryptError, type VaultLimits } from '../../vault/seal.js';
import type { VaultDocument } from '../../vault/vault-document.js';
import type { VaultStore } from '../../vault/vault-store.js';
import { CARD_META_KEY, habitCard } from '../apps/card-data.js';
import { CARD_TOOL_META, registerHabitCard } from '../apps/habit-card.js';
import { hasMcpScope, requireMcpBlob, requireMcpScope } from '../auth-context.js';
import { inboxNotice } from './inbox-notice.js';
import type { ToolDeps } from './index.js';
import { FRIEND_PAGE, NOTHING_SHARED } from './wording.js';

const DEFAULT_LIST_FIELDS: (keyof HabitListItem | 'writable')[] = [
  'shareId',
  'label',
  'sharedBy',
  'status',
  'name',
  'writable',
  'currentStatus',
  'currentStreakDays',
];
const JOINT_LIST_FIELDS = ['joint', 'jointlyDoneToday', 'missingMembers'];

const JOINT_HELP =
  'A joint habit is done together: it only counts as done when every member did it. ' +
  '"currentStatus" and the entries say what the person sharing it recorded, "jointlyDoneToday" ' +
  'what all members did (for weekly, monthly or yearly goals: this week, month or year) and ' +
  '"missingMembers" how many have not (yet) done it. If both are empty, there is no result, ' +
  'which does not mean it was missed. ';

function yesNo(value: boolean | undefined): string | undefined {
  return value === undefined ? undefined : writableText(value);
}

/** The joint columns of a table, as text. */
function jointColumns({ joint, jointlyDoneToday, missingMembers }: Partial<JointFields>): {
  joint: string | undefined;
  jointlyDoneToday: string | undefined;
  missingMembers: number | undefined;
} {
  return { joint: yesNo(joint), jointlyDoneToday: yesNo(jointlyDoneToday), missingMembers };
}

/** What the tools know about a shared habit when they tell the user about a problem with it. */
interface Subject {
  shareId: string;
  label: string;
  name?: string | undefined;
  sharedBy?: string | undefined;
}

/** `"Running" from Anna (share id x)`; without a name the id alone says which one is meant. */
export function describeSubject({ shareId, label, name, sharedBy }: Subject): string {
  const title = name ?? (label === shareId ? undefined : label);
  const what = title === undefined ? 'A shared habit' : `"${title}"`;
  const from = sharedBy === undefined ? '' : ` from ${sharedBy}`;
  return `${what}${from} (share id ${shareId})`;
}

const ADVICE: Record<ShareProblem, (subject: Subject) => string> = {
  revoked: (subject) =>
    `${describeSubject(subject)} is no longer shared with you. Remove it with habits_share_remove.`,
  'stale-key': (subject) =>
    `${describeSubject(subject)} cannot be opened anymore. Ask ` +
    `${subject.sharedBy ?? 'the person who shared it'} to share it with this connected service again, ` +
    `in the app. If you are not friends there yet, set that up first: ${FRIEND_PAGE}`,
};

/** What the user can do about the problem. */
export function advice(problem: ShareProblem, subject: Subject): string {
  return ADVICE[problem](subject);
}

/** Without the read scope nothing is fetched or decrypted: only what the vault itself holds. */
const STORED_FIELDS = ['shareId', 'label', 'sharedBy', 'serverHost', 'addedAt'];

const DEFAULT_ENTRY_FIELDS: (keyof HabitEntryItem)[] = ['date', 'state', 'value'];

const fieldsInput = z
  .array(z.string())
  .optional()
  .describe('Fields (columns) to return. Omit for a small default set.');

const UNKNOWN_HABIT = 'Unknown shared habit. See habits_share_list for what is shared.';

/** Whether the friend allows recording entries in this habit. */
function writableText(writable: boolean): string {
  return writable ? 'yes' : 'no';
}

/** Names and texts come from friends: no tabs or line breaks inside a table. */
export function cellText(value: unknown): string {
  return tsvCell(value).replace(/\s+/g, ' ');
}

function summaryTable(result: HabitDetails): string {
  const meta = result.metadata;
  const columns: Record<string, unknown> = {
    shareId: result.shareId,
    label: result.label,
    sharedBy: result.sharedBy,
    status: result.status,
    writable: writableText(result.permissions?.includes('write') === true),
    kind: result.kind,
    revision: result.revision,
    currentStatus: result.currentStatus,
    lastCheckInDate: result.lastCheckInDate,
    currentStreakDays: result.currentStreakDays,
    completionRateLast30Days: result.completionRateLast30Days,
    name: meta?.name,
    type: meta?.type,
    unit: meta?.unit,
    target: meta?.target,
    targetType: meta?.targetType,
    targetUpper: meta?.targetUpper,
    frequency:
      meta === undefined
        ? undefined
        : `${meta.frequencyNumerator} per ${meta.frequencyDenominator} days`,
  };
  if (result.joint !== undefined) {
    Object.assign(columns, jointColumns(jointFields(result.joint)));
  }
  return [Object.keys(columns).join('\t'), Object.values(columns).map(cellText).join('\t')].join(
    '\n',
  );
}

export function text(
  message: string,
  isError = false,
): { content: { type: 'text'; text: string }[]; isError?: true } {
  return {
    content: [{ type: 'text', text: message }],
    ...(isError ? { isError: true as const } : {}),
  };
}

/** The answer when the habit the user means is not exactly one. */
export function describeSearch(
  search: Exclude<HabitSearch, { kind: 'found' }>,
): ReturnType<typeof text> {
  if (search.kind === 'unknown-friend') {
    const friends =
      search.friends.length === 0
        ? 'No friend is known for what is shared.'
        : `Friends who share with you: ${search.friends.join(', ')}.`;
    return text(`No shared habit from a friend of that name. ${friends}`, true);
  }
  const table = toTsv(
    search.candidates.map((c) => ({
      shareId: c.shareId,
      name: cellText(c.name),
      sharedBy: cellText(c.sharedBy),
    })),
    ['shareId', 'name', 'sharedBy'],
  );
  return search.kind === 'several'
    ? text(`Several shared habits match. Call again with one of these share ids.\n${table}`)
    : text(`No shared habit matches. These are shared with you:\n${table}`, true);
}

/** The caller's shares, or the answer if the vault cannot be opened. */
export async function loadForTool(
  vaultStore: VaultStore,
  limits?: VaultLimits,
): Promise<LoadedShares | { failure: ReturnType<typeof text> }> {
  try {
    return await loadShares(vaultStore, requireMcpBlob(), limits);
  } catch (err) {
    if (err instanceof VaultDecryptError) {
      return {
        failure: text(
          'The list of what is shared with you could not be decrypted. Connect this server again with your password.',
          true,
        ),
      };
    }
    throw err;
  }
}

/**
 * Days of a period with a sent entry the owner's phone has not answered yet. They have no row, or
 * one that does not show the entry.
 */
async function pendingNotice(
  deps: ToolDeps,
  blob: VaultBlob,
  doc: VaultDocument,
  share: ShareConfig,
  range: EntryDateRange,
): Promise<string | undefined> {
  try {
    const days = await pendingDays(deps, blob, doc, share, range);
    return days.length === 0
      ? undefined
      : "Pending, sent to the owner's phone but not recorded yet: " +
          `${days.join(', ')}. Details: habits_share_write_status.`;
  } catch {
    return 'Whether sent entries are still pending could not be checked.';
  }
}

export function registerReadTools(server: McpServer, deps: ToolDeps): void {
  registerHabitCard(server);

  server.registerTool(
    'habits_share_list',
    {
      title: 'List shared habits',
      description:
        'List the habits friends share with you, with who shared each one and a status summary ' +
        '(TSV). "writable" says whether the friend lets you record entries. ' +
        JOINT_HELP +
        'More fields: ' +
        'serverHost, addedAt, lastCheckInDate, completionRateLast30Days, unit, kind. Status "revoked" means it is no longer shared with you, "stale-key" that it has ' +
        'to be shared again; the text below the table says what to do. Friends share habits ' +
        `after adding this connected service as a friend in the app: ${FRIEND_PAGE}`,
      inputSchema: { fields: fieldsInput },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ fields }) => {
      const canRead = hasMcpScope(SCOPE_READ);
      if (!canRead && !hasMcpScope(SCOPE_MANAGE)) {
        requireMcpScope(SCOPE_READ);
      }
      const notice = await inboxNotice(deps.inbox, requireMcpBlob());
      const loaded = await loadForTool(deps.vaultStore, deps.limits);
      if ('failure' in loaded) {
        return loaded.failure;
      }
      const notices = notice === undefined ? [] : [notice];
      if (loaded.shares.length === 0) {
        return text([NOTHING_SHARED, ...notices].join('\n'));
      }
      let rows: Record<string, unknown>[];
      let listFields: string[] = STORED_FIELDS;
      const hints: string[] = [];
      if (canRead) {
        const habits = await listHabits(deps.habitOverview, loaded);
        rows = habits.map((h) => {
          if (h.problem !== undefined) {
            hints.push(advice(h.problem, h));
          }
          return { ...h, writable: writableText(h.writable), ...jointColumns(h) };
        });
        listFields = habits.some((h) => h.joint === true)
          ? [...DEFAULT_LIST_FIELDS, ...JOINT_LIST_FIELDS]
          : DEFAULT_LIST_FIELDS;
      } else {
        rows = loaded.shares.map(({ shareId, label, sharedBy }) => ({
          shareId,
          label,
          sharedBy,
          ...loaded.stored.get(shareId),
        }));
      }
      const table = toTsv(rows, fields ?? listFields);
      const extra = [...notices, ...hints];
      return {
        content: [
          { type: 'text' as const, text: table },
          ...(extra.length === 0 ? [] : [{ type: 'text' as const, text: extra.join('\n') }]),
        ],
      };
    },
  );

  server.registerTool(
    'habits_share_get_entries',
    {
      title: 'Read habit entries',
      description:
        'Get the days of one shared habit, with its unit, target and status summary. Say which ' +
        'habit by its name, share id or label, and add the friend if several friends share one ' +
        'like it. If several habits match, the candidates are returned. Use from/to for a period ' +
        '("this week", "in November"); the summary (streak, completion rate) describes today, ' +
        'not the period. Days without a row, or with state UNKNOWN, have no entry. ' +
        JOINT_HELP +
        'Days with a sent entry that is not ' +
        'recorded yet are named below the table.',
      inputSchema: {
        habit: z.string().min(1).max(200).describe('Habit name, share id or label'),
        friend: z.string().min(1).max(100).optional().describe('Name of the friend who shares it'),
        from: z.string().optional().describe('First day, YYYY-MM-DD (inclusive)'),
        to: z.string().optional().describe('Last day, YYYY-MM-DD (inclusive)'),
        fields: fieldsInput,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
      _meta: CARD_TOOL_META,
    },
    async ({ habit, friend, from, to, fields }) => {
      requireMcpScope(SCOPE_READ);
      const notice = await inboxNotice(deps.inbox, requireMcpBlob());
      const notices = notice === undefined ? [] : [{ type: 'text' as const, text: notice }];
      const loaded = await loadForTool(deps.vaultStore, deps.limits);
      if ('failure' in loaded) {
        return loaded.failure;
      }
      if (loaded.shares.length === 0) {
        return text([NOTHING_SHARED, ...(notice === undefined ? [] : [notice])].join('\n'), true);
      }
      const search = await findHabit(deps.habitOverview, loaded.shares, habit, friend);
      if (search.kind !== 'found') {
        const answer = describeSearch(search);
        return { ...answer, content: [...answer.content, ...notices] };
      }
      const read = await readHabit(deps.habitOverview, loaded, search.share, { from, to });
      switch (read.kind) {
        case 'invalid-range':
          return text(read.message, true);
        case 'problem':
          return text(`status: ${read.problem}. ${advice(read.problem, search.share)}`, true);
        case 'unreachable':
          return text(`The shared habit could not be reached or opened: ${read.detail}`, true);
        case 'unknown':
          return text(UNKNOWN_HABIT, true);
        case 'ok':
          break;
      }
      const result = read.details;
      const { metadata } = result;
      const pending =
        hasMcpScope(SCOPE_WRITE) && result.permissions?.includes('write') === true
          ? await pendingNotice(deps, requireMcpBlob(), loaded.doc, search.share, { from, to })
          : undefined;
      return {
        ...(metadata === undefined
          ? {}
          : { _meta: { [CARD_META_KEY]: habitCard(result, metadata, Date.now(), to) } }),
        content: [
          { type: 'text' as const, text: summaryTable(result) },
          {
            type: 'text' as const,
            text: toTsv(
              result.entries.map(({ date, state, value }) => ({ date, state, value })),
              fields ?? DEFAULT_ENTRY_FIELDS,
            ),
          },
          ...(pending === undefined ? [] : [{ type: 'text' as const, text: pending }]),
          ...notices,
        ],
      };
    },
  );
}
