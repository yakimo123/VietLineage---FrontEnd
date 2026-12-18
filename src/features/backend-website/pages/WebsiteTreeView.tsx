import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeftRight,
  ExternalLink,
  GitFork,
  ListTree,
  Maximize,
  Minus,
  Plus,
  Search,
} from 'lucide-react';
import { EmptyState } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { useSiblingOrders, useTreeGraph } from '@/features/backend-genealogy/queries';
import { drawingWidth, layoutFamily } from '@/features/backend-genealogy/family-layout';
import { treeGenerations } from '@/features/backend-genealogy/generations';
import { bloodlineToFounder } from '@/features/backend-genealogy/bloodline';
import { lifeYears } from '@/features/backend-genealogy/lineage';
import { filterTreeGraph } from '@/features/backend-genealogy/tree-filter';
import { ApiFamilyCanvas, memberDomId } from '@/features/backend-genealogy/ApiFamilyCanvas';
import { TreeDirectoryView } from '@/features/backend-genealogy/TreeDirectoryView';
import { TreeKinshipBar } from '@/features/backend-genealogy/TreeKinshipBar';
import type { BackendEdge } from '@/features/backend-workspace/model';
import { WebsiteMemberView } from './WebsiteMemberView';
import '@/features/genealogy/genealogy.css';
import '@/features/backend-genealogy/api-tree.css';

const noEdges: BackendEdge[] = [];

