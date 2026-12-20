import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useConfirmNavigation, useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { formatGenealogyDate, relationshipLabels } from '@/features/backend-workspace/model';
import { genealogyRepository as repository } from './repository';
import { labels, memberLifecycleBlockReason, nameTypeLabel } from './model';
import type { NativeProposal, NativeRelationship } from './model';
import { MemberEditor } from './MemberEditor';
import { RelationshipWarnings } from './RelationshipReview';
import { RelationshipEditor } from './RelationshipEditor';
import { Loading, Notice, Pagination, ResultError, SourceValue } from './ui';
export interface GenealogyScope {
  clanId: number;
  treeId: number;
  identity: string;
  onChanged?: () => void;
}
export const scopeKey = (scope: GenealogyScope) => [
  'backend-genealogy',
  scope.identity,
  scope.clanId,
  scope.treeId,
];

export function MembersPanel(scope: GenealogyScope) {
  const confirm = useConfirmNavigation();
  const [page, setPage] = useState(0);
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [archive, setArchive] = useState(false);
  const [selected, setSelected] = useState<number>();
  const [edit, setEdit] = useState(false);
  const [create, setCreate] = useState(false);
  const records = useQuery({
    queryKey: [...scopeKey(scope), 'members', page, search, archive],
    queryFn: ({ signal }) => repository.search(scope.treeId, search, page, archive, signal),
    retry: false,
  });
  const detail = useQuery({
    queryKey: [...scopeKey(scope), 'member', selected],
    queryFn: ({ signal }) => repository.member(scope.treeId, selected!, signal),
    enabled: !!selected && !edit,
    retry: false,
  });
  const lifecycle = useMutation({
    mutationFn: () =>
      repository.lifecycle(
        scope.treeId,
        detail.data!.id,
        detail.data!.version,
        detail.data!.archived ? 'restore' : 'archive',
      ),
    onSuccess: async () => {
      await Promise.all([records.refetch(), detail.refetch()]);
      scope.onChanged?.();
    },
  });
  const saved = async () => {
    setEdit(false);
    setCreate(false);
    await Promise.all([records.refetch(), ...(selected ? [detail.refetch()] : [])]);
    scope.onChanged?.();
  };
  return (
    <div className="bg-stack">
      <div className="bg-section-title">
        <div>
          <h3>Hồ sơ trong cây</h3>
          <p>Tìm tên, xem nguồn ngày và chỉnh sửa không làm mất thông tin.</p>
        </div>
        <button
          type="button"
          className="button button-primary"
          onClick={() =>
            confirm(() => {
              setCreate(true);
              setEdit(false);
            })
          }
        >
          Thêm hồ sơ — chủ dòng họ
        </button>
      </div>
      <form
        className="bg-search"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(text.trim());
          setPage(0);
        }}
      >
        <label>
          Tìm người trong cây
          <input
            placeholder="Họ tên hoặc tên khác"
            maxLength={255}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <label className="bg-check">
          <input
            type="checkbox"
            checked={archive}
            onChange={(e) => {
              setArchive(e.target.checked);
              setPage(0);
            }}
          />
          Gồm hồ sơ đã lưu trữ
        </label>
        <button type="submit" className="button button-secondary">
          Tìm kiếm
        </button>
      </form>
      {create && (
        <MemberEditor
          treeId={scope.treeId}
          onSaved={() => {
            void saved();
          }}
          onCancel={() => setCreate(false)}
        />
      )}
      {records.isPending && <Loading />}
      <ResultError error={records.error} />
      {records.data && (
        <>
          <p className="bg-meta">
            {records.data.completeness === 'LIMIT_REACHED'
              ? 'Đã đạt giới hạn truy vấn — không phải toàn bộ cây.'
              : `${records.data.totalElements ?? records.data.scopedTotalElements} hồ sơ trong phạm vi được phép.`}
          </p>
          <div className="bg-record-grid">
            {records.data.content.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`bg-record ${selected === m.id ? 'is-selected' : ''}`}
                onClick={() =>
                  confirm(() => {
                    setSelected(m.id);
                    setEdit(false);
                    setCreate(false);
                  })
                }
              >
                <span className="bg-avatar" aria-hidden="true">
                  {m.fullName.trim().slice(0, 1)}
                </span>
                <strong>{m.fullName}</strong>
                <span>
                  #{m.id} · {m.birthYear ?? 'Chưa rõ năm sinh'}
                </span>
                <small>
                  {labels.life[m.lifeStatus as keyof typeof labels.life] ?? m.lifeStatus}
                  {m.archived ? ' · Đã lưu trữ' : ''}
                </small>
              </button>
            ))}
          </div>
          {!records.data.content.length && (
            <Notice>Không có hồ sơ khớp trong phạm vi được máy chủ cho xem.</Notice>
          )}
          <Pagination
            page={page}
            last={records.data.last}
            busy={records.isFetching}
            onChange={setPage}
          />
        </>
      )}
      {selected && detail.isPending && <Loading />}
      <ResultError error={detail.error} />
      {detail.data && (
        <article className="bg-card" key={detail.data.id}>
          <div className="bg-section-title">
            <div>
              <p className="bg-eyebrow">
                HỒ SƠ #{detail.data.id} · PHIÊN BẢN {detail.data.version}
              </p>
              <h3>{detail.data.fullName}</h3>
            </div>
            <button
              type="button"
              className="button button-secondary"
              onClick={() =>
                confirm(() => {
                  setEdit(!edit);
                  setCreate(false);
                })
              }
            >
              {edit ? 'Đóng chỉnh sửa' : 'Chỉnh sửa / đề xuất'}
            </button>
          </div>
          {edit ? (
            <MemberEditor
              key={`${detail.data.id}-${detail.data.version}`}
              treeId={scope.treeId}
              member={detail.data}
              onSaved={() => {
                void saved();
              }}
              onCancel={() => setEdit(false)}
            />
          ) : (
            <>
              <dl className="bg-detail">
                <div>
                  <dt>Ngày sinh</dt>
                  <dd>{formatGenealogyDate(detail.data.birthDate, detail.data.dateOfBirth)}</dd>
                </div>
                <div>
                  <dt>Ngày mất</dt>
                  <dd>{formatGenealogyDate(detail.data.deathDate, detail.data.dateOfDeath)}</dd>
                </div>
                <div>
                  <dt>Ngày giỗ</dt>
                  <dd>{formatGenealogyDate(detail.data.deathAnniversary)}</dd>
                </div>
                <div>
                  <dt>Quê quán</dt>
                  <dd>{detail.data.hometown || 'Chưa ghi nhận'}</dd>
                </div>
                <div>
                  <dt>Đời theo nguồn</dt>
                  <dd>{detail.data.generationLevel ?? 'Chưa ghi nhận'}</dd>
                </div>
                <div>
                  <dt>Phạm vi</dt>
                  <dd>{labels.visibility[detail.data.visibility]}</dd>
                </div>
              </dl>
              {detail.data.names.length > 0 && (
                <div className="bg-chip-list">
                  {detail.data.names.map((n) => (
                    <span key={n.id}>
                      {n.value} · {nameTypeLabel(n.nameType)}
                      <small>{n.sourceNote}</small>
                    </span>
                  ))}
                </div>
              )}
              <p className="bg-prose">{detail.data.biography || 'Chưa có tiểu sử.'}</p>
              {(detail.data.erasurePending ||
                detail.data.directIdentifiersRemoved ||
                detail.data.mergedIntoId) && (
                <Notice>
                  Hồ sơ có trạng thái riêng tư / hợp nhất. Máy chủ quyết định các thao tác được
                  phép; không khôi phục dữ liệu đã loại định danh từ bản cache.
                </Notice>
              )}
              <details>
                <summary>Lưu trữ hồ sơ — chỉ chủ dòng họ</summary>
                <Notice>
                  {memberLifecycleBlockReason(detail.data) ??
                    'Lưu trữ là thao tác có thể khôi phục, không xóa vĩnh viễn. Các quan hệ có thể bị ẩn khỏi graph; xác nhận sau khi đã đối chiếu đúng mã người.'}
                </Notice>
                {!memberLifecycleBlockReason(detail.data) && (
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={lifecycle.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          `${detail.data!.archived ? 'Khôi phục' : 'Lưu trữ'} hồ sơ ${detail.data!.fullName} (#${detail.data!.id})?`,
                        )
                      )
                        lifecycle.mutate();
                    }}
                  >
                    {detail.data.archived ? 'Khôi phục hồ sơ' : 'Lưu trữ hồ sơ'}
                  </button>
                )}
                <ResultError error={lifecycle.error} />
              </details>
            </>
          )}
        </article>
      )}
    </div>
  );
}
export function RelationshipsPanel(scope: GenealogyScope) {
  const confirm = useConfirmNavigation();
  const [page, setPage] = useState(0);
  const [editor, setEditor] = useState<NativeRelationship | 'new'>();
  const [lastReview, setLastReview] = useState<NativeRelationship>();
  const result = useQuery({
    queryKey: [...scopeKey(scope), 'relationships', page],
    queryFn: ({ signal }) => repository.relationships(scope.treeId, page, signal),
    retry: false,
  });
  const saved = async () => {
    setEditor(undefined);
    await result.refetch();
    scope.onChanged?.();
  };
  return (
    <div className="bg-stack">
      <div className="bg-section-title">
        <div>
          <h3>Quan hệ & hôn phối</h3>
          <p>Từng cạnh giữ nguồn, giai đoạn, trạng thái và đúng người cha/mẹ.</p>
        </div>
        <button
          className="button button-primary"
          onClick={() => confirm(() => setEditor('new'))}
          type="button"
        >
          Thêm quan hệ
        </button>
      </div>
      {lastReview && <RelationshipWarnings relationship={lastReview} />}
      {editor && (
        <RelationshipEditor
          key={editor === 'new' ? 'new' : `${editor.id}-${editor.version}`}
          treeId={scope.treeId}
          existing={editor === 'new' ? undefined : editor}
          onSaved={(review) => {
            setLastReview(review);
            void saved();
          }}
          onCancel={() => setEditor(undefined)}
        />
      )}
      {result.isPending && <Loading />}
      <ResultError error={result.error} />
      {result.data && (
        <>
          <div className="bg-table-scroll">
            <table>
              <caption>Quan hệ gia đình đã ghi nhận</caption>
              <thead>
                <tr>
                  <th>Người đầu → người sau</th>
                  <th>Quan hệ / nguồn</th>
                  <th>Giai đoạn</th>
                  <th>Tình trạng</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {result.data.content.map((r) => (
                  <tr key={r.id}>
                    <td>
                      #{r.fromMemberId} → #{r.toMemberId}
                      <small>Quan hệ #{r.id}</small>
                    </td>
                    <td>
                      <strong>{relationshipLabels[r.relationshipType]}</strong>
                      <small>
                        {[r.parentRole, r.parentageKind, r.partnershipState]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                      <small>{r.sourceNote}</small>
                      <RelationshipWarnings relationship={r} />
                    </td>
                    <td>
                      {formatGenealogyDate(r.validFrom)}
                      <small>đến {formatGenealogyDate(r.validUntil)}</small>
                    </td>
                    <td>
                      {labels.status[r.status]}
                      <small>v{r.version}</small>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => confirm(() => setEditor(r))}
                      >
                        Chỉnh / đề xuất
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!result.data.content.length && (
            <Notice>Cây chưa có quan hệ trong phạm vi được xem.</Notice>
          )}
          <Pagination
            page={page}
            last={result.data.last}
            busy={result.isFetching}
            onChange={setPage}
          />
        </>
      )}
    </div>
  );
}
function ProposalDetail({
  scope,
  record,
  onChanged,
}: {
  scope: GenealogyScope;
  record: NativeProposal;
  onChanged: () => void;
}) {
  const [comment, setComment] = useState('');
  const result = useQuery({
    queryKey: [...scopeKey(scope), 'proposal', record.id],
    queryFn: ({ signal }) => repository.proposal(scope.treeId, record.id, signal),
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: (decision: 'APPROVED' | 'REJECTED') => {
      if (!comment.trim()) throw new Error('Cần ghi lý do duyệt hoặc từ chối.');
      return repository.review(
        scope.treeId,
        record.id,
        result.data!.version,
        decision,
        comment.trim(),
      );
    },
    onSuccess: async () => {
      guard.markClean();
      setComment('');
      await result.refetch();
      onChanged();
      scope.onChanged?.();
    },
  });
  const guard = useUnsavedChanges({
    dirty: !!comment,
    pending: mutation.isPending,
    description: 'Quyết định duyệt gia phả chưa gửi.',
  });
  return (
    <article className="bg-card">
      <h3>{record.title}</h3>
      {result.isPending && <Loading />}
      <ResultError error={result.error} />
      {result.data && (
        <>
          <p>{result.data.description}</p>
          <p className="bg-meta">
            {result.data.action} · Đối tượng #{result.data.targetId ?? 'Mới'} · {result.data.status}{' '}
            · v{result.data.version}
          </p>
          <details open>
            <summary>Nội dung đề xuất để đối chiếu</summary>
            <SourceValue text={result.data.payloadJson} />
          </details>
          {result.data.status === 'PENDING' && (
            <fieldset disabled={mutation.isPending}>
              <legend>Quyết định — chỉ chủ dòng họ</legend>
              <label>
                Lý do quyết định
                <textarea
                  required
                  maxLength={2000}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                />
              </label>
              <div className="bg-actions">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => mutation.mutate('APPROVED')}
                >
                  Duyệt & áp dụng lên cây
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => mutation.mutate('REJECTED')}
                >
                  Từ chối đề xuất
                </button>
              </div>
              <ResultError error={mutation.error} />
            </fieldset>
          )}
        </>
      )}
    </article>
  );
}
export function ProposalsPanel(scope: GenealogyScope) {
  const confirm = useConfirmNavigation();
  const [page, setPage] = useState(0);
  const [record, setRecord] = useState<NativeProposal>();
  const result = useQuery({
    queryKey: [...scopeKey(scope), 'proposals', page],
    queryFn: ({ signal }) => repository.proposals(scope.treeId, page, signal),
    retry: false,
  });
  return (
    <div className="bg-stack">
      <h3>Đề xuất & xét duyệt</h3>
      <Notice>
        Người gửi đề xuất không tự áp dụng lên cây; chỉ khi quản trị viên duyệt thì dữ liệu và lịch
        sử mới thay đổi.
      </Notice>
      {result.isPending && <Loading />}
      <ResultError error={result.error} />
      {result.data && (
        <>
          <div className="bg-record-grid">
            {result.data.content.map((p) => (
              <button
                type="button"
                className="bg-record"
                key={p.id}
                onClick={() => confirm(() => setRecord(p))}
              >
                <strong>{p.title}</strong>
                <span>
                  #{p.id} · {p.status}
                </span>
                <small>
                  {p.action} · người gửi #{p.proposerId}
                </small>
              </button>
            ))}
          </div>
          {!result.data.content.length && (
            <Notice>
              Chưa có đề xuất trong phạm vi được xem. Mở hồ sơ hoặc quan hệ để gửi đề xuất có nguồn.
            </Notice>
          )}
          <Pagination
            page={page}
            last={result.data.last}
            busy={result.isFetching}
            onChange={setPage}
          />
        </>
      )}
      {record && (
        <ProposalDetail
          key={record.id}
          scope={scope}
          record={record}
          onChanged={() => {
            void result.refetch();
          }}
        />
      )}
    </div>
  );
}
export function HistoryPanel(scope: GenealogyScope) {
  const [page, setPage] = useState(0);
  const result = useQuery({
    queryKey: [...scopeKey(scope), 'history', page],
    queryFn: ({ signal }) => repository.history(scope.treeId, page, signal),
    retry: false,
  });
  return (
    <div className="bg-stack">
      <h3>Lịch sử thay đổi</h3>
      <Notice>
        Lịch sử thay đổi được hệ thống ghi nhận tự động và không thể chỉnh sửa thủ công.
      </Notice>
      {result.isPending && <Loading />}
      <ResultError error={result.error} />
      {result.data && (
        <>
          {result.data.content.map((h) => (
            <article className="bg-history" key={h.id}>
              <span className="bg-history-dot" />
              <div>
                <strong>
                  {h.actionType} · {h.entityType} #{h.entityId}
                </strong>
                <p className="bg-meta">
                  {h.createdAt.replace('T', ' ')} · người thực hiện #{h.actorId ?? 'Không ghi nhận'}
                </p>
                <details>
                  <summary>Đối chiếu trước / sau</summary>
                  <div className="bg-comparison">
                    <section>
                      <h4>Trước thay đổi</h4>
                      <SourceValue text={h.oldValue} />
                    </section>
                    <section>
                      <h4>Sau thay đổi</h4>
                      <SourceValue text={h.newValue} />
                    </section>
                  </div>
                </details>
              </div>
            </article>
          ))}
          {!result.data.content.length && <Notice>Chưa có lịch sử trong phạm vi được xem.</Notice>}
          <Pagination
            page={page}
            last={result.data.last}
            busy={result.isFetching}
            onChange={setPage}
          />
        </>
      )}
    </div>
  );
}
