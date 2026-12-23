import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { backendWorkspaceRepository } from '@/features/backend-workspace/repository';
import { formatGenealogyDate, type BackendTree } from '@/features/backend-workspace/model';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { genealogyImports, type ImportRequest, type MatchDecision } from './repository';

type Send = (action: () => Promise<ImportRequest>) => void;
export function PreviewDestination({
  item,
  clanId,
  trees,
  busy,
  send,
}: {
  item: ImportRequest;
  clanId: number;
  trees: BackendTree[];
  busy: boolean;
  send: Send;
}) {
  const [treeId, setTreeId] = useState(item.targetTreeId ?? (trees.length === 1 ? trees[0].id : 0));
  const people = useQuery({
    queryKey: ['import-preview-destination', clanId, treeId],
    enabled: treeId > 0,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const first = await backendWorkspaceRepository.clanMembers(clanId, '', 0, treeId, signal);
      const rows = [...first.content];
      for (let page = 1; page < first.totalPages; page++) {
        rows.push(
          ...(await backendWorkspaceRepository.clanMembers(clanId, '', page, treeId, signal))
            .content,
        );
      }
      return rows.filter((p) => p.treeId === treeId && !p.member.archived).map((p) => p.member.id);
    },
  });
  return (
    <form
      className="genealogy-import-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!people.data || !treeId) return;
        send(async () => {
          const shared = await genealogyImports.discloseTarget(item, clanId, {
            targetTreeId: treeId,
            memberIds: people.data,
            fields: item.manifest?.sourceDisclosure.fields ?? ['fullName', 'birthDate'],
            evidenceIds: [],
          });
          return genealogyImports.draft(shared, clanId);
        });
      }}
    >
      <fieldset disabled={busy}>
        <legend>Chọn cây nhận để xem kết quả dự kiến</legend>
        <label className="field">
          Cây nhận
          <select
            className="select"
            aria-label="Cây nhận"
            required
            value={treeId || ''}
            onChange={(e) => setTreeId(Number(e.target.value))}
          >
            <option value="">Chọn cây gia phả</option>
            {trees.map((tree) => (
              <option key={tree.id} value={tree.id}>
                {tree.name}
              </option>
            ))}
          </select>
        </label>
        {people.isPending && treeId > 0 && <p role="status">Đang đọc hồ sơ cây nhận…</p>}
        {people.isError && (
          <WorkspaceProblem error={people.error} retry={() => void people.refetch()} />
        )}
        <p>
          Hệ thống đối chiếu tên, năm sinh và quan hệ đã chia sẻ để đề xuất cây sau khi nhập. Bạn
          kiểm tra các hồ sơ dự kiến gộp ngay trên cây.
        </p>
        <label>
          <input type="checkbox" required /> Tôi đồng ý chia sẻ {people.data?.length ?? 0} hồ sơ
          trong cây nhận và các trường tương ứng với bên gửi để hai chủ họ cùng kiểm tra.
        </label>
        <button className="button button-primary" disabled={busy || !people.isSuccess}>
          Mở cây dự kiến
        </button>
      </fieldset>
    </form>
  );
}

const explanation: Record<string, string> = {
  NAME_MATCH: 'Tên hoặc tên khác trùng nhau',
  BIRTH_MATCH: 'Ngày/năm sinh phù hợp',
  DEATH_MATCH: 'Ngày/năm mất phù hợp',
  FAMILY_MATCH: 'Có người thân tương ứng ở hai cây',
  BIRTH_CONFLICT: 'Ngày/năm sinh khác nhau',
  DEATH_CONFLICT: 'Ngày/năm mất khác nhau',
  GENDER_CONFLICT: 'Giới tính khác nhau',
};

