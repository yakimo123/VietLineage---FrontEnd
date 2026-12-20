import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { GitFork, Minus, Plus } from 'lucide-react';
import { ApiFamilyCanvas } from '@/features/backend-genealogy/ApiFamilyCanvas';
import { drawingWidth, familyOf, layoutFamily } from '@/features/backend-genealogy/family-layout';
import { labels } from '@/features/backend-genealogy/model';
import { treeGenerations } from '@/features/backend-genealogy/generations';
import { formatGenealogyDate, lifeStatusLabels } from '@/features/backend-workspace/model';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { backendWebsiteRepository as repository } from '../repository';
import { GuestMemberShareDialog } from './GuestMemberShareDialog';
import '@/features/genealogy/genealogy.css';
import '@/features/backend-genealogy/api-tree.css';

export function GuestWebsiteTree({
  slug,
  token,
  reading,
  shareable,
}: {
  slug: string;
  token?: string;
  reading: number;
  shareable: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const [sharing, setSharing] = useState(false);
  const positiveId = (value: string | null) =>
    value && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
  const treeId = positiveId(params.get('tree'));
  const memberId = positiveId(params.get('member'));
  const invalidTarget =
    (params.has('tree') && treeId === null) ||
    (params.has('member') && (memberId === null || treeId === null));
  const openMember = (id: number) => {
    if (!selected) return;
    const next = new URLSearchParams(params);
    next.set('tab', 'tree');
    next.set('tree', String(selected.id));
    next.set('member', String(id));
    setParams(next, { preventScrollReset: true });
  };
  const [zoom, setZoom] = useState(0.85);
  const detailRef = useRef<HTMLDivElement>(null);
  const trees = useQuery({
    queryKey: ['guest-trees', slug, reading],
    queryFn: ({ signal }) => repository.publicTrees(slug, token, signal),
    retry: false,
  });
  const selected =
    treeId === null ? trees.data?.[0] : trees.data?.find((tree) => tree.id === treeId);
  const graph = useQuery({
    queryKey: ['guest-tree-graph', slug, selected?.id, reading],
    queryFn: ({ signal }) => repository.publicTreeGraph(slug, selected!.id, token, signal),
    enabled: Boolean(selected),
    retry: false,
  });
  const member = useQuery({
    queryKey: ['guest-tree-member', slug, selected?.id, memberId, reading],
    queryFn: ({ signal }) =>
      repository.publicTreeMember(slug, selected!.id, memberId!, token, signal),
    enabled: Boolean(selected && memberId && !invalidTarget),
    retry: false,
  });
  // Trimmed to the drawing so a small tree can sit in the middle of the frame.
  const layout = useMemo(() => {
    if (!graph.data) return null;
    const drawn = layoutFamily(graph.data);
    return { ...drawn, width: drawingWidth(drawn) };
  }, [graph.data]);
  const generations = useMemo(
    () => (graph.data ? treeGenerations(graph.data) : null),
    [graph.data],
  );
  const family = graph.data && memberId !== null ? familyOf(graph.data, memberId) : null;
  useEffect(() => {
    if (memberId !== null) detailRef.current?.scrollIntoView({ block: 'start' });
  }, [memberId]);
  // Open each tree fitted to the frame width with the member view's readable floor (P1-12),
  // scrolled to its middle, instead of its top-left corner at a fixed 85%.
  const scrollRef = useRef<HTMLDivElement>(null);
  const fittedRef = useRef<string | null>(null);
  const selectedId = selected?.id;
  useEffect(() => {
    const box = scrollRef.current;
    if (!layout || !box || box.clientWidth <= 0) return;
    const key = `${selectedId}:${layout.width}`;
    if (fittedRef.current === key) return;
    fittedRef.current = key;
    const fit = Math.max(0.68, Math.min(1, (box.clientWidth - 40) / layout.width));
    setZoom(Math.floor(fit * 100) / 100);
    const frame = requestAnimationFrame(() =>
      box.scrollTo({ left: (box.scrollWidth - box.clientWidth) / 2, top: 0 }),
    );
    return () => cancelAnimationFrame(frame);
  }, [layout, selectedId]);

  return (
    <section
      className="api-clan-site-block api-clan-tree-section"
      aria-label="Cây gia phả công khai"
    >
      <div className="api-clan-tree-top">
        <div className="api-clan-tree-heading">
          <GitFork size={18} aria-hidden="true" />
          <h2>Phả đồ dòng họ</h2>
        </div>
        {trees.isSuccess && trees.data.length > 1 && (
          <label className="api-clan-tree-picker">
            Chọn phả đồ
            <select
              className="select"
              value={selected?.id ?? ''}
              onChange={(event) => {
                const next = new URLSearchParams(params);
                next.set('tree', event.target.value);
                next.delete('member');
                setParams(next, { preventScrollReset: true });
              }}
            >
              {trees.data.map((tree) => (
                <option key={tree.id} value={tree.id}>
                  {tree.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {trees.isPending ? (
        <WorkspaceSkeleton rows={3} label="Đang tải cây gia phả…" />
      ) : trees.isError ? (
        <WorkspaceProblem
          error={trees.error}
          scope="cây gia phả"
          retry={() => void trees.refetch()}
          compact
        />
      ) : invalidTarget || !selected ? (
        <p role="alert">
          {invalidTarget || treeId !== null
            ? 'Phả đồ hoặc hồ sơ trong liên kết không còn được chia sẻ.'
            : 'Chưa có cây gia phả nào được chia sẻ cho khách.'}
        </p>
      ) : (
        <>
          <h3>{selected.name}</h3>
          {graph.isPending ? (
            <WorkspaceSkeleton rows={3} label="Đang dựng phả đồ…" />
          ) : graph.isError ? (
            <WorkspaceProblem
              error={graph.error}
              scope="phả đồ"
              retry={() => void graph.refetch()}
            />
          ) : !graph.data.nodes.length ? (
            <p>Phả đồ chưa có hồ sơ có thể chia sẻ.</p>
          ) : (
            <>
              {graph.data.limitReached && (
                <p>Phả đồ lớn; đang hiển thị 1.000 người và tối đa 4.000 quan hệ đầu tiên.</p>
              )}
              <div className="api-clan-tree-zoom" role="group" aria-label="Phóng to phả đồ">
                <button
                  type="button"
                  aria-label="Thu nhỏ"
                  disabled={zoom <= 0.55}
                  onClick={() => setZoom((value) => Math.max(0.55, value - 0.1))}
                >
                  <Minus size={14} />
                </button>
                <span>{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  aria-label="Phóng to"
                  disabled={zoom >= 1.4}
                  onClick={() => setZoom((value) => Math.min(1.4, value + 0.1))}
                >
                  <Plus size={14} />
                </button>
              </div>
              <div className="api-clan-tree-stage">
                <div
                  ref={scrollRef}
                  className="genealogy-scroll api-clan-tree-scroll"
                  role="region"
                  tabIndex={0}
                  aria-label="Sơ đồ gia phả công khai"
                  style={{ '--website-tree-zoom': String(zoom) } as React.CSSProperties}
                >
                  {layout && (
                    <ApiFamilyCanvas
                      layout={layout}
                      focusId={memberId}
                      onSelect={openMember}
                      zoom={zoom}
                      generations={generations?.of ?? null}
                    />
                  )}
                </div>
              </div>
            </>
          )}
          {memberId !== null && (
            <div ref={detailRef} className="card api-guest-tree-member" aria-live="polite">
              {member.isPending ? (
                <p>Đang tải hồ sơ…</p>
              ) : member.isError ? (
                <p role="alert">Hồ sơ này không còn được chia sẻ trên trang dòng họ.</p>
              ) : (
                <>
                  <div className="api-guest-member-share-heading">
                    <h3>{member.data.fullName}</h3>
                    {shareable && (
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => setSharing(true)}
                      >
                        Chia sẻ QR người này
                      </button>
                    )}
                  </div>
                  {shareable && sharing && (
                    <GuestMemberShareDialog
                      name={member.data.fullName}
                      url={`${window.location.origin}/families/${encodeURIComponent(slug)}?tab=tree&tree=${selected.id}&member=${member.data.id}`}
                      onClose={() => setSharing(false)}
                    />
                  )}
                  {member.data.avatarUrl && (
                    <img src={member.data.avatarUrl} alt="" loading="lazy" />
                  )}
                  {/* The same label | value table as the member profile, not loose lines. */}
                  <dl className="api-clan-member-dl">
                    {member.data.otherNames.length > 0 && (
                      <div>
                        <dt>Tên khác</dt>
                        <dd>{member.data.otherNames.join(', ')}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Giới tính</dt>
                      <dd>{labels.gender[member.data.gender ?? 'UNKNOWN']}</dd>
                    </div>
                    <div>
                      <dt>Tình trạng</dt>
                      <dd>{lifeStatusLabels[member.data.lifeStatus]}</dd>
                    </div>
                    {member.data.generationLevel != null && (
                      <div>
                        <dt>Đời thứ</dt>
                        <dd>Đời thứ {member.data.generationLevel}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Ngày sinh</dt>
                      <dd>{formatGenealogyDate(member.data.birthDate, member.data.dateOfBirth)}</dd>
                    </div>
                    {(member.data.lifeStatus === 'DECEASED' ||
                      member.data.deathDate ||
                      member.data.dateOfDeath) && (
                      <div>
                        <dt>Ngày mất</dt>
                        <dd>
                          {formatGenealogyDate(member.data.deathDate, member.data.dateOfDeath)}
                        </dd>
                      </div>
                    )}
                    {member.data.deathAnniversary && (
                      <div>
                        <dt>Ngày giỗ</dt>
                        <dd>{formatGenealogyDate(member.data.deathAnniversary)}</dd>
                      </div>
                    )}
                    {member.data.hometown && (
                      <div>
                        <dt>Quê quán</dt>
                        <dd>{member.data.hometown}</dd>
                      </div>
                    )}
                  </dl>
                  {member.data.biography && (
                    <p className="api-guest-tree-bio">{member.data.biography}</p>
                  )}
                  {family &&
                    (
                      [
                        ['Cha mẹ', family.parents],
                        ['Phu thê', family.partners],
                        ['Con cái', family.children],
                      ] as const
                    ).map(
                      ([title, people]) =>
                        people.length > 0 && (
                          <div key={title}>
                            <h4>{title}</h4>
                            <div className="inline-actions">
                              {people.map(({ node }) => (
                                <button
                                  type="button"
                                  className="button button-secondary"
                                  key={node.id}
                                  onClick={() => openMember(node.id)}
                                >
                                  {node.fullName}
                                </button>
                              ))}
                            </div>
                          </div>
                        ),
                    )}
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
