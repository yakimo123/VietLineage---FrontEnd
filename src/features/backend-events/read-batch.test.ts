import { describe, expect, it, vi } from 'vitest';
import { NotificationReadBatchError, readNotificationBatch } from './read-batch';

describe('confirmed notification reads', () => {
  it('acknowledges each unique item only after its read succeeds', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const read = vi.fn().mockReturnValueOnce(gate).mockResolvedValue(undefined);
    const confirmed = vi.fn();
    const result = readNotificationBatch([1, 1, 2], read, confirmed, () => true);
    expect(confirmed).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(1);
    release();
    expect(await result).toEqual([1, 2]);
    expect(confirmed.mock.calls).toEqual([[1], [2]]);
    expect(read.mock.calls).toEqual([[1], [2]]);
  });

  it('keeps successful acknowledgements and stops at the first failure', async () => {
    const failure = new Error('Unavailable');
    const read = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(failure);
    const confirmed = vi.fn();
    const error = await readNotificationBatch([1, 2, 3], read, confirmed, () => true).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(NotificationReadBatchError);
    expect(error).toMatchObject({ originalError: failure, confirmedIds: [1], requestedCount: 3 });
    expect(confirmed.mock.calls).toEqual([[1]]);
    expect(read.mock.calls).toEqual([[1], [2]]);
  });

  it('does not acknowledge a failed first read', async () => {
    const confirmed = vi.fn();
    await expect(
      readNotificationBatch(
        [1],
        async () => {
          throw new Error('Denied');
        },
        confirmed,
        () => true,
      ),
    ).rejects.toMatchObject({ confirmedIds: [], requestedCount: 1 });
    expect(confirmed).not.toHaveBeenCalled();
  });

  it('stops without applying a late response or sending more reads after an account change', async () => {
    let current = true;
    const read = vi.fn(async () => {
      current = false;
    });
    const confirmed = vi.fn();
    await expect(
      readNotificationBatch([1, 2], read, confirmed, () => current),
    ).rejects.toMatchObject({ confirmedIds: [] });
    expect(read).toHaveBeenCalledTimes(1);
    expect(confirmed).not.toHaveBeenCalled();
  });
});
