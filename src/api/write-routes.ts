import express, { type Response, type Router } from 'express';
import type { SubmittedWrite, WriteSubmitFailureReason } from '@improvemess/lib-habits-share';
import {
  accessFailure,
  submitEntry,
  type AccessFailure,
  type SubmitOutcome,
} from '../habits/submit.js';
import { isWaiting, listWrites } from '../habits/writes.js';
import { SCOPE_READ, SCOPE_WRITE } from '../oauth/scopes.js';
import { fail, handler } from './respond.js';
import { entryBody, submitResponse, writesResponse } from './schemas.js';
import { findShare, load, readOrFail, type ApiDeps } from './shared-habit.js';

const ACCESS_MESSAGE: Record<AccessFailure, string> = {
  'server-unsupported': 'The habits-server of this friend does not support recording entries yet.',
  'owner-key-changed': "The friend's keys do not match the confirmed ones. Compare them again.",
  'identity-gone': 'This assistant has to be added as a friend again.',
};

const REFUSED: Record<WriteSubmitFailureReason, { status: number; message: string }> = {
  'not-allowed': { status: 403, message: 'The owner does not allow recording entries here.' },
  'key-rotated': {
    status: 409,
    message: 'The owner changed the key. List the habits, then retry.',
  },
  'request-id-conflict': { status: 409, message: 'This requestId is already taken.' },
  'signature-invalid': { status: 409, message: 'The server did not accept the signature.' },
  'share-ended': { status: 409, message: 'The owner stopped sharing this habit.' },
  'rate-limited': { status: 429, message: 'Too many entries are waiting or were sent recently.' },
};

function code(name: string): string {
  return name.replaceAll('-', '_');
}

function accessFail(res: Response, failure: AccessFailure): void {
  fail(res, 409, code(failure), ACCESS_MESSAGE[failure]);
}

/** Answers the outcome of a submit. Never says that an entry was recorded unless it was signed. */
function answer(res: Response, outcome: SubmitOutcome): void {
  switch (outcome.kind) {
    case 'sent': {
      const { status } = outcome.write;
      res.status(status === 'pending' ? 202 : 200).json(submitResponse.parse(outcome.write));
      return;
    }
    case 'request-id-mismatch':
      fail(res, 409, 'request_id_conflict', 'This requestId belongs to a different entry.');
      return;
    case 'server-unsupported':
      accessFail(res, 'server-unsupported');
      return;
    case 'not-allowed':
      fail(res, 403, 'not_allowed', REFUSED['not-allowed'].message);
      return;
    case 'kind-unsupported':
      fail(res, 409, 'kind_unsupported', 'Entries of this kind of habit cannot be recorded yet.');
      return;
    case 'share-again':
      fail(res, 409, 'stale_key', 'This habit has to be shared with this assistant again.');
      return;
    case 'invalid-input':
      fail(res, 400, 'invalid_input', outcome.message);
      return;
    case 'date-out-of-range':
      fail(res, 400, 'date_out_of_range', outcome.message);
      return;
    case 'refused': {
      const { status, message } = REFUSED[outcome.reason];
      fail(res, status, code(outcome.reason), message);
      return;
    }
    case 'content-invalid':
      fail(res, 400, 'invalid_input', 'This entry does not fit the habit.');
      return;
    case 'access':
      accessFail(res, outcome.failure);
      return;
    case 'unknown':
      res.status(502).json({
        error: 'not_confirmed',
        message:
          'The entry could not be sent, or the answer got lost. Retry with the same values and ' +
          'this requestId, so that it cannot be recorded twice.',
        requestId: outcome.requestId,
      });
  }
}

function writeOf(write: SubmittedWrite, now: number): Record<string, unknown> {
  return { ...write, sentAt: write.createdAt, waiting: isWaiting(write, now) };
}

export function addWriteRoutes(router: Router, deps: ApiDeps): void {
  router.post(
    '/habits/:shareId/entries',
    express.json({ limit: '16kb' }),
    handler([[SCOPE_READ, SCOPE_WRITE]], async (caller, req, res) => {
      const body = entryBody.safeParse(req.body);
      if (!body.success) {
        const fields = body.error.issues.map((i) => i.path.join('.') || 'body');
        fail(res, 400, 'bad_request', `Invalid: ${[...new Set(fields)].join(', ')}.`);
        return;
      }
      const loaded = await load(deps, caller);
      const share = findShare(res, loaded, req.params['shareId']);
      if (share === undefined) {
        return;
      }
      const details = await readOrFail(res, deps, loaded, share, {});
      if (details === undefined) {
        return;
      }
      answer(res, await submitEntry(deps, caller.blob, loaded.doc, share, details, body.data));
    }),
  );

  router.get(
    '/habits/:shareId/writes',
    handler([[SCOPE_READ, SCOPE_WRITE]], async (caller, req, res) => {
      const loaded = await load(deps, caller);
      const share = findShare(res, loaded, req.params['shareId']);
      if (share === undefined) {
        return;
      }
      let writes: SubmittedWrite[] | undefined;
      try {
        writes = await listWrites(deps, caller.blob, loaded.doc, share);
      } catch (error) {
        const failure = accessFailure(error);
        if (failure === undefined) {
          fail(res, 502, 'unreachable', 'The status could not be fetched.');
        } else {
          accessFail(res, failure);
        }
        return;
      }
      if (writes === undefined) {
        fail(res, 409, 'stale_key', 'This habit has to be shared with this assistant again.');
        return;
      }
      const now = Date.now();
      res.json(writesResponse.parse({ writes: writes.map((w) => writeOf(w, now)) }));
    }),
  );
}
