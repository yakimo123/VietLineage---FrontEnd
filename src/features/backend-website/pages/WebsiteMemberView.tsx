import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  Heart,
  Users,
} from 'lucide-react';
import { Avatar, Badge } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { backendWorkspaceRepository } from '@/features/backend-workspace/repository';
import {
  formatGenealogyDate,
  lifeStatusLabels,
  type BackendGraph,
} from '@/features/backend-workspace/model';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { familyOf } from '@/features/backend-genealogy/family-layout';
import { lifeYears } from '@/features/backend-genealogy/lineage';
import { labels } from '@/features/backend-genealogy/model';
import type { TreeGenerations } from '@/features/backend-genealogy/generations';
import { copyPublicLink, useQrImage } from '@/features/public/QrImage';

type MemberTab = 'info' | 'spouses' | 'children';

export function WebsiteMemberView({
  treeId,
  memberId,
  graph,
  generations,
  onBackToTree,
  onOpenMember,
  onStartKinship,
}: {
  treeId: number;
  memberId: number;
  graph: BackendGraph;
  generations: TreeGenerations | null;
  onBackToTree: () => void;
  onOpenMember: (id: number) => void;
  onStartKinship: (id: number) => void;
}) {
  const { userId, clanId } = useActiveClan();
  const [tab, setTab] = useState<MemberTab>('info');
  const tabGlide = useGlide<HTMLDivElement>(tab);
  const [copied, setCopied] = useState(false);

  const node = graph.nodes.find((item) => item.id === memberId);
  const detail = useQuery({
    queryKey: ['api', userId, 'tree-member', treeId, memberId],
    queryFn: ({ signal }) => backendWorkspaceRepository.member(memberId, signal),
    enabled: Boolean(memberId),
    retry: false,
    staleTime: 30_000,
  });

  const person = detail.data;
  const fullName = person?.fullName ?? node?.fullName ?? `Thành viên #${memberId}`;
  const lifeStatus = person?.lifeStatus ?? node?.lifeStatus ?? 'UNKNOWN';
  const deceased = lifeStatus === 'DECEASED';
  const generation = generations?.of.get(memberId) ?? person?.generationLevel ?? null;
  const family = familyOf(graph, memberId);

  let memberLink = '';
  try {
    const base = new URL(import.meta.env.VITE_APP_PUBLIC_URL || window.location.origin);
    memberLink = new URL(`/members/${memberId}?clanId=${clanId}&treeId=${treeId}`, base.origin)
      .href;
  } catch {
    memberLink = '';
  }
  const qr = useQrImage(memberLink);

  const birthText =
    formatGenealogyDate(person?.birthDate) ||
    person?.dateOfBirth ||
    (node?.birthYear ? `Năm ${node.birthYear}` : 'Chưa ghi nhận');
  const deathText =
    formatGenealogyDate(person?.deathDate) ||
    person?.dateOfDeath ||
    (node?.earliestDeath ? `Năm ${node.earliestDeath.slice(0, 4)}` : null);
  const anniversaryText = formatGenealogyDate(person?.deathAnniversary);
  const genderKey = person?.gender ?? node?.gender ?? 'UNKNOWN';
  const genderText = labels.gender[genderKey] ?? 'Chưa rõ';

  return (
    <section className="api-clan-site-block api-clan-member-view" aria-label={`Hồ sơ ${fullName}`}>
      <div className="api-clan-member-topbar">
        <button type="button" className="api-clan-back-btn" onClick={onBackToTree}>
          <ArrowLeft size={16} aria-hidden="true" />
          Quay lại phả đồ
        </button>
        <div className="api-clan-member-top-actions">
          <button
            type="button"
            className="api-clan-sub-btn"
            onClick={() => onStartKinship(memberId)}
          >
            <ArrowLeftRight size={15} aria-hidden="true" />
            Tra xưng hô từ người này
          </button>
          <Link className="api-clan-sub-btn" to={`/members/${memberId}`}>
            <ExternalLink size={15} aria-hidden="true" />
            Mở hồ sơ chi tiết
          </Link>
        </div>
      </div>

      {detail.isPending && !node ? (
        <WorkspaceSkeleton rows={4} label="Đang mở hồ sơ thành viên…" />
      ) : detail.isError && !node ? (
        <WorkspaceProblem
          error={detail.error}
          scope="hồ sơ thành viên"
          compact
          retry={() => void detail.refetch()}
        />
      ) : (
        <div className="api-clan-member-grid">
          <aside className="api-clan-member-aside">
            <div className={`api-clan-member-portrait${deceased ? ' is-deceased' : ''}`}>
              <Avatar name={fullName} size="lg" />
              <div className="api-clan-member-badges">
                {generation !== null && <Badge tone="gold">Đời thứ {generation}</Badge>}
                <Badge tone={lifeStatus === 'ALIVE' ? 'green' : 'neutral'}>
                  {lifeStatusLabels[lifeStatus]}
                </Badge>
              </div>
            </div>

            {memberLink && (
              <div className="api-clan-member-qr-box">
                {qr.image ? (
                  <img
                    src={qr.image}
                    width={124}
                    height={124}
                    alt={`Mã QR hồ sơ ${fullName}`}
                    className="api-clan-member-qr-img"
                  />
                ) : (
                  <div className="api-clan-member-qr-placeholder">QR</div>
                )}
                <div className="api-clan-member-qr-actions">
                  {qr.image && (
                    <a
                      className="api-clan-qr-btn"
                      href={qr.image}
                      download={`ho-so-${memberId}-qr.png`}
                    >
                      <Download size={14} aria-hidden="true" />
                      Tải mã QR
                    </a>
                  )}
                  <button
                    type="button"
                    className="api-clan-qr-btn"
                    onClick={() => {
                      void copyPublicLink(memberLink).then(() => {
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 2200);
                      });
                    }}
                  >
                    {copied ? (
                      <>
                        <Check size={14} aria-hidden="true" />
                        Đã sao chép
                      </>
                    ) : (
                      <>
                        <Copy size={14} aria-hidden="true" />
                        Sao chép liên kết
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </aside>

          <div className="api-clan-member-main">
            <header className="api-clan-member-head">
              <h2>{fullName}</h2>
              {node && <p>{lifeYears(node)}</p>}
            </header>

            <div
              ref={tabGlide.ref}
              className="api-clan-member-tabs"
              role="tablist"
              aria-label="Mục thông tin thành viên"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'info'}
                onClick={() => setTab('info')}
              >
                Thông tin
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'spouses'}
                onClick={() => setTab('spouses')}
              >
                Phu thê ({family.partners.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'children'}
                onClick={() => setTab('children')}
              >
                Con cái ({family.children.length})
              </button>
              {tabGlide.pill}
            </div>

            <div className="api-clan-member-panel" role="tabpanel">
              {tab === 'info' && (
                <div className="api-clan-member-card">
                  <h3>Thông tin chung</h3>
                  <dl className="api-clan-member-dl">
                    <div>
                      <dt>Họ và tên</dt>
                      <dd>{fullName}</dd>
                    </div>
                    <div>
                      <dt>Giới tính</dt>
                      <dd>{genderText}</dd>
                    </div>
                    <div>
                      <dt>Đời thứ</dt>
                      <dd>{generation !== null ? `Đời thứ ${generation}` : 'Chưa xác định'}</dd>
                    </div>
                    <div>
                      <dt>Ngày sinh</dt>
                      <dd>{birthText}</dd>
                    </div>
                    {(deceased || deathText) && (
                      <div>
                        <dt>Ngày mất</dt>
                        <dd>{deathText ?? 'Chưa ghi nhận'}</dd>
                      </div>
                    )}
                    {anniversaryText && (
                      <div>
                        <dt>Ngày giỗ</dt>
                        <dd>{anniversaryText}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Hiện trạng</dt>
                      <dd>{lifeStatusLabels[lifeStatus]}</dd>
                    </div>
                    <div>
                      <dt>Quê quán</dt>
                      <dd>{person?.hometown?.trim() || 'Chưa ghi nhận'}</dd>
                    </div>
                    {family.parents.length > 0 && (
                      <div>
                        <dt>Cha / Mẹ</dt>
                        <dd className="api-clan-member-links">
                          {family.parents.map((parent) => (
                            <button
                              key={parent.node.id}
                              type="button"
                              className="api-clan-inline-person"
                              onClick={() => onOpenMember(parent.node.id)}
                            >
                              {parent.node.fullName}
                            </button>
                          ))}
                        </dd>
                      </div>
                    )}
                  </dl>
                  {person?.biography?.trim() && (
                    <div className="api-clan-member-bio">
                      <h4>Tiểu sử &amp; Ghi chép</h4>
                      <p>{person.biography}</p>
                    </div>
                  )}
                </div>
              )}

              {tab === 'spouses' && (
                <div className="api-clan-member-card">
                  <h3>Phu thê</h3>
                  {family.partners.length === 0 ? (
                    <p className="api-clan-member-empty">Chưa ghi nhận thông tin hôn phối.</p>
                  ) : (
                    <ul className="api-clan-rel-list">
                      {family.partners.map((partner) => (
                        <li key={partner.node.id}>
                          <button
                            type="button"
                            className={`api-clan-rel-item${
                              partner.node.lifeStatus === 'DECEASED' ? ' is-deceased' : ''
                            }`}
                            onClick={() => onOpenMember(partner.node.id)}
                          >
                            <Avatar name={partner.node.fullName} size="sm" />
                            <div>
                              <strong>{partner.node.fullName}</strong>
                              <span>
                                <Heart size={12} aria-hidden="true" />
                                {partner.edge.partnershipState
                                  ? (labels.partnership[partner.edge.partnershipState] ??
                                    'Hôn phối')
                                  : 'Hôn phối'}{' '}
                                · {lifeYears(partner.node)}
                              </span>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {tab === 'children' && (
                <div className="api-clan-member-card">
                  <h3>Con cái</h3>
                  {family.children.length === 0 ? (
                    <p className="api-clan-member-empty">Chưa ghi nhận thông tin con cái.</p>
                  ) : (
                    <ul className="api-clan-rel-list">
                      {family.children.map((child) => {
                        const childGen = generations?.of.get(child.node.id);
                        return (
                          <li key={child.node.id}>
                            <button
                              type="button"
                              className={`api-clan-rel-item${
                                child.node.lifeStatus === 'DECEASED' ? ' is-deceased' : ''
                              }`}
                              onClick={() => onOpenMember(child.node.id)}
                            >
                              <Avatar name={child.node.fullName} size="sm" />
                              <div>
                                <strong>{child.node.fullName}</strong>
                                <span>
                                  <Users size={12} aria-hidden="true" />
                                  {childGen ? `Đời thứ ${childGen} · ` : ''}
                                  {lifeYears(child.node)}
                                </span>
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
