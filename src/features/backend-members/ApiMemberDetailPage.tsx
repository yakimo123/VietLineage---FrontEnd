import { useAllTreeBranches } from '@/features/backend-branches/queries';
import { useSuccessionAccountDirectory as useBranchDirectory } from '@/features/backend-succession/queries';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  GitFork,
  Heart,
  MapPin,
  Pencil,
  Printer,
  Share2,
  ShieldCheck,
  Trash2,
  UserRound,
} from 'lucide-react';
import { Badge, EmptyState, MoreActions, SavedMark } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { Shared, sharedName } from '@/shared/lib/shared-transition';
import { nextTabIndex } from '@/shared/lib/tab-navigation';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import {
  memberProfileTabs,
  resolveProfileTab,
  type MemberProfileTab,
} from '@/features/members/profile-tabs';
import { ApiError } from '@/shared/api/client';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { RelationshipSaveNotice } from '@/features/backend-genealogy/RelationshipReview';
import { CrossTreeLinks } from '@/features/backend-genealogy/CrossTreeLinks';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { MemberMediaSection } from '@/features/backend-heritage/MemberMediaSection';
import { LifeStory } from '@/features/backend-profile-share/LifeStory';
import { ProfileShareDialog } from '@/features/backend-profile-share/ProfileShareButton';
import {
  problemKind,
  WorkspaceProblem,
  WorkspaceSkeleton,
} from '@/features/backend-workspace/WorkspaceStates';
import type { BackendEdge, BackendNode } from '@/features/backend-workspace/model';
import {
  memberLifecycleBlockReason,
  nameTypeLabel,
  type NativeMember,
} from '@/features/backend-genealogy/model';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import { familyOf } from '@/features/backend-genealogy/family-layout';
import { lifeYears } from '@/features/backend-genealogy/lineage';
import { useMyProfileLink } from '@/features/backend-genealogy/queries';
import { useMemberEvidence, useTreeFacts } from './queries';
import { describeAnniversary, describeDate } from './date-draft';
import { PersonPortrait } from './PersonPortrait';
import { memberProfileQuery, useMemberIntent } from './member-query';
import { intentProps } from '@/shared/lib/intent';
import {
  childWord,
  genderLabels,
  lifeStatusText,
  lifeTone,
  parentKindTexts,
  partnerWord,
  visibilityTexts,
} from './labels';
import { sourceTypeLabel } from './sources';
import '@/features/members/members.css';
import './api-members.css';

type Relative = { node: BackendNode; edge: BackendEdge; label: string; ended?: boolean };

function relativesOf(facts: ReturnType<typeof familyOf>): Relative[] {
  const parentLabel = ({ node, edge }: { node: BackendNode; edge: BackendEdge }) => {
    const base =
      edge.role === 'FATHER'
        ? 'Cha'
        : edge.role === 'MOTHER'
          ? 'Mẹ'
          : node.gender === 'MALE'
            ? 'Cha'
            : node.gender === 'FEMALE'
              ? 'Mẹ'
              : 'Cha/mẹ';
    return edge.kind && edge.kind !== 'BIOLOGICAL' ? `${base} ${parentKindTexts[edge.kind]}` : base;
  };
  return [
    ...facts.parents.map((item) => ({ ...item, label: parentLabel(item) })),
    ...facts.partners.map((item) => ({
      ...item,
      label: partnerWord(item.node.gender, item.edge.type),
      ended: ['DIVORCED', 'SEPARATED', 'ANNULLED', 'ENDED'].includes(
        item.edge.partnershipState ?? '',
      ),
    })),
    ...facts.children.map((item) => ({
      ...item,
      label:
        item.edge.kind && item.edge.kind !== 'BIOLOGICAL'
          ? `${childWord(item.node.gender)} ${parentKindTexts[item.edge.kind]}`
          : childWord(item.node.gender),
    })),
  ];
}

type Moment = { key: string; year?: number; when: string; title: string; text: string };