export function WebsiteTreeView({
  memberId,
  onSelectMember,
  onClearMember,
  selectedTreeIds,
}: {
  memberId: number | null;
  onSelectMember: (id: number) => void;
  onClearMember: () => void;
  selectedTreeIds: number[] | null;
}) {
  const { userId, tree: currentTree, trees: clanTrees, setTreeId, isOwner } = useActiveClan();
  const trees =
    selectedTreeIds === null
      ? clanTrees
      : selectedTreeIds.flatMap((id) => clanTrees.filter((item) => item.id === id));
  const tree = trees.find((item) => item.id === currentTree?.id) ?? trees[0];
  const treeId = tree?.id;
  const graph = useTreeGraph(treeId, null);
  const siblingOrders = useSiblingOrders(treeId ?? 0);

  const [viewMode, setViewMode] = useState<'diagram' | 'directory'>('diagram');
  const viewGlide = useGlide<HTMLDivElement>(viewMode);
  const [hideSpouses, setHideSpouses] = useState(false);
  const [maxGeneration, setMaxGeneration] = useState<number | null>(null);
  const [kinshipOpen, setKinshipOpen] = useState(false);
  const [kinshipFrom, setKinshipFrom] = useState<number | null>(null);
  const [kinshipTo, setKinshipTo] = useState<number | null>(null);
  const [focusId, setFocusId] = useState<number | null>(null);
  const [zoom, setZoom] = useState(0.85);
  const [isPanning, setIsPanning] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const fittedRef = useRef<string>('');

  const generations = useMemo(
    () => (graph.data ? treeGenerations(graph.data) : null),
    [graph.data],
  );
  const numbered = generations && generations.of.size > 0 ? generations : null;

  const filtered = useMemo(
    () =>
      graph.data ? filterTreeGraph(graph.data, numbered, { hideSpouses, maxGeneration }) : null,
    [graph.data, numbered, hideSpouses, maxGeneration],
  );
  const activeGraph = filtered?.graph ?? graph.data;

  // Trimmed to the drawing so a small tree can sit in the middle of the frame.
  const layout = useMemo(() => {
    if (!activeGraph) return null;
    const drawn = layoutFamily(activeGraph, siblingOrders.data ?? []);
    return { ...drawn, width: drawingWidth(drawn) };
  }, [activeGraph, siblingOrders.data]);

  const activeFocusId = focusId ?? numbered?.founder?.id ?? layout?.people[0]?.node.id ?? null;

  const bloodline = useMemo(() => {
    if (!numbered || activeFocusId === null || !activeGraph) return null;
    const line = bloodlineToFounder(
      activeGraph,
      { of: numbered.of, joined: numbered.joined, founderId: numbered.founder?.id ?? null },
      activeFocusId,
    );
    return line.steps.length ? line : null;
  }, [numbered, activeFocusId, activeGraph]);

  const sortedNodes = useMemo(
    () => [...(graph.data?.nodes ?? [])].sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi')),
    [graph.data],
  );

  const stats = useMemo(() => {
    const list = activeGraph?.nodes ?? [];
    const male = list.filter((n) => n.gender === 'MALE').length;
    const female = list.filter((n) => n.gender === 'FEMALE').length;
    const unknown = Math.max(0, list.length - male - female);
    const gens = numbered
      ? maxGeneration !== null
        ? Math.min(numbered.count, maxGeneration)
        : numbered.count
      : (layout?.generations ?? 0);
    return { total: list.length, male, female, unknown, gens };
  }, [activeGraph, numbered, maxGeneration, layout]);

  const fitCanvas = (readableInitial = false) => {
    const viewport = scrollRef.current;
    if (!viewport || !layout) return;
    const availableW = Math.max(240, viewport.clientWidth - 40);
    const availableH = Math.max(260, viewport.clientHeight - 40);
    // Initial view fits horizontally with a readable floor; manual fit also stays >= 0.55 so card
    // names remain >= 11px on screen (P1-12).
    const next = readableInitial
      ? Math.max(0.68, Math.min(1, availableW / layout.width))
      : Math.max(0.55, Math.min(1, availableW / layout.width, availableH / layout.height));
    const rounded = Math.floor(next * 100) / 100;
    setZoom(rounded);
    requestAnimationFrame(() => {
      const box = scrollRef.current;
      if (!box) return;
      const founderId = numbered?.founder?.id;
      const founderEl = founderId ? document.getElementById(memberDomId(founderId)) : null;
      if (readableInitial && founderEl) {
        const vRect = box.getBoundingClientRect();
        const eRect = founderEl.getBoundingClientRect();
        box.scrollTo({
          left: Math.max(
            0,
            box.scrollLeft + eRect.left - vRect.left - box.clientWidth / 2 + eRect.width / 2,
          ),
          top: 0,
        });
      } else {
        box.scrollTo({ left: 0, top: 0 });
      }
    });
  };

  // Auto-fit once per tree + filter state so the diagram greets the reader readable and centered.
  const fitKey = `${treeId}:${hideSpouses}:${maxGeneration}:${layout?.width ?? 0}`;
  useEffect(() => {
    if (viewMode !== 'diagram' || !layout || memberId !== null) return;
    if (fittedRef.current === fitKey) return;
    const frame = requestAnimationFrame(() => {
      if (!scrollRef.current || scrollRef.current.clientWidth <= 0) return;
      fittedRef.current = fitKey;
      fitCanvas(true);
    });
    return () => cancelAnimationFrame(frame);
  });

  const centerOn = (id: number) => {
    setFocusId(id);
    requestAnimationFrame(() => {
      const viewport = scrollRef.current;
      const el = document.getElementById(memberDomId(id));
      if (!viewport || !el) return;
      const vRect = viewport.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      viewport.scrollTo({
        left: Math.max(
          0,
          viewport.scrollLeft +
            eRect.left -
            vRect.left -
            viewport.clientWidth / 2 +
            eRect.width / 2,
        ),
        top: Math.max(
          0,
          viewport.scrollTop + eRect.top - vRect.top - viewport.clientHeight / 2 + eRect.height / 2,
        ),
        behavior: 'smooth',
      });
    });
  };

  // Back from a profile, the diagram returns to the person just read instead of its top-left corner.
  const openedMember = useRef<number | null>(null);
  useEffect(() => {
    if (memberId !== null) {
      openedMember.current = memberId;
      return;
    }
    const id = openedMember.current;
    openedMember.current = null;
    if (id !== null && viewMode === 'diagram') centerOn(id);
    // Only the profile closing matters here; centerOn and viewMode are read at that moment.
  }, [memberId]);

  const handleCardClick = (id: number) => {
    if (kinshipOpen) {
      if (kinshipFrom === null || (kinshipFrom !== null && kinshipTo !== null)) {
        setKinshipFrom(id);
        setKinshipTo(null);
      } else if (id === kinshipFrom) {
        setKinshipFrom(null);
      } else {
        setKinshipTo(id);
      }
      return;
    }
    setFocusId(id);
    onSelectMember(id);
  };

  if (!treeId) {
    return (
      <section className="api-clan-site-block">
        <div className="card api-clan-site-empty">
          <EmptyState
            title={
              selectedTreeIds === null
                ? 'Dòng họ chưa khởi tạo phả đồ'
                : 'Chưa chọn phả đồ cho trang'
            }
            description={
              selectedTreeIds === null
                ? 'Hãy tạo cây gia phả trong không gian quản lý để hiển thị sơ đồ trực tiếp tại đây.'
                : 'Chủ dòng họ có thể chọn cây gia phả trong phần chỉnh sửa trang.'
            }
            action={
              <Link className="button button-primary" to="/tree">
                <GitFork size={16} aria-hidden="true" />
                Mở mục Cây gia phả
              </Link>
            }
          />
        </div>
      </section>
    );
  }

  if (graph.isPending) {
    return (
      <section className="api-clan-site-block">
        <WorkspaceSkeleton rows={4} label="Đang dựng phả đồ dòng họ…" />
      </section>
    );
  }

  if (graph.isError) {
    return (
      <section className="api-clan-site-block">
        <WorkspaceProblem
          error={graph.error}
          scope="phả đồ dòng họ"
          compact
          retry={() => void graph.refetch()}
        />
      </section>
    );
  }

  if (graph.data.nodes.length === 0) {
    return (
      <section className="api-clan-site-block">
        <div className="card api-clan-site-empty">
          <EmptyState
            title="Phả đồ chưa có thành viên"
            description="Thêm thành viên đầu tiên trong mục Cây gia phả để phả đồ hiện ra trên website dòng họ."
            action={
              <Link className="button button-primary" to="/tree">
                <GitFork size={16} aria-hidden="true" />
                Thêm thành viên đầu tiên
              </Link>
            }
          />
        </div>
      </section>
    );
  }

  if (memberId !== null) {
    return (
      <WebsiteMemberView
        treeId={treeId}
        memberId={memberId}
        graph={graph.data}
        generations={numbered}
        onBackToTree={onClearMember}
        onOpenMember={onSelectMember}
        onStartKinship={(id) => {
          setKinshipOpen(true);
          setKinshipFrom(id);
          setKinshipTo(null);
          onClearMember();
        }}
      />
    );
  }

  const kinshipPair = kinshipOpen ? { fromId: kinshipFrom, toId: kinshipTo } : null;

  return (
    <section className="api-clan-site-block api-clan-tree-section" aria-label="Phả đồ dòng họ">
      <div className="api-clan-tree-top">
        <div className="api-clan-tree-selector-row">
          {trees.length > 1 ? (
            <label className="api-clan-tree-picker">
              <span>Chọn phả đồ</span>
              <select
                className="select"
                value={treeId}
                onChange={(event) => setTreeId(Number(event.target.value))}
              >
                {trees.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="api-clan-tree-heading">
              <GitFork size={18} aria-hidden="true" />
              <h2>{tree.name}</h2>
            </div>
          )}
        </div>

        <aside className="api-clan-tree-stats-box" aria-label="Thống kê phả đồ">
          <strong>Thống kê phả đồ</strong>
          <span>
            Tổng: <b>{stats.total} thành viên</b> ({stats.male} nam, {stats.female} nữ
            {stats.unknown > 0 ? `, ${stats.unknown} chưa rõ` : ''})
          </span>
          <span>
            Thế hệ: <b>{stats.gens} đời</b>
          </span>
        </aside>
      </div>

      <div className="api-clan-tree-controls">
        <label className="api-clan-tree-search">
          <Search size={15} aria-hidden="true" />
          <select
            className="select"
            aria-label="Tìm thành viên trên phả đồ"
            value={activeFocusId ?? ''}
            onChange={(event) => {
              const id = Number(event.target.value);
              if (!id) return;
              if (viewMode === 'directory') setViewMode('diagram');
              setZoom((z) => (z < 0.75 ? 0.9 : z));
              centerOn(id);
            }}
          >
            <option value="">Tìm theo tên thành viên…</option>
            {sortedNodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.fullName} · {lifeYears(node)}
              </option>
            ))}
          </select>
        </label>

        <div
          ref={viewGlide.ref}
          className="api-tree-view-switch"
          role="group"
          aria-label="Chế độ xem phả đồ"
        >
          <button
            type="button"
            aria-pressed={viewMode === 'diagram'}
            onClick={() => setViewMode('diagram')}
          >
            <GitFork size={14} aria-hidden="true" />
            Sơ đồ
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'directory'}
            onClick={() => setViewMode('directory')}
          >
            <ListTree size={14} aria-hidden="true" />
            Thư mục
          </button>
          {viewGlide.pill}
        </div>

        {numbered && numbered.count >= 2 && (
          <label className="api-clan-tree-pill-select">
            <span className="sr-only">Giới hạn hiển thị số đời</span>
            <select
              aria-label="Giới hạn hiển thị số đời"
              value={maxGeneration ?? ''}
              onChange={(event) =>
                setMaxGeneration(event.target.value ? Number(event.target.value) : null)
              }
            >
              <option value="">Giới hạn hiển thị: Tất cả</option>
              {Array.from({ length: Math.min(numbered.count, 10) - 1 }, (_, idx) => idx + 2).map(
                (gen) => (
                  <option key={gen} value={gen}>
                    Đến Đời {gen}
                  </option>
                ),
              )}
            </select>
          </label>
        )}

        <button
          type="button"
          className={`api-clan-tree-pill-btn${kinshipOpen ? ' is-active' : ''}`}
          aria-pressed={kinshipOpen}
          onClick={() => setKinshipOpen((open) => !open)}
        >
          <ArrowLeftRight size={14} aria-hidden="true" />
          Quan hệ xưng hô
        </button>

        <label className={`api-clan-tree-checkbox${hideSpouses ? ' is-active' : ''}`}>
          <input
            type="checkbox"
            checked={hideSpouses}
            onChange={(event) => setHideSpouses(event.target.checked)}
          />
          <span>
            Ẩn hôn phối
            {hideSpouses && filtered?.hiddenSpouses ? ` (${filtered.hiddenSpouses})` : ''}
          </span>
        </label>

        {viewMode === 'diagram' && (
          <div className="api-clan-tree-zoom">
            <button
              type="button"
              aria-label="Thu nhỏ phả đồ"
              disabled={zoom <= 0.55}
              onClick={() => setZoom((z) => Math.max(0.55, Math.round((z - 0.1) * 10) / 10))}
            >
              <Minus size={14} />
            </button>
            <span>{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              aria-label="Phóng to phả đồ"
              disabled={zoom >= 1.4}
              onClick={() => setZoom((z) => Math.min(1.4, Math.round((z + 0.1) * 10) / 10))}
            >
              <Plus size={14} />
            </button>
            <button
              type="button"
              className="api-clan-tree-fit"
              aria-label="Vừa khung phả đồ"
              onClick={() => fitCanvas(false)}
            >
              <Maximize size={13} aria-hidden="true" />
              Vừa khung
            </button>
          </div>
        )}

        {isOwner && (
          <Link className="api-clan-tree-manage" to="/tree">
            <ExternalLink size={13} aria-hidden="true" />
            Quản lý phả đồ
          </Link>
        )}
      </div>

      {kinshipOpen && (
        <div className="api-clan-tree-kinship-wrap">
          <TreeKinshipBar
            userId={userId}
            treeId={treeId}
            nodes={sortedNodes}
            edges={graph.data?.edges ?? noEdges}
            generations={numbered}
            fromId={kinshipFrom}
            toId={kinshipTo}
            onPickFrom={setKinshipFrom}
            onPickTo={setKinshipTo}
            onSwap={() => {
              setKinshipFrom(kinshipTo);
              setKinshipTo(kinshipFrom);
            }}
            onReset={() => {
              setKinshipFrom(null);
              setKinshipTo(null);
            }}
            onClose={() => setKinshipOpen(false)}
          />
        </div>
      )}

      <div className="api-clan-tree-stage">
        {viewMode === 'directory' ? (
          <TreeDirectoryView
            graph={graph.data}
            generations={numbered}
            filters={{ hideSpouses, maxGeneration }}
            focusId={activeFocusId}
            kinshipPair={kinshipPair}
            onSelect={handleCardClick}
            onShowOnDiagram={(id) => {
              setViewMode('diagram');
              setZoom((z) => (z < 0.75 ? 0.9 : z));
              centerOn(id);
            }}
          />
        ) : (
          <div
            ref={scrollRef}
            className={`genealogy-scroll api-clan-tree-scroll${
              isPanning ? ' genealogy-scroll--panning' : ''
            }`}
            style={{ '--website-tree-zoom': String(zoom) } as React.CSSProperties}
            role="region"
            tabIndex={0}
            aria-label="Sơ đồ phả đồ dòng họ"
            onPointerDown={(event) => {
              if (
                event.button !== 0 ||
                event.pointerType === 'touch' ||
                (event.target as Element).closest('button, a')
              )
                return;
              dragRef.current = {
                x: event.clientX,
                y: event.clientY,
                left: event.currentTarget.scrollLeft,
                top: event.currentTarget.scrollTop,
              };
              event.currentTarget.setPointerCapture(event.pointerId);
              setIsPanning(true);
            }}
            onPointerMove={(event) => {
              if (!dragRef.current) return;
              event.currentTarget.scrollLeft =
                dragRef.current.left + dragRef.current.x - event.clientX;
              event.currentTarget.scrollTop =
                dragRef.current.top + dragRef.current.y - event.clientY;
            }}
            onPointerUp={(event) => {
              dragRef.current = null;
              if (event.currentTarget.hasPointerCapture(event.pointerId))
                event.currentTarget.releasePointerCapture(event.pointerId);
              setIsPanning(false);
            }}
            onLostPointerCapture={() => {
              dragRef.current = null;
              setIsPanning(false);
            }}
          >
            {layout && (
              <ApiFamilyCanvas
                layout={layout}
                focusId={activeFocusId}
                onSelect={handleCardClick}
                onFind={(id) => centerOn(id)}
                zoom={zoom}
                generations={numbered?.of ?? null}
                bloodline={bloodline}
                kinshipPair={kinshipPair}
              />
            )}
          </div>
        )}
        <p className="api-clan-tree-hint">
          {kinshipOpen
            ? 'Bấm lần lượt 2 thành viên trên sơ đồ để xem cách xưng hô hai chiều.'
            : 'Bấm vào bất kỳ thành viên nào để xem hồ sơ chi tiết, phu thê và con cái ngay trên trang dòng họ · Kéo nền để di chuyển sơ đồ.'}
        </p>
      </div>
    </section>
  );
}
