import { useId, useState, type ReactNode } from 'react';
import { BookOpen } from 'lucide-react';
import { Badge } from '@/shared/ui';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { moneyLabel } from '@/features/backend-donations/model';
import type { Contribution, Entry } from './model';
import {
  contributionSourceLabels,
  contributionStateLabel,
  entryIncoming,
  entryKindLabels,
  isProgress,
  operationLabel,
  payMethodLabels,
  resultLabel,
} from './finance-text';
import { useContributions, useEntries, useHistory } from './queries';
import { DayAndTime } from './CashTab';
import { nameOf } from './CashReceipt';
import { ProofFiles } from './ProofFiles';

const contributionTone: Record<Contribution['state'], 'green' | 'gold' | 'neutral'> = {
  PENDING: 'gold',
  SUCCESS: 'green',
  CONFIRMED: 'green',
  FAILED: 'neutral',
  REJECTED: 'neutral',
  REFUNDED: 'neutral',
};

/** Rows of every page read so far, once each (a row may move to the next page meanwhile). */
function rowsOf<T>(pages: { content: T[] }[] | undefined, key: (row: T) => string) {
  const rows = new Map<string, T>();
  for (const page of pages ?? []) for (const row of page.content) rows.set(key(row), row);
  return [...rows.values()];
}

/**
 * The owner's books of the event (tài liệu 15 mục 8): every pledge, bank and cash together;
 * every movement of money with its evidence; and every command with its result. Members are
 * refused these, so this part is never shown to them. Each book is read when it is opened.
 */
export function FinanceBooks({ clanId, eventId }: { clanId: number; eventId: number }) {
  const headingId = useId();
  return (
    <section className="finance-books" aria-labelledby={headingId}>
      <h3 id={headingId}>
        <BookOpen size={19} aria-hidden="true" />
        Sổ sách chi tiết
      </h3>
      <p className="finance-plan-note">
        Chỉ chủ dòng họ xem được; thành viên chỉ thấy báo cáo tóm tắt ở trên.
      </p>
      <Book title="Danh sách đóng góp" hint="Chuyển khoản và tiền mặt, mới nhất trước">
        <ContributionBook clanId={clanId} eventId={eventId} />
      </Book>
      <Book title="Sổ thu chi kèm minh chứng" hint="Thu, hoàn tiền mặt, chi và thu hồi">
        <EntryBook clanId={clanId} eventId={eventId} />
      </Book>
      <Book title="Lịch sử thao tác" hint="Ai đã làm gì, lúc nào và kết quả">
        <HistoryBook clanId={clanId} eventId={eventId} />
      </Book>
    </section>
  );
}

function Book({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  // Read on first opening only; it stays loaded while the tab is open.
  const [opened, setOpened] = useState(false);
  return (
    <details
      className="finance-book"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
      }}
    >
      <summary>
        <span>{title}</span>
        <small>{hint}</small>
      </summary>
      {opened && <div className="finance-book-body">{children}</div>}
    </details>
  );
}

function More({
  query,
  label,
}: {
  query: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown };
  label: string;
}) {
  if (!query.hasNextPage) return null;
  return (
    <button
      type="button"
      className="button button-secondary finance-cash-more"
      disabled={query.isFetchingNextPage}
      onClick={() => void query.fetchNextPage()}
    >
      {query.isFetchingNextPage ? 'Đang tải…' : label}
    </button>
  );
}

