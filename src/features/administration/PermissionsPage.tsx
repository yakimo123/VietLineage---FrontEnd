import { useState } from 'react';
import { History, LockKeyhole, Plus, Search, ShieldCheck, Users } from 'lucide-react';
import { Avatar, Badge, EmptyState } from '@/shared/ui';
import { useConfirmNavigation, useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useMembers } from '@/features/members/repository';
import {
  AdministrationFeedback,
  AdministrationHeader,
  AdminDialog,
  AdminLoading,
  BackToAdministration,
  normalizeAdministrationSearch,
} from './components';
import { useAdministration, useAdministrationMutation } from './repository';
import { committeeRoleLabels, permissionGroups } from './types';
import type { CommitteePerson, CommitteeRole, Permission } from './types';
import './administration.css';

const inheritedByRole: Record<CommitteeRole, Permission[]> = {
  elder: ['tree.read', 'members.read', 'tree.propose'],
  coordinator: ['tree.read', 'members.read', 'events.edit'],
  deputy: ['tree.read', 'members.read'],
  secretary: ['tree.read', 'members.read', 'tree.propose', 'heritage.edit'],
  treasurer: ['tree.read', 'members.read'],
  education: ['tree.read', 'members.read', 'events.edit'],
  ceremony: ['tree.read', 'members.read', 'events.edit'],
};

