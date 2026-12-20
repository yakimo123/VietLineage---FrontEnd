import { useQueries } from '@tanstack/react-query';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { genealogyRepository } from './repository';
import { memberProfileQuery } from '@/features/backend-members/member-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Link2 } from 'lucide-react';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { copyPublicLink } from '@/features/public/QrImage';
import { treeNavigationApi, type NavigationLink } from './tree-navigation';

const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Không thực hiện được. Hãy thử lại.';

/** A link to take away: one this profile opens, or one that lets another clan read this tree. */
type Revoking = { link: NavigationLink; side: 'mine' | 'incoming' };

export function TreeNavigationPanel({
  userId,
  clanId,
  treeId,
  treeName,
  memberId,
  memberName,
  memberIds,
  owner,
}: {
  userId: string;
  clanId: number;
  treeId: number;
  treeName: string;
  memberId: number;
  memberName: string;
  memberIds: number[];
  owner: boolean;
}) {
  const { trees } = useActiveClan();
  const relations = useQuery({
    queryKey: ['api', userId, 'clan-relationships', clanId],
    queryFn: ({ signal }) => genealogyRepository.listClanRelationships(clanId, signal),
    enabled: trees.length > 1,
    staleTime: 30000,
    retry: false,
  });
  const visible = new Set(memberIds);
  const related = [
    ...new Set(
      (relations.data ?? [])
        .filter(
          (r) =>
            r.status === 'ACCEPTED' && (r.fromMemberId === memberId || r.toMemberId === memberId),
        )
        .map((r) => (r.fromMemberId === memberId ? r.toMemberId : r.fromMemberId))
        .filter((id) => !visible.has(id)),
    ),
  ];
  const profiles = useQueries({
    queries: related.map((id) => ({
      ...memberProfileQuery(userId, id),
      staleTime: 30000,
      retry: false,
    })),
  });
  const other = profiles.flatMap((p) =>
    p.data &&
    !p.data.archived &&
    p.data.familyTreeId !== treeId &&
    trees.some((t) => t.id === p.data?.familyTreeId)
      ? [p.data]
      : [],
  );
  const checking = relations.isFetching || profiles.some((p) => p.isFetching);
  const failed = relations.isError || profiles.some((p) => p.isError);
  const client = useQueryClient();
  const links = useQuery({
    queryKey: ['tree-navigation', userId, treeId, memberIds],
    queryFn: ({ signal }) => treeNavigationApi.links(treeId, memberIds, signal),
    staleTime: 0,
  });
  const received = useQuery({
    queryKey: ['tree-navigation-received', userId, clanId],
    queryFn: ({ signal }) => treeNavigationApi.received(clanId, signal),
    enabled: owner,
    staleTime: 0,
  });
  const [linking, setLinking] = useState(false);
  const [label, setLabel] = useState('Xem gia phả bên kia');
  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<NavigationLink | null>(null);
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<Revoking | null>(null);
  const [revokeError, setRevokeError] = useState<unknown>(null);
  const mine = links.data?.filter((link) => link.sourceMemberId === memberId) ?? [];
  const incoming =
    received.data?.filter(
      (link) => link.targetTreeId === treeId && link.targetFocusMemberId === memberId,
    ) ?? [];
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['tree-navigation', userId, treeId] }),
      client.invalidateQueries({ queryKey: ['tree-navigation-received', userId, clanId] }),
    ]);
  };

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setCreatedCode(null);
    try {
      const result = await treeNavigationApi.invite(clanId, memberId, label);
      setCreatedCode(result.invitationCode ?? null);
      setNotice('Đã tạo mã mời. Hãy gửi mã cho chủ dòng họ bên kia.');
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  async function inspect(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setPreview(null);
    setNotice(null);
    try {
      setPreview(await treeNavigationApi.preview(code.trim().toUpperCase()));
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  async function accept() {
    if (!preview) return;
    const source = preview.sourceClanName;
    setBusy(true);
    setError(null);
    try {
      await treeNavigationApi.accept(clanId, code.trim().toUpperCase(), treeId, memberId);
      setPreview(null);
      setCode('');
      setNotice(
        `Đã cho thành viên dòng họ ${source} xem cây “${treeName}”, kể cả các hồ sơ chỉ thành viên dòng họ được xem.`,
      );
      await refresh();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  async function revoke() {
    if (!revoking) return;
    setBusy(true);
    setRevokeError(null);
    try {
      await treeNavigationApi.revoke(clanId, revoking.link.id);
      setRevoking(null);
      setNotice('Đã thu hồi liên kết.');
      await refresh();
    } catch (cause) {
      setRevokeError(cause);
    } finally {
      setBusy(false);
    }
  }
  function askRevoke(link: NavigationLink, side: Revoking['side']) {
    setRevokeError(null);
    setRevoking({ link, side });
  }
  async function copyCode(value: string) {
    try {
      await copyPublicLink(value);
      setNotice('Đã sao chép mã mời.');
    } catch {
      setNotice('Hãy chọn và sao chép mã mời hiển thị ở trên.');
    }
  }

  return (
    <section className="api-tree-navigation" aria-label="Liên kết gia phả khác">
      <h3>
        <Link2 size={17} aria-hidden="true" /> Gia phả liên kết
      </h3>
      {other.map((p) => (
        <Link
          key={p.id}
          className="api-tree-navigation-item"
          to={'/tree?clanId=' + clanId + '&treeId=' + p.familyTreeId + '&focus=' + p.id}
        >
          Nối với {p.fullName} ở cây {trees.find((t) => t.id === p.familyTreeId)?.name}
        </Link>
      ))}
      {checking && <p role="status">Đang kiểm tra quan hệ giữa các cây…</p>}
      {failed && (
        <p>
          Chưa đọc đủ quan hệ giữa các cây.{' '}
          <button
            type="button"
            onClick={() => {
              void relations.refetch();
              profiles.filter((p) => p.isError).forEach((p) => void p.refetch());
            }}
          >
            Thử lại
          </button>
        </p>
      )}
      {links.isPending && <p role="status">Đang tải liên kết…</p>}
      {links.isError && (
        <p role="alert">
          {message(links.error)}{' '}
          <button type="button" onClick={() => void links.refetch()}>
            Thử lại
          </button>
        </p>
      )}
      {links.isSuccess &&
        (mine.length
          ? mine.map((link) => (
              <div className="api-tree-navigation-item" key={link.id}>
                <Link
                  className="button button-secondary"
                  to={`/linked-trees/${link.id}?from=${memberId}`}
                >
                  {link.label} <ArrowUpRight size={15} aria-hidden="true" />
                </Link>
                <small>{link.targetTreeName}</small>
                {owner && (
                  <button
                    type="button"
                    className="button button-ghost"
                    disabled={busy}
                    onClick={() => askRevoke(link, 'mine')}
                  >
                    Thu hồi
                  </button>
                )}
              </div>
            ))
          : !checking && !failed && !other.length && <p>Chưa có liên kết từ hồ sơ này.</p>)}
      {owner && (
        <>
          {received.isError && (
            <p role="alert">
              {message(received.error)}{' '}
              <button type="button" onClick={() => void received.refetch()}>
                Thử lại
              </button>
            </p>
          )}
          {incoming.map((link) => (
            <div className="api-tree-navigation-item" key={link.id}>
              <span>
                Đã chia sẻ cây này với dòng họ {link.sourceClanName} từ hồ sơ{' '}
                {link.sourceMemberName}.
              </span>
              <button
                type="button"
                className="button button-ghost"
                disabled={busy}
                onClick={() => askRevoke(link, 'incoming')}
              >
                Thu hồi quyền xem
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button button-secondary"
            aria-expanded={linking}
            aria-controls="tree-navigation-forms"
            onClick={() => setLinking((value) => !value)}
          >
            Liên kết với gia phả khác
          </button>
          {linking && (
            <div id="tree-navigation-forms" className="api-tree-navigation-forms">
              <p>
                Điểm đang chọn là {memberName} ở cây “{treeName}”. Để thành viên mở được cây của
                dòng họ khác từ hồ sơ này, tạo mã rồi gửi cho chủ dòng họ bên kia. Bên nhận mở hồ sơ
                làm điểm đến trước khi nhập mã và xác nhận.
              </p>
              <form onSubmit={(event) => void create(event)}>
                <label htmlFor="navigation-label">Nhãn ở hồ sơ {memberName}</label>
                <input
                  id="navigation-label"
                  className="input"
                  value={label}
                  maxLength={80}
                  onChange={(event) => setLabel(event.target.value)}
                  required
                />
                <button className="button button-secondary" type="submit" disabled={busy}>
                  Tạo mã mời liên kết
                </button>
              </form>
              {createdCode && (
                <div className="api-tree-navigation-code">
                  <p role="status">
                    Mã mời chỉ hiển thị lần này: <strong>{createdCode}</strong>
                  </p>
                  <button
                    type="button"
                    className="button button-ghost"
                    onClick={() => void copyCode(createdCode)}
                  >
                    Sao chép mã
                  </button>
                </div>
              )}
              <p>
                Nhận được mã từ dòng họ khác: nhập ở dưới để cho họ xem cây của mình từ hồ sơ này.
              </p>
              <form onSubmit={(event) => void inspect(event)}>
                <label htmlFor="navigation-code">Mã mời từ dòng họ khác</label>
                <input
                  id="navigation-code"
                  className="input"
                  value={code}
                  autoComplete="off"
                  onChange={(event) => {
                    setCode(event.target.value);
                    setPreview(null);
                  }}
                  placeholder="TNL-…"
                  required
                />
                <button className="button button-secondary" type="submit" disabled={busy}>
                  Xem mã mời
                </button>
              </form>
              {preview && (
                <div className="api-tree-navigation-preview">
                  <p>
                    Liên kết “{preview.label}” từ {preview.sourceMemberName} (dòng họ{' '}
                    {preview.sourceClanName}) sẽ mở cây “{treeName}”, tập trung vào {memberName}.
                  </p>
                  <p>
                    Thành viên đang hoạt động của dòng họ {preview.sourceClanName} sẽ xem được cây
                    này, kể cả các hồ sơ chỉ thành viên dòng họ được xem. Họ không sửa được gì.
                  </p>
                  <p>Hai cây giữ riêng hồ sơ và quan hệ đã có. Mã mời chỉ cấp quyền mở cây.</p>
                  <button
                    className="button button-primary"
                    type="button"
                    disabled={busy}
                    onClick={() => void accept()}
                  >
                    Chấp nhận chia sẻ cây này
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {/* Only in the page while asking, so its title never joins the member panel's headings. */}
      {revoking && (
        <ConfirmDialog
          open
          title={revoking.side === 'incoming' ? 'Thu hồi quyền xem cây?' : 'Thu hồi liên kết?'}
          confirmLabel="Thu hồi"
          danger
          pending={busy}
          error={revokeError}
          onConfirm={() => void revoke()}
          onClose={() => {
            setRevoking(null);
            setRevokeError(null);
          }}
        >
          <p>
            {revoking.side === 'incoming'
              ? `Thành viên dòng họ ${revoking.link.sourceClanName} sẽ không xem được cây “${treeName}” nữa.`
              : `Nút “${revoking.link.label}” sẽ biến mất khỏi hồ sơ ${memberName}.`}{' '}
            Muốn nối lại phải tạo mã mời mới và chờ bên kia chấp nhận.
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}
