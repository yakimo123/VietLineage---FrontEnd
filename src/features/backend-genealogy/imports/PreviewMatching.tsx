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
      for (let start = 1; start < first.totalPages; start += 4) {
        const pages = await Promise.all(
          Array.from({ length: Math.min(4, first.totalPages - start) }, (_, offset) =>
            backendWorkspaceRepository.clanMembers(clanId, '', start + offset, treeId, signal),
          ),
        );
        for (const page of pages) rows.push(...page.content);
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
  NAME_MATCH: 'Tên có dấu hoặc tên khác trùng nhau',
  NAME_SIMILAR: 'Tên gần giống khi bỏ dấu; chưa đủ căn cứ gộp',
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
  const [reviewSearch, setReviewSearch] = useState('');
  const [targetSearch, setTargetSearch] = useState('');
  if (!review) return null;
  const source = item.manifest?.sourcePeople.find((p) => p.id === selected);
  const decision = review.decisions.find((d) => d.sourceId === selected);
  const suggestions = review.suggestions.filter((s) => s.sourceId === selected);
  const rankedSuggestions = [...suggestions].sort(
    (a, b) =>
      Number(b.conflicts.length === 0) - Number(a.conflicts.length === 0) ||
      Number(b.suggested) - Number(a.suggested) ||
      b.reasons.length - a.reasons.length,
  );
  const targets = item.manifest?.targetPeople.filter((p) => !p.unavailable) ?? [];
  const targetsById = new Map(targets.map((person) => [person.id, person]));
  const sourceById = new Map(item.manifest?.sourcePeople.map((person) => [person.id, person]));
  const usedTargetIds = new Set(
    review.decisions
      .filter((decision) => decision.sourceId !== selected)
      .map((decision) => decision.targetId),
  );
  const eligible = rankedSuggestions.filter(
    (s) =>
      s.reasons.includes('NAME_MATCH') &&
      s.conflicts.length === 0 &&
      !usedTargetIds.has(s.targetId),
  );
  const uncertain = rankedSuggestions.filter(
    (s) => s.reasons.includes('NAME_SIMILAR') || s.conflicts.length > 0,
  );
  const uncertainIds = new Set(uncertain.map((s) => s.targetId));
  const pending = review.decisions.filter((decision) => !decision.reviewed);
  const visiblePending = pending
    .filter((decision) => {
      const person = sourceById.get(decision.sourceId);
      return `${person?.fullName ?? ''} ${formatGenealogyDate(person?.birthDate)}`
        .toLocaleLowerCase('vi')
        .includes(reviewSearch.toLocaleLowerCase('vi'));
    })
    .slice(0, 40);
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
        {pending.length} hồ sơ cần kiểm tra. Bấm vào thẻ người trên cây để đối chiếu hoặc chọn trong
        danh sách này.
      </p>
      <button
        type="button"
        className="button button-secondary"
        disabled={busy}
        onClick={() => send(() => genealogyImports.draft(item, clanId))}
      >
        Đối chiếu lại tên và gợi ý ghép
      </button>
      <p>
        <small>
          Đối chiếu lại sẽ tính gợi ý theo dữ kiện hiện tại và cần hai bên xác nhận lại cây dự kiến.
        </small>
      </p>
      {pending.length > 40 && (
        <label className="field">
          Tìm hồ sơ cần kiểm tra
          <input
            className="input"
            value={reviewSearch}
            onChange={(event) => setReviewSearch(event.target.value)}
          />
        </label>
      )}
      <div className="inline-actions">
        {visiblePending.map((d) => (
          <button
            type="button"
            className="button button-secondary"
            key={d.sourceId}
            onClick={() => onSelect(d.sourceId)}
          >
            Kiểm tra {sourceById.get(d.sourceId)?.fullName || `#${d.sourceId}`}
            {' · '}
            {formatGenealogyDate(sourceById.get(d.sourceId)?.birthDate)}
          </button>
        ))}
        {pending.length > 40 && (
          <small>Hiển thị tối đa 40 hồ sơ. Tìm theo tên hoặc năm sinh để xem hồ sơ khác.</small>
        )}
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
          {eligible.length === 0 && (
            <p role="status">
              Chưa có hồ sơ đủ phù hợp để đề xuất gộp. Kiểm tra các tên gần giống bên dưới hoặc giữ
              thành người riêng.
            </p>
          )}
          {eligible.slice(0, 1).map((s) => {
            const target = targetsById.get(s.targetId);
            return (
              <div className="card" key={s.targetId}>
                <p>
                  <small>Hồ sơ phù hợp nhất để đối chiếu</small>
                </p>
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
                  aria-label={`Đúng, cùng một người với ${target?.fullName} · ${formatGenealogyDate(target?.birthDate)} · #${s.targetId}`}
                  disabled={usedTargetIds.has(s.targetId)}
                  onClick={() => update(s.targetId)}
                >
                  Gộp với {target?.fullName} · {formatGenealogyDate(target?.birthDate)}
                </button>
              </div>
            );
          })}
          {eligible.length > 1 && (
            <details>
              <summary>{eligible.length - 1} hồ sơ khác trùng tên</summary>
              {eligible.slice(1, 21).map((s) => {
                const target = targetsById.get(s.targetId);
                return (
                  <div className="card" key={s.targetId}>
                    <strong>
                      {target?.fullName} · {formatGenealogyDate(target?.birthDate)}
                    </strong>
                    {s.conflicts.length > 0 && (
                      <p>{s.conflicts.map((r) => explanation[r] ?? r).join(' · ')}</p>
                    )}
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={usedTargetIds.has(s.targetId)}
                      onClick={() => update(s.targetId)}
                    >
                      Chọn hồ sơ #{s.targetId}
                    </button>
                  </div>
                );
              })}
              {eligible.length > 21 && (
                <p>Chỉ hiện 20 hồ sơ. Tìm theo tên hoặc năm sinh bên dưới để chọn hồ sơ khác.</p>
              )}
            </details>
          )}
          {uncertain.length > 0 && (
            <details>
              <summary>{uncertain.length} hồ sơ gần giống hoặc khác dữ kiện</summary>
              <p>
                Những hồ sơ này chưa đủ căn cứ để đề xuất gộp. Kiểm tra lại tên, ngày sinh và người
                thân trước khi quyết định.
              </p>
              {uncertain.slice(0, 20).map((s) => {
                const target = targetsById.get(s.targetId);
                return (
                  <div className="card" key={s.targetId}>
                    <strong>
                      {target?.fullName} · #{s.targetId}
                    </strong>
                    <p>Bên nhận · {formatGenealogyDate(target?.birthDate)}</p>
                    <p>
                      {[...s.reasons, ...s.conflicts].map((r) => explanation[r] ?? r).join(' · ')}
                    </p>
                  </div>
                );
              })}
            </details>
          )}
          <label className="field">
            Chọn hồ sơ khác để ghép
            <input
              className="input"
              aria-label="Tìm người trên cây nhận"
              value={targetSearch}
              onChange={(event) => setTargetSearch(event.target.value)}
              placeholder="Nhập tên hoặc năm sinh"
            />
            <select
              className="select"
              value=""
              onChange={(e) => e.target.value && update(Number(e.target.value))}
            >
              <option value="">Chọn người trên cây nhận</option>
              {targets
                .filter(
                  (p) =>
                    !usedTargetIds.has(p.id) &&
                    !uncertainIds.has(p.id) &&
                    `${p.fullName} ${formatGenealogyDate(p.birthDate)}`
                      .toLocaleLowerCase('vi')
                      .includes(targetSearch.toLocaleLowerCase('vi')),
                )
                .slice(0, 30)
                .map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.fullName} · {formatGenealogyDate(p.birthDate)} · #{p.id}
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