export function PreviewMatching({
  item,
  clanId,
  selected,
  onSelect,
  busy,
  send,
}: {
  item: ImportRequest;
  clanId: number;
  selected: number | null;
  onSelect: (id: number | null) => void;
  busy: boolean;
  send: Send;
}) {
  const review = item.plan?.review;
  const [undo, setUndo] = useState<MatchDecision[] | null>(null);
  if (!review) return null;
  const source = item.manifest?.sourcePeople.find((p) => p.id === selected);
  const decision = review.decisions.find((d) => d.sourceId === selected);
  const suggestions = review.suggestions.filter((s) => s.sourceId === selected);
  const targets = item.manifest?.targetPeople.filter((p) => !p.unavailable) ?? [];
  const placement = {
    rootSourceMemberId: item.plan?.branch.rootSourceMemberId,
    branchName: item.plan && 'name' in item.plan.branch ? item.plan.branch.name : undefined,
    visibility: item.plan?.visibility,
  };
  const update = (targetId: number | null) => {
    if (!selected) return;
    const decisions = review.decisions.map((d) =>
      d.sourceId === selected ? { sourceId: selected, targetId, reviewed: true } : d,
    );
    send(async () => {
      const result = await genealogyImports.draft(item, clanId, { ...placement, decisions });
      setUndo(review.decisions);
      return result;
    });
  };
  return (
    <section className="import-match-review" aria-label="Đối chiếu hồ sơ trên cây">
      <p role="status">
        {review.decisions.filter((d) => !d.reviewed).length} hồ sơ cần kiểm tra. Bấm vào thẻ người
        trên cây để đối chiếu hoặc chọn trong danh sách này.
      </p>
      <div className="inline-actions">
        {review.decisions
          .filter((d) => !d.reviewed)
          .map((d) => (
            <button
              type="button"
              className="button button-secondary"
              key={d.sourceId}
              onClick={() => onSelect(d.sourceId)}
            >
              Kiểm tra{' '}
              {item.manifest?.sourcePeople.find((p) => p.id === d.sourceId)?.fullName ||
                `#${d.sourceId}`}
            </button>
          ))}
        {undo && (
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() =>
              send(async () => {
                const result = await genealogyImports.draft(item, clanId, {
                  ...placement,
                  decisions: undo,
                });
                setUndo(null);
                return result;
              })
            }
          >
            Hoàn tác lựa chọn vừa lưu
          </button>
        )}
      </div>
      <details>
        <summary>Tên chi, người gốc và quyền xem</summary>
        <form
          key={JSON.stringify(placement)}
          className="genealogy-import-form"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            send(() =>
              genealogyImports.draft(item, clanId, {
                decisions: review.decisions,
                rootSourceMemberId: Number(form.get('root')),
                branchName: String(form.get('branchName')).trim(),
                visibility: form.get('visibility') === 'RESTRICTED' ? 'RESTRICTED' : 'MEMBERS_ONLY',
              }),
            );
          }}
        >
          <fieldset disabled={busy}>
            <label className="field">
              Tên chi
              <input
                className="input"
                name="branchName"
                required
                maxLength={120}
                defaultValue={placement.branchName ?? 'Chi nhập'}
              />
            </label>
            <label className="field">
              Người gốc
              <select
                className="select"
                name="root"
                defaultValue={placement.rootSourceMemberId}
                required
              >
                {item.manifest?.sourcePeople
                  .filter((p) => !p.unavailable)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              Quyền xem
              <select className="select" name="visibility" defaultValue={placement.visibility}>
                <option value="MEMBERS_ONLY">Thành viên dòng họ</option>
                <option value="RESTRICTED">Hạn chế</option>
              </select>
            </label>
            <button className="button button-secondary">Cập nhật cây dự kiến</button>
          </fieldset>
        </form>
      </details>
      {source && decision && (
        <fieldset disabled={busy} className="import-match-panel">
          <legend>Đối chiếu {source.fullName}</legend>
          <p>
            Bên gửi · {source.fullName} ·{' '}
            {source.birthDate ? formatGenealogyDate(source.birthDate) : 'Chưa rõ ngày sinh'}
          </p>
          {suggestions.map((s) => {
            const target = targets.find((p) => p.id === s.targetId);
            return (
              <div className="card" key={s.targetId}>
                <strong>{target?.fullName}</strong>
                <p>
                  Bên nhận ·{' '}
                  {target?.birthDate ? formatGenealogyDate(target.birthDate) : 'Chưa rõ ngày sinh'}
                </p>
                <p>{s.reasons.map((r) => explanation[r] ?? r).join(' · ')}</p>
                {s.conflicts.length > 0 && (
                  <p role="alert">
                    {s.conflicts.map((r) => explanation[r] ?? r).join(' · ')}. Kiểm tra hai hồ sơ
                    trước khi xác nhận.
                  </p>
                )}
                <button
                  type="button"
                  className="button button-primary"
                  disabled={review.decisions.some(
                    (d) => d.sourceId !== selected && d.targetId === s.targetId,
                  )}
                  onClick={() => update(s.targetId)}
                >
                  Đúng, cùng một người với {target?.fullName}
                </button>
              </div>
            );
          })}
          <label className="field">
            Chọn hồ sơ khác để ghép
            <select
              className="select"
              value=""
              onChange={(e) => e.target.value && update(Number(e.target.value))}
            >
              <option value="">Chọn người trên cây nhận</option>
              {targets
                .filter(
                  (p) =>
                    !review.decisions.some((d) => d.sourceId !== selected && d.targetId === p.id),
                )
                .map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.fullName} · {p.birthDate ? formatGenealogyDate(p.birthDate) : `#${p.id}`}
                  </option>
                ))}
            </select>
          </label>
          <p>
            Khi gộp, giữ dữ kiện hồ sơ bên nhận và thêm các quan hệ hợp lệ từ bên gửi. Hai chủ họ sẽ
            xác nhận cùng bản xem trước.
          </p>
          <button type="button" className="button button-secondary" onClick={() => update(null)}>
            Giữ thành người riêng
          </button>
          <button type="button" className="button button-ghost" onClick={() => onSelect(null)}>
            Đóng đối chiếu
          </button>
        </fieldset>
      )}
    </section>
  );
}
