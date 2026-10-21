import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { z } from 'zod';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { genealogyRepository as repository } from './repository';
import { evidenceSchema, idValue, labels } from './model';
import { scopeKey } from './RecordsPanels';
import type { GenealogyScope } from './RecordsPanels';
import { downloadEvidenceFile, putEvidenceFile } from './evidence-transfer';
import { Loading, Notice, Options, Pagination, ResultError } from './ui';
type Evidence = z.infer<typeof evidenceSchema>;
function EvidenceEditor({
  scope,
  existing,
  onSaved,
  onCancel,
}: {
  scope: GenealogyScope;
  existing?: Evidence;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const initial = {
    member: existing ? String(existing.memberId) : '',
    title: existing?.title ?? '',
    description: existing?.description ?? '',
    sourceType: existing?.sourceType ?? '',
    sourceUrl: existing?.sourceUrl ?? '',
    visibility: existing?.visibility ?? 'RESTRICTED',
    relationships: existing?.relationshipIds.join(', ') ?? '',
  };
  const [draft, setDraft] = useState(initial);
  const change = (field: keyof typeof draft, value: string) =>
    setDraft((d) => ({ ...d, [field]: value }));
  const mutation = useMutation({
    mutationFn: () => {
      const relationshipIds = draft.relationships.trim()
        ? draft.relationships.split(',').map((v) => idValue(v.trim()))
        : [];
      if (relationshipIds.length > 30 || new Set(relationshipIds).size !== relationshipIds.length)
        throw new Error('Tối đa 30 quan hệ khác nhau.');
      if (draft.sourceUrl) {
        const url = new URL(draft.sourceUrl);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
          throw new Error('URL nguồn không hợp lệ.');
      }
      return repository.saveEvidence(
        scope.treeId,
        {
          memberId: idValue(draft.member),
          title: draft.title.trim(),
          description: draft.description,
          sourceType: draft.sourceType.trim(),
          sourceUrl: draft.sourceUrl.trim(),
          visibility: draft.visibility,
          relationshipIds,
          ...(existing ? { expectedVersion: existing.version } : {}),
        },
        existing?.id,
      );
    },
    onSuccess: () => {
      guard.markClean();
      onSaved();
    },
  });
  const guard = useUnsavedChanges({
    dirty: JSON.stringify(draft) !== JSON.stringify(initial),
    pending: mutation.isPending,
    description: 'Nguồn tư liệu gia phả chưa lưu.',
  });
  return (
    <form
      className="bg-card bg-editor"
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
    >
      <div className="bg-section-title">
        <h3>{existing ? `Sửa nguồn #${existing.id}` : 'Thêm nguồn tư liệu'}</h3>
        <button
          className="button button-secondary"
          type="button"
          disabled={mutation.isPending}
          onClick={() => guard.confirmDiscard(onCancel)}
        >
          Hủy
        </button>
      </div>
      <fieldset disabled={mutation.isPending}>
        <div className="bg-fields">
          <label>
            Mã hồ sơ
            <input
              required
              disabled={!!existing}
              inputMode="numeric"
              pattern="[1-9][0-9]*"
              value={draft.member}
              onChange={(e) => change('member', e.target.value)}
            />
          </label>
          <label>
            Tiêu đề nguồn
            <input
              required
              maxLength={255}
              value={draft.title}
              onChange={(e) => change('title', e.target.value)}
            />
          </label>
          <label>
            Loại nguồn
            <input
              required
              maxLength={100}
              placeholder="Ví dụ: Sổ gia phả, phỏng vấn người thân"
              value={draft.sourceType}
              onChange={(e) => change('sourceType', e.target.value)}
            />
          </label>
          <label>
            URL tham khảo
            <input
              type="url"
              maxLength={2000}
              value={draft.sourceUrl}
              onChange={(e) => change('sourceUrl', e.target.value)}
            />
          </label>
          <label>
            Phạm vi tư liệu
            <select value={draft.visibility} onChange={(e) => change('visibility', e.target.value)}>
              <Options values={labels.visibility} />
            </select>
          </label>
          <label>
            Mã các quan hệ được dẫn chứng
            <input
              placeholder="1, 2 (để trống nếu không gắn cạnh)"
              value={draft.relationships}
              onChange={(e) => change('relationships', e.target.value)}
            />
          </label>
        </div>
        <label>
          Mô tả nguồn
          <textarea
            rows={3}
            maxLength={10000}
            value={draft.description}
            onChange={(e) => change('description', e.target.value)}
          />
        </label>
        <ResultError error={mutation.error} />
        <button type="submit" className="button button-primary">
          Lưu nguồn — chủ sở hữu
        </button>
      </fieldset>
    </form>
  );
}
function EvidenceFile({
  scope,
  evidence,
  onChanged,
}: {
  scope: GenealogyScope;
  evidence: Evidence;
  onChanged: () => void;
}) {
  const [file, setFile] = useState<File>();
  const [message, setMessage] = useState('');
  const mutation = useMutation({
    mutationFn: async (action: 'upload' | 'download' | 'verify') => {
      if (action === 'download') {
        const ticket = await repository.evidenceDownload(scope.treeId, evidence.id);
        await downloadEvidenceFile(ticket);
        return 'Đã tải tệp từ kho lưu trữ được BE cấp quyền.';
      }
      if (action === 'verify') {
        const result = await repository.evidenceVerify(scope.treeId, evidence.id, evidence.version);
        return `Kết quả verify tệp: ${result.fileState}.`;
      }
      if (
        !file ||
        !['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type) ||
        file.size < 1 ||
        file.size > 26_214_400
      )
        throw new Error('Chọn JPEG, PNG, WebP hoặc PDF, từ 1 byte đến 25 MiB.');
      const ticket = await repository.evidenceUpload(
        scope.treeId,
        evidence.id,
        evidence.version,
        file,
      );
      if (ticket.evidenceVersion == null)
        throw new Error('Phiếu tải chưa có evidenceVersion để verify.');
      await putEvidenceFile(ticket, file);
      const result = await repository.evidenceVerify(
        scope.treeId,
        evidence.id,
        ticket.evidenceVersion,
      );
      return `Máy chủ đã kiểm tra tệp: ${result.fileState}.`;
    },
    onSuccess: (text) => {
      guard.markClean();
      setMessage(text);
      setFile(undefined);
      onChanged();
    },
    onError: () => {
      onChanged();
    },
  });
  const guard = useUnsavedChanges({
    dirty: !!file,
    pending: mutation.isPending,
    description: 'Tệp nguồn chưa được tải và xác nhận.',
  });
  return (
    <details>
      <summary>Tệp riêng tư · {evidence.fileState ?? 'NONE'}</summary>
      <Notice>
        Phiếu tải và verify dùng version do server trả. Nếu storage chưa cấu hình, lỗi 503 được giữ
        nguyên; metadata tư liệu không có nghĩa tệp đã được lưu.
      </Notice>
      <fieldset disabled={mutation.isPending}>
        <label>
          Chọn tệp nguồn
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => setFile(e.target.files?.[0])}
          />
        </label>
        <div className="bg-actions">
          <button
            className="button button-secondary"
            type="button"
            disabled={
              !file ||
              evidence.fileState === 'VERIFIED' ||
              evidence.fileState === 'LEGACY_UNVERIFIED'
            }
            onClick={() => mutation.mutate('upload')}
          >
            Tải & verify — chủ sở hữu
          </button>
          {evidence.fileState === 'UPLOAD_ISSUED' && (
            <button
              className="button button-secondary"
              type="button"
              onClick={() => mutation.mutate('verify')}
            >
              Kiểm tra tệp đã tải
            </button>
          )}
          <button
            className="button button-secondary"
            type="button"
            disabled={evidence.fileState !== 'VERIFIED'}
            onClick={() => mutation.mutate('download')}
          >
            Tải tệp được cấp quyền
          </button>
        </div>
      </fieldset>
      <ResultError error={mutation.error} />
      {message && (
        <p className="bg-success" role="status">
          {message}
        </p>
      )}
    </details>
  );
}
export function EvidencePanel(scope: GenealogyScope) {
  const [page, setPage] = useState(0);
  const [editor, setEditor] = useState<Evidence | 'new'>();
  const result = useQuery({
    queryKey: [...scopeKey(scope), 'evidence', page],
    queryFn: ({ signal }) => repository.evidence(scope.treeId, page, signal),
    retry: false,
  });
  return (
    <div className="bg-stack">
      <div className="bg-section-title">
        <div>
          <h3>Nguồn tư liệu & bằng chứng</h3>
          <p>Ghi nguồn hồ sơ, gắn cạnh quan hệ và quản lý tệp riêng tư.</p>
        </div>
        <button type="button" className="button button-primary" onClick={() => setEditor('new')}>
          Thêm nguồn
        </button>
      </div>
      {editor && (
        <EvidenceEditor
          key={editor === 'new' ? 'new' : `${editor.id}-${editor.version}`}
          scope={scope}
          existing={editor === 'new' ? undefined : editor}
          onCancel={() => setEditor(undefined)}
          onSaved={() => {
            setEditor(undefined);
            void result.refetch();
            scope.onChanged?.();
          }}
        />
      )}
      {result.isPending && <Loading />}
      <ResultError error={result.error} />
      {result.data && (
        <>
          {result.data.content.map((e) => (
            <article className="bg-card" key={e.id}>
              <div className="bg-section-title">
                <div>
                  <p className="bg-eyebrow">
                    NGUỒN #{e.id} · HỒ SƠ #{e.memberId} · V{e.version}
                  </p>
                  <h3>{e.title}</h3>
                </div>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setEditor(e)}
                >
                  Chỉnh nguồn
                </button>
              </div>
              <p>{e.description}</p>
              <p className="bg-meta">
                {e.sourceType} · {labels.visibility[e.visibility]}
              </p>
              {e.sourceUrl && <p className="bg-prose">Nguồn ngoài: {e.sourceUrl}</p>}
              <p className="bg-meta">
                Cạnh dẫn chứng:{' '}
                {e.relationshipIds.map((r) => `#${r}`).join(', ') || 'Chưa gắn cạnh'}
              </p>
              <EvidenceFile
                key={e.id}
                scope={scope}
                evidence={e}
                onChanged={() => {
                  void result.refetch();
                  scope.onChanged?.();
                }}
              />
            </article>
          ))}
          {!result.data.content.length && (
            <Notice>Chưa có nguồn tư liệu trong phạm vi được phép xem.</Notice>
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
