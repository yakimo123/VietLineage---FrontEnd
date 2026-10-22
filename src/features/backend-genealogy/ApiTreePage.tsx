import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Crosshair,
  GitFork,
  Info,
  LoaderCircle,
  Maximize,
  Minus,
  Pencil,
  Plus,
  Search,
  TreePine,
  Users,
} from 'lucide-react';
import { Avatar, Badge, EmptyState, PageSkeleton } from '@/shared/ui';
import { preferredScrollBehavior as scrollBehavior } from '@/shared/lib/motion';
import { useActiveClan, apiKeys } from '@/features/backend-workspace/clan-context';
import { backendWorkspaceRepository } from '@/features/backend-workspace/repository';
import { formatGenealogyDate, type BackendGraph } from '@/features/backend-workspace/model';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { clanShortName } from '@/features/backend-workspace/ClanChooser';
import { ApiFamilyCanvas, memberDomId } from './ApiFamilyCanvas';
import { lifeLabels } from './tree-text';
import { familyOf, layoutFamily } from './family-layout';
import { treeGenerations } from './generations';
import { lifeYears } from './lineage';
import { useMyProfileLink, useSiblingOrders, useTreeGraph, type GraphScope } from './queries';
import { labels } from './model';
import '@/features/genealogy/genealogy.css';
import './api-tree.css';

function centerSelected(viewport: HTMLDivElement | null, focusId: number | null) {
  if (!viewport || focusId === null) return;
  const node = document.getElementById(memberDomId(focusId));
  if (!node) return;
  const viewportRect = viewport.getBoundingClientRect();
  const nodeRect = node.getBoundingClientRect();
  viewport.scrollTo({
    left: Math.max(
      0,
      viewport.scrollLeft +
        nodeRect.left -
        viewportRect.left -
        viewport.clientWidth / 2 +
        nodeRect.width / 2,
    ),
    top: Math.max(
      0,
      viewport.scrollTop +
        nodeRect.top -
        viewportRect.top -
        viewport.clientHeight / 2 +
        nodeRect.height / 2,
    ),
    behavior: scrollBehavior(),
  });
}
const partnerStates: Record<string, string> = labels.partnership;
const isPartial = (graph: BackendGraph) =>
  graph.limitReached || graph.hasMore || graph.completeness === 'LIMIT_REACHED';

/** Stitch “Cây gia phả” with the server family graph (several marriages, exact parents). */
export function ApiTreePage() {
  const { clan, trees, tree, setTreeId, isOwner } = useActiveClan();
  const owner = isOwner === true;
  if (!tree) return <NoTree owner={owner} clanName={clan.name} />;
  return (
    <TreeWorkspace
      key={tree.id}
      treeId={tree.id}
      treeName={tree.name}
      clanName={clan.name}
      trees={trees}
      onTree={setTreeId}
      owner={owner}
    />
  );
}

