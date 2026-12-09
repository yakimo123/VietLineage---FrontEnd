import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, GitBranch, GitFork, Plus, Trash2 } from 'lucide-react';
import { Badge, EmptyState, PageHeading } from '@/shared/ui';
import { apiKeys, useActiveClan } from '@/features/backend-workspace/clan-context';
import { backendWorkspaceRepository } from '@/features/backend-workspace/repository';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import type { BackendTree } from '@/features/backend-workspace/model';
import { PlanLimit } from '@/features/backend-subscription/PlanLimit';
import { subscriptionKeys } from '@/features/backend-subscription/queries';
import { genealogyApi } from './queries';
import { treePath } from './tree-path';
import './api-tree-list.css';

const regionLabels: Record<string, string> = {
  NORTHERN: 'Miền Bắc',
  CENTRAL: 'Miền Trung',
  SOUTHERN: 'Miền Nam',
};
const selfTermLabels: Record<string, string> = {
  CHAU: 'người xem tự xưng “cháu”',
  CON: 'người xem tự xưng “con”',
  TOI: 'người xem tự xưng “tôi”',
  EM: 'người xem tự xưng “em”',
};

/**
 * Dịch các mã vùng miền/xưng hô thô kiểu `NORTHERN/CHAU` (kể cả chữ "bộ từ" đứng trước) trong mô
 * tả từ máy chủ thành lời người dùng hiểu được.
 */
function formatTreeDescription(value?: string | null) {
  if (!value?.trim()) return 'Chưa có mô tả.';
  return value.replace(
    /(?:bộ từ\s+)?\b(NORTHERN|CENTRAL|SOUTHERN)\s*\/\s*(CHAU|CON|TOI|EM)\b/g,
    (_match, region: string, selfTerm: string) =>
      `cách xưng hô ${regionLabels[region] ?? region}, ${selfTermLabels[selfTerm] ?? selfTerm}`,
  );
}

/**
 * “Cây gia phả” in the sidebar: every family tree of the clan (bên nội, bên ngoại, từng chi).
 * Opening one shows it on the tree screen; the owner can start another tree here.
 */
