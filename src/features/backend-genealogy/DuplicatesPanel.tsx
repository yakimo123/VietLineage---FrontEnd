import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { formatGenealogyDate } from '@/features/backend-workspace/model';
import { genealogyRepository as repository } from './repository';
import { idValue } from './model';
import { scopeKey } from './RecordsPanels';
import type { GenealogyScope } from './RecordsPanels';
import { Loading, Notice, Pagination, ResultError } from './ui';
export function DuplicatesPanel(scope: GenealogyScope) {
  const [sourceText, setSourceText] = useState('');
  const [sourceId, setSourceId] = useState<number>();
  const [candidate, setCandidate] = useState<number>();
  const [page, setPage] = useState(0);
  const [error, setError] = useState<Error>();
  const [message, setMessage] = useState('');
  const candidates = useQuery({
    queryKey: [...scopeKey(scope), 'duplicates', sourceId],
    queryFn: ({ signal }) => repository.duplicates(scope.treeId, sourceId!, signal),
    enabled: !!sourceId,
    retry: false,
  });
  const preview = useQuery({
    queryKey: [...scopeKey(scope), 'duplicate-preview', sourceId, candidate],
    queryFn: ({ signal }) =>
      repository.duplicatePreview(scope.treeId, sourceId!, candidate!, signal),
    enabled: !!sourceId && !!candidate,
    retry: false,
  });
  const reviews = useQuery({
    queryKey: [...scopeKey(scope), 'duplicate-reviews', page],
    queryFn: ({ signal }) => repository.duplicateReviews(scope.treeId, page, signal),
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: (action: 'CONFIRM' | 'DISMISS' | 'REOPEN') => {
      if (!preview.data) throw new Error('Chưa có snapshot hiện hành.');
      return repository.decideDuplicate(scope.treeId, preview.data, action);
    },
    onSuccess: async (r) => {
      setMessage(`Máy chủ ghi nhận review #${r.id}: ${r.status}. Không tự hợp nhất hồ sơ.`);
      await Promise.all([preview.refetch(), reviews.refetch(), candidates.refetch()]);
      scope.onChanged?.();
    },
  });
  useUnsavedChanges({
    dirty: false,
    pending: mutation.isPending,
    description: 'Đang ghi quyết định hồ sơ trùng.',
  });
  return (
    <div className="bg-stack">
      <h3>Rà soát hồ sơ có thể trùng</h3>
      <Notice>
        Chỉ chủ dòng họ được rà soát. Điểm xếp hạng không phải xác suất cùng người; cùng tên không
        đủ để hợp nhất. Xác nhận gợi ý và hợp nhất là hai thao tác tách biệt, luôn cần đối chiếu dữ
        kiện.
      </Notice>
      <form
        className="bg-search"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            setSourceId(idValue(sourceText));
            setCandidate(undefined);
            setError(undefined);
          } catch (err) {
            setError(err as Error);
          }
        }}
      >
        <label>
          Mã hồ sơ cần rà soát
          <input
            required
            pattern="[1-9][0-9]*"
            inputMode="numeric"
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
          />
        </label>
        <button type="submit" className="button button-secondary">
          Tìm ứng viên cùng cây
        </button>
      </form>
      <ResultError error={error ?? candidates.error ?? preview.error ?? mutation.error} />
      {candidates.isFetching && <Loading />}
      {message && (
        <p className="bg-success" role="status">
          {message}
        </p>
      )}
      {candidates.data && (
        <>
          <p className="bg-meta">
            {candidates.data.totalCandidates} ứng viên · {candidates.data.detectionMethod}
            {candidates.data.hasMore ? ' · còn ứng viên chưa hiển thị' : ''}
          </p>
          <div className="bg-record-grid">
            {candidates.data.candidates.map((c) => (
              <button
                type="button"
                key={c.memberId}
                className="bg-record"
                onClick={() => setCandidate(c.memberId)}
              >
                <strong>
                  {c.fullName} · #{c.memberId}
                </strong>
                <span>Điểm xếp hạng: {c.rankingScore}</span>
                <small>{c.signals.join(' · ')}</small>
                {c.warnings.length > 0 && (
                  <small className="bg-warn">{c.warnings.join(' · ')}</small>
                )}
              </button>
            ))}
          </div>
          {!candidates.data.candidates.length && (
            <Notice>
              Không có ứng viên theo bộ dò hiện tại. Đây không phải bảo đảm cây không có bản ghi
              trùng.
            </Notice>
          )}
        </>
      )}
      {preview.data && (
        <article className="bg-card">
          <h3>
            Đối chiếu #{preview.data.memberAId} ↔ #{preview.data.memberBId}
          </h3>
          <p className="bg-meta">
            Tree v{preview.data.treeVersion}; hồ sơ v{preview.data.aVersion}/v
            {preview.data.bVersion} · {preview.data.review?.currentness ?? 'Chưa có review'}
          </p>
          <p>{preview.data.match?.signals.join(' · ')}</p>
          <p className="bg-warn">{preview.data.match?.warnings.join(' · ')}</p>
          <div className="bg-actions">
            {preview.data.allowedActions.map((action) => (
              <button
                type="button"
                key={action}
                className="button button-secondary"
                disabled={mutation.isPending}
                onClick={() => mutation.mutate(action)}
              >
                {
                  {
                    CONFIRM: 'Xác nhận cần xử lý trùng',
                    DISMISS: 'Bác gợi ý trong snapshot này',
                    REOPEN: 'Mở lại rà soát',
                  }[action]
                }
              </button>
            ))}
          </div>
        </article>
      )}
      {sourceId && candidate && (
        <MergePanel
          key={`${sourceId}-${candidate}`}
          scope={scope}
          sourceId={candidate}
          targetId={sourceId}
        />
      )}
      <h4>Lịch sử quyết định gợi ý</h4>
      {reviews.isPending && <Loading />}
      <ResultError error={reviews.error} />
      {reviews.data && (
        <>
          <div className="bg-record-grid">
            {reviews.data.content.map((r) => (
              <article className="bg-card" key={r.id}>
                <strong>
                  #{r.sourceMemberId} ↔ #{r.duplicateMemberId}
                </strong>
                <p>
                  {r.status} · {r.currentness}
                </p>
                <small>
                  Review #{r.id} · v{r.version}
                </small>
              </article>
            ))}
          </div>
          <Pagination
            page={page}
            last={reviews.data.last}
            busy={reviews.isFetching}
            onChange={setPage}
          />
        </>
      )}
    </div>
  );
}
function MergePanel({
  scope,
  sourceId,
  targetId,
}: {
  scope: GenealogyScope;
  sourceId: number;
  targetId: number;
}) {
  const [requested, setRequested] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [revoke, setRevoke] = useState(false);
  const [message, setMessage] = useState('');
  const preview = useQuery({
    queryKey: [...scopeKey(scope), 'merge-preview', sourceId, targetId],
    queryFn: ({ signal }) => repository.mergePreview(scope.treeId, sourceId, targetId, [], signal),
    enabled: requested,
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: () => {
      if (!preview.data || !acknowledged || (preview.data.consentRevocationRequired && !revoke))
        throw new Error('Cần xem trước và xác nhận các hệ quả hợp nhất.');
      return repository.merge(scope.treeId, preview.data, [], revoke);
    },
    onSuccess: (r) => {
      guard.markClean();
      setAcknowledged(false);
      setRevoke(false);
      setMessage(
        `Đã hợp nhất #${r.sourceMemberId} vào #${r.targetMemberId}; bản ghi phục hồi #${r.mergeRecordId}. Chế độ phục hồi từ server: ${r.recoveryMode}. Không tuyên bố hoàn tác tự động.`,
      );
      setRequested(false);
      scope.onChanged?.();
    },
  });
  const guard = useUnsavedChanges({
    dirty: acknowledged || revoke,
    pending: mutation.isPending,
    description: 'Đang đối chiếu quyết định hợp nhất hồ sơ.',
  });
  return (
    <section className="bg-card bg-danger-zone">
      <h4>Hợp nhất thủ công — chủ dòng họ</h4>
      <Notice>
        Đích giữ lại: #{targetId}. Nguồn được hợp nhất: #{sourceId}. Mặc định giữ trường của đích;
        không tự chọn ưu tiên từ tên giống nhau. Chỉ tiếp tục nếu bản dự kiến đúng và các xung đột
        đã xử lý.
      </Notice>
      <button
        type="button"
        className="button button-secondary"
        onClick={() => {
          setRequested(true);
          void preview.refetch();
        }}
      >
        Xem trước hợp nhất, chưa ghi dữ liệu
      </button>
      {preview.isFetching && <Loading />}
      <ResultError error={preview.error ?? mutation.error} />
      {preview.data && (
        <>
          <div className="bg-comparison">
            {[preview.data.source, preview.data.projectedTarget].map((m, i) => (
              <section key={i}>
                <h4>
                  {i === 0 ? 'Nguồn sẽ hợp nhất' : 'Đích dự kiến'}: {m.fullName}
                </h4>
                <p>
                  #{m.id} · v{m.version}
                </p>
                <p>Sinh: {formatGenealogyDate(m.birthDate, m.dateOfBirth)}</p>
                <p>Mất: {formatGenealogyDate(m.deathDate, m.dateOfDeath)}</p>
                <p>{m.hometown}</p>
                <p className="bg-prose">{m.biography}</p>
              </section>
            ))}
          </div>
          <p className="bg-warn">
            {[...preview.data.conflicts, ...preview.data.warnings].join(' · ') ||
              'Server chưa ghi cảnh báo.'}
          </p>
          <p className="bg-meta">
            Tham chiếu:{' '}
            {Object.entries(preview.data.referenceCounts)
              .map(([k, v]) => `${k}: ${v}`)
              .join(' · ')}
          </p>
          <label className="bg-check">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
            />
            Tôi đã đối chiếu đúng người, đúng nguồn/đích và hiểu không có hoàn tác tự động.
          </label>
          {preview.data.consentRevocationRequired && (
            <label className="bg-check">
              <input
                type="checkbox"
                checked={revoke}
                onChange={(e) => setRevoke(e.target.checked)}
              />
              Tôi xác nhận thu hồi đồng thuận/liên kết của nguồn theo yêu cầu server.
            </label>
          )}
          <button
            type="button"
            className="button button-secondary"
            disabled={
              mutation.isPending ||
              !acknowledged ||
              (preview.data.consentRevocationRequired && !revoke) ||
              preview.data.conflicts.length > 0
            }
            onClick={() => mutation.mutate()}
          >
            Xác nhận hợp nhất trên máy chủ
          </button>
        </>
      )}
      {message && (
        <p className="bg-success" role="status">
          {message}
        </p>
      )}
    </section>
  );
}