function TreeWorkspace({
  treeId,
  treeName,
  clanName,
  trees,
  onTree,
  owner,
}: {
  treeId: number;
  treeName: string;
  clanName: string;
  trees: { id: number; name: string }[];
  onTree: (id: number) => void;
  owner: boolean;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { userId } = useActiveClan();
  const requestedFocus = Number(searchParams.get('focus'));
  const [scopeMode, setScopeMode] = useState<'all' | GraphScope['direction']>('all');
  const [depth, setDepth] = useState(3);
  const [zoom, setZoom] = useState(1);
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const link = useMyProfileLink(treeId);
  const focusFromUrl =
    Number.isSafeInteger(requestedFocus) && requestedFocus > 0 ? requestedFocus : null;
  const scope: GraphScope | null =
    scopeMode === 'all' || focusFromUrl === null
      ? null
      : { focusMemberId: focusFromUrl, direction: scopeMode, depth };
  // A new scope, person or depth keeps the tools and the current drawing (marked as updating)
  // until the server answers, instead of blanking the whole card on every choice.
  const graph = useTreeGraph(treeId, scope, { keepShown: true });
  const updating = graph.isPlaceholderData;
  // The whole tree is the page's first view, so it is already cached when a scope is chosen;
  // “Đời thứ” is counted on it so a person keeps the same number in every scope.
  const wholeGraph = useTreeGraph(treeId, null);
  const siblingOrders = useSiblingOrders(treeId);
  const partialGraph = Boolean(graph.data && isPartial(graph.data));
  const layout = useMemo(
    () => (graph.data ? layoutFamily(graph.data, siblingOrders.data ?? []) : null),
    [graph.data, siblingOrders.data],
  );
  const generations = useMemo(
    () =>
      wholeGraph.data && !isPartial(wholeGraph.data) ? treeGenerations(wholeGraph.data) : null,
    [wholeGraph.data],
  );
  const numbered = generations && generations.of.size > 0 ? generations : null;
  const nodes = graph.data?.nodes;
  const shown = (id: number | undefined) =>
    id !== undefined && nodes?.some((node) => node.id === id) ? id : null;
  // Open on the reader's own profile, else on the founder at the top of the tree.
  const fallbackFocus =
    shown(link.data?.memberId) ??
    shown(numbered?.founder?.id) ??
    layout?.people[0]?.node.id ??
    null;
  const focusId =
    focusFromUrl !== null && nodes?.some((node) => node.id === focusFromUrl)
      ? focusFromUrl
      : fallbackFocus;
  const selected = nodes?.find((node) => node.id === focusId);
  const select = (id: number) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('focus', String(id));
        return next;
      },
      { replace: true },
    );
  const sortedNodes = useMemo(
    () => [...(nodes ?? [])].sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi')),
    [nodes],
  );
  useEffect(() => {
    centerSelected(canvas.current, focusId);
  }, [focusId, layout]);
  const family = selected && graph.data ? familyOf(graph.data, selected.id) : null;
  // Under the account's key so saving a profile elsewhere refreshes this panel too.
  const detail = useQuery({
    queryKey: ['api', userId, 'tree-member', treeId, selected?.id],
    queryFn: ({ signal }) => backendWorkspaceRepository.member(selected!.id, signal),
    enabled: Boolean(selected),
    retry: false,
    staleTime: 30_000,
  });

  return (
    <div className="genealogy-page api-tree-page">
      <header className="genealogy-page-heading">
        <div>
          <h1>Cây gia phả</h1>
          <p>
            Dòng họ {clanShortName(clanName)} ·{' '}
            {graph.isPending
              ? 'Đang tải dữ liệu gia phả…'
              : graph.isError
                ? 'Chưa tải được dữ liệu gia phả'
                : `${graph.data.nodes.length}${partialGraph ? '+' : ''} thành viên · ${
                    scopeMode === 'all' && numbered ? numbered.count : (layout?.generations ?? 0)
                  } đời`}
          </p>
        </div>
        <div className="inline-actions">
          {trees.length > 1 && (
            <label className="api-tree-switch">
              <TreePine size={17} aria-hidden="true" />
              <span className="sr-only">Chọn cây gia phả</span>
              <select
                className="select"
                value={treeId}
                onChange={(event) => onTree(Number(event.target.value))}
              >
                {trees.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {owner && (
            <Link className="button button-primary" to="/members/new">
              <Plus size={17} />
              Thêm thành viên
            </Link>
          )}
        </div>
      </header>
      {graph.isPending ? (
        <PageSkeleton variant="tree" label="Đang tải cây gia phả…" heading={false} />
      ) : graph.isError ? (
        <>
          <WorkspaceProblem
            error={graph.error}
            scope="cây gia phả"
            retry={() => void graph.refetch()}
          />
          {scope && (
            <p className="api-tree-scope-reset">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setScopeMode('all')}
              >
                Xem toàn bộ cây
              </button>
            </p>
          )}
        </>
      ) : graph.data.nodes.length === 0 ? (
        <EmptyState
          title="Chưa có thành viên"
          description="Thêm một thành viên để bắt đầu cây gia phả."
          action={
            owner ? (
              <Link className="button button-primary" to="/members/new">
                Thêm thành viên
              </Link>
            ) : undefined
          }
        />
      ) : (
        <section className="genealogy-workspace card">
          <div className="genealogy-toolbar">
            <label className="genealogy-search" htmlFor="api-tree-focus">
              <Search size={17} />
              <select
                className="select"
                aria-label="Tìm thành viên trên cây"
                id="api-tree-focus"
                value={selected?.id ?? ''}
                onChange={(event) => event.target.value && select(Number(event.target.value))}
              >
                <option value="">Tìm theo tên thành viên…</option>
                {sortedNodes.map((node) => (
                  <option value={node.id} key={node.id}>
                    {node.fullName} · {lifeYears(node)}
                  </option>
                ))}
              </select>
            </label>
            <span className="genealogy-clan-label">{treeName}</span>
            <div className="genealogy-canvas-actions">
              <label className="api-tree-scope">
                <span className="sr-only">Phạm vi hiển thị</span>
                <select
                  className="select"
                  value={scopeMode}
                  onChange={(event) => setScopeMode(event.target.value as typeof scopeMode)}
                >
                  <option value="all">Toàn bộ cây</option>
                  <option value="FAMILY" disabled={!selected}>
                    Gia đình quanh người đang chọn
                  </option>
                  <option value="ANCESTORS" disabled={!selected}>
                    Tổ tiên của người đang chọn
                  </option>
                  <option value="DESCENDANTS" disabled={!selected}>
                    Hậu duệ của người đang chọn
                  </option>
                </select>
              </label>
              {scopeMode !== 'all' && (
                <label className="api-tree-scope api-tree-depth">
                  <span className="sr-only">Số đời hiển thị</span>
                  <select
                    className="select"
                    value={depth}
                    onChange={(event) => setDepth(Number(event.target.value))}
                  >
                    {[1, 2, 3, 5, 8].map((value) => (
                      <option key={value} value={value}>
                        {value} đời
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="genealogy-zoom">
                <button
                  type="button"
                  aria-label="Thu nhỏ cây"
                  disabled={zoom <= 0.3}
                  onClick={() =>
                    setZoom((value) => Math.max(0.3, Math.round((value - 0.1) * 10) / 10))
                  }
                >
                  <Minus size={15} />
                </button>
                <span>{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  aria-label="Phóng to cây"
                  disabled={zoom >= 1.5}
                  onClick={() =>
                    setZoom((value) => Math.min(1.5, Math.round((value + 0.1) * 10) / 10))
                  }
                >
                  <Plus size={15} />
                </button>
              </div>
              <button
                className="genealogy-fit"
                type="button"
                onClick={() => {
                  const viewport = canvas.current;
                  if (!viewport || !layout) return;
                  const style = getComputedStyle(viewport);
                  const width =
                    viewport.clientWidth -
                    parseFloat(style.paddingLeft) -
                    parseFloat(style.paddingRight);
                  const height =
                    viewport.clientHeight -
                    parseFloat(style.paddingTop) -
                    parseFloat(style.paddingBottom);
                  const next = Math.min(1, width / layout.width, height / layout.height);
                  setZoom(Math.max(0.15, Math.floor(next * 100) / 100));
                  viewport.scrollTo({ left: 0, top: 0, behavior: scrollBehavior() });
                }}
              >
                <Maximize size={15} />
                Vừa màn hình
              </button>
              <button
                className="genealogy-center"
                type="button"
                aria-label="Đưa về người đang chọn"
                onClick={() => centerSelected(canvas.current, focusId)}
              >
                <Crosshair size={16} />
              </button>
            </div>
          </div>
          <div className="genealogy-context-bar">
            <span>
              <GitFork size={18} />
              <strong>
                {scopeMode === 'all'
                  ? 'Toàn bộ gia phả'
                  : scopeMode === 'ANCESTORS'
                    ? 'Tổ tiên'
                    : scopeMode === 'DESCENDANTS'
                      ? 'Hậu duệ'
                      : 'Gia đình'}
              </strong>
            </span>
            <p role="status" aria-atomic="true">
              Đang chọn: <strong>{selected?.fullName ?? 'Chưa chọn thành viên'}</strong>
            </p>
            <details>
              <summary>
                <Info size={15} />
                Cách đọc sơ đồ
              </summary>
              <p>
                Vợ chồng đứng cạnh nhau, nối bằng biểu tượng trái tim; một người có thể có nhiều
                cuộc hôn phối. Mỗi người con được nối từ đúng cặp cha mẹ đã ghi nhận và xếp theo thứ
                bậc anh em. Nét đứt là quan hệ nuôi dưỡng hoặc pháp lý. Người thuộc hai gia đình
                (như con gái đã lấy chồng) có thẻ đầy đủ ở một nơi; nơi còn lại là thẻ viền đứt, bấm
                vào để tới thẻ đầy đủ.
                {numbered?.founder &&
                  ` “Đời thứ” tính từ ${numbered.founder.fullName}, người đứng đầu cây; người kết hôn vào dòng họ mang đời của vợ hoặc chồng, còn gia đình bên thông gia không đánh số đời.`}
              </p>
            </details>
          </div>
          <div className="genealogy-body">
            <div className="genealogy-canvas-area">
              <div className="genealogy-legend">
                <span>
                  <i />
                  Huyết thống
                </span>
                <span className="api-legend-marriage">
                  <i />
                  Hôn phối
                </span>
                <span className="api-legend-adoptive">
                  <i />
                  Nuôi dưỡng
                </span>
                {layout && layout.coParents.length > 0 && (
                  <span className="api-legend-coparent">
                    <i />
                    Chưa ghi nhận hôn phối
                  </span>
                )}
                {layout && layout.references.length > 0 && (
                  <span className="api-legend-reference">
                    <i />
                    Đã có ở nhánh khác
                  </span>
                )}
                <span className="api-legend-alive">
                  <b />
                  Đang sống
                </span>
                <span className="api-legend-deceased">
                  <b />
                  Đã mất
                </span>
              </div>
              <div className="api-tree-stage">
                <div
                  ref={canvas}
                  className={`genealogy-scroll${isPanning ? ' genealogy-scroll--panning' : ''}${
                    updating ? ' genealogy-scroll--updating' : ''
                  }`}
                  role="region"
                  tabIndex={0}
                  aria-label="Sơ đồ gia phả"
                  aria-describedby="api-tree-canvas-hint"
                  aria-busy={updating}
                  onPointerDown={(event) => {
                    if (
                      event.button !== 0 ||
                      event.pointerType === 'touch' ||
                      (event.target as Element).closest('button, a')
                    )
                      return;
                    drag.current = {
                      x: event.clientX,
                      y: event.clientY,
                      left: event.currentTarget.scrollLeft,
                      top: event.currentTarget.scrollTop,
                    };
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setIsPanning(true);
                  }}
                  onPointerMove={(event) => {
                    if (!drag.current) return;
                    event.currentTarget.scrollLeft =
                      drag.current.left + drag.current.x - event.clientX;
                    event.currentTarget.scrollTop =
                      drag.current.top + drag.current.y - event.clientY;
                  }}
                  onPointerUp={(event) => {
                    drag.current = null;
                    if (event.currentTarget.hasPointerCapture(event.pointerId))
                      event.currentTarget.releasePointerCapture(event.pointerId);
                    setIsPanning(false);
                  }}
                  onLostPointerCapture={() => {
                    drag.current = null;
                    setIsPanning(false);
                  }}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return;
                    const directions: Record<string, [number, number]> = {
                      ArrowLeft: [-80, 0],
                      ArrowRight: [80, 0],
                      ArrowUp: [0, -80],
                      ArrowDown: [0, 80],
                    };
                    const direction = directions[event.key];
                    if (!direction) return;
                    event.preventDefault();
                    event.currentTarget.scrollBy({
                      left: direction[0],
                      top: direction[1],
                      behavior: scrollBehavior(),
                    });
                  }}
                >
                  {layout && (
                    <ApiFamilyCanvas
                      layout={layout}
                      focusId={focusId}
                      onSelect={select}
                      zoom={zoom}
                      generations={numbered?.of ?? null}
                    />
                  )}
                </div>
                {updating && (
                  <p className="api-tree-updating" role="status">
                    <LoaderCircle className="spin" size={15} aria-hidden="true" />
                    Đang cập nhật sơ đồ…
                  </p>
                )}
              </div>
              <p className="genealogy-canvas-hint" id="api-tree-canvas-hint">
                Chọn thành viên để xem hồ sơ · Kéo nền hoặc dùng phím mũi tên để di chuyển cây
              </p>
            </div>
            <aside className="genealogy-member-panel">
              {selected ? (
                <>
                  <div className="genealogy-selected-avatar">
                    <Avatar name={selected.fullName} size="lg" />
                    <h2>{selected.fullName}</h2>
                    <p>{lifeYears(selected)}</p>
                    <div className="inline-actions">
                      {numbered?.of.has(selected.id) && (
                        <Badge tone="gold">Đời thứ {numbered.of.get(selected.id)}</Badge>
                      )}
                      <Badge tone={selected.lifeStatus === 'ALIVE' ? 'green' : 'neutral'}>
                        {lifeLabels[selected.lifeStatus]}
                      </Badge>
                      {link.data?.memberId === selected.id && (
                        <Badge tone="gold">Hồ sơ của bạn</Badge>
                      )}
                      {selected.archived && <Badge tone="neutral">Đã lưu trữ</Badge>}
                    </div>
                  </div>
                  <div className="genealogy-panel-facts">
                    <h3>Thông tin gia đình</h3>
                    <dl>
                      {(['FATHER', 'MOTHER'] as const).map((role) => {
                        const parent = family?.parents.find((item) => item.edge.role === role);
                        return (
                          <div key={role}>
                            <dt>{role === 'FATHER' ? 'Cha' : 'Mẹ'}</dt>
                            <dd>
                              {parent ? (
                                <button type="button" onClick={() => select(parent.node.id)}>
                                  {parent.node.fullName}
                                  {parent.edge.kind && parent.edge.kind !== 'BIOLOGICAL'
                                    ? ' (nuôi)'
                                    : ''}
                                </button>
                              ) : (
                                'Chưa ghi nhận'
                              )}
                            </dd>
                          </div>
                        );
                      })}
                      {family?.parents.some(
                        (item) => (item.edge.role ?? 'UNSPECIFIED') === 'UNSPECIFIED',
                      ) && (
                        <div>
                          <dt>Cha/mẹ khác</dt>
                          <dd>
                            {family.parents
                              .filter((item) => (item.edge.role ?? 'UNSPECIFIED') === 'UNSPECIFIED')
                              .map((item) => item.node.fullName)
                              .join(', ')}
                          </dd>
                        </div>
                      )}
                      <div>
                        <dt>Vợ / chồng</dt>
                        <dd>
                          {family?.partners.length
                            ? family.partners.map((item, index) => (
                                <span key={item.edge.id}>
                                  {index > 0 && ', '}
                                  <button type="button" onClick={() => select(item.node.id)}>
                                    {item.node.fullName}
                                  </button>
                                  {item.edge.partnershipState &&
                                    item.edge.partnershipState !== 'ACTIVE' &&
                                    item.edge.partnershipState !== 'UNKNOWN' &&
                                    ` (${partnerStates[item.edge.partnershipState]?.toLowerCase()})`}
                                </span>
                              ))
                            : 'Chưa ghi nhận'}
                        </dd>
                      </div>
                      <div>
                        <dt>Con</dt>
                        <dd>
                          {family?.children.length
                            ? family.children.map((item, index) => (
                                <span key={item.edge.id}>
                                  {index > 0 && ', '}
                                  <button type="button" onClick={() => select(item.node.id)}>
                                    {item.node.fullName}
                                  </button>
                                </span>
                              ))
                            : 'Chưa ghi nhận'}
                        </dd>
                      </div>
                      <div>
                        <dt>Quê quán</dt>
                        <dd>
                          {detail.isPending ? 'Đang tải…' : detail.data?.hometown || 'Chưa bổ sung'}
                        </dd>
                      </div>
                      {detail.data?.deathAnniversary && (
                        <div>
                          <dt>Ngày giỗ</dt>
                          <dd>{formatGenealogyDate(detail.data.deathAnniversary)}</dd>
                        </div>
                      )}
                      {detail.data?.generationLevel != null &&
                        detail.data.generationLevel !== numbered?.of.get(selected.id) && (
                          <div>
                            <dt>Đời ghi trong hồ sơ</dt>
                            <dd>Đời thứ {detail.data.generationLevel}</dd>
                          </div>
                        )}
                    </dl>
                  </div>
                  <Link className="button button-primary" to={`/members/${selected.id}`}>
                    Xem hồ sơ chi tiết
                    <ArrowRight size={16} />
                  </Link>
                  <Link
                    className="button button-secondary"
                    to={`/relationships?from=${selected.id}`}
                  >
                    <Users size={17} />
                    Tìm quan hệ
                  </Link>
                  {owner && (
                    <Link className="button button-ghost" to={`/members/${selected.id}/edit`}>
                      <Pencil size={16} />
                      Chỉnh sửa hồ sơ
                    </Link>
                  )}
                </>
              ) : (
                <div className="genealogy-panel-empty">
                  <Users size={32} />
                  <p>Chọn một thành viên trên cây để xem hồ sơ và các mối quan hệ.</p>
                </div>
              )}
            </aside>
          </div>
          {(partialGraph || (layout && layout.otherRelations > 0)) && (
            <p className="genealogy-note">
              <Info size={16} aria-hidden="true" />
              {[
                partialGraph &&
                  'Sơ đồ chỉ hiển thị một phần cây gia phả; hãy chọn một người và phạm vi “quanh người đang chọn” để xem chi tiết.',
                layout &&
                  layout.otherRelations > 0 &&
                  `${layout.otherRelations} quan hệ khác (giám hộ, ghi nhận anh chị em…) xem trong hồ sơ chi tiết.`,
              ]
                .filter(Boolean)
                .join(' ')}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function NoTree({ owner, clanName }: { owner: boolean; clanName: string }) {
  const { clanId, userId, setTreeId } = useActiveClan();
  const client = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError(null);
    try {
      const tree = await backendWorkspaceRepository.createTree(
        clanId,
        String(form.get('name') ?? ''),
        String(form.get('description') ?? '') || undefined,
      );
      await client.invalidateQueries({ queryKey: apiKeys.access(userId, clanId) });
      setTreeId(tree.id);
    } catch (reason) {
      setError(reason);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="genealogy-page api-tree-page">
      <header className="genealogy-page-heading">
        <div>
          <h1>Cây gia phả</h1>
          <p>Dòng họ {clanShortName(clanName)} chưa có cây gia phả</p>
        </div>
      </header>
      {owner ? (
        <section className="card api-tree-create">
          <span className="api-tree-create-icon" aria-hidden="true">
            <TreePine size={28} />
          </span>
          <div>
            <h2>Lập cây gia phả đầu tiên</h2>
            <p>
              Một dòng họ có thể có nhiều cây, ví dụ bên nội và bên ngoại, hoặc từng chi. Sau khi
              tạo cây, hãy thêm hồ sơ các đời và nối quan hệ cha mẹ, hôn phối.
            </p>
            <form className="api-tree-create-form" onSubmit={(event) => void create(event)}>
              <label className="field">
                Tên cây gia phả
                <input
                  className="input"
                  name="name"
                  required
                  minLength={2}
                  maxLength={255}
                  placeholder="Ví dụ: Gia phả chi trưởng"
                  disabled={saving}
                />
              </label>
              <label className="field">
                Mô tả ngắn
                <input
                  className="input"
                  name="description"
                  maxLength={2000}
                  placeholder="Ví dụ: Bốn đời từ cụ tổ chi trưởng"
                  disabled={saving}
                />
              </label>
              <button className="button button-primary" type="submit" disabled={saving}>
                <Plus size={17} />
                {saving ? 'Đang tạo…' : 'Tạo cây gia phả'}
              </button>
            </form>
            {error !== null && <WorkspaceProblem error={error} scope="cây gia phả" compact />}
          </div>
        </section>
      ) : (
        <EmptyState
          title="Dòng họ chưa có cây gia phả"
          description="Quản trị viên dòng họ sẽ tạo cây gia phả và thêm hồ sơ các đời. Bạn có thể quay lại sau."
        />
      )}
    </div>
  );
}
