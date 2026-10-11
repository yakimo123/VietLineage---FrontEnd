import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Crosshair,
  GitFork,
  Heart,
  Info,
  Maximize,
  Minus,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { formatLifeYears } from '@/features/members/data';
import { useSession } from '@/features/auth/session';
import { canCreateMember } from '@/features/members/access';
import { useMembers } from '@/features/members/repository';
import type { Member } from '@/features/members/types';
import { Avatar, Badge, EmptyState } from '@/shared/ui';
import { buildFamilyForest, fitTreeZoom, type FamilyNode } from './family-tree';

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

function centerSelected(viewport: HTMLDivElement | null, focusId: string) {
  const node = document.getElementById(`tree-member-${focusId}`);
  if (!viewport || !node) return;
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

function TreePerson({
  member,
  focused,
  onSelect,
}: {
  member: Member;
  focused: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <button
      id={`tree-member-${member.id}`}
      type="button"
      className={`tree-person${focused ? ' tree-person--focus' : ''}`}
      onClick={() => onSelect(member.id)}
      aria-pressed={focused}
    >
      <Avatar name={member.fullName} />
      <span className="tree-person-copy">
        <strong>{member.fullName}</strong>
        <span>{formatLifeYears(member)}</span>
        <small>
          <i className={member.deathDate ? 'tree-status-deceased' : ''} />
          Đời thứ {member.generation}
        </small>
      </span>
    </button>
  );
}

function FamilyBranch({
  node,
  focusId,
  onSelect,
}: {
  node: FamilyNode;
  focusId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <li className="family-branch">
      <div className="tree-household">
        <TreePerson member={node.member} focused={node.member.id === focusId} onSelect={onSelect} />
        {node.spouse && (
          <>
            <div className="tree-spouse-divider" aria-label="Quan hệ hôn phối">
              <Heart size={13} />
            </div>
            <TreePerson
              member={node.spouse}
              focused={node.spouse.id === focusId}
              onSelect={onSelect}
            />
          </>
        )}
      </div>
      {node.children.length > 0 && (
        <ul className="family-children">
          {node.children.map((child) => (
            <FamilyBranch
              key={child.member.id}
              node={child}
              focusId={focusId}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function GenealogyPage() {
  const { session } = useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusId = searchParams.get('focus') ?? 'hung';
  const [zoom, setZoom] = useState(1);
  const canvas = useRef<HTMLDivElement>(null);
  const { data: members = [], isPending, isError, refetch } = useMembers();
  const forest = useMemo(() => buildFamilyForest(members), [members]);
  const selected = members.find((member) => member.id === focusId);
  const generationCount = new Set(members.map((member) => member.generation)).size;
  const select = (id: string) => setSearchParams(id ? { focus: id } : {});
  const relative = (id?: string) => members.find((member) => member.id === id);
  const children = members.filter(
    (member) => member.fatherId === selected?.id || member.motherId === selected?.id,
  );
  useEffect(() => {
    centerSelected(canvas.current, focusId);
  }, [focusId, members]);

  return (
    <div className="genealogy-page">
      <header className="genealogy-page-heading">
        <div>
          <h1>Cây gia phả</h1>
          <p>
            Dòng họ Nguyễn Đình · {members.length} thành viên · {generationCount} đời
          </p>
        </div>
        {canCreateMember(session?.user) && (
          <Link className="button button-primary" to="/members/new">
            <Plus size={17} />
            Thêm thành viên
          </Link>
        )}
      </header>
      {isPending ? (
        <p role="status" className="muted">
          Đang tải cây gia phả…
        </p>
      ) : isError ? (
        <EmptyState
          title="Chưa tải được cây gia phả"
          action={
            canCreateMember(session?.user) && (
              <button className="button button-secondary" onClick={() => void refetch()}>
                Thử lại
              </button>
            )
          }
        />
      ) : members.length === 0 ? (
        <EmptyState
          title="Chưa có thành viên"
          description="Thêm một thành viên để bắt đầu cây gia phả."
          action={
            <Link className="button button-primary" to="/members/new">
              Thêm thành viên
            </Link>
          }
        />
      ) : (
        <section className="genealogy-workspace card">
          <div className="genealogy-toolbar">
            <label className="genealogy-search" htmlFor="tree-focus">
              <Search size={17} />
              <select
                className="select"
                aria-label="Tìm thành viên trên cây"
                id="tree-focus"
                value={selected?.id ?? ''}
                onChange={(event) => select(event.target.value)}
              >
                <option value="">Tìm theo tên thành viên…</option>
                {members.map((member) => (
                  <option value={member.id} key={member.id}>
                    {member.fullName} · Đời {member.generation}
                  </option>
                ))}
              </select>
            </label>
            <span className="genealogy-clan-label">Dòng họ Nguyễn Đình</span>
            <div className="genealogy-canvas-actions">
              <div className="genealogy-zoom">
                <button
                  type="button"
                  aria-label="Thu nhỏ cây"
                  disabled={zoom <= 0.1}
                  onClick={() => setZoom((value) => Math.max(0.1, value - 0.1))}
                >
                  <Minus size={15} />
                </button>
                <span>{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  aria-label="Phóng to cây"
                  disabled={zoom >= 1.5}
                  onClick={() => setZoom((value) => Math.min(1.5, value + 0.1))}
                >
                  <Plus size={15} />
                </button>
              </div>
              <button
                className="genealogy-fit"
                type="button"
                onClick={() => {
                  const viewport = canvas.current;
                  const tree = viewport?.querySelector('.genealogy-tree-scale');
                  if (!viewport || !tree) return;
                  const rect = tree.getBoundingClientRect();
                  setZoom(
                    fitTreeZoom(
                      viewport.clientWidth,
                      viewport.clientHeight,
                      rect.width / zoom,
                      rect.height / zoom,
                    ),
                  );
                  viewport.scrollTo({ left: 0, top: 0, behavior: scrollBehavior() });
                }}
              >
                <Maximize size={15} />
                Vừa màn hình
              </button>
              <button
                className="genealogy-center"
                type="button"
                aria-label="Đưa về trung tâm"
                onClick={() => {
                  centerSelected(canvas.current, focusId);
                }}
              >
                <Crosshair size={16} />
              </button>
            </div>
          </div>
          <div className="genealogy-context-bar">
            <span>
              <GitFork size={18} />
              <strong>Gia phả dòng họ</strong>
            </span>
            <p>
              Đang chọn: <strong>{selected?.fullName ?? 'Chưa chọn thành viên'}</strong>
            </p>
            <details>
              <summary>
                <Info size={15} />
                Đời và Thế hệ
              </summary>
              <p>
                <strong>Đời thứ</strong> là thứ tự truyền đời tính từ tổ tiên.{' '}
                <strong>Thế hệ</strong> là vị trí tương đối so với người làm mốc.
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
                <span>
                  <i />
                  Hôn phối
                </span>
                <span>
                  <b />
                  Đang sống
                </span>
                <span>
                  <b />
                  Đã mất
                </span>
              </div>
              <div
                ref={canvas}
                className="genealogy-scroll"
                aria-label="Sơ đồ gia phả, cuộn ngang để xem thêm"
              >
                <div className="genealogy-tree-scale" style={{ zoom }}>
                  <ul className="family-forest">
                    {forest.map((node) => (
                      <FamilyBranch
                        key={node.member.id}
                        node={node}
                        focusId={focusId}
                        onSelect={select}
                      />
                    ))}
                  </ul>
                </div>
              </div>
              <p className="genealogy-canvas-hint">
                Chọn một thành viên để xem thông tin · Cuộn ngang để khám phá cây
              </p>
            </div>
            <aside className="genealogy-member-panel">
              {selected ? (
                <>
                  <div className="genealogy-selected-avatar">
                    <Avatar name={selected.fullName} size="lg" />
                    <h2>{selected.fullName}</h2>
                    <p>{formatLifeYears(selected)}</p>
                    <div className="inline-actions">
                      <Badge tone="gold">Đời thứ {selected.generation}</Badge>
                      <Badge tone={selected.deathDate ? 'neutral' : 'green'}>
                        {selected.deathDate ? 'Đã mất' : 'Đang sống'}
                      </Badge>
                    </div>
                  </div>
                  <div className="genealogy-panel-facts">
                    <h3>Thông tin gia đình</h3>
                    <dl>
                      <div>
                        <dt>Cha</dt>
                        <dd>{relative(selected.fatherId)?.fullName ?? 'Chưa ghi nhận'}</dd>
                      </div>
                      <div>
                        <dt>Mẹ</dt>
                        <dd>{relative(selected.motherId)?.fullName ?? 'Chưa ghi nhận'}</dd>
                      </div>
                      <div>
                        <dt>Vợ / chồng</dt>
                        <dd>{relative(selected.spouseId)?.fullName ?? 'Chưa ghi nhận'}</dd>
                      </div>
                      <div>
                        <dt>Con</dt>
                        <dd>
                          {children.map((member) => member.fullName).join(', ') || 'Chưa ghi nhận'}
                        </dd>
                      </div>
                      <div>
                        <dt>Quê quán</dt>
                        <dd>{selected.hometown || 'Chưa bổ sung'}</dd>
                      </div>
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
                </>
              ) : (
                <div className="genealogy-panel-empty">
                  <Users size={32} />
                  <p>Chọn một thành viên trên cây để xem hồ sơ và các mối quan hệ.</p>
                </div>
              )}
            </aside>
          </div>
          <p className="genealogy-note">
            <Info size={16} aria-hidden="true" />
            Gia phả từ dữ liệu gia đình hư cấu. Thành viên chưa có liên kết được hiển thị riêng.
          </p>
        </section>
      )}
    </div>
  );
}