function ContributionBook({ clanId, eventId }: { clanId: number; eventId: number }) {
  const query = useContributions(clanId, eventId, true);
  if (query.isPending) return <WorkspaceSkeleton rows={3} label="Đang tải danh sách đóng góp…" />;
  if (query.isError)
    return (
      <WorkspaceProblem
        error={query.error}
        scope="danh sách đóng góp"
        compact
        retry={() => void query.refetch()}
      />
    );
  // Bank donations and cash receipts number themselves apart: the key is kind and id.
  const rows = rowsOf(query.data.pages, (row) => `${row.resourceType}:${row.id}`);
  if (!rows.length)
    return <p className="finance-plan-note">Chưa có khoản đóng góp nào cho sự kiện.</p>;
  return (
    <>
      <div className="table-wrap">
        <table className="data-table finance-table finance-book-table">
          <caption className="sr-only">Danh sách đóng góp của sự kiện</caption>
          <thead>
            <tr>
              <th scope="col">Người đóng góp</th>
              <th scope="col">Hình thức</th>
              <th scope="col">Trạng thái</th>
              <th scope="col" className="is-number">
                Số khai báo
              </th>
              <th scope="col" className="is-number">
                Đã xác nhận
              </th>
              <th scope="col">Người ghi nhận</th>
              <th scope="col">Ngày ghi</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.resourceType}:${row.id}`}>
                <th scope="row" className="finance-book-person">
                  {nameOf(row.donorName)}
                </th>
                <td className="finance-expense-method">
                  {payMethodLabels[row.method]}
                  <small className="finance-cash-refunded">
                    {contributionSourceLabels[row.source]}
                  </small>
                </td>
                <td>
                  <Badge tone={contributionTone[row.state]}>{contributionStateLabel(row)}</Badge>
                </td>
                <td className="is-number">{moneyLabel(row.declaredAmount)}</td>
                <td className="is-number">
                  {moneyLabel(row.confirmedAmount)}
                  {row.refundedAmount > 0 && (
                    <small className="finance-cash-refunded">
                      đã hoàn {moneyLabel(row.refundedAmount)}
                    </small>
                  )}
                </td>
                <td className="finance-book-person">{row.recordedByName?.trim() || '—'}</td>
                <td className="finance-cash-date">
                  <DayAndTime value={row.recordedAt} source="utc" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <More query={query} label="Xem thêm đóng góp" />
    </>
  );
}

function EntryBook({ clanId, eventId }: { clanId: number; eventId: number }) {
  const query = useEntries(clanId, eventId, true);
  const [selected, setSelected] = useState<number | null>(null);
  const headingId = useId();
  if (query.isPending) return <WorkspaceSkeleton rows={3} label="Đang tải sổ thu chi…" />;
  if (query.isError)
    return (
      <WorkspaceProblem
        error={query.error}
        scope="sổ thu chi"
        compact
        retry={() => void query.refetch()}
      />
    );
  const rows = rowsOf(query.data.pages, (row) => String(row.id));
  if (!rows.length)
    return (
      <p className="finance-plan-note">
        Chưa có khoản nào được ghi sổ. Sổ ghi khi xác nhận hoặc hoàn phiếu tiền mặt, ghi nhận đã chi
        hoặc thu hồi khoản chi, mỗi lần kèm một minh chứng.
      </p>
    );
  const entry = rows.find((row) => row.id === selected) ?? null;
  return (
    <>
      <div className="table-wrap">
        <table className="data-table finance-table finance-cash-table finance-book-table">
          <caption className="sr-only">Sổ thu chi của sự kiện</caption>
          <thead>
            <tr>
              <th scope="col">Ngày</th>
              <th scope="col">Khoản</th>
              <th scope="col">Hình thức</th>
              <th scope="col" className="is-number">
                Số tiền
              </th>
              <th scope="col">Số chứng từ</th>
              <th scope="col">Người ghi</th>
              <th scope="col">
                <span className="sr-only">Chi tiết</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={row.id === selected ? 'is-selected' : undefined}>
                <td className="finance-cash-date">
                  <DayAndTime value={row.occurredAt} />
                </td>
                <th scope="row">
                  <span className="finance-item-title">{entryKindLabels[row.kind]}</span>
                  {row.reason && <small>{row.reason}</small>}
                </th>
                <td className="finance-expense-method">{payMethodLabels[row.method]}</td>
                <td
                  className={`is-number ${entryIncoming[row.kind] ? 'finance-amount-in' : 'finance-amount-out'}`}
                >
                  {entryIncoming[row.kind] ? '+' : '−'}
                  {moneyLabel(row.amount)}
                </td>
                <td className="finance-book-reference">{row.reference}</td>
                <td className="finance-book-person">{nameOf(row.actorName)}</td>
                <td>
                  <button
                    type="button"
                    className="button button-secondary finance-cash-open"
                    aria-label={`Chi tiết ${entryKindLabels[row.kind].toLowerCase()} ${row.reference}`}
                    aria-pressed={row.id === selected}
                    onClick={() => setSelected(row.id === selected ? null : row.id)}
                  >
                    Chi tiết
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <More query={query} label="Xem thêm khoản đã ghi sổ" />
      {entry && (
        <EntryDetail
          key={entry.id}
          clanId={clanId}
          eventId={eventId}
          entry={entry}
          headingId={headingId}
        />
      )}
    </>
  );
}

function EntryDetail({
  clanId,
  eventId,
  entry,
  headingId,
}: {
  clanId: number;
  eventId: number;
  entry: Entry;
  headingId: string;
}) {
  const kind = entryKindLabels[entry.kind];
  return (
    <div className="finance-cash-detail finance-book-entry">
      <h4>
        {kind} {moneyLabel(entry.amount)} · chứng từ {entry.reference}
      </h4>
      <dl className="finance-cash-facts">
        <div>
          <dt>Ngày giờ</dt>
          <dd>{formatServerDateTime(entry.occurredAt, 'vietnam') ?? 'Chưa rõ'}</dd>
        </div>
        <div>
          <dt>Người ghi</dt>
          <dd>{nameOf(entry.actorName)}</dd>
        </div>
        <div>
          <dt>Ghi sổ lúc</dt>
          <dd>{formatServerDateTime(entry.recordedAt, 'utc') ?? 'Chưa rõ'}</dd>
        </div>
        {entry.reason && (
          <div className="finance-cash-wide">
            <dt>Nội dung</dt>
            <dd>{entry.reason}</dd>
          </div>
        )}
      </dl>
      <ProofFiles
        clanId={clanId}
        eventId={eventId}
        proofIds={[entry.proofId]}
        subject={`${kind.toLowerCase()} ${entry.reference}`}
        fileStem={`so-thu-chi-${entry.id}`}
        headingId={headingId}
        empty="Khoản này chưa có minh chứng."
      />
    </div>
  );
}

function HistoryBook({ clanId, eventId }: { clanId: number; eventId: number }) {
  const query = useHistory(clanId, eventId, true);
  if (query.isPending) return <WorkspaceSkeleton rows={3} label="Đang tải lịch sử thao tác…" />;
  if (query.isError)
    return (
      <WorkspaceProblem
        error={query.error}
        scope="lịch sử thao tác"
        compact
        retry={() => void query.refetch()}
      />
    );
  const rows = rowsOf(query.data.pages, (row) => String(row.id));
  if (!rows.length) return <p className="finance-plan-note">Chưa có thao tác nào được ghi.</p>;
  return (
    <>
      <div className="table-wrap">
        <table className="data-table finance-table finance-book-table">
          <caption className="sr-only">Lịch sử thao tác tài chính của sự kiện</caption>
          <thead>
            <tr>
              <th scope="col">Thời điểm</th>
              <th scope="col">Thao tác</th>
              <th scope="col">Kết quả</th>
              <th scope="col">Lý do</th>
              <th scope="col">Người thực hiện</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="finance-cash-date">
                  <DayAndTime value={row.recordedAt} source="utc" />
                </td>
                <th scope="row">
                  {operationLabel(row.operation)}
                  {row.budgetChange && (
                    <small>
                      {moneyLabel(row.budgetChange.oldTotal)} →{' '}
                      {moneyLabel(row.budgetChange.newTotal)}
                      {' · '}Phiên bản {row.budgetChange.oldRevision} →{' '}
                      {row.budgetChange.newRevision}
                    </small>
                  )}
                  {row.budgetChange?.items.map((item) => (
                    <small key={item.id}>
                      {item.oldQuantity === 0
                        ? `Thêm ${item.name} · ${moneyLabel(item.newPlannedAmount)}`
                        : `${item.name}: ${moneyLabel(item.oldPlannedAmount)} → ${moneyLabel(item.newPlannedAmount)}`}
                    </small>
                  ))}
                </th>
                <td>{resultLabel(row.result) ?? '—'}</td>
                <td className="finance-book-reason">
                  {(!isProgress(row.operation) && row.reason?.trim()) || '—'}
                </td>
                <td className="finance-book-person">
                  {row.operation.startsWith('PLAN_AUTO_CLOSE:')
                    ? 'Hệ thống'
                    : nameOf(row.actorName)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <More query={query} label="Xem thêm thao tác" />
    </>
  );
}
