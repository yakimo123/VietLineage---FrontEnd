import { BranchEditor } from './BranchEditor';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Crosshair,
  GitBranch,
  GitFork,
  Info,
  Pencil,
  Plus,
} from 'lucide-react';
import { Badge, EmptyState, PageHeading, SavedMark } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { treePath } from '@/features/backend-genealogy/tree-path';
import { useTreeFacts } from '@/features/backend-members/queries';
import {
  successionKeys,
  useCurrentCouncil,
  useSuccessionAccountDirectory,
} from '@/features/backend-succession/queries';
import { branchStatusTexts, type BranchStatus, type FamilyBranch } from './model';
import { branchesRepository } from './repository';
import { branchKeys, useAllTreeBranches, useTreeBranchesPage } from './queries';
import { BranchDetailDrawer } from './BranchDetailDrawer';
import { BranchFormDialog } from './BranchFormDialog';
import './api-branches.css';

function parsePositiveParam(value: string | null): number | null {
  if (!value) return null;
  const num = Number(value);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

export function ApiBranchesPage() {
  const { isOwner } = useActiveClan();
  if (isOwner !== true) return <AssignedBranches />;
  return <ApiBranchesPageContent />;
}

function AssignedBranches() {
  const { trees, tree, setTreeId, userId, clanId, refresh } = useActiveClan();
  const [params, setParams] = useSearchParams();
  const current =
    trees.find((t) => t.id === parsePositiveParam(params.get('treeId'))) ?? tree ?? trees[0];
  const rows = useAllTreeBranches(current?.id ?? 0, 'ACTIVE', !!current);
  const assigned = rows.data?.filter(
    (b) =>
      b.status === 'ACTIVE' &&
      b.managementEnabled &&
      String(b.headUserId) === userId &&
      b.rootMemberId,
  );
  const selected = assigned?.find((b) => b.id === parsePositiveParam(params.get('branchId')));
  return (
    <>
      <PageHeading title="Chi được giao" />
      <label className="field">
        Cây gia phả
        <select
          className="select"
          value={current?.id ?? ''}
          onChange={(e) => {
            setTreeId(Number(e.target.value));
            setParams((prev) => {
              const next = new URLSearchParams(prev);
              next.set('treeId', e.target.value);
              next.delete('branchId');
              return next;
            });
          }}
        >
          {trees.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      {!current ? (
        <p>Chưa có cây gia phả.</p>
      ) : rows.isError ? (
        <WorkspaceProblem error={rows.error} retry={() => void rows.refetch()} />
      ) : rows.isPending ? (
        <p>Đang tải chi được giao…</p>
      ) : !assigned?.length ? (
        <p>Bạn chưa được cấp quyền chỉnh sửa chi trong cây này.</p>
      ) : (
        <section className="card api-branch-section">
          <h2>Chi bạn quản lý</h2>
          {assigned.map((b) => (
            <button
              type="button"
              className="button button-secondary"
              key={b.id}
              onClick={() =>
                setParams((prev) => {
                  const next = new URLSearchParams(prev);
                  next.set('treeId', String(b.treeId));
                  next.set('branchId', String(b.id));
                  return next;
                })
              }
            >
              {b.name}
            </button>
          ))}
          {selected && (
            <Link
              className="button button-secondary"
              to={`/tree?clanId=${clanId}&treeId=${selected.treeId}&view=branches&branchId=${selected.id}`}
            >
              Xem chi trên sơ đồ
            </Link>
          )}
          {selected && (
            <BranchEditor
              key={selected.id + ':' + selected.version}
              userId={userId}
              branch={selected}
              onDenied={() => {
                void rows.refetch();
                void refresh();
              }}
            />
          )}
        </section>
      )}
    </>
  );
}

function ApiBranchesPageContent() {
  const {
    clan,
    clanId,
    trees,
    tree: currentTree,
    setTreeId,
    isOwner,
    canManageEvents,
    userId,
    refresh,
  } = useActiveClan();
  const owner = isOwner === true;
  const navigate = useNavigate();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();

  const treeIdParam = parsePositiveParam(params.get('treeId'));
  const branchIdParam = parsePositiveParam(params.get('branchId'));

  const activeTree = useMemo(() => {
    if (treeIdParam) {
      const matched = trees.find((item) => item.id === treeIdParam);
      if (matched) return matched;
    }
    return currentTree ?? trees[0];
  }, [treeIdParam, trees, currentTree]);

  useEffect(() => {
    if (
      treeIdParam &&
      activeTree &&
      activeTree.id === treeIdParam &&
      currentTree?.id !== treeIdParam
    ) {
      setTreeId(treeIdParam);
    }
  }, [treeIdParam, activeTree, currentTree?.id, setTreeId]);

  const [status, setStatus] = useState<BranchStatus | 'all'>('all');
  const [parentFilter, setParentFilter] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [formState, setFormState] = useState<
    null | { mode: 'create' } | { mode: 'edit'; branch: FamilyBranch }
  >(null);
  const [confirmLifecycle, setConfirmLifecycle] = useState<{
    branch: FamilyBranch;
    nextStatus: 'ACTIVE' | 'ARCHIVED';
  } | null>(null);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(''), 7000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const treeId = activeTree?.id ?? 0;
  const pageQuery = useTreeBranchesPage(treeId, {
    status,
    parentBranchId: parentFilter,
    page,
    size: 20,
    enabled: Boolean(activeTree),
  });
  const allBranches = useAllTreeBranches(treeId, 'all', Boolean(activeTree));
  const facts = useTreeFacts(activeTree?.id);
  const council = useCurrentCouncil(clanId);
  const directory = useSuccessionAccountDirectory(
    clanId,
    owner || canManageEvents === true,
    council.members,
  );

  const people = useMemo(() => facts.facts?.graph.nodes ?? [], [facts.facts]);
  const generations = facts.facts?.generations.of;
  const peopleById = useMemo(
    () => facts.facts?.byId ?? new Map(people.map((person) => [person.id, person])),
    [facts.facts, people],
  );
  const branchesById = useMemo(
    () => new Map((allBranches.data ?? []).map((item) => [item.id, item])),
    [allBranches.data],
  );

  const updateParams = (updater: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    next.delete('clanId');
    updater(next);
    setParams(next, { replace: true });
  };

  const chooseTree = (nextTreeId: number) => {
    setTreeId(nextTreeId);
    setParentFilter(null);
    setPage(0);
    updateParams((next) => {
      next.set('treeId', String(nextTreeId));
      next.delete('branchId');
    });
  };

  const openDetail = (branchId: number) => {
    updateParams((next) => {
      if (activeTree) next.set('treeId', String(activeTree.id));
      next.set('branchId', String(branchId));
    });
  };

  const closeDetail = () => {
    updateParams((next) => {
      next.delete('branchId');
    });
  };

  const focusOnCanvas = (branch: FamilyBranch) => {
    setTreeId(branch.treeId);
    void navigate(
      `/tree?clanId=${clan.id}&treeId=${branch.treeId}&view=branches&branchId=${branch.id}`,
    );
  };

  const lifecycleMutation = useMutation({
    mutationFn: ({
      current,
      nextStatus,
    }: {
      current: FamilyBranch;
      nextStatus: 'ACTIVE' | 'ARCHIVED';
    }) =>
      branchesRepository.patch(treeId, current.id, {
        expectedVersion: current.version,
        status: nextStatus,
      }),
    onSuccess: async (updated) => {
      setConfirmLifecycle(null);
      client.setQueryData(branchKeys.detail(userId, treeId, updated.id), updated);
      await Promise.all([
        client.invalidateQueries({ queryKey: branchKeys.treeRoot(userId, treeId) }),
        client.invalidateQueries({ queryKey: successionKeys.branches(userId, treeId) }),
        client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) }),
        client.invalidateQueries({ queryKey: ['api', userId, 'graph', treeId] }),
      ]);
      setFeedback(
        updated.status === 'ARCHIVED'
          ? `Đã lưu trữ chi “${updated.name}”. Điểm thu gọn trên sơ đồ đã được gỡ, hồ sơ thành viên giữ nguyên.`
          : `Đã khôi phục chi “${updated.name}” về trạng thái Đang hoạt động.`,
      );
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 403) {
        setConfirmLifecycle(null);
        refresh();
        return;
      }
      if (error instanceof ApiError && error.status === 409) {
        await Promise.all([pageQuery.refetch(), allBranches.refetch()]);
      }
    },
  });

  const items = pageQuery.data?.content ?? [];
  const hasFilters = status !== 'all' || parentFilter !== null;

  return (
    <div className="api-branches-page">
      <PageHeading
        eyebrow={clan.name.toLocaleUpperCase('vi')}
        title="Quản lý chi gia phả"
        description="Thiết lập các chi theo từng cây gia phả để thu gọn sơ đồ nhiều đời, gán người gốc neo chi và theo dõi chức danh trưởng chi."
        actions={
          activeTree ? (
            <>
              <Link className="button button-secondary" to={`/genealogy-imports?clanId=${clan.id}`}>
                Nhập cây hoặc chi
              </Link>
              <Link className="button button-secondary" to={treePath(clan.id, activeTree.id)}>
                Mở phả đồ
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              {owner && (
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => setFormState({ mode: 'create' })}
                >
                  <Plus size={17} aria-hidden="true" />
                  Tạo chi mới
                </button>
              )}
            </>
          ) : undefined
        }
      />

      {feedback && (
        <p className="admin-feedback" role="status" style={{ margin: 0 }}>
          <SavedMark size={18} /> {feedback}
        </p>
      )}

      {trees.length === 0 || !activeTree ? (
        <EmptyState
          title="Dòng họ chưa có cây gia phả"
          description={
            owner
              ? 'Hãy lập cây gia phả trước, sau đó quay lại đây để tạo và quản lý các chi trong cây.'
              : 'Quản trị viên dòng họ chưa lập cây gia phả cho dòng họ này.'
          }
          action={
            <Link className="button button-primary" to="/trees">
              <GitFork size={16} aria-hidden="true" />
              Danh sách cây gia phả
            </Link>
          }
        />
      ) : (
        <>
          <section className="card api-branches-toolbar" aria-label="Bộ lọc quản lý chi">
            <div className="api-branches-toolbar-grid">
              <label className="field">
                Cây gia phả
                <select
                  className="select"
                  aria-label="Chọn cây gia phả"
                  value={activeTree.id}
                  onChange={(event) => chooseTree(Number(event.target.value))}
                >
                  {trees.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                Trạng thái
                <select
                  className="select"
                  aria-label="Lọc trạng thái chi"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value as BranchStatus | 'all');
                    setPage(0);
                  }}
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="ACTIVE">Đang hoạt động</option>
                  <option value="ARCHIVED">Đã lưu trữ</option>
                </select>
              </label>

              <label className="field">
                Chi cha
                <select
                  className="select"
                  aria-label="Lọc theo chi cha"
                  value={parentFilter ?? ''}
                  onChange={(event) => {
                    setParentFilter(event.target.value ? Number(event.target.value) : null);
                    setPage(0);
                  }}
                >
                  <option value="">Mọi cấp chi</option>
                  {(allBranches.data ?? []).map((item) => (
                    <option key={item.id} value={item.id}>
                      Con trực tiếp của: {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="api-branches-toolbar-foot">
              <span className="muted">
                {pageQuery.data
                  ? `${pageQuery.data.totalElements} chi trong cây “${activeTree.name}”`
                  : `Đang xem cây “${activeTree.name}”`}
              </span>
              {hasFilters && (
                <button
                  type="button"
                  className="button button-ghost"
                  onClick={() => {
                    setStatus('all');
                    setParentFilter(null);
                    setPage(0);
                  }}
                >
                  Xóa bộ lọc
                </button>
              )}
            </div>
          </section>

          {pageQuery.isPending ? (
            <WorkspaceSkeleton rows={3} variant="cards" label="Đang tải danh sách chi…" />
          ) : pageQuery.isError ? (
            <WorkspaceProblem
              error={pageQuery.error}
              scope="danh sách chi gia phả"
              retry={() => void pageQuery.refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyState
              title={
                hasFilters
                  ? 'Không có chi nào khớp bộ lọc đang chọn'
                  : 'Cây gia phả này chưa có chi nào'
              }
              description={
                hasFilters
                  ? 'Thử đổi trạng thái hoặc chọn lại mọi cấp chi để xem toàn bộ danh sách chi của cây.'
                  : owner
                    ? 'Tạo chi tại các nhánh từ đời 3–5 trở xuống để sơ đồ nhiều đời tự thu gọn gọn gàng và mở rộng từng chi khi cần xem.'
                    : 'Chủ dòng họ chưa thiết lập chi cho cây gia phả này.'
              }
              action={
                hasFilters ? (
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => {
                      setStatus('all');
                      setParentFilter(null);
                      setPage(0);
                    }}
                  >
                    Xem tất cả chi
                  </button>
                ) : owner ? (
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => setFormState({ mode: 'create' })}
                  >
                    <Plus size={16} aria-hidden="true" />
                    Tạo chi đầu tiên
                  </button>
                ) : undefined
              }
            />
          ) : (
            <>
              <ul className="api-branches-grid" aria-label="Danh sách chi gia phả">
                {items.map((branch) => {
                  const rootPerson = branch.rootMemberId
                    ? peopleById.get(branch.rootMemberId)
                    : undefined;
                  const rootGeneration =
                    branch.rootMemberId !== null
                      ? generations?.get(branch.rootMemberId)
                      : undefined;
                  const parent = branch.parentBranchId
                    ? branchesById.get(branch.parentBranchId)
                    : undefined;
                  return (
                    <li key={branch.id}>
                      <article className="card api-branch-card">
                        <div className="api-branch-card-top">
                          <span className="api-branch-tree-tag">
                            <GitBranch size={15} aria-hidden="true" />
                            {activeTree.name}
                          </span>
                          <Badge tone={branch.status === 'ACTIVE' ? 'green' : 'neutral'}>
                            {branchStatusTexts[branch.status]}
                          </Badge>
                        </div>

                        <h2>{branch.name}</h2>
                        <p className="api-branch-card-desc">
                          {branch.description || 'Chưa có mô tả.'}
                        </p>

                        <dl className="api-branch-card-meta">
                          <div>
                            <dt>Điểm neo trên cây</dt>
                            <dd>
                              {branch.rootMemberId === null
                                ? 'Chưa có điểm neo khả dụng'
                                : rootPerson
                                  ? `${rootPerson.fullName}${rootGeneration ? ` (Đời ${rootGeneration})` : ''}`
                                  : `Hồ sơ thành viên #${branch.rootMemberId}`}
                            </dd>
                          </div>
                          <div>
                            <dt>Cấp chi</dt>
                            <dd>
                              {branch.parentBranchId === null
                                ? 'Chi cấp đầu'
                                : `Thuộc ${parent?.name ?? `Chi #${branch.parentBranchId}`}`}
                            </dd>
                          </div>
                          <div>
                            <dt>Trưởng chi</dt>
                            <dd>
                              {branch.headUserId
                                ? directory.labelOf(branch.headUserId).name
                                : 'Chưa bổ nhiệm'}
                            </dd>
                          </div>
                        </dl>

                        <div className="api-branch-card-actions">
                          <button
                            type="button"
                            className="button button-secondary"
                            aria-label={`Chi tiết ${branch.name}`}
                            onClick={() => openDetail(branch.id)}
                          >
                            <Info size={15} aria-hidden="true" />
                            Chi tiết
                          </button>

                          {branch.status === 'ACTIVE' && branch.rootMemberId !== null && (
                            <button
                              type="button"
                              className="button button-secondary"
                              onClick={() => focusOnCanvas(branch)}
                            >
                              <Crosshair size={15} aria-hidden="true" />
                              Xem trên sơ đồ
                            </button>
                          )}

                          {owner && (
                            <>
                              <button
                                type="button"
                                className="button button-secondary"
                                aria-label={`Sửa ${branch.name}`}
                                onClick={() => setFormState({ mode: 'edit', branch })}
                              >
                                <Pencil size={15} aria-hidden="true" />
                                Sửa
                              </button>
                              {branch.status === 'ACTIVE' ? (
                                <button
                                  type="button"
                                  className="button button-ghost"
                                  aria-label={`Lưu trữ ${branch.name}`}
                                  onClick={() => {
                                    lifecycleMutation.reset();
                                    setConfirmLifecycle({ branch, nextStatus: 'ARCHIVED' });
                                  }}
                                >
                                  <Archive size={15} aria-hidden="true" />
                                  Lưu trữ
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="button button-secondary"
                                  aria-label={`Khôi phục ${branch.name}`}
                                  onClick={() => {
                                    lifecycleMutation.reset();
                                    setConfirmLifecycle({ branch, nextStatus: 'ACTIVE' });
                                  }}
                                >
                                  <ArchiveRestore size={15} aria-hidden="true" />
                                  Khôi phục
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ul>

              {pageQuery.data && (page > 0 || !pageQuery.data.last) && (
                <div className="api-branch-pagination">
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={page === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                  >
                    Trang trước
                  </button>
                  <span className="muted" style={{ fontSize: '0.86rem' }}>
                    Trang {page + 1} / {Math.max(1, pageQuery.data.totalPages)}
                  </span>
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={pageQuery.data.last}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Trang tiếp
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {activeTree && branchIdParam !== null && (
        <BranchDetailDrawer
          userId={userId}
          clanId={clan.id}
          treeId={activeTree.id}
          treeName={activeTree.name}
          branchId={branchIdParam}
          owner={owner}
          canManageEvents={canManageEvents === true}
          people={people}
          onClose={closeDetail}
          onEdit={(targetBranch) => {
            closeDetail();
            setFormState({ mode: 'edit', branch: targetBranch });
          }}
          onFocusOnCanvas={focusOnCanvas}
          onPermissionDenied={() => {
            closeDetail();
            setFormState(null);
            refresh();
          }}
        />
      )}

      {owner && activeTree && formState && (
        <BranchFormDialog
          userId={userId}
          treeId={activeTree.id}
          treeName={activeTree.name}
          people={people}
          generations={generations}
          branch={formState.mode === 'edit' ? formState.branch : null}
          onClose={() => setFormState(null)}
          onSaved={(saved, created) => {
            setFormState(null);
            setFeedback(
              created
                ? `Đã tạo chi “${saved.name}” trong cây “${activeTree.name}”.`
                : `Đã cập nhật thông tin chi “${saved.name}”.`,
            );
          }}
          onPermissionDenied={() => {
            setFormState(null);
            refresh();
          }}
        />
      )}

      {confirmLifecycle && (
        <ConfirmDialog
          open
          title={
            confirmLifecycle.nextStatus === 'ARCHIVED'
              ? `Lưu trữ chi “${confirmLifecycle.branch.name}”?`
              : `Khôi phục chi “${confirmLifecycle.branch.name}”?`
          }
          confirmLabel={
            lifecycleMutation.isPending
              ? 'Đang xử lý…'
              : confirmLifecycle.nextStatus === 'ARCHIVED'
                ? 'Lưu trữ chi'
                : 'Khôi phục chi'
          }
          cancelLabel="Quay lại"
          pending={lifecycleMutation.isPending}
          error={lifecycleMutation.error}
          onConfirm={() =>
            lifecycleMutation.mutate({
              current: confirmLifecycle.branch,
              nextStatus: confirmLifecycle.nextStatus,
            })
          }
          onClose={() => {
            setConfirmLifecycle(null);
            lifecycleMutation.reset();
          }}
        >
          {confirmLifecycle.nextStatus === 'ARCHIVED' ? (
            <p>
              Lưu trữ chi sẽ gỡ điểm thu gọn của chi trên sơ đồ (các hồ sơ thành viên và hậu duệ
              trên cây không bị lưu trữ hay ẩn đi). Nếu chi này còn chi con đang hoạt động, hãy lưu
              trữ chi con trước.
            </p>
          ) : (
            <p>
              Chi sẽ hoạt động trở lại trên cây gia phả. Nếu chi này thuộc một chi cha đang lưu trữ,
              cần khôi phục chi cha trước.
            </p>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