/** A life timeline built only from recorded dates and family links; nothing is guessed. */
function lifeMoments(member: NativeMember, relatives: Relative[]): Moment[] {
  const moments: Moment[] = [];
  const birth = describeDate(member.birthDate, member.dateOfBirth);
  moments.push({
    key: 'birth',
    year:
      member.birthDate?.year ??
      (member.dateOfBirth ? Number(member.dateOfBirth.slice(0, 4)) : undefined),
    when: birth || 'Chưa rõ ngày sinh',
    title: 'Chào đời',
    text: member.hometown ? `Quê quán ${member.hometown}` : 'Chưa bổ sung quê quán',
  });
  for (const relative of relatives) {
    if (relative.edge.type === 'SPOUSE' || relative.edge.type === 'PARTNER') {
      const from = relative.edge.validFrom;
      const year = from?.earliest ? Number(from.earliest.slice(0, 4)) : undefined;
      moments.push({
        key: `partner-${relative.edge.id}`,
        year,
        when: year ? `Năm ${year}` : 'Chưa rõ thời gian',
        title: `Kết duyên cùng ${relative.node.fullName}`,
        text: relative.ended
          ? 'Quan hệ hôn nhân đã kết thúc.'
          : `${relative.label} của ${member.fullName}.`,
      });
    }
    if (relative.label.startsWith('Con')) {
      const year = relative.node.birthYear ?? undefined;
      moments.push({
        key: `child-${relative.node.id}`,
        year,
        when: year ? `Năm ${year}` : 'Chưa rõ năm sinh',
        title: `${relative.label} ${relative.node.fullName} chào đời`,
        text: lifeYears(relative.node),
      });
    }
  }
  if (member.lifeStatus === 'DECEASED') {
    const death = describeDate(member.deathDate, member.dateOfDeath);
    const anniversary = describeAnniversary(member.deathAnniversary);
    moments.push({
      key: 'death',
      year:
        member.deathDate?.year ??
        (member.dateOfDeath ? Number(member.dateOfDeath.slice(0, 4)) : undefined),
      when: death || 'Chưa rõ ngày mất',
      title: 'Qua đời',
      text: anniversary ? `Ngày giỗ ${anniversary}.` : 'Con cháu lưu giữ và tưởng nhớ.',
    });
  }
  const [first, ...rest] = moments;
  const last = member.lifeStatus === 'DECEASED' ? rest.pop() : undefined;
  rest.sort((a, b) => (a.year ?? 99999) - (b.year ?? 99999));
  return [first!, ...rest, ...(last ? [last] : [])];
}

export function ApiMemberDetailPage() {
  const { memberId: raw } = useParams();
  const memberId = /^[1-9]\d{0,15}$/.test(raw ?? '') ? Number(raw) : null;
  const { tree, trees, setTreeId, userId } = useActiveClan();
  const profile = useQuery({
    ...memberProfileQuery(userId, memberId),
    enabled: memberId !== null,
    retry: false,
    staleTime: 10_000,
  });
  // A profile from another tree of the same clan opens that tree instead of failing.
  const otherTree =
    profile.data && tree && profile.data.familyTreeId !== tree.id
      ? trees.find((item) => item.id === profile.data!.familyTreeId)
      : undefined;
  useEffect(() => {
    if (otherTree) setTreeId(otherTree.id);
  }, [otherTree, setTreeId]);
  if (memberId === null)
    return (
      <EmptyState
        title="Không tìm thấy thành viên"
        description="Đường dẫn hồ sơ không đúng."
        action={
          <Link className="button button-primary" to="/members">
            Về danh sách thành viên
          </Link>
        }
      />
    );
  if (profile.isPending || otherTree) return <WorkspaceSkeleton rows={4} label="Đang tải hồ sơ…" />;
  if (profile.isError)
    return (
      <div className="member-detail-page">
        <Link className="members-back-link" to="/members">
          <ArrowLeft size={17} />
          Tất cả thành viên
        </Link>
        <WorkspaceProblem
          error={profile.error}
          scope="hồ sơ này"
          description={
            problemKind(profile.error) === 'missing'
              ? 'Hồ sơ có thể đã bị xóa, đang được lưu trữ hoặc chỉ chủ dòng họ được xem.'
              : undefined
          }
          // A profile that is gone does not come back by trying again; the link above leads back (V9).
          retry={
            problemKind(profile.error) === 'missing' ? undefined : () => void profile.refetch()
          }
        />
      </div>
    );
  if (!tree || profile.data.familyTreeId !== tree.id)
    return (
      <EmptyState
        title="Hồ sơ thuộc dòng họ khác"
        description="Hồ sơ này không nằm trong cây gia phả của dòng họ đang xem."
        action={
          <Link className="button button-primary" to="/members">
            Về danh sách thành viên
          </Link>
        }
      />
    );
  return <MemberProfile member={profile.data} treeId={tree.id} />;
}