export function ApiTreeListPage() {
  const { clan, trees, treeTotal, tree: current, setTreeId, isOwner, userId } = useActiveClan();
  const owner = isOwner === true;
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<BackendTree | null>(null);
  // How many profiles each tree holds: the same one-row search the member list counts with.
  const counts = useQueries({
    queries: trees.map((item) => ({
      queryKey: ['api', userId, 'member-search', item.id, {}, 0, 1],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        genealogyApi.search(item.id, {}, 0, 1, signal),
      retry: false,
      staleTime: 15_000,
    })),
  });
  const open = (item: BackendTree) => {
    setTreeId(item.id);
    void navigate(treePath(clan.id, item.id));
  };
  return (
    <div className="api-tree-list-page">
      <PageHeading
        eyebrow={clan.name.toLocaleUpperCase('vi')}
        title="Danh sách cây gia phả"
        description="Một dòng họ có thể có nhiều cây gia phả, ví dụ bên nội, bên ngoại hoặc từng chi. Chọn một cây để xem."
        actions={
          owner ? (
            <>
              <PlanLimit kind="trees" />
              <button
                type="button"
                className="button button-primary"
                onClick={() => setCreating(true)}
              >
                <Plus size={17} />
                Tạo cây gia phả
              </button>
            </>
          ) : undefined
        }
      />
      {trees.length === 0 ? (
        <EmptyState
          title="Dòng họ chưa có cây gia phả"
          description={
            owner
              ? 'Lập cây đầu tiên, rồi thêm hồ sơ các đời và nối quan hệ cha mẹ, hôn phối.'
              : 'Quản trị viên dòng họ sẽ lập cây gia phả. Khi có cây, bạn sẽ thấy ở đây.'
          }
          action={
            owner ? (
              <button
                type="button"
                className="button button-primary"
                onClick={() => setCreating(true)}
              >
                <Plus size={17} />
                Tạo cây gia phả
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          <ul className="api-tree-list" aria-label="Các cây gia phả của dòng họ">
            {trees.map((item, index) => {
              const count = counts[index];
              const active = item.id === current?.id;
              return (
                <li key={item.id}>
                  <article className={`card api-tree-card${active ? ' is-current' : ''}`}>
                    <div className="api-tree-card-top">
                      <span className="api-tree-card-icon" aria-hidden="true">
                        <GitFork size={22} />
                      </span>
                      {active && <Badge tone="gold">Đang xem</Badge>}
                    </div>
                    <h2>{item.name}</h2>
                    <p className="api-tree-card-text">{formatTreeDescription(item.description)}</p>
                    <p className="api-tree-card-count">
                      {count?.data
                        ? `${count.data.totalElements} hồ sơ`
                        : count?.isError
                          ? 'Chưa đọc được số hồ sơ'
                          : 'Đang đếm hồ sơ…'}
                    </p>
                    <div className="api-tree-card-actions">
                      <button
                        type="button"
                        className={`button ${!owner && active ? 'button-primary' : 'button-secondary'}`}
                        aria-label={`Mở cây ${item.name}`}
                        onClick={() => open(item)}
                      >
                        Mở cây gia phả
                        <ArrowRight size={16} />
                      </button>
                      <button
                        type="button"
                        className="button button-secondary"
                        aria-label={`Chi gia phả của ${item.name}`}
                        onClick={() => {
                          setTreeId(item.id);
                          void navigate(`${treePath(clan.id, item.id)}&panel=branches`);
                        }}
                      >
                        <GitBranch size={16} />
                        Chi gia phả
                      </button>
                      {owner && (
                        <button
                          type="button"
                          className="button button-secondary api-tree-delete"
                          aria-label={`Xóa cây ${item.name}`}
                          onClick={() => setDeleting(item)}
                        >
                          <Trash2 size={16} />
                          Xóa cây
                        </button>
                      )}
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
          {treeTotal > trees.length && (
            <p className="muted api-tree-list-note">
              Đang hiện {trees.length} trên {treeTotal} cây gia phả của dòng họ.
            </p>
          )}
        </>
      )}
      {creating && (
        <CreateTreeDialog
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            setTreeId(id);
            void navigate(treePath(clan.id, id));
          }}
        />
      )}
      {deleting && (
        <DeleteTreeDialog
          key={deleting.id}
          tree={deleting}
          clanId={clan.id}
          userId={userId}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            if (current?.id === deleting.id) {
              const next = trees.find((item) => item.id !== deleting.id);
              if (next) setTreeId(next.id);
            }
            setDeleting(null);
          }}
        />
      )}
    </div>
  );
}

function DeleteTreeDialog({
  tree,
  clanId,
  userId,
  onClose,
  onDeleted,
}: {
  tree: BackendTree;
  clanId: number;
  userId: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const client = useQueryClient();
  const [confirmation, setConfirmation] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const remove = async () => {
    setPending(true);
    setError(null);
    try {
      await backendWorkspaceRepository.deleteTree(tree.id);
      await client.invalidateQueries({ queryKey: apiKeys.access(userId, clanId) });
      void client.invalidateQueries({ queryKey: subscriptionKeys.usage(userId, clanId) });
      onDeleted();
    } catch (reason) {
      setError(reason);
    } finally {
      setPending(false);
    }
  };
  return (
    <ConfirmDialog
      open
      title={`Xóa cây ${tree.name}?`}
      confirmLabel="Xóa cây gia phả"
      cancelLabel="Giữ cây"
      danger
      pending={pending}
      confirmDisabled={confirmation !== tree.name}
      error={error}
      onConfirm={() => void remove()}
      onClose={onClose}
    >
      <p>
        Chỉ có thể xóa cây chưa có hồ sơ, đề xuất hoặc lịch sử thay đổi. Thao tác này không thể hoàn
        tác.
      </p>
      <label className="field">
        Gõ đúng tên cây để xác nhận: <strong>{tree.name}</strong>
        <input
          className="input"
          value={confirmation}
          disabled={pending}
          autoComplete="off"
          onChange={(event) => setConfirmation(event.target.value)}
        />
      </label>
    </ConfirmDialog>
  );
}

function CreateTreeDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (treeId: number) => void;
}) {
  const { clanId, userId } = useActiveClan();
  const client = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await backendWorkspaceRepository.createTree(
        clanId,
        name,
        description.trim() || undefined,
      );
      // The tree list of the clan comes from the access read; read it again to include the new one.
      await client.invalidateQueries({ queryKey: apiKeys.access(userId, clanId) });
      void client.invalidateQueries({ queryKey: subscriptionKeys.usage(userId, clanId) });
      onCreated(created.id);
    } catch (reason) {
      setError(reason);
    } finally {
      setSaving(false);
    }
  };
  return (
    <PanelDialog eyebrow="CÂY GIA PHẢ" title="Tạo cây gia phả" busy={saving} onClose={onClose}>
      <form className="api-tree-list-form" onSubmit={(event) => void submit(event)}>
        <p className="muted">
          <GitFork size={16} aria-hidden="true" /> Ví dụ một cây cho bên nội, một cây cho bên ngoại,
          hoặc mỗi chi một cây.
        </p>
        <label className="field">
          Tên cây gia phả
          <input
            className="input"
            required
            minLength={2}
            maxLength={255}
            value={name}
            disabled={saving}
            placeholder="Ví dụ: Gia phả chi trưởng"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="field">
          Mô tả ngắn (không bắt buộc)
          <input
            className="input"
            maxLength={2000}
            value={description}
            disabled={saving}
            placeholder="Ví dụ: Bốn đời từ cụ tổ chi trưởng"
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        {error !== null && <WorkspaceProblem error={error} scope="cây gia phả" compact />}
        <div className="inline-actions dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={saving}
            onClick={onClose}
          >
            Hủy
          </button>
          <button type="submit" className="button button-primary" disabled={saving}>
            <Plus size={17} />
            {saving ? 'Đang tạo…' : 'Tạo cây gia phả'}
          </button>
        </div>
      </form>
    </PanelDialog>
  );
}
