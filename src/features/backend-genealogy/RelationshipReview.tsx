import { useId, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import type { BackendNode } from '@/features/backend-workspace/model';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { genealogyRepository as repository } from './repository';
import type { NativeRelationship } from './model';
import { relationshipReviewText, type HistoryChoice } from './relationship-review';
import './relationship-review.css';

export function RelationshipSaveNotice() {
  const { userId } = useApiClan();
  const { state } = useLocation();
  if (
    state?.relationshipNoticeUserId !== userId ||
    typeof state?.relationshipNotice !== 'string' ||
    !state.relationshipNotice
  )
    return null;
  return (
    <p className="relationship-review" role="status">
      {state.relationshipNotice}
    </p>
  );
}

export function HistoricalRecordFields({
  value,
  onChange,
  disabled = false,
}: {
  value: HistoryChoice;
  onChange: (value: HistoryChoice) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <fieldset className="relationship-history" disabled={disabled}>
      <legend>Ghi nhận lịch sử</legend>
      <label className="relationship-check">
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked, confirmed: false })}
        />
        Ghi nhận sự kiện đã xảy ra
      </label>
      {value.enabled && (
        <>
          <p>
            Chủ dòng họ xác nhận sự kiện từ nguồn tư liệu. Cảnh báo quan hệ vẫn được giữ; không cần
            khai ngày kết thúc nếu chưa biết.
          </p>
          <label htmlFor={id}>Lý do ghi nhận lịch sử</label>
          <textarea
            id={id}
            rows={3}
            maxLength={2000}
            value={value.reason}
            onChange={(e) => onChange({ ...value, reason: e.target.value, confirmed: false })}
          />
          <label className="relationship-check">
            <input
              type="checkbox"
              checked={value.confirmed}
              onChange={(e) => onChange({ ...value, confirmed: e.target.checked })}
            />
            Tôi xác nhận sự kiện đã xảy ra và đã đối chiếu nguồn
          </label>
          <small>
            Cần xác nhận lại khi đổi người, tình trạng, nguồn hoặc lý do. Sửa ghi chú đơn thuần giữ
            xác nhận hiện có.
          </small>
        </>
      )}
    </fieldset>
  );
}

export function RelationshipWarnings({ relationship }: { relationship: NativeRelationship }) {
  const affected = relationship.affectedPartnerships ?? [];
  if (
    !relationship.warnings.length &&
    !affected.length &&
    !relationship.historicalRecordReason &&
    !relationship.affectedPartnershipsTruncated
  )
    return null;
  return (
    <section className="relationship-review" aria-label="Lưu ý về quan hệ" role="status">
      <strong>Cần lưu ý khi đọc hồ sơ</strong>
      {relationship.historicalRecordReason && (
        <p>Đã ghi nhận lịch sử: {relationship.historicalRecordReason}</p>
      )}
      {!!relationship.warnings.length && (
        <ul>
          {relationship.warnings.map((code) => (
            <li key={code}>{relationshipReviewText(code)}</li>
          ))}
        </ul>
      )}
      {!!affected.length && (
        <details>
          <summary>{affected.length} hôn phối liên quan cần xem xét</summary>
          <ul>
            {affected.map((review) => (
              <li key={review.relationshipId}>{relationshipReviewText(review.status)}</li>
            ))}
          </ul>
          <p>
            Xem lại quan hệ gia đình của những người liên quan. Các hôn phối đã ghi nhận vẫn được
            giữ.
          </p>
        </details>
      )}
      {relationship.affectedPartnershipsTruncated && (
        <p>Danh sách cần xem xét chưa đầy đủ. Hãy rà tiếp quan hệ trong cây.</p>
      )}
    </section>
  );
}

