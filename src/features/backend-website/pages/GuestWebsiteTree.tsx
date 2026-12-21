import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, Download, GitFork, Minus, Plus, Share2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { ApiFamilyCanvas } from '@/features/backend-genealogy/ApiFamilyCanvas';
import { drawingWidth, familyOf, layoutFamily } from '@/features/backend-genealogy/family-layout';
import { labels } from '@/features/backend-genealogy/model';
import { treeGenerations } from '@/features/backend-genealogy/generations';
import { formatGenealogyDate, lifeStatusLabels } from '@/features/backend-workspace/model';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { backendWebsiteRepository as repository } from '../repository';
import { copyPublicLink, useQrImage } from '@/features/public/QrImage';
import { Avatar } from '@/shared/ui';
import { shareUrl } from '@/features/backend-profile-share/repository';
import { LifeStory } from '@/features/backend-profile-share/LifeStory';
import '@/features/backend-profile-share/profile-share.css';
import '@/features/genealogy/genealogy.css';
import '@/features/backend-genealogy/api-tree.css';

function positiveId(value: string | null): number | null {
  if (!value || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

/**
 * The code and link of one shared profile, over the page. It is mounted inside the tree section, so
 * it wears the clan look's --tree-* colours; its heading is drawn like that look's banner.
 */
function GuestShareDialog({
  clan,
  name,
  link,
  ink,
  onClose,
}: {
  clan: string;
  name: string;
  link: string;
  /** The look's own dark colour, for the code itself. */
  ink?: string;
  onClose: () => void;
}) {
  const qr = useQrImage(link, ink);
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  return (
    <PanelDialog className="api-guest-share" eyebrow={clan} title="Chia sẻ hồ sơ" onClose={onClose}>
      <p className="api-guest-share-name">{name}</p>
      <div className="api-guest-share-code">
        {qr.image ? (
          <img src={qr.image} width={208} height={208} alt={`Mã QR mở hồ sơ ${name}`} />
        ) : (
          <p role="status">{qr.error || 'Đang tạo mã QR…'}</p>
        )}
      </div>
      <p>Mở camera điện thoại và quét mã</p>
      <div className="api-guest-share-link">
        <input
          aria-label="Đường dẫn hồ sơ"
          readOnly
          value={link}
          onFocus={(event) => event.currentTarget.select()}
        />
        <button
          type="button"
          onClick={() =>
            void copyPublicLink(link)
              .then(() => setCopied('yes'))
              .catch(() => setCopied('no'))
          }
        >
          {copied === 'yes' ? (
            <Check size={16} aria-hidden="true" />
          ) : (
            <Copy size={16} aria-hidden="true" />
          )}
          {copied === 'yes' ? 'Đã sao chép' : 'Sao chép'}
        </button>
      </div>
      <p className={copied === 'no' ? undefined : 'sr-only'} role="status">
        {copied === 'yes' && 'Đã sao chép liên kết.'}
        {copied === 'no' && 'Hãy chọn và sao chép liên kết trong ô phía trên.'}
      </p>
      {qr.image && (
        <a className="api-guest-share-save" href={qr.image} download="ho-so-chia-se-qr.png">
          <Download size={16} aria-hidden="true" /> Tải mã QR về máy
        </a>
      )}
    </PanelDialog>
  );
}

export function GuestWebsiteTree({
  slug,
  clan,
  look,
  token,
  reading,
}: {
  slug: string;
  /** The clan page's title. */
  clan: string;
  /** The look the page wears; a profile opened from a shared code wears it too. */
  look: string;
  token?: string;
  reading: number;
}) {
  const [params, setParams] = useSearchParams();
  const treeId = positiveId(params.get('tree'));
  const memberId = positiveId(params.get('member'));
  const [shareLink, setShareLink] = useState('');
  const sectionRef = useRef<HTMLElement>(null);
  const [shareInk, setShareInk] = useState<string>();
  const openShare = (path: string) => {
    const painted = sectionRef.current && getComputedStyle(sectionRef.current);
    const dark = painted?.getPropertyValue('--tree-focus-bg').trim() ?? '';
    setShareInk(/^#[0-9a-f]{6}$/i.test(dark) ? dark : undefined);
    // A public site also names itself, so the profile keeps wearing the clan's current look. A site
    // opened with an access code stays unnamed: its address is not for whoever gets the link.
    const named = token ? '' : `&ho=${encodeURIComponent(slug)}`;
    setShareLink(`${shareUrl(path)}?mau=${look}${named}`);
  };
  const selectMember = (id: number | null) => {
    const next = new URLSearchParams(params);
    next.set('tab', 'tree');
    if (id === null) next.delete('member');
    else next.set('member', String(id));
    setShareLink('');
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const [zoom, setZoom] = useState(0.85);
  const detailRef = useRef<HTMLDivElement>(null);
  const trees = useQuery({
    queryKey: ['guest-trees', slug, reading],
    queryFn: ({ signal }) => repository.publicTrees(slug, token, signal),
    retry: false,
  });
  const selected = trees.data?.find((tree) => tree.id === treeId) ?? trees.data?.[0];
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
    enabled: Boolean(selected && memberId),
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
  const scrollRef = useRef<HTMLDivElement>(null);
  const fittedRef = useRef<string | null>(null);
  const selectedId = selected?.id;
  const founder = generations?.founder?.id;
  useEffect(() => {
    const box = scrollRef.current;
    if (!layout || !box || box.clientWidth <= 0) return;
    const key = `${selectedId}:${layout.width}`;
    if (fittedRef.current === key) return;
    fittedRef.current = key;
    const fit = Math.max(0.68, Math.min(1, (box.clientWidth - 40) / layout.width));
    setZoom(Math.floor(fit * 100) / 100);
    const frame = requestAnimationFrame(() => {
      const first =
        box.querySelector<HTMLElement>('[data-person-id="' + founder + '"]') ??
        box.querySelector<HTMLElement>('[data-person-id]');
      const rect = first?.getBoundingClientRect();
      box.scrollTo({
        left: rect
          ? box.scrollLeft +
            rect.left -
            box.getBoundingClientRect().left +
            (rect.width - box.clientWidth) / 2
          : 0,
        top: 0,
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      fittedRef.current = null;
    };
  }, [layout, selectedId, founder]);

  return (
    <section
      ref={sectionRef}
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
                setShareLink('');
                setParams(next, { replace: true, preventScrollReset: true });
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
      ) : !selected ? (
        <p>Chưa có cây gia phả nào được chia sẻ cho khách.</p>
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
                      onSelect={selectMember}
                      zoom={zoom}
                      generations={generations?.of ?? null}
                    />
                  )}
                </div>
              </div>
            </>
          )}
          {memberId !== null && (
            <div
              ref={detailRef}
              className="api-guest-tree-member shared-sheet-scope"
              aria-live="polite"
            >
              {member.isPending ? (
                <p className="card api-guest-tree-member-state">Đang tải hồ sơ…</p>
              ) : member.isError ? (
                <div className="card api-guest-tree-member-state">
                  <WorkspaceProblem
                    error={member.error}
                    scope="hồ sơ"
                    retry={() => void member.refetch()}
                  />
                </div>
              ) : (
                <article className="shared-sheet">
                  <div className="shared-profile-portrait">
                    <Avatar name={member.data.fullName} src={member.data.avatarUrl} />
                  </div>
                  <div className="api-guest-tree-member-heading">
                    <h3>{member.data.fullName}</h3>
                    {member.data.sharePath && (
                      <button
                        type="button"
                        className="button button-secondary"
                        aria-label={`Chia sẻ hồ sơ ${member.data.fullName}`}
                        onClick={() => openShare(member.data.sharePath!)}
                      >
                        <Share2 size={16} aria-hidden="true" /> Chia sẻ
                      </button>
                    )}
                  </div>
                  <dl className="shared-profile-facts is-wrapping">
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
                        <dd>{member.data.generationLevel}</dd>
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
                  {family &&
                    family.parents.length + family.partners.length + family.children.length > 0 && (
                      <div className="shared-sheet-kin">
                        {(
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
                                      onClick={() => selectMember(node.id)}
                                    >
                                      {node.fullName}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            ),
                        )}
                      </div>
                    )}
                  {member.data.biography?.trim() && (
                    <section className="shared-sheet-story">
                      <h4>Tiểu sử</h4>
                      <LifeStory text={member.data.biography} chapterAs="h5" />
                    </section>
                  )}
                </article>
              )}
            </div>
          )}
          {shareLink && member.data && (
            <GuestShareDialog
              clan={clan}
              name={member.data.fullName}
              link={shareLink}
              ink={shareInk}
              onClose={() => setShareLink('')}
            />
          )}
        </>
      )}
    </section>
  );
}