function PersonPermissionEditor({
  person,
  onSaved,
}: {
  person: CommitteePerson;
  onSaved: (message: string) => void;
}) {
  const mutation = useAdministrationMutation();
  const [role, setRole] = useState(person.role);
  const [permissions, setPermissions] = useState<Permission[]>(person.permissions);
  const dirty =
    role !== person.role ||
    permissions.length !== person.permissions.length ||
    permissions.some((permission) => !person.permissions.includes(permission));
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty,
    pending: mutation.isPending,
    description: `Chức vụ và quyền hạn của ${person.name}.`,
  });
  const inherited = inheritedByRole[role];
  function togglePermission(permission: Permission) {
    if (mutation.isPending) return;
    setPermissions((current) =>
      current.includes(permission)
        ? current.filter((item) => item !== permission)
        : [...current, permission],
    );
  }
  async function save() {
    if (mutation.isPending || !dirty || person.status !== 'active') return;
    try {
      await mutation.mutateAsync({ action: 'person', id: person.id, role, permissions });
      markClean();
      onSaved(`Đã lưu chức vụ và quyền của ${person.name} trên trình duyệt này.`);
    } catch {
      /* The mutation error is rendered inline. */
    }
  }
  return (
    <section className="card admin-permission-editor">
      <div className="admin-section-heading">
        <div>
          <h2>
            <ShieldCheck size={21} />
            Quyền hạn của {person.name}
          </h2>
          <p>Nhiệm kỳ {person.term} • Phạm vi: Toàn dòng họ</p>
        </div>
      </div>
      <label className="field">
        Chức vụ trong nhiệm kỳ
        <select
          className="select"
          value={role}
          onChange={(event) => setRole(event.target.value as CommitteeRole)}
          disabled={person.status !== 'active' || mutation.isPending}
        >
          {Object.entries(committeeRoleLabels).map(([key, value]) => (
            <option value={key} key={key}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <div className="admin-permission-legend">
        <Badge>Được cấp trực tiếp</Badge>
        <span>
          <LockKeyhole size={13} />
          Kế thừa từ chức vụ
        </span>
      </div>
      {permissionGroups.map((group) => (
        <fieldset key={group.title} className="admin-permission-group">
          <legend>{group.title}</legend>
          {group.items.map((item) => {
            const locked = inherited.includes(item.key);
            return (
              <label className="admin-permission-row" key={item.key}>
                <span>
                  {item.label}
                  <small>
                    {locked ? 'Kế thừa từ chức vụ • không chỉnh riêng' : 'Quyền được cấp trực tiếp'}
                  </small>
                </span>
                {locked ? (
                  <span className="admin-permission-locked">
                    <LockKeyhole size={15} />
                    Có quyền
                  </span>
                ) : (
                  <input
                    aria-label={item.label}
                    type="checkbox"
                    checked={permissions.includes(item.key)}
                    disabled={person.status !== 'active' || mutation.isPending}
                    onChange={() => togglePermission(item.key)}
                  />
                )}
              </label>
            );
          })}
        </fieldset>
      ))}
      <div className="notice">
        <ShieldCheck size={18} />
        <p>
          Không tự phê duyệt đề xuất của chính mình. Chức vụ ban liên lạc không tự động thay thế vai
          trò tài khoản hệ thống. Backend sẽ quyết định quyền thực thi.
        </p>
      </div>
      {mutation.error && <AdministrationFeedback error message={mutation.error.message} />}
      <div className="admin-footer-actions">
        <button
          className="button button-secondary"
          disabled={!dirty || mutation.isPending}
          onClick={() =>
            confirmDiscard(() => {
              setRole(person.role);
              setPermissions(person.permissions);
              mutation.reset();
            })
          }
        >
          Hủy thay đổi
        </button>
        <button
          className="button button-primary"
          disabled={!dirty || mutation.isPending || person.status !== 'active'}
          onClick={() => void save()}
        >
          {mutation.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
        </button>
      </div>
    </section>
  );
}

export function PermissionsPage() {
  const query = useAdministration();
  const membersQuery = useMembers();
  const addMutation = useAdministrationMutation();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('2025–2030');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedId, setSelectedId] = useState('staff-ha');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [newMemberId, setNewMemberId] = useState('');
  const [newRole, setNewRole] = useState<CommitteeRole>('secretary');
  const [feedback, setFeedback] = useState('');
  const [editorRevision, setEditorRevision] = useState(0);
  const confirmNavigation = useConfirmNavigation();
  const { markClean: markAddClean, confirmDiscard: confirmAddDiscard } = useUnsavedChanges({
    dirty: addOpen && (newMemberId !== '' || newRole !== 'secretary'),
    pending: addMutation.isPending,
    description: 'Thông tin bổ sung nhân sự ban liên lạc.',
  });
  if (!query.data)
    return (
      <AdminLoading
        pending={query.isPending}
        message={query.error?.message}
        retry={() => void query.refetch()}
      />
    );
  const { committee } = query.data;
  const filtered = committee.filter(
    (person) =>
      person.term === term &&
      (roleFilter === 'all' || person.role === roleFilter) &&
      (statusFilter === 'all' || person.status === statusFilter) &&
      normalizeAdministrationSearch(person.name).includes(normalizeAdministrationSearch(search)),
  );
  const selected = filtered.find((person) => person.id === selectedId) ?? filtered[0];
  const active = committee.filter((person) => person.status === 'active');
  const candidates = (membersQuery.data ?? []).filter(
    (member) => !member.deathDate && !active.some((person) => person.memberId === member.id),
  );
  function changeFilters(next: {
    search?: string;
    term?: string;
    roleFilter?: string;
    statusFilter?: string;
  }) {
    const nextSearch = next.search ?? search;
    const nextTerm = next.term ?? term;
    const nextRole = next.roleFilter ?? roleFilter;
    const nextStatus = next.statusFilter ?? statusFilter;
    const remaining = committee.filter(
      (person) =>
        person.term === nextTerm &&
        (nextRole === 'all' || person.role === nextRole) &&
        (nextStatus === 'all' || person.status === nextStatus) &&
        normalizeAdministrationSearch(person.name).includes(
          normalizeAdministrationSearch(nextSearch),
        ),
    );
    const nextSelected = remaining.find((person) => person.id === selectedId) ?? remaining[0];
    const apply = () => {
      setSearch(nextSearch);
      setTerm(nextTerm);
      setRoleFilter(nextRole);
      setStatusFilter(nextStatus);
    };
    if (nextSelected?.id !== selected?.id) confirmNavigation(apply);
    else apply();
  }
  async function addPerson(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (addMutation.isPending) return;
    const member = candidates.find((item) => item.id === newMemberId);
    if (!member) return;
    try {
      const result = await addMutation.mutateAsync({
        action: 'add-person',
        memberId: member.id,
        name: member.fullName,
        generation: member.generation,
        role: newRole,
      });
      markAddClean();
      setSelectedId(result.committee.at(-1)?.id ?? '');
      setTerm('2025–2030');
      setRoleFilter('all');
      setStatusFilter('all');
      setSearch('');
      setAddOpen(false);
      setFeedback(`Đã bổ sung ${member.fullName} vào danh sách nhân sự phát triển.`);
    } catch {
      /* Inline error. */
    }
  }
  return (
    <div className="administration-page">
      <AdministrationHeader
        title="Ban liên lạc & phân quyền"
        description="Quản lý nhân sự phụ trách và quyền hạn theo nhiệm kỳ của dòng họ."
        actions={
          <>
            <BackToAdministration />
            <button className="button button-secondary" onClick={() => setHistoryOpen(true)}>
              <History size={17} />
              Lịch sử nhiệm kỳ
            </button>
            <button
              className="button button-primary"
              onClick={() => {
                confirmNavigation(() => {
                  setEditorRevision((value) => value + 1);
                  setAddOpen(true);
                  setNewMemberId('');
                  setNewRole('secretary');
                  addMutation.reset();
                });
              }}
            >
              <Plus size={17} />
              Bổ sung nhân sự
            </button>
          </>
        }
      />
      {feedback && <AdministrationFeedback message={feedback} />}
      <section className="card admin-term-card">
        <div>
          <span className="admin-square-icon">
            <Users size={26} />
          </span>
          <div>
            <h2>Ban liên lạc nhiệm kỳ {term}</h2>
            <p>Danh sách nhân sự và quyền được giao trong dữ liệu phát triển.</p>
          </div>
          <Badge tone={term === '2025–2030' ? 'green' : 'neutral'}>
            {term === '2025–2030' ? 'Đang hoạt động' : 'Nhiệm kỳ trước'}
          </Badge>
        </div>
        <dl>
          <div>
            <dt>Thời gian</dt>
            <dd>{term === '2025–2030' ? '01/2025 – 12/2030' : '01/2020 – 12/2025'}</dd>
          </div>
          <div>
            <dt>Tổng nhân sự</dt>
            <dd>{committee.filter((person) => person.term === term).length} thành viên</dd>
          </div>
          <div>
            <dt>Phạm vi phụ trách</dt>
            <dd>Toàn dòng họ Nguyễn Đình</dd>
          </div>
          <div>
            <dt>Hiệu lực cấu hình</dt>
            <dd>Trình duyệt hiện tại</dd>
          </div>
        </dl>
        <div className="notice">
          <ShieldCheck size={17} />
          <p>
            Chức vụ dòng họ có thời hạn nhiệm kỳ. Cấu hình FE này chưa cấp quyền thật trên máy chủ.
          </p>
        </div>
      </section>
      <div className="admin-permission-layout">
        <div className="admin-permission-list">
          <section className="card admin-filter-bar">
            <label className="admin-search">
              <Search size={18} />
              <input
                className="input"
                value={search}
                onChange={(event) => changeFilters({ search: event.target.value })}
                placeholder="Tìm nhân sự theo họ tên…"
                aria-label="Tìm nhân sự"
              />
            </label>
            <select
              className="select"
              value={term}
              onChange={(event) => changeFilters({ term: event.target.value })}
              aria-label="Lọc nhiệm kỳ"
            >
              <option>2025–2030</option>
              <option>2020–2025</option>
            </select>
            <select
              className="select"
              value={roleFilter}
              onChange={(event) => changeFilters({ roleFilter: event.target.value })}
              aria-label="Lọc chức vụ"
            >
              <option value="all">Chức vụ: Tất cả</option>
              {Object.entries(committeeRoleLabels).map(([key, value]) => (
                <option value={key} key={key}>
                  {value}
                </option>
              ))}
            </select>
            <select
              className="select"
              value={statusFilter}
              onChange={(event) => changeFilters({ statusFilter: event.target.value })}
              aria-label="Lọc trạng thái nhân sự"
            >
              <option value="all">Trạng thái: Tất cả</option>
              <option value="active">Đang nhiệm</option>
              <option value="ended">Đã mãn nhiệm</option>
            </select>
            <button
              className="button button-ghost"
              onClick={() => {
                changeFilters({
                  search: '',
                  term: '2025–2030',
                  roleFilter: 'all',
                  statusFilter: 'all',
                });
              }}
            >
              Đặt lại
            </button>
          </section>
          <section className="card admin-people-table">
            <div className="admin-section-heading">
              <h2>Danh sách nhân sự & chức vụ</h2>
              <Badge tone="neutral">{filtered.length} nhân sự</Badge>
            </div>
            {filtered.length ? (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Thành viên</th>
                      <th>Chức vụ / Thời hạn</th>
                      <th>Quyền trực tiếp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((person) => (
                      <tr
                        key={person.id}
                        className={selected?.id === person.id ? 'admin-selected-row' : ''}
                      >
                        <td>
                          <button
                            className="admin-person admin-person-button"
                            onClick={() => {
                              if (selected?.id !== person.id)
                                confirmNavigation(() => setSelectedId(person.id));
                            }}
                            aria-pressed={selected?.id === person.id}
                          >
                            <Avatar name={person.name} />
                            <span>
                              <strong>{person.name}</strong>
                              <small>
                                Đời thứ {person.generation} •{' '}
                                {person.status === 'active' ? 'Đang nhiệm' : 'Đã mãn nhiệm'}
                              </small>
                            </span>
                          </button>
                        </td>
                        <td>
                          <strong>{committeeRoleLabels[person.role]}</strong>
                          <small>{person.term} • Toàn dòng họ</small>
                        </td>
                        <td>
                          <span className="admin-permission-count">
                            <ShieldCheck size={15} />
                            {person.permissions.length} quyền
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                title="Không có nhân sự phù hợp"
                description={
                  term === '2020–2025'
                    ? 'Chưa có hồ sơ nhiệm kỳ trước trong dữ liệu hiện tại.'
                    : 'Thử bỏ bớt bộ lọc.'
                }
              />
            )}
          </section>
        </div>
        {selected ? (
          <PersonPermissionEditor
            key={`${selected.id}-${selected.role}-${selected.permissions.join('.')}-${editorRevision}`}
            person={selected}
            onSaved={setFeedback}
          />
        ) : (
          <section className="card admin-section">
            <EmptyState
              title="Chọn một nhân sự"
              description="Quyền hạn tương ứng sẽ xuất hiện ở đây."
            />
          </section>
        )}
      </div>
      {historyOpen && (
        <AdminDialog title="Lịch sử nhiệm kỳ" onClose={() => setHistoryOpen(false)}>
          <div className="admin-term-history">
            <History size={24} />
            <div>
              <h3>Nhiệm kỳ 2025–2030</h3>
              <p>{active.length} nhân sự • 01/2025 – 12/2030</p>
              <Badge>Đang hoạt động</Badge>
            </div>
          </div>
          <p className="muted">
            Chưa có dữ liệu nhiệm kỳ 2020–2025. Bạn có thể chọn nhiệm kỳ trước trong bộ lọc để xem
            trạng thái trống.
          </p>
          <button
            className="button button-secondary full-width"
            onClick={() => {
              setHistoryOpen(false);
              changeFilters({ term: '2020–2025' });
            }}
          >
            Xem nhiệm kỳ trước
          </button>
        </AdminDialog>
      )}
      {addOpen && (
        <AdminDialog
          title="Bổ sung nhân sự ban liên lạc"
          busy={addMutation.isPending}
          onClose={() => confirmAddDiscard(() => setAddOpen(false))}
        >
          <p className="muted">
            Chọn thành viên đang sống chưa có trong ban liên lạc nhiệm kỳ hiện tại. Thao tác chưa
            phải quyết định bổ nhiệm chính thức.
          </p>
          <form
            className="admin-form"
            aria-busy={addMutation.isPending}
            onSubmit={(event) => void addPerson(event)}
          >
            <label className="field">
              Thành viên
              <select
                className="select"
                required
                value={newMemberId}
                disabled={membersQuery.isPending || membersQuery.isError || addMutation.isPending}
                onChange={(event) => setNewMemberId(event.target.value)}
              >
                <option value="">Chọn thành viên…</option>
                {candidates.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.fullName} • Đời thứ {member.generation}
                  </option>
                ))}
              </select>
            </label>
            {membersQuery.isPending && <p role="status">Đang tải danh sách thành viên…</p>}
            {membersQuery.isError && (
              <div className="admin-candidate-error">
                <AdministrationFeedback
                  error
                  message="Chưa tải được danh sách thành viên. Vui lòng thử lại trước khi bổ sung nhân sự."
                />
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => void membersQuery.refetch()}
                >
                  Tải lại thành viên
                </button>
              </div>
            )}
            {membersQuery.isSuccess && !candidates.length && (
              <p className="muted">
                Không còn thành viên phù hợp. Bổ sung hồ sơ tại Danh sách thành viên trước.
              </p>
            )}
            <label className="field">
              Chức vụ đề xuất
              <select
                className="select"
                value={newRole}
                disabled={addMutation.isPending}
                onChange={(event) => setNewRole(event.target.value as CommitteeRole)}
              >
                {Object.entries(committeeRoleLabels).map(([key, value]) => (
                  <option value={key} key={key}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            {addMutation.error && (
              <AdministrationFeedback error message={addMutation.error.message} />
            )}
            <div className="admin-footer-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={addMutation.isPending}
                onClick={() => confirmAddDiscard(() => setAddOpen(false))}
              >
                Hủy
              </button>
              <button
                type="submit"
                className="button button-primary"
                disabled={!newMemberId || membersQuery.isError || addMutation.isPending}
              >
                {addMutation.isPending ? 'Đang lưu…' : 'Bổ sung vào danh sách'}
              </button>
            </div>
          </form>
        </AdminDialog>
      )}
    </div>
  );
}
