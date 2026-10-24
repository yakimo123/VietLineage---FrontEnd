/** A batch is not atomic: earlier acknowledgements remain valid if a later read fails. */
export class NotificationReadBatchError extends Error {
  constructor(
    readonly originalError: unknown,
    readonly confirmedIds: number[],
    readonly requestedCount: number,
  ) {
    super('Chưa cập nhật được tất cả thông báo.');
    this.name = 'NotificationReadBatchError';
  }
}

export async function readNotificationBatch(
  ids: number[],
  read: (id: number) => Promise<void>,
  confirmed: (id: number) => void,
  stillCurrent: () => boolean,
) {
  const requested = [...new Set(ids)];
  const completed: number[] = [];
  for (const id of requested) {
    try {
      if (!stillCurrent()) throw new Error('Phiên đăng nhập đã thay đổi.');
      await read(id);
      // A later request must never borrow the credentials of a newly signed-in account.
      if (!stillCurrent()) throw new Error('Phiên đăng nhập đã thay đổi.');
    } catch (error) {
      throw new NotificationReadBatchError(error, completed, requested.length);
    }
    completed.push(id);
    confirmed(id);
  }
  return completed;
}