export function useMarriageCheck(
  treeId: number,
  fromId: number | null,
  toId: number | null,
  enabled: boolean,
) {
  const { userId } = useApiClan();

  const valid =
    Number.isSafeInteger(fromId) &&
    Number.isSafeInteger(toId) &&
    (fromId ?? 0) > 0 &&
    (toId ?? 0) > 0 &&
    fromId !== toId;
  const query = useQuery({
    queryKey: ['api', userId, 'consanguinity', treeId, fromId, toId],
    queryFn: ({ signal }) => repository.consanguinity(treeId, fromId!, toId!, signal),
    enabled: valid && enabled,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  return { valid, query };
}
export function ConsanguinityPanel({
  treeId,
  fromId,
  toId,
  people = [],
  auto = false,
}: {
  treeId: number;
  fromId: number | null;
  toId: number | null;
  people?: BackendNode[];
  auto?: boolean;
}) {
  const [requested, setRequested] = useState(false);
  const { valid, query } = useMarriageCheck(treeId, fromId, toId, requested || auto);
  if (!valid) return null;
  const result = query.isError || query.isFetching ? undefined : query.data;
  const name = (id: number) =>
    people.find((person) => person.id === id)?.fullName ?? 'Hồ sơ liên quan';
  return (
    <section className="relationship-review" aria-label="Kiểm tra quan hệ hôn phối">
      <strong>Kiểm tra quan hệ gia đình</strong>
      {!auto && (
        <button
          type="button"
          className="button button-secondary"
          disabled={query.isFetching}
          onClick={() => {
            if (requested) void query.refetch();
            else setRequested(true);
          }}
        >
          {query.isFetching
            ? 'Đang kiểm tra…'
            : requested
              ? 'Kiểm tra lại quan hệ'
              : 'Kiểm tra quan hệ trước khi lưu'}
        </button>
      )}
      {query.isFetching && <p role="status">Đang đối chiếu dữ kiện đã ghi nhận…</p>}
      {query.isError && (
        <WorkspaceProblem
          error={query.error}
          scope="kiểm tra quan hệ"
          compact
          retry={() => void query.refetch()}
        />
      )}
      {result && (
        <div role="status">
          <p>
            {result.status === 'UNDETERMINED'
              ? 'Chưa tìm thấy bằng chứng cấm trong phần dữ liệu được phép xem. Đây không phải xác nhận đủ điều kiện kết hôn.'
              : relationshipReviewText(result.status)}
          </p>
          {result.status.startsWith('PROHIBITED_') && auto && (
            <p>
              {name(fromId!)} và {name(toId!)}
              {result.commonAncestorId != null
                ? ' có chung tổ tiên ' + name(result.commonAncestorId)
                : ''}
              . Không thể ghi nhận hôn phối mới.
            </p>
          )}
          {result.limitReached && <p>Chưa kiểm tra hết dữ liệu quan hệ; cần xem xét thêm.</p>}
          {result.commonAncestorId != null && (
            <details>
              <summary>Đường huyết thống được ghi nhận</summary>
              <p>{result.fromPath.map(name).join(' → ')}</p>
              <p>{result.toPath.map(name).join(' → ')}</p>
            </details>
          )}
        </div>
      )}
      <small>
        Máy chủ kiểm tra lại khi lưu. Dữ kiện ngoài quyền xem có thể làm kết quả lưu khác lần tra
        cứu này.
      </small>
    </section>
  );
}

export function StoredRelationshipReview({
  treeId,
  relationshipId,
}: {
  treeId: number;
  relationshipId: number;
}) {
  const { userId, isOwner } = useApiClan();
  const [opened, setOpened] = useState(false);
  const query = useQuery({
    queryKey: ['api', userId, 'relationship-review', treeId, relationshipId],
    queryFn: ({ signal }) => repository.relationship(treeId, relationshipId, signal),
    enabled: isOwner === true && opened,
    retry: false,
  });
  if (!isOwner) return null;
  if (!opened)
    return (
      <button type="button" className="button button-ghost" onClick={() => setOpened(true)}>
        Xem lưu ý quan hệ
      </button>
    );
  if (query.isPending) return <p role="status">Đang đọc lưu ý quan hệ…</p>;
  if (query.isError)
    return (
      <WorkspaceProblem
        error={query.error}
        scope="lưu ý quan hệ"
        compact
        retry={() => void query.refetch()}
      />
    );
  return query.data.warnings.length ||
    query.data.affectedPartnerships?.length ||
    query.data.historicalRecordReason ||
    query.data.affectedPartnershipsTruncated ? (
    <RelationshipWarnings relationship={query.data} />
  ) : (
    <p>Chưa có lưu ý từ dữ kiện hiện tại.</p>
  );
}
