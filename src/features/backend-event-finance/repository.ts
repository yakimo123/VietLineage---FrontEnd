import { ApiError, apiDataRequest } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { serverId, serverVersion } from '@/features/backend-events/model';
import { commandSchema, planSchema, workState, type PlanInput, type WorkState } from './model';

const id = (value: number) => String(serverId.parse(value));
const finance = (clanId: number, eventId: number) =>
  `/clans/${id(clanId)}/events/${id(eventId)}/finance`;

type Pending = { epoch: number; body: string; key: string; running?: Promise<unknown> };
/** Memory only: a reload signs out, and the key alone never holds any money or personal data. */
const pending = new Map<string, Pending>();
/** The server answered for sure (refused, or found nothing): the next press is a new action. */
const answered = (error: unknown) =>
  error instanceof ApiError && error.status >= 400 && error.status < 500;

/**
 * One write the owner asked for. Its Idempotency-Key and exact body stay fixed until the server
 * answers for sure, so pressing again after a timeout or a lost answer replays the same command
 * instead of writing twice, and a second press while it runs joins the first. Any other body is
 * a new choice and gets a new key; the expected version in it still guards against stale data.
 */
export function sendCommand<T>(
  slot: string,
  body: unknown,
  send: (key: string, body: string) => Promise<T>,
): Promise<T> {
  const epoch = tokenSessionEpoch();
  const text = JSON.stringify(body);
  const previous = pending.get(slot);
  const same = previous?.epoch === epoch && previous.body === text ? previous : undefined;
  if (same?.running) return same.running as Promise<T>;
  const current: Pending = same ?? { epoch, body: text, key: crypto.randomUUID() };
  pending.set(slot, current);
  const running = Promise.resolve()
    .then(() => send(current.key, current.body))
    .then(
      (result) => {
        if (pending.get(slot) === current) pending.delete(slot);
        return result;
      },
      (error: unknown) => {
        if (pending.get(slot) === current) {
          if (answered(error)) pending.delete(slot);
          else current.running = undefined;
        }
        throw error;
      },
    );
  current.running = running;
  return running;
}

function write(path: string, method: 'POST' | 'PUT' | 'PATCH', body: unknown) {
  return sendCommand(`${method} ${path}`, body, (key, text) =>
    apiDataRequest(path, commandSchema, {
      method,
      body: text,
      headers: { 'Idempotency-Key': key },
    }),
  );
}

export const eventFinanceRepository = {
  /** The event's plan; `null` when there is none the caller may see (members never see drafts). */
  async plan(clanId: number, eventId: number, signal?: AbortSignal) {
    try {
      const plan = await apiDataRequest(`${finance(clanId, eventId)}/plan`, planSchema, { signal });
      if (plan.clanId !== clanId || plan.eventId !== eventId)
        throw new Error('Phản hồi không thuộc sự kiện đang xem.');
      return { ...plan, items: [...plan.items].sort((a, b) => a.position - b.position) };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },
  createPlan(clanId: number, eventId: number, input: PlanInput) {
    return write(`${finance(clanId, eventId)}/plan`, 'POST', input);
  },
  /** PUT replaces every item of a draft; item ids and progress are not kept. */
  updatePlan(clanId: number, eventId: number, expectedVersion: number, input: PlanInput) {
    return write(`${finance(clanId, eventId)}/plan`, 'PUT', {
      expectedVersion: serverVersion.parse(expectedVersion),
      ...input,
    });
  },
  /** CLOSE and SETTLE belong to settlement and are not offered here. */
  planAction(
    clanId: number,
    eventId: number,
    expectedVersion: number,
    action: 'APPROVE' | 'OPEN',
    reason: string,
  ) {
    return write(`${finance(clanId, eventId)}/plan/actions`, 'POST', {
      expectedVersion: serverVersion.parse(expectedVersion),
      action,
      reason,
    });
  },
  /** The expected version is the item's own, not the plan's. */
  progress(
    clanId: number,
    eventId: number,
    itemId: number,
    expectedVersion: number,
    state: WorkState,
  ) {
    return write(`${finance(clanId, eventId)}/plan/items/${id(itemId)}/progress`, 'PATCH', {
      expectedVersion: serverVersion.parse(expectedVersion),
      workState: workState.parse(state),
    });
  },
};