function MemberProfile({ member, treeId }: { member: NativeMember; treeId: number }) {
  const { clan, tree, trees, isOwner, canManageMemberProfiles, refresh } = useActiveClan();
  const owner = isOwner === true;
  const warm = useMemberIntent();
  const { hash } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  // Only the owner can open an archived profile; its family links are kept but left out of the tree.
  const facts = useTreeFacts(treeId, member.archived);
  const myLink = useMyProfileLink(treeId);
  const evidence = useMemberEvidence(treeId, member.id);
  const mine = myLink.data?.memberId === member.id;
  const deceased = member.lifeStatus === 'DECEASED';
  // Drop the redundant “Tiểu sử” tab (biography already lives in Hồ sơ); `?tab=story` focuses it.
  const detailTabs = useMemo(() => memberProfileTabs.filter((item) => item.key !== 'story'), []);
  const requestedTab = resolveProfileTab(searchParams.get('tab'), false);
  const tab: MemberProfileTab = requestedTab === 'story' ? 'overview' : requestedTab;
  const tabGlide = useGlide<HTMLDivElement>(tab);
  // Old QR shortcuts now open the same permission-checked sharing flow.
  const shareRequested = searchParams.get('share') === '1' || searchParams.get('qr') === '1';
  const [shareOpen, setShareOpen] = useState(shareRequested);
  const closeShare = () => {
    setShareOpen(false);
    if (searchParams.has('share') || searchParams.has('qr')) {
      const next = new URLSearchParams(searchParams);
      next.delete('share');
      next.delete('qr');
      setSearchParams(next, { replace: true });
    }
  };
  useEffect(() => {
    if (shareRequested) setShareOpen(true);
  }, [shareRequested]);
  useEffect(() => {
    if (hash !== '#cross-tree-links') return;
    const frame = requestAnimationFrame(() => {
      document.getElementById('cross-tree-links')?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, member.id, tab]);
  useEffect(() => {
    if (searchParams.get('tab') !== 'story') return;
    const frame = requestAnimationFrame(() => {
      document
        .getElementById('member-story-section')
        ?.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [member.id, searchParams]);
  const setTab = (value: MemberProfileTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', value);
    setSearchParams(next, { preventScrollReset: true, replace: true });
  };
  const relatives = useMemo(
    () => (facts.facts ? relativesOf(familyOf(facts.facts.graph, member.id)) : []),
    [facts.facts, member.id],
  );
  const derived = facts.facts?.generations.of.get(member.id);
  const generation = derived ?? member.generationLevel ?? undefined;
  const relativeGeneration = (id: number) => {
    const other = facts.facts?.generations.of.get(id);
    if (other === undefined || derived === undefined || generation === undefined) return null;
    const adjusted = generation + other - derived;
    return adjusted > 0 ? `Đời ${adjusted}` : null;
  };
  const parents = relatives.filter(
    (item) => item.label.startsWith('Cha') || item.label.startsWith('Mẹ'),
  );
  const years = (() => {
    const birth =
      member.birthDate?.year ??
      (member.dateOfBirth ? Number(member.dateOfBirth.slice(0, 4)) : null);
    const death =
      member.deathDate?.year ??
      (member.dateOfDeath ? Number(member.dateOfDeath.slice(0, 4)) : null);
    if (deceased) return `${birth ?? '?'} – ${death ?? '?'}`;
    return birth ? `Sinh năm ${birth}` : 'Chưa rõ năm sinh';
  })();
  const created = searchParams.get('created') === '1';
  const updated = searchParams.get('updated') === '1';
  const proposed = searchParams.get('proposed');
  const relationIssues = Number(searchParams.get('relationIssues') ?? 0);
  // A temporary “chưa rõ tên” parent the edit form made but could not archive after its links failed.
  const tempLeftParam = Number(searchParams.get('tempLeft'));
  const tempLeft = Number.isInteger(tempLeftParam) && tempLeftParam > 0 ? tempLeftParam : null;
  const names = member.names;

  const relativeCards = (compact = false) =>
    relatives.length ? (
      <div className="member-relative-grid">
        {relatives.map((relative, index) => (
          <Link
            className={`member-relative${relative.ended ? ' is-ended' : ''}`}
            to={`/members/${relative.node.id}`}
            key={`${relative.edge.id}-${relative.node.id}`}
            {...intentProps(() => warm(relative.node.id))}
          >
            {/* A relative listed twice (two marriages…) carries its portrait from the first card. */}
            <Shared
              name={
                relatives.findIndex((item) => item.node.id === relative.node.id) === index
                  ? sharedName.portrait(relative.node.id)
                  : null
              }
            >
              <PersonPortrait name={relative.node.fullName} />
            </Shared>
            <div>
              <span>{relative.label}</span>
              <strong>{relative.node.fullName}</strong>
              <small>
                {compact
                  ? lifeYears(relative.node)
                  : [
                      relativeGeneration(relative.node.id),
                      lifeYears(relative.node),
                      relative.node.archived ? 'Đã lưu trữ' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </small>
            </div>
            <ArrowRight size={16} />
          </Link>
        ))}
      </div>
    ) : facts.isPending ? (
      <WorkspaceSkeleton rows={2} label="Đang tải quan hệ gia đình…" />
    ) : facts.isError ? (
      <WorkspaceProblem
        error={facts.error}
        scope="quan hệ gia đình"
        compact
        retry={() => void facts.refetch()}
      />
    ) : (
      <p className="muted">Chưa ghi nhận cha mẹ, vợ chồng hoặc con trong cây gia phả.</p>
    );

  const sources = (
    <section className="card member-section">
      <h2>
        <BookOpen size={21} />
        Nguồn tư liệu
      </h2>
      {evidence.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải nguồn tư liệu…" />
      ) : evidence.isError ? (
        <WorkspaceProblem
          error={evidence.error}
          scope="nguồn tư liệu"
          compact
          retry={() => void evidence.refetch()}
        />
      ) : evidence.data.content.length ? (
        <ul className="api-evidence-list">
          {evidence.data.content.map((item) => (
            <li key={item.id}>
              <strong>{item.title}</strong>
              <small>
                {sourceTypeLabel(item.sourceType)}
                {item.fileState === 'VERIFIED' ? ' · có tệp đính kèm' : ''}
                {owner && item.visibility === 'RESTRICTED' ? ' · chỉ quản trị viên xem' : ''}
              </small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="members-record-note">Chưa có nguồn tư liệu nào được ghi cho hồ sơ này.</p>
      )}
      <Link
        className="members-table-action"
        to={`/family-records?member=${member.id}${owner ? '&tab=sources' : ''}`}
      >
        {owner ? 'Bổ sung nguồn tư liệu' : 'Xem quan hệ & tư liệu'}
        <ArrowRight size={15} />
      </Link>
    </section>
  );

  return (
    <div className="member-detail-page">
      <RelationshipSaveNotice />
      <div className="api-member-topbar">
        <Link className="members-back-link" to="/members">
          <ArrowLeft size={17} />
          Tất cả thành viên
        </Link>
        <span className="api-member-eyebrow">
          {mine ? 'HỒ SƠ CỦA BẠN' : 'HỒ SƠ GIA PHẢ'}
          {generation ? ` · ĐỜI THỨ ${generation}` : ''}
        </span>
      </div>
      {(created || updated || proposed) && (
        <div className={relationIssues ? 'notice' : 'members-notice'} role="status">
          {relationIssues ? null : proposed && !created && !updated ? (
            <ShieldCheck size={18} aria-hidden="true" />
          ) : (
            <SavedMark size={19} />
          )}
          <p>
            {created
              ? relationIssues
                ? `Đã lưu hồ sơ. ${relationIssues} quan hệ gia đình chưa nối được — hãy thêm lại ở trang chỉnh sửa.`
                : 'Đã thêm thành viên vào cây gia phả.'
              : updated
                ? relationIssues
                  ? `Đã lưu hồ sơ. ${relationIssues} quan hệ chưa được ghi nhận. Hãy kiểm tra các điều kiện của quan hệ.`
                  : 'Đã cập nhật hồ sơ.'
                : `Đã gửi ${proposed === '1' ? 'đề xuất' : `${proposed} đề xuất`} để chủ dòng họ xét duyệt. Hồ sơ chỉ thay đổi sau khi được duyệt.${relationIssues ? ` ${relationIssues} quan hệ gia đình chưa gửi được — hãy thử gửi lại.` : ''}`}
            {tempLeft && (
              <>
                {' '}
                Hồ sơ tạm “chưa rõ tên” vừa tạo chưa lưu trữ được:{' '}
                <Link to={`/members/${tempLeft}`}>mở hồ sơ tạm</Link> để lưu trữ.
              </>
            )}
          </p>
        </div>
      )}
      {mine && (
        <section className="member-self-banner">
          <ShieldCheck size={22} />
          <div>
            <strong>Tài khoản của tôi · Hồ sơ cá nhân</strong>
            <p>
              Hồ sơ này đã liên kết với tài khoản của bạn.{' '}
              {owner
                ? 'Bạn có thể cập nhật trực tiếp.'
                : 'Bạn có thể gửi đề xuất cập nhật để chủ dòng họ xét duyệt.'}
            </p>
          </div>
        </section>
      )}
      <section className="member-profile card">
        <div className="member-profile-body">
          <Shared name={sharedName.portrait(member.id)}>
            <PersonPortrait name={member.fullName} url={member.avatarUrl} size="lg" />
          </Shared>
          <div className="member-profile-title">
            <div className="inline-actions">
              <Badge tone={lifeTone(member.lifeStatus)}>{lifeStatusText(member.lifeStatus)}</Badge>
              {generation ? <Badge tone="gold">Đời thứ {generation}</Badge> : null}
              {member.archived && <Badge tone="neutral">Đã lưu trữ</Badge>}
              {owner && member.visibility === 'RESTRICTED' && (
                <Badge tone="neutral">Chỉ quản trị viên xem</Badge>
              )}
            </div>
            <h1>
              <Shared name={sharedName.person(member.id)}>
                <span className="vt-text">
                  {member.unknownName ? `${member.fullName} (chưa rõ tên thật)` : member.fullName}
                </span>
              </Shared>
            </h1>
            <p>
              {clan.name}
              {names.length > 0 && (
                <>
                  {' '}
                  <span>·</span> {nameTypeLabel(names[0]!.nameType)}: {names[0]!.value}
                </>
              )}
            </p>
            <div className="member-profile-meta">
              <span>
                <CalendarDays size={16} />
                {years}
              </span>
              <span>
                <MapPin size={16} />
                {member.hometown || 'Chưa bổ sung quê quán'}
              </span>
            </div>
          </div>
          <div className="member-detail-header-actions api-member-actions">
            {/* An archived person is not on the tree: the link would open somebody else there. */}
            {!member.archived && (
              <>
                <Link className="button button-primary" to={`/tree?focus=${member.id}`}>
                  <GitFork size={17} aria-hidden="true" />
                  Xem trên cây
                </Link>
                <Link className="button button-secondary" to={`/members/${member.id}/edit`}>
                  <Pencil size={16} aria-hidden="true" />
                  {canManageMemberProfiles ? 'Chỉnh sửa' : 'Đề xuất chỉnh sửa'}
                </Link>
              </>
            )}
            {(owner || mine) && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setShareOpen(true)}
              >
                <Share2 size={16} aria-hidden="true" />
                Chia sẻ hồ sơ
              </button>
            )}
            <MoreActions>
              <button type="button" onClick={() => window.print()}>
                <Printer size={16} aria-hidden="true" />
                In hồ sơ
              </button>
              <Link to={`/relationships?from=${member.id}`}>
                <Heart size={16} aria-hidden="true" />
                Tra xưng hô
              </Link>
              <Link to={`/family-records?member=${member.id}`}>
                <BookOpen size={16} aria-hidden="true" />
                Quan hệ &amp; tư liệu
              </Link>
              <Link to={`/requests?member=${member.id}`}>
                <ShieldCheck size={16} aria-hidden="true" />
                Gửi phản ánh về hồ sơ
              </Link>
            </MoreActions>
          </div>
        </div>
      </section>
      {(owner || mine) && (
        <ProfileShareDialog
          open={shareOpen}
          onClose={closeShare}
          subject={{ kind: 'MEMBER', treeId, memberId: member.id, version: member.version }}
          name={member.fullName}
          needsConsent={!mine && member.lifeStatus !== 'DECEASED'}
          preview={{
            fullName: member.fullName,
            avatarUrl: member.avatarUrl ?? undefined,
            gender: member.gender ?? undefined,
            birthDate: member.birthDate ?? undefined,
            deathDate: member.deathDate ?? undefined,
            hometown: member.hometown ?? undefined,
            biography: member.biography ?? undefined,
          }}
        />
      )}
      <div
        ref={tabGlide.ref}
        className="member-detail-tabs"
        role="tablist"
        aria-label="Nội dung hồ sơ"
      >
        {detailTabs.map((item, index) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`member-${member.id}-tab-${item.key}`}
            aria-selected={tab === item.key}
            aria-controls={`member-${member.id}-panel-${item.key}`}
            tabIndex={tab === item.key ? 0 : -1}
            onKeyDown={(event) => {
              const next = nextTabIndex(event.key, index, detailTabs.length);
              if (next === null || event.ctrlKey || event.altKey || event.metaKey) return;
              event.preventDefault();
              const target = detailTabs[next]!;
              setTab(target.key);
              document.getElementById(`member-${member.id}-tab-${target.key}`)?.focus();
            }}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
        {tabGlide.pill}
      </div>
      <div
        key={`${member.id}-${tab}`}
        className="member-tab-panel"
        id={`member-${member.id}-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`member-${member.id}-tab-${tab}`}
        tabIndex={0}
      >
        {tab === 'photos' ? (
          <section className="card member-section">
            <h2>Thư viện ảnh của thành viên</h2>
            {member.avatarUrl ? (
              <img
                className="member-gallery-portrait"
                src={member.avatarUrl}
                alt={`Ảnh của ${member.fullName}`}
                referrerPolicy="no-referrer"
              />
            ) : (
              <p className="muted member-portrait-missing">
                Chưa có ảnh chân dung; ảnh chân dung được thêm khi cập nhật hồ sơ.{' '}
                {owner && !member.archived && (
                  <Link className="text-link" to={`/members/${member.id}/edit`}>
                    Thêm ảnh chân dung
                  </Link>
                )}
              </p>
            )}
            <MemberMediaSection memberId={member.id} memberName={member.fullName} />
          </section>
        ) : tab === 'timeline' ? (
          <section className="card member-section">
            <h2>
              <CalendarDays size={21} />
              Dấu mốc cuộc đời
            </h2>
            <ol className="member-life-timeline">
              {lifeMoments(member, relatives).map((moment) => (
                <li key={moment.key}>
                  <time>{moment.when}</time>
                  <strong>{moment.title}</strong>
                  <p>{moment.text}</p>
                </li>
              ))}
            </ol>
            <p className="members-record-note">
              Dòng thời gian được ghép từ ngày tháng và quan hệ đã ghi trong cây gia phả.
            </p>
          </section>
        ) : (
          <div className="member-detail-columns">
            <div className="member-detail-main">
              <section className="card member-section member-facts">
                <h2>
                  <UserRound size={21} />
                  Thông tin cá nhân
                </h2>
                <dl className="member-personal-grid">
                  <div>
                    <dt>Ngày sinh</dt>
                    <dd>{describeDate(member.birthDate, member.dateOfBirth) || 'Chưa rõ'}</dd>
                  </div>
                  {deceased && (
                    <div>
                      <dt>Ngày mất</dt>
                      <dd>{describeDate(member.deathDate, member.dateOfDeath) || 'Chưa rõ'}</dd>
                    </div>
                  )}
                  {(deceased || member.deathAnniversary) && (
                    <div>
                      <dt>Ngày giỗ</dt>
                      <dd>{describeAnniversary(member.deathAnniversary) || 'Chưa ghi nhận'}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Giới tính</dt>
                    <dd>{genderLabels[member.gender ?? 'UNKNOWN']}</dd>
                  </div>
                  <div>
                    <dt>Quê quán</dt>
                    <dd>{member.hometown || 'Chưa bổ sung'}</dd>
                  </div>
                  <div>
                    <dt>Tình trạng</dt>
                    <dd>{lifeStatusText(member.lifeStatus)}</dd>
                  </div>
                </dl>
                {names.length > 0 && (
                  <>
                    <h3 className="member-subheading">Tên gọi khác</h3>
                    <div className="api-alias-chips">
                      {names.map((name) => (
                        <span key={name.id}>
                          {name.value}
                          <small>{nameTypeLabel(name.nameType)}</small>
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </section>
              <section id="member-story-section" className="card member-section">
                <h2>
                  <BookOpen size={21} />
                  Tiểu sử chi tiết
                </h2>
                {member.biography?.trim() ? (
                  <LifeStory text={member.biography} chapterAs="h3" />
                ) : (
                  <p className="member-biography">
                    Câu chuyện của thành viên đang chờ được bổ sung.
                  </p>
                )}
                {!member.archived && (
                  <Link className="members-table-action" to={`/members/${member.id}/edit`}>
                    {canManageMemberProfiles ? 'Bổ sung câu chuyện' : 'Đề xuất bổ sung câu chuyện'}
                    <ArrowRight size={15} />
                  </Link>
                )}
              </section>
              <section className="card member-section">
                <h2>
                  <Heart size={21} />
                  Gia đình gần gũi
                </h2>
                {relativeCards()}
              </section>
              {trees.length > 1 && !member.archived && (
                <CrossTreeLinks member={member} treeId={treeId} tree={facts} />
              )}
            </div>
            <aside className="member-detail-aside">
              <section className="card member-section member-facts">
                <h2>
                  <GitFork size={21} />
                  Thông tin gia phả
                </h2>
                <dl>
                  <div>
                    <dt>Dòng họ</dt>
                    <dd>{clan.name}</dd>
                  </div>
                  {tree && (
                    <div>
                      <dt>Cây gia phả</dt>
                      <dd>{tree.name}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Thứ tự truyền đời</dt>
                    <dd>
                      {generation ? `Đời thứ ${generation}` : 'Chưa xác định'}
                      {!member.generationLevel && derived ? (
                        <small className="member-facts-hint">
                          Tính từ {facts.facts?.generations.founder?.fullName}
                        </small>
                      ) : null}
                    </dd>
                  </div>
                  {parents.map((parent) => (
                    <div key={parent.edge.id}>
                      <dt>{parent.label}</dt>
                      <dd>
                        <Link to={`/members/${parent.node.id}`}>{parent.node.fullName}</Link>
                      </dd>
                    </div>
                  ))}
                  {owner && (
                    <div>
                      <dt>Quyền xem</dt>
                      <dd>{visibilityTexts[member.visibility]}</dd>
                    </div>
                  )}
                </dl>
                <Link className="members-table-action" to={`/relationships?from=${member.id}`}>
                  Tìm quan hệ gia đình
                  <ArrowRight size={15} />
                </Link>
              </section>
              {sources}
              {owner && (
                <OwnerTools
                  member={member}
                  treeId={treeId}
                  relatives={relatives}
                  relativesPending={facts.isPending}
                  onDone={refresh}
                />
              )}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}

/** Archive hides a profile from members without deleting it; restore brings it back. */
function OwnerTools({
  member,
  treeId,
  relatives,
  relativesPending,
  onDone,
}: {
  member: NativeMember;
  treeId: number;
  relatives: Relative[];
  relativesPending: boolean;
  onDone: () => void;
}) {
  const section = useRef<HTMLElement>(null);
  const location = useLocation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const roots = useAllTreeBranches(treeId, 'ACTIVE', open && !member.archived);
  const affected = roots.data?.filter((branch) => branch.rootMemberId === member.id) ?? [];
  const directory = useBranchDirectory(
    useActiveClan().clanId,
    affected.some((branch) => branch.headUserId !== null),
    [],
  );
  const command = member.archived ? 'restore' : 'archive';
  const lifecycleBlockReason = memberLifecycleBlockReason(member);
  const mutation = useMutation({
    mutationFn: () => genealogyRepository.lifecycle(treeId, member.id, member.version, command),
    onSuccess: () => {
      setOpen(false);
      onDone();
    },
  });
  const navigate = useNavigate();
  const client = useQueryClient();
  const { userId } = useActiveClan();
  const [deleting, setDeleting] = useState(false);
  const [confirmName, setConfirmName] = useState('');
  const removal = useMutation({
    mutationFn: () => genealogyRepository.deleteMember(member.id),
    onSuccess: () => {
      // Drop the saved copy so a back step or an old link cannot show the deleted profile again.
      client.removeQueries({ queryKey: memberProfileQuery(userId, member.id).queryKey });
      onDone();
      navigate('/members', {
        replace: true,
        state: { notice: `Đã xóa hẳn hồ sơ ${member.fullName}.` },
      });
    },
  });
  const removalError =
    removal.error instanceof ApiError && removal.error.errorCode === 'MEMBER_IN_USE'
      ? new Error(
          `Hồ sơ đã có dữ liệu liên quan (quan hệ, tên khác, nguồn, sự kiện, ảnh hoặc đề xuất) nên không xóa hẳn được. ${
            member.archived
              ? 'Hồ sơ đang lưu trữ nên vẫn ẩn với thành viên.'
              : 'Hãy dùng “Lưu trữ hồ sơ” để ẩn hồ sơ.'
          }`,
        )
      : removal.error;
  const parentCount = relatives.filter(
    (item) => item.label.startsWith('Cha') || item.label.startsWith('Mẹ'),
  ).length;
  const partnerCount = relatives.filter(
    (item) => item.edge.type === 'SPOUSE' || item.edge.type === 'PARTNER',
  ).length;
  const childCount = relatives.filter((item) => item.label.startsWith('Con')).length;
  const hasRelatives = relatives.length > 0;
  const relativeSummary = [
    parentCount ? `${parentCount} cha/mẹ` : '',
    partnerCount ? `${partnerCount} vợ/chồng` : '',
    childCount ? `${childCount} con` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const kept = relativeSummary || `${relatives.length} quan hệ gia đình`;
  const deleteBlocked = relativesPending || hasRelatives;
  const nameMatches = confirmName.trim() === member.fullName.trim();
  useEffect(() => {
    if (location.hash !== '#member-management') return;
    const frame = requestAnimationFrame(() => {
      section.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
      section.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [member.id, location.hash]);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  if (member.importedToTreeId)
    return (
      <section className="card member-section" id="member-management">
        <h2>Hồ sơ đã chuyển</h2>
        <p>
          Đã chuyển sang cây số {member.importedToTreeId} của dòng họ nhận. Chỉ có thể xem lịch sử
          tại đây, không thể sửa hay khôi phục.
        </p>
      </section>
    );
  return (
    <>
      <section ref={section} id="member-management" className="card member-section api-owner-tools">
        <h2>
          <ShieldCheck size={21} />
          Quản lý hồ sơ
        </h2>
        <p>
          {lifecycleBlockReason
            ? lifecycleBlockReason
            : member.archived
              ? 'Hồ sơ đang được lưu trữ: thành viên dòng họ không thấy hồ sơ này. Khôi phục để hiển thị lại.'
              : 'Lưu trữ để ẩn hồ sơ khỏi thành viên mà không xóa dữ liệu. Có thể khôi phục bất cứ lúc nào.'}
        </p>
        <div className="inline-actions">
          {!lifecycleBlockReason && (
            <button type="button" className="button button-secondary" onClick={() => setOpen(true)}>
              {member.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
              {member.archived ? 'Khôi phục hồ sơ' : 'Lưu trữ hồ sơ'}
            </button>
          )}
          <button
            type="button"
            className="button button-secondary api-member-delete"
            disabled={deleteBlocked}
            title={hasRelatives ? `Không thể xóa hẳn khi hồ sơ còn ${kept}.` : undefined}
            onClick={() => {
              removal.reset();
              setConfirmName('');
              setDeleting(true);
            }}
          >
            <Trash2 size={16} />
            Xóa hẳn hồ sơ
          </button>
        </div>
        <p className="muted small">
          {hasRelatives
            ? member.archived
              ? `Còn ${kept} đã ghi nên không xóa hẳn được. Các quan hệ này đang ẩn cùng hồ sơ.`
              : `Còn ${kept} trên cây nên không xóa hẳn được — hãy dùng “Lưu trữ hồ sơ”.`
            : 'Chỉ xóa hẳn được hồ sơ tạo nhầm: chưa có quan hệ (kể cả quan hệ đã gỡ), tên khác, nguồn, sự kiện, ảnh hay gợi ý trùng hồ sơ.'}
        </p>
      </section>
      <ConfirmDialog
        open={deleting}
        title="Xóa hẳn hồ sơ này?"
        confirmLabel="Xóa hẳn"
        cancelLabel="Để sau"
        danger
        pending={removal.isPending}
        confirmDisabled={!nameMatches}
        error={removalError ?? undefined}
        onConfirm={() => {
          if (nameMatches) removal.mutate();
        }}
        onClose={() => {
          setDeleting(false);
          setConfirmName('');
        }}
      >
        <p>
          {member.fullName} sẽ bị xóa khỏi cây gia phả và không khôi phục được. Không hồ sơ nào khác
          bị xóa theo; lịch sử hoạt động vẫn ghi lại lần xóa này.
        </p>
        {!member.archived && <p>Nếu chỉ muốn ẩn hồ sơ, hãy dùng “Lưu trữ hồ sơ”.</p>}
        <label className="field">
          Nhập chính xác họ tên <strong>{member.fullName}</strong> để xác nhận
          <input
            className="input"
            autoComplete="off"
            value={confirmName}
            placeholder={member.fullName}
            onChange={(event) => setConfirmName(event.target.value)}
          />
        </label>
      </ConfirmDialog>
      {/* Beside the section, so the section’s title and text styles never reach the dialog. */}
      <dialog
        ref={dialog}
        className="info-dialog"
        aria-labelledby={`archive-${member.id}-title`}
        onKeyDown={cycleDialogFocus}
        onCancel={(event) => {
          event.preventDefault();
          if (!mutation.isPending) setOpen(false);
        }}
        onClose={() => setOpen(false)}
      >
        <div className="card-header">
          <h2 id={`archive-${member.id}-title`}>
            {member.archived ? 'Khôi phục hồ sơ?' : 'Lưu trữ hồ sơ?'}
          </h2>
        </div>
        <p>
          {member.archived
            ? `${member.fullName} sẽ hiện lại trong danh sách thành viên và trên cây gia phả, cùng các quan hệ đã ghi.`
            : `${member.fullName} sẽ ẩn khỏi danh sách thành viên. Trên cây có thể còn thẻ lưu trữ để giữ đường nối gia đình. Hồ sơ và quan hệ vẫn được giữ; khôi phục thì hiện lại. Sự kiện giỗ gắn với người này (nếu có) cũng sẽ ẩn khỏi lịch của thành viên.`}
        </p>
        {!member.archived &&
          (roots.isError ? (
            <p role="alert">
              Chưa kiểm tra được các chi phụ thuộc. Hãy kiểm tra lại trước khi lưu trữ để tránh làm
              mất quyền của trưởng chi.
              <button
                type="button"
                className="button button-secondary"
                onClick={() => void roots.refetch()}
              >
                Thử lại
              </button>
            </p>
          ) : roots.isPending ? (
            <p role="status">Đang kiểm tra các chi…</p>
          ) : (
            affected.length > 0 && (
              <div role="alert">
                <strong>Hồ sơ này là gốc chi. Hãy đổi gốc trước để tránh mất quyền quản lý.</strong>
                <ul>
                  {affected.map((branch) => (
                    <li key={branch.id}>
                      {branch.name} ·{' '}
                      {branch.headUserId
                        ? directory.labelOf(branch.headUserId).name
                        : 'Chưa có trưởng chi'}
                    </li>
                  ))}
                </ul>
              </div>
            )
          ))}
        {mutation.isError && (
          <WorkspaceProblem
            error={mutation.error}
            scope="hồ sơ"
            compact
            title={
              mutation.error instanceof ApiError &&
              mutation.error.errorCode === 'PRIVACY_REMOVAL_CANNOT_RESTORE'
                ? 'Không thể khôi phục hồ sơ'
                : undefined
            }
          />
        )}
        <div className="inline-actions dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={mutation.isPending}
            onClick={() => setOpen(false)}
          >
            Để sau
          </button>
          <button
            type="button"
            className="button button-primary"
            disabled={
              mutation.isPending ||
              (!member.archived && (!roots.isSuccess || roots.isFetching || affected.length > 0))
            }
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? 'Đang xử lý…' : member.archived ? 'Khôi phục' : 'Lưu trữ'}
          </button>
        </div>
      </dialog>
    </>
  );
}
