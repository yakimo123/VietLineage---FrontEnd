import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { genealogyRepository as repository } from './repository';
import { idValue, labels } from './model';
import type { GenealogyScope } from './RecordsPanels';
import { scopeKey } from './RecordsPanels';
import { Loading, Notice, Options, Pagination, ResultError } from './ui';

export function AccountLinksPanel(scope: GenealogyScope) {
  const [page, setPage] = useState(0);
  const [memberId, setMemberId] = useState('');
  const [userId, setUserId] = useState('');
  const [message, setMessage] = useState('');
  const result = useQuery({
    queryKey: [...scopeKey(scope), 'links', page],
    queryFn: ({ signal }) => repository.links(scope.treeId, page, signal),
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: async (
      action: { command: 'new' } | { command: 'confirm' | 'revoke'; id: number; version: number },
    ) =>
      action.command === 'new'
        ? repository.link(scope.treeId, idValue(memberId), idValue(userId))
        : repository.linkCommand(scope.treeId, action.id, action.version, action.command),
    onSuccess: async (data) => {
      guard.markClean();
      setMessage(`Máy chủ ghi nhận liên kết #${data.id}: ${data.status}.`);
      setMemberId('');
      setUserId('');
      await result.refetch();
      scope.onChanged?.();
    },
  });
  const guard = useUnsavedChanges({
    dirty: !!memberId || !!userId,
    pending: mutation.isPending,
    description: 'Đang nhập liên kết tài khoản với hồ sơ.',
  });
  return (
    <div className="bg-stack">
      <h3>Liên kết tài khoản ↔ hồ sơ</h3>
      <Notice>
        Chủ sở hữu đề nghị liên kết. Chỉ tài khoản đích xác nhận cho chính mình; nhận lời mời dòng
        họ không đồng nghĩa đã liên kết hồ sơ, và không tự cấp quyền thêm cây.
      </Notice>
      <form
        className="bg-card"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate({ command: 'new' });
        }}
      >
        <fieldset disabled={mutation.isPending}>
          <legend>Đề nghị liên kết — chủ sở hữu</legend>
          <div className="bg-fields">
            <label>
              Mã hồ sơ gia phả
              <input
                required
                inputMode="numeric"
                pattern="[1-9][0-9]*"
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
              />
            </label>
            <label>
              Mã tài khoản đích đang active
              <input
                required
                inputMode="numeric"
                pattern="[1-9][0-9]*"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
              />
            </label>
          </div>
          <button className="button button-primary" type="submit">
            Gửi đề nghị liên kết
          </button>
        </fieldset>
      </form>
      {message && (
        <p className="bg-success" role="status">
          {message}
        </p>
      )}
      <ResultError error={mutation.error} />
      {result.isPending && <Loading />}
      <ResultError error={result.error} />
      {result.data && (
        <>
          <div className="bg-table-scroll">
            <table>
              <caption>Liên kết được phép xem</caption>
              <thead>
                <tr>
                  <th>Hồ sơ / tài khoản</th>
                  <th>Trạng thái</th>
                  <th>Thao tác có kiểm quyền</th>
                </tr>
              </thead>
              <tbody>
                {result.data.content.map((r) => (
                  <tr key={r.id}>
                    <td>
                      Hồ sơ #{r.memberId}
                      <small>
                        Tài khoản #{r.targetUserId} · liên kết #{r.id}
                      </small>
                    </td>
                    <td>
                      {r.status}
                      <small>v{r.version}</small>
                    </td>
                    <td>
                      <div className="bg-actions">
                        {r.status === 'PENDING' && (
                          <button
                            type="button"
                            className="button button-primary"
                            disabled={mutation.isPending}
                            onClick={() =>
                              mutation.mutate({ command: 'confirm', id: r.id, version: r.version })
                            }
                          >
                            Tài khoản đích xác nhận
                          </button>
                        )}
                        {r.status !== 'REVOKED' && (
                          <button
                            type="button"
                            className="button button-secondary"
                            disabled={mutation.isPending}
                            onClick={() => {
                              if (window.confirm(`Thu hồi liên kết #${r.id}?`))
                                mutation.mutate({
                                  command: 'revoke',
                                  id: r.id,
                                  version: r.version,
                                });
                            }}
                          >
                            Thu hồi liên kết
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!result.data.content.length && (
            <Notice>Chưa có liên kết tài khoản trong phạm vi được xem.</Notice>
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
export function PrivacyPanel(scope: GenealogyScope) {
  const [page, setPage] = useState(0);
  const [memberId, setMemberId] = useState('');
  const [reason, setReason] = useState('');
  const [selected, setSelected] = useState<number>();
  const [confirmation, setConfirmation] = useState('');
  const [external, setExternal] = useState(false);
  const [message, setMessage] = useState('');
  const result = useQuery({
    queryKey: [...scopeKey(scope), 'privacy', page],
    queryFn: ({ signal }) => repository.privacy(scope.treeId, page, signal),
    retry: false,
  });
  const record = result.data?.content.find((r) => r.id === selected);
  const submit = useMutation({
    mutationFn: () => repository.requestPrivacy(scope.treeId, idValue(memberId), reason.trim()),
    onSuccess: async (r) => {
      guard.markClean();
      setMemberId('');
      setReason('');
      setMessage(`Yêu cầu riêng tư #${r.id}: ${r.status}. Chưa có xác nhận đã xóa dữ liệu.`);
      await result.refetch();
    },
  });
  const process = useMutation({
    mutationFn: () => {
      if (!record || confirmation !== 'REMOVE_DIRECT_IDENTIFIERS' || !external)
        throw new Error('Cần xác nhận đúng nội dung và việc xử lý các bản sao bên ngoài.');
      return repository.processPrivacy(
        scope.treeId,
        record.id,
        record.version,
        record.memberVersion,
        external,
        confirmation,
      );
    },
    onSuccess: async (r) => {
      guard.markClean();
      setSelected(undefined);
      setConfirmation('');
      setExternal(false);
      setMessage(
        `Kết quả máy chủ: ${r.status}. ${r.status === 'COMPLETED' ? 'Đã gỡ định danh trực tiếp trong phạm vi BE; không phải xóa toàn bộ đồ thị hay bản sao bên ngoài.' : 'Chưa hoàn tất; có thể cần xử lý thủ công hoặc dịch vụ lưu trữ.'}`,
      );
      await result.refetch();
      scope.onChanged?.();
    },
  });
  const guard = useUnsavedChanges({
    dirty: !!memberId || !!reason || !!confirmation || external,
    pending: submit.isPending || process.isPending,
    description: 'Có yêu cầu quyền riêng tư chưa gửi.',
  });
  return (
    <div className="bg-stack">
      <h3>Quyền riêng tư hồ sơ</h3>
      <Notice>
        Yêu cầu cần chủ sở hữu hoặc liên kết tự thân đã xác nhận. Xử lý gỡ định danh là thao tác
        không thể hoàn tác bằng FE; đồ thị và dữ liệu tuân thủ có thể được giữ lại. Không được gọi
        trạng thái chờ / manual review là hoàn tất.
      </Notice>
      <form
        className="bg-card"
        onSubmit={(e) => {
          e.preventDefault();
          submit.mutate();
        }}
      >
        <fieldset disabled={submit.isPending || process.isPending}>
          <legend>Gửi yêu cầu gỡ định danh</legend>
          <label>
            Mã hồ sơ
            <input
              required
              pattern="[1-9][0-9]*"
              inputMode="numeric"
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
            />
          </label>
          <label>
            Lý do yêu cầu
            <textarea
              required
              maxLength={2000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <button className="button button-primary" type="submit">
            Gửi yêu cầu riêng tư
          </button>
        </fieldset>
      </form>
      {message && (
        <p className="bg-success" role="status">
          {message}
        </p>
      )}
      <ResultError error={submit.error ?? process.error} />
      {result.isPending && <Loading />}
      <ResultError error={result.error} />
      {result.data && (
        <>
          <div className="bg-record-grid">
            {result.data.content.map((r) => (
              <button
                type="button"
                className="bg-record"
                key={r.id}
                onClick={() =>
                  guard.confirmDiscard(() => {
                    setSelected(r.id);
                    setConfirmation('');
                    setExternal(false);
                  })
                }
              >
                <strong>
                  Yêu cầu #{r.id} · hồ sơ #{r.memberId}
                </strong>
                <span>{r.status}</span>
                <small>
                  Phạm vi: {r.scope} · phiên bản {r.version}
                </small>
              </button>
            ))}
          </div>
          {!result.data.content.length && <Notice>Chưa có yêu cầu riêng tư được phép xem.</Notice>}
          <Pagination
            page={page}
            last={result.data.last}
            busy={result.isFetching}
            onChange={(p) =>
              guard.confirmDiscard(() => {
                setPage(p);
                setSelected(undefined);
              })
            }
          />
        </>
      )}
      {record && record.status !== 'COMPLETED' && (
        <form
          className="bg-card bg-danger-zone"
          onSubmit={(e) => {
            e.preventDefault();
            process.mutate();
          }}
        >
          <fieldset disabled={process.isPending || submit.isPending}>
            <legend>Xử lý yêu cầu #{record.id} — chủ sở hữu</legend>
            <p>
              Hồ sơ #{record.memberId}; request v{record.version}; hồ sơ v{record.memberVersion}.
              Kiểm tra các bản sao, liên kết, bằng chứng và phạm vi trước khi tiếp tục.
            </p>
            <label className="bg-check">
              <input
                required
                type="checkbox"
                checked={external}
                onChange={(e) => setExternal(e.target.checked)}
              />
              Tôi đã xử lý các bản sao bên ngoài theo trách nhiệm của mình.
            </label>
            <label>
              Nhập REMOVE_DIRECT_IDENTIFIERS để xác nhận
              <input
                required
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                autoComplete="off"
              />
            </label>
            <button type="submit" className="button button-secondary">
              Yêu cầu server gỡ định danh trực tiếp
            </button>
          </fieldset>
        </form>
      )}
    </div>
  );
}
export function SiblingOrdersPanel(scope: GenealogyScope) {
  const [page, setPage] = useState(0);
  const [parent, setParent] = useState('');
  const [older, setOlder] = useState('');
  const [younger, setYounger] = useState('');
  const [source, setSource] = useState('');
  const [visibility, setVisibility] = useState<'MEMBERS_ONLY' | 'RESTRICTED'>('MEMBERS_ONLY');
  const [message, setMessage] = useState('');
  const result = useQuery({
    queryKey: [...scopeKey(scope), 'siblings', page],
    queryFn: ({ signal }) => repository.siblings(scope.treeId, page, signal),
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: async (remove?: { id: number; version: number }) => {
      if (remove) {
        await repository.deleteSibling(scope.treeId, remove.id, remove.version);
        return 'Đã bỏ ghi nhận thứ bậc.';
      }
      const parentId = idValue(parent),
        olderMemberId = idValue(older),
        youngerMemberId = idValue(younger);
      if (new Set([parentId, olderMemberId, youngerMemberId]).size !== 3)
        throw new Error('Cha/mẹ, người lớn và người nhỏ phải là ba hồ sơ khác nhau.');
      await repository.addSibling(scope.treeId, {
        parentId,
        olderMemberId,
        youngerMemberId,
        sourceNote: source.trim(),
        visibility,
      });
      return 'Máy chủ đã lưu ghi nhận thứ bậc.';
    },
    onSuccess: async (text) => {
      guard.markClean();
      setMessage(text);
      setParent('');
      setOlder('');
      setYounger('');
      setSource('');
      await result.refetch();
      scope.onChanged?.();
    },
  });
  const guard = useUnsavedChanges({
    dirty: !!parent || !!older || !!younger || !!source || visibility !== 'MEMBERS_ONLY',
    pending: mutation.isPending,
    description: 'Ghi nhận thứ bậc anh chị em chưa lưu.',
  });
  return (
    <div className="bg-stack">
      <h3>Thứ bậc anh chị em có nguồn</h3>
      <Notice>
        Thứ bậc được ghi trong cùng một nhóm cha/mẹ, không tự suy từ cách xưng hô hoặc năm sinh chưa
        rõ. Ghi trực tiếp thuộc quyền chủ sở hữu.
      </Notice>
      <form
        className="bg-card"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate(undefined);
        }}
      >
        <fieldset disabled={mutation.isPending}>
          <div className="bg-fields">
            <label>
              Mã cha/mẹ chung
              <input
                required
                pattern="[1-9][0-9]*"
                inputMode="numeric"
                value={parent}
                onChange={(e) => setParent(e.target.value)}
              />
            </label>
            <label>
              Mã người lớn hơn
              <input
                required
                pattern="[1-9][0-9]*"
                inputMode="numeric"
                value={older}
                onChange={(e) => setOlder(e.target.value)}
              />
            </label>
            <label>
              Mã người nhỏ hơn
              <input
                required
                pattern="[1-9][0-9]*"
                inputMode="numeric"
                value={younger}
                onChange={(e) => setYounger(e.target.value)}
              />
            </label>
            <label>
              Phạm vi
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as typeof visibility)}
              >
                <Options values={labels.visibility} />
              </select>
            </label>
          </div>
          <label>
            Nguồn thứ bậc
            <textarea
              required
              maxLength={2000}
              value={source}
              onChange={(e) => setSource(e.target.value)}
            />
          </label>
          <button type="submit" className="button button-primary">
            Lưu ghi nhận thứ bậc
          </button>
        </fieldset>
      </form>
      {message && (
        <p className="bg-success" role="status">
          {message}
        </p>
      )}
      <ResultError error={mutation.error} />
      {result.isPending && <Loading />}
      <ResultError error={result.error} />
      {result.data && (
        <>
          <div className="bg-record-grid">
            {result.data.content.map((r) => (
              <article className="bg-card" key={r.id}>
                <strong>
                  #{r.olderMemberId} lớn hơn #{r.youngerMemberId}
                </strong>
                <p>Cha/mẹ chung #{r.parentId}</p>
                <p>{r.sourceNote}</p>
                <small>
                  Ghi nhận #{r.id} · v{r.version}
                </small>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={mutation.isPending}
                  onClick={() => {
                    if (window.confirm(`Bỏ ghi nhận thứ bậc #${r.id}?`))
                      mutation.mutate({ id: r.id, version: r.version });
                  }}
                >
                  Bỏ ghi nhận
                </button>
              </article>
            ))}
          </div>
          {!result.data.content.length && <Notice>Chưa có ghi nhận thứ bậc.</Notice>}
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
export function SettingsPanel(scope: GenealogyScope) {
  const tree = useQuery({
    queryKey: [...scopeKey(scope), 'settings'],
    queryFn: ({ signal }) => repository.tree(scope.treeId, signal),
    retry: false,
  });
  return (
    <div className="bg-stack">
      <h3>Quy tắc xưng hô & lịch giỗ</h3>
      <Notice>
        Các lựa chọn là quy ước của gia đình, không quyết định danh tính hay quyền truy cập. Không
        mặc nhiên coi vùng miền là quy tắc thống nhất của mọi gia phả Việt Nam.
      </Notice>
      {tree.isPending && <Loading />}
      <ResultError error={tree.error} />
      {tree.data && (
        <SettingsForm
          key={`${tree.data.id}-${tree.data.version}`}
          scope={scope}
          tree={tree.data}
          onSaved={() => {
            void tree.refetch();
          }}
        />
      )}
    </div>
  );
}
function SettingsForm({
  scope,
  tree,
  onSaved,
}: {
  scope: GenealogyScope;
  tree: Awaited<ReturnType<typeof repository.tree>>;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const settings: { field: string; label: string; options: Record<string, string> }[] = [
    {
      field: 'kinshipPolicy',
      label: 'Cơ sở thứ bậc',
      options: {
        DESCRIPTIVE: 'Mô tả quan hệ',
        PARENT_ORDER: 'Thứ bậc cha/mẹ',
        AGE_ORDER: 'Tuổi theo nguồn',
      },
    },
    {
      field: 'kinshipVocabulary',
      label: 'Bộ từ xưng hô',
      options: { NORTHERN: 'Bắc', CENTRAL: 'Trung', SOUTHERN: 'Nam' },
    },
    {
      field: 'kinshipJuniorAddress',
      label: 'Cách gọi vai nhỏ',
      options: { CHAU: 'Cháu', CON: 'Con' },
    },
    {
      field: 'anniversaryLeapPolicy',
      label: 'Giỗ tháng nhuận',
      options: {
        UNSPECIFIED: 'Chưa thống nhất',
        LEAP_ONLY: 'Chỉ tháng nhuận',
        REGULAR_MONTH: 'Tháng thường',
        BOTH: 'Cả hai',
      },
    },
    {
      field: 'anniversaryDay30Policy',
      label: 'Giỗ ngày 30 tháng thiếu',
      options: {
        UNSPECIFIED: 'Chưa thống nhất',
        EXACT_ONLY: 'Chỉ ngày chính xác',
        LAST_DAY: 'Ngày cuối tháng',
      },
    },
  ];
  const mutation = useMutation({
    mutationFn: async () => {
      if (!Object.keys(draft).length) throw new Error('Chưa chọn thay đổi.');
      return repository.settings(scope.treeId, { expectedVersion: tree.version, ...draft });
    },
    onSuccess: () => {
      guard.markClean();
      setDraft({});
      onSaved();
      scope.onChanged?.();
    },
  });
  const guard = useUnsavedChanges({
    dirty: !!Object.keys(draft).length,
    pending: mutation.isPending,
    description: 'Quy tắc của cây chưa lưu.',
  });
  return (
    <form
      className="bg-card"
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
    >
      <fieldset disabled={mutation.isPending}>
        <legend>Chỉnh quy tắc — chủ sở hữu · v{tree.version}</legend>
        <div className="bg-fields">
          {settings.map((s) => (
            <label key={s.field}>
              {s.label}
              <select
                value={draft[s.field] ?? (tree[s.field as keyof typeof tree] as string) ?? ''}
                onChange={(e) => setDraft((old) => ({ ...old, [s.field]: e.target.value }))}
              >
                <option value="" disabled>
                  Chưa có giá trị
                </option>
                <Options values={s.options} />
              </select>
            </label>
          ))}
        </div>
        <p className="bg-meta">
          Tên gọi tùy chỉnh hiện có được giữ nguyên, không ghi đè nếu bạn chỉ thay các quy tắc trên.
        </p>
        <ResultError error={mutation.error} />
        <button type="submit" className="button button-primary">
          Lưu quy tắc lên máy chủ
        </button>
      </fieldset>
    </form>
  );
}
