import { ImportSteps, PreviewTree } from './PreviewTree';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeading, EmptyState } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { useActiveClan, useClanDirectory } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { NewImport, SourceSharing } from './ImportForms';
import { PreviewDestination, PreviewMatching } from './PreviewMatching';
import {
  genealogyImports,
  type ImportPreview,
  type ImportRequest,
  type ImportSide,
} from './repository';
import './genealogy-imports.css';
import { ReceiveLink } from './ReceiveLink';

const statusText = {
  INVITED: 'Chờ tiếp nhận',
  REVIEW: 'Đang đối chiếu',
  COMPLETED: 'Đã nhập',
  CANCELLED: 'Đã hủy',
};
const connectionText = {
  FOREST: 'Ghép theo hồ sơ đã đối chiếu',
  SAME_PERSON: 'Cùng một người',
  PARENT_CHILD: 'Cha/mẹ – con',
  UNRESOLVED: 'Chưa rõ quan hệ',
};
const errors: Record<string, string> = {
  IMPORT_MATCH_REVIEW_REQUIRED:
    'Bấm hồ sơ được đánh dấu trên cây để xác nhận cùng người hoặc giữ riêng.',
  IMPORT_TARGET_ALREADY_MATCHED:
    'Hồ sơ bên nhận đã được ghép với một người khác. Hãy kiểm tra lại.',
  ACTIVE_BRANCH_UNDER_ARCHIVED_PARENT: 'Cần khôi phục chi cha trước khi nhập chi con.',
  ARCHIVED_BRANCH_ROOT_IN_USE: 'Hồ sơ gốc đang thuộc một chi đã lưu trữ.',
  BRANCH_LIMIT_REACHED: 'Cây nhận đã đạt giới hạn số chi.',
  BRANCH_NAME_REQUIRED: 'Hãy nhập tên chi sau khi chuyển.',
  BRANCH_ROOT_ALREADY_USED: 'Người được chọn đã là gốc của một chi khác.',
  BRANCH_ROOT_NOT_DESCENDANT: 'Gốc chi phải là hậu duệ của gốc chi cha.',
  BRANCH_ROOT_OUTSIDE_SCOPE: 'Người gốc nằm ngoài phạm vi đã chia sẻ.',
  COMMITTEE_REFERENCE_REQUIRES_RESOLUTION:
    'Hãy xử lý các thành viên hội đồng liên quan trước khi nhập.',
  CONNECTION_EVIDENCE_REQUIRED: 'Hãy chọn tư liệu làm căn cứ cho điểm nối.',
  CONNECTION_OUTSIDE_DISCLOSURE: 'Điểm nối nằm ngoài các hồ sơ hai bên đã chia sẻ.',
  CROSS_CLAN_IMPORT_REQUIRED: 'Chỉ có thể chuyển giữa hai dòng họ khác nhau.',
  DEPENDENCY_DECISIONS_REQUIRED: 'Cần đối chiếu cách xử lý dữ liệu liên quan.',
  EMPTY_SOURCE_SCOPE: 'Không còn hồ sơ trong phạm vi chuyển.',
  EVENT_REFERENCE_REQUIRES_RESOLUTION: 'Cần xử lý các sự kiện đang gắn với hồ sơ nguồn.',
  HERITAGE_REFERENCE_REQUIRES_RESOLUTION: 'Hãy kiểm tra tư liệu gắn với các hồ sơ nguồn.',
  IDENTITY_CONNECTION_UNCONFIRMED: 'Cần xác nhận hai hồ sơ là cùng một người.',
  IMPORT_ALREADY_ACCEPTED: 'Đề nghị đã được tiếp nhận. Hãy tải lại.',
  IMPORT_BRANCH_HIERARCHY_UNRESOLVED: 'Hãy xác định thứ tự chi cha và chi con.',
  IMPORT_DUPLICATE_LIMIT: 'Có quá nhiều hồ sơ trùng. Hãy thu hẹp phạm vi chuyển.',
  IMPORT_INVENTORY_LIMIT: 'Dữ liệu quá lớn. Hãy chuyển từng chi nhỏ hơn.',
  IMPORT_PLAN_REQUIRED: 'Hãy lưu kế hoạch trước khi tạo bản xem trước.',
  IMPORT_SOURCE_BRANCH_UNANCHORED: 'Cần chọn gốc chi nguồn còn hoạt động.',
  INVALID_CONNECTION: 'Kiểm tra lại hai hồ sơ tại điểm nối.',
  INVALID_EXISTING_BRANCH: 'Chi nhận đã chọn không còn phù hợp.',
  INVALID_MEMBER_DECISION: 'Kiểm tra lại cách ghép các hồ sơ.',
  INVALID_PARENT_CONNECTION: 'Hãy kiểm tra hướng nối cha mẹ và con.',
  INVALID_TARGET_PARENT_BRANCH: 'Chi cha ở cây nhận không hợp lệ.',
  INVALID_TARGET_VISIBILITY: 'Phạm vi xem hồ sơ ở cây nhận không hợp lệ.',
  INVITATION_NOT_ACCEPTED: 'Bên nhận cần tiếp nhận đề nghị trước.',
  NAVIGATION_LINK_REQUIRES_RESOLUTION: 'Cần xử lý các liên kết giữa những cây liên quan.',
  OPEN_CHANGE_PROPOSALS: 'Còn đề xuất chỉnh sửa chưa xử lý.',
  OPEN_PRIVACY_REQUESTS: 'Còn yêu cầu riêng tư chưa xử lý.',
  RELATIONSHIP_FACT_CONFLICT: 'Thông tin quan hệ ở hai cây chưa khớp.',
  SIBLING_ORDER_CONFLICT: 'Thứ tự anh chị em ở hai cây chưa khớp.',
  SIBLING_ORDER_CYCLE: 'Thứ tự anh chị em tạo thành vòng lặp.',
  SOURCE_BRANCH_ROOT_EXCLUDED: 'Không thể loại người gốc khỏi chi nguồn.',
  TARGET_DISCLOSURE_REQUIRED: 'Bên nhận cần chia sẻ hồ sơ để đối chiếu.',
  TARGET_MEMBER_UNAVAILABLE: 'Hồ sơ đích không còn khả dụng.',
  TARGET_OWNER_REQUIRED: 'Chỉ chủ dòng họ nhận mới thực hiện được bước này.',
  UNDISCLOSED_FIELD_DECISION: 'Chỉ có thể chọn dữ liệu đã chia sẻ.',
  UNRESOLVED_ORIGIN_NOTE_REQUIRED: 'Hãy ghi nguồn cho quan hệ chưa rõ.',
  UNRESOLVED_SOURCE_RELATIONSHIPS: 'Còn quan hệ nguồn chưa được xử lý.',

  IMPORT_PREVIEW_STALE:
    'Dữ liệu đã thay đổi. Hãy làm mới đề nghị, tạo bản xem trước và xác nhận lại.',
  IMPORT_PREVIEW_BLOCKED: 'Bản xem trước còn vấn đề cần xử lý.',
  BOTH_OWNERS_MUST_CONFIRM: 'Cả hai chủ dòng họ cần xác nhận cùng một bản xem trước.',
  IMPORT_SOURCE_SCOPE_CHANGED: 'Phạm vi nguồn đã thay đổi. Chủ dòng họ nguồn cần chia sẻ lại.',
  IMPORT_OWNERSHIP_CHANGED: 'Chủ dòng họ đã thay đổi. Hãy tạo đề nghị mới với chủ hiện tại.',
  IMPORT_TERMINAL: 'Đề nghị này đã hoàn tất hoặc đã hủy.',
  VERSION_CONFLICT: 'Đề nghị đã được cập nhật. Hãy tải phiên bản mới trước khi thực hiện lại.',
  TARGET_DUPLICATES_NOT_DISCLOSED: 'Cây nhận còn hồ sơ trùng tên chưa được chia sẻ để đối chiếu.',
  TARGET_WEBSITE_DISCLOSURE_REQUIRES_RESOLUTION:
    'Hãy gỡ cây nhận khỏi phạm vi công bố của website trước khi nhập.',
  TARGET_MEMBER_QUOTA_EXCEEDED: 'Cây nhận vượt hạn mức hồ sơ sau nhập.',
  IDENTITY_EVIDENCE_REQUIRED: 'Cần tư liệu xác nhận hai hồ sơ là cùng một người.',
  TARGET_FIELDS_NOT_DISCLOSED: 'Bên nhận chưa chia sẻ đủ trường để dùng lại hồ sơ.',
  ANCESTRY_CYCLE: 'Quan hệ dự kiến tạo vòng lặp tổ tiên.',
  PARENT_CONFLICT: 'Quan hệ dự kiến xung đột với cha hoặc mẹ đã có.',
};
function problem(error: unknown, retry?: () => void) {
  return (
    <WorkspaceProblem
      compact
      error={error}
      retry={retry}
      description={error instanceof ApiError ? errors[error.errorCode ?? ''] : undefined}
    />
  );
}

export function ApiGenealogyImportsPage() {
  const scope = useActiveClan();
  if (!scope.clanId || !scope.clan)
    return (
      <EmptyState
        title="Chọn dòng họ"
        description="Chọn dòng họ nguồn hoặc nhận để mở hộp đề nghị."
      />
    );
  if (scope.isOwner === undefined)
    return <WorkspaceSkeleton label="Đang kiểm tra quyền chủ dòng họ…" />;
  if (!scope.isOwner)
    return (
      <>
        <EmptyState
          title="Trang dành cho chủ dòng họ"
          description="Chỉ chủ hiện tại của dòng họ mới tham gia nhập gia phả."
        />
        <Link className="button button-secondary" to="/dashboard">
          Về bảng điều khiển
        </Link>
      </>
    );
  return <ImportInbox key={scope.userId + ':' + scope.clanId} clanId={scope.clanId} />;
}

function ImportInbox({ clanId }: { clanId: number }) {
  const { userId, clan, trees } = useActiveClan();
  const client = useQueryClient();
  const { clans } = useClanDirectory();
  const [page, setPage] = useState(0);
  const [selected, select] = useState(0);
  const [creating, setCreating] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).has('receive'),
  );
  const [receiving, setReceiving] = useState(false);
  const listKey = ['api', userId, 'genealogy-imports', clanId] as const;
  const list = useQuery({
    queryKey: [...listKey, page],
    gcTime: 0,
    queryFn: ({ signal }) => genealogyImports.list(clanId, page, signal),
    refetchInterval: 10000,
  });
  const create = useMutation({
    gcTime: 0,
    mutationFn: (action: () => Promise<ImportRequest>) => action(),
    onSuccess: (item) => {
      setCreating(false);
      select(item.id);
      setPage(0);
      void client.invalidateQueries({ queryKey: listKey });
    },
  });
  return (
    <div className="genealogy-import-page">
      <PageHeading
        title="Kết nối gia phả"
        description={clan?.name}
        actions={
          <button
            type="button"
            className="button button-primary"
            disabled={!trees.length || create.isPending}
            onClick={() => {
              select(0);
              setCreating(!creating);
              setReceiving(false);
              create.reset();
            }}
          >
            {creating ? 'Đóng biểu mẫu' : 'Gửi đề nghị mới'}
          </button>
        }
      />
      <p>
        Chuyển toàn bộ cây hoặc một chi sang dòng họ khác. Phần đã chuyển sẽ được lưu trữ tại dòng
        họ gửi và chưa thể tự phục hồi.
      </p>
      {!creating && !receiving && !selected && (
        <div className="import-entry">
          <button type="button" aria-label="Gửi gia phả" onClick={() => setCreating(true)}>
            <strong>Gửi gia phả</strong>
            <span>Chọn cây hoặc chi muốn chuyển sang dòng họ khác.</span>
          </button>
          <button type="button" aria-label="Nhận gia phả" onClick={() => setReceiving(true)}>
            <strong>Nhận gia phả</strong>
            <span>Tạo mã nhận để gửi cho chủ dòng họ bên kia.</span>
          </button>
        </div>
      )}
      {receiving && (
        <section className="card genealogy-import-panel">
          <button type="button" className="button button-ghost" onClick={() => setReceiving(false)}>
            Quay lại
          </button>
          <ReceiveLink clanId={clanId} />
        </section>
      )}
      {!!selected && (
        <button type="button" className="button button-ghost" onClick={() => select(0)}>
          Về danh sách đề nghị
        </button>
      )}

      {creating && (
        <section className="card genealogy-import-panel">
          <ImportSteps step={1} />
          <NewImport clanId={clanId} trees={trees} busy={create.isPending} send={create.mutate} />
          {create.isPending && <p role="status">Đang gửi đề nghị…</p>}
          {create.isError && problem(create.error)}
        </section>
      )}
      {!creating && !receiving && !selected && (
        <section className="card genealogy-import-panel">
          <h2>Đề nghị gửi và nhận</h2>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => void list.refetch()}
            disabled={list.isFetching}
          >
            Làm mới hộp đề nghị
          </button>
          {list.isPending && <WorkspaceSkeleton rows={2} />}
          {list.isError && problem(list.error, () => void list.refetch())}
          {list.data && !list.data.content.length && <p>Chưa có đề nghị trên trang này.</p>}
          <ul className="genealogy-import-list">
            {list.data?.content.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="button button-secondary"
                  aria-pressed={selected === item.id}
                  onClick={() => select(item.id)}
                >
                  #{item.id} · {item.sourceClanId === clanId ? 'Đã gửi đến' : 'Nhận từ'}{' '}
                  {clans.find(
                    (c) =>
                      c.id ===
                      (item.sourceClanId === clanId ? item.targetClanId : item.sourceClanId),
                  )?.name ?? 'dòng họ đối tác'}{' '}
                  · {statusText[item.status]}
                </button>
              </li>
            ))}
          </ul>
          {page > 0 && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setPage(page - 1)}
            >
              Trang trước
            </button>
          )}
          {list.data && !list.data.last && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setPage(page + 1)}
            >
              Trang sau
            </button>
          )}
        </section>
      )}
      {selected > 0 && (
        <ImportDetail
          key={selected}
          importId={selected}
          clanId={clanId}
          summary={list.data?.content.find((p) => p.id === selected)}
          reloadInbox={() => void client.invalidateQueries({ queryKey: listKey })}
        />
      )}
    </div>
  );
}

function ImportDetail({
  importId,
  clanId,
  summary,
  reloadInbox,
}: {
  importId: number;
  clanId: number;
  summary?: ImportRequest;
  reloadInbox: () => void;
}) {
  const { userId, trees, clan } = useActiveClan();
  const { clans } = useClanDirectory();
  const clanLabel = (id: number) =>
    id === clanId ? clan.name : (clans.find((c) => c.id === id)?.name ?? 'Dòng họ đối tác');
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['api', userId, 'genealogy-import', clanId, importId],
    gcTime: 0,
    queryFn: ({ signal }) => genealogyImports.detail(importId, clanId, signal),
  });
  const status = useQuery({
    queryKey: ['api', userId, 'genealogy-import-status', clanId, importId],
    queryFn: ({ signal }) => genealogyImports.status(importId, signal),
    enabled: ['INVITED', 'REVIEW'].includes(query.data?.status ?? ''),
    refetchInterval: 10000,
  });
  useEffect(() => {
    if (
      status.data &&
      query.data &&
      status.data.version > query.data.version &&
      !query.isFetching
    ) {
      void query.refetch();
    }
  }, [status.data, query.data, query.isFetching, query.refetch]);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<number | null>(null);
  const [typedTree, setTypedTree] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [executeAccepted, setExecuteAccepted] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  function invalidatePreview() {
    setPreview(null);
    setTypedTree('');
    setReviewed(false);
    setExecuteAccepted(false);
  }
  async function refresh() {
    await query.refetch();
    reloadInbox();
  }
  const action = useMutation({
    gcTime: 0,
    mutationFn: (run: () => Promise<ImportRequest>) => run(),
    onSuccess: async (item) => {
      if (item.previewHash !== preview?.hash) invalidatePreview();
      if (item.status === 'COMPLETED') {
        const treeIds = new Set([item.sourceTreeId, item.result?.targetTreeId]);
        await client.invalidateQueries({
          predicate: ({ queryKey }) =>
            queryKey[0] === 'api' &&
            queryKey[1] === userId &&
            queryKey.some((key) => typeof key === 'number' && treeIds.has(key)),
        });
      }
      await refresh();
    },
    onError: async () => {
      invalidatePreview();
      await refresh();
    },
  });
  const generate = useMutation({
    gcTime: 0,
    mutationFn: genealogyImports.preview,
    onSuccess: async (result) => {
      if (preview?.hash !== result.hash) invalidatePreview();
      setPreview(result);
      await refresh();
    },
    onError: async () => {
      invalidatePreview();
      await refresh();
    },
  });
  const generated = useRef('');
  useEffect(() => {
    const item = query.data;
    if (
      query.isError ||
      !item?.plan ||
      item.status !== 'REVIEW' ||
      !item.authorityCurrent ||
      action.isPending ||
      generate.isPending ||
      query.isFetching
    )
      return;
    const key = JSON.stringify([item.id, item.version, item.previewHash]);
    if (generated.current === key) return;
    generated.current = key;
    if (preview?.hash && preview.hash === item.previewHash) return;
    generate.mutate(item);
  }, [query.data, query.isError, query.isFetching, action.isPending, generate, preview]);
  const busy = action.isPending || generate.isPending || query.isFetching;
  const item = query.isError ? undefined : query.data;
  const staleSource =
    query.error instanceof ApiError &&
    query.error.errorCode === 'IMPORT_SOURCE_SCOPE_CHANGED' &&
    summary?.sourceClanId === clanId &&
    summary.authorityCurrent &&
    ['INVITED', 'REVIEW'].includes(summary.status);
  if (!item && !staleSource)
    return query.isError ? (
      problem(query.error, () => void query.refetch())
    ) : (
      <WorkspaceSkeleton rows={2} />
    );
  const active = item ?? summary!;
  const side: ImportSide = active.sourceClanId === clanId ? 'SOURCE' : 'TARGET';
  const target = side === 'TARGET';
  const manifest = item?.manifest;
  const mutable = active.authorityCurrent && ['INVITED', 'REVIEW'].includes(active.status);
  const currentPreview =
    preview && preview.hash === active.previewHash && preview.version <= active.version
      ? preview
      : null;
  const treeName = trees.find((tree) => tree.id === active.sourceTreeId)?.name.trim();
  const sourceConfirmed = target || (!!treeName && typedTree.trim() === treeName);
  const mayConfirm =
    sourceConfirmed &&
    !!currentPreview?.projection?.members?.length &&
    !!currentPreview.executable &&
    reviewed &&
    !(target ? active.targetConfirmed : active.sourceConfirmed);
  const mayExecute =
    !!currentPreview?.executable &&
    executeAccepted &&
    target &&
    active.targetConfirmed &&
    active.sourceConfirmed;
  const send = (run: () => Promise<ImportRequest>) => {
    generate.reset();
    action.mutate(run);
  };
  async function checkedCommand(execute: boolean) {
    const latest = await genealogyImports.detail(importId, clanId);
    if (
      !sourceConfirmed ||
      !mutable ||
      !currentPreview?.executable ||
      (!execute && !reviewed) ||
      latest.status !== 'REVIEW' ||
      !latest.authorityCurrent ||
      latest.previewHash !== currentPreview.hash ||
      (execute &&
        (!target || !executeAccepted || !latest.sourceConfirmed || !latest.targetConfirmed))
    ) {
      throw new ApiError('Bản xem trước đã thay đổi.', 409, 'IMPORT_PREVIEW_STALE');
    }
    return execute
      ? genealogyImports.execute(latest, clanId, currentPreview.hash)
      : genealogyImports.confirm(latest, clanId, side, currentPreview.hash);
  }
  return (
    <section className="card genealogy-import-panel" aria-labelledby="genealogy-import-detail">
      <ImportSteps
        step={
          active.status === 'COMPLETED' || (active.sourceConfirmed && active.targetConfirmed)
            ? 5
            : currentPreview || active.plan
              ? 4
              : active.status === 'INVITED'
                ? 2
                : 3
        }
      />
      <h2 id="genealogy-import-detail">Đề nghị #{active.id}</h2>
      <p>
        {clanLabel(active.sourceClanId)} → {clanLabel(active.targetClanId)} ·{' '}
        {statusText[active.status]} · Bạn là bên {target ? 'nhận' : 'gửi'}
      </p>
      <button
        type="button"
        className="button button-secondary"
        disabled={busy}
        onClick={() => void refresh()}
      >
        Làm mới đề nghị
      </button>
      {busy && <p role="status">Đang cập nhật đề nghị…</p>}
      {query.isError && problem(query.error)}
      {action.isError && problem(action.error)}
      {generate.isError && problem(generate.error)}
      {!active.authorityCurrent && (
        <p role="alert">Chủ dòng họ đã thay đổi. Cần gửi đề nghị mới.</p>
      )}
      {staleSource && <SourceSharing item={active} clanId={clanId} busy={busy} send={send} />}
      {manifest && (
        <p>
          Phạm vi đã chia sẻ: {manifest.sourcePeople.length} hồ sơ nguồn,{' '}
          {manifest.targetPeople.length} hồ sơ đích và {manifest.boundaryRelationships} quan hệ vượt
          phạm vi giữ tại nguồn.
        </p>
      )}
      {mutable && item && !target && (
        <details>
          <summary>Thay đổi chia sẻ nguồn</summary>
          <SourceSharing
            key={JSON.stringify(manifest?.sourceDisclosure)}
            item={item}
            clanId={clanId}
            busy={busy}
            send={send}
          />
        </details>
      )}
      {mutable && item && target && item.status === 'INVITED' && (
        <button
          type="button"
          className="button button-primary"
          disabled={busy}
          onClick={() => send(() => genealogyImports.accept(item, clanId))}
        >
          Tiếp nhận đề nghị
        </button>
      )}
      {mutable && item?.status === 'REVIEW' && target && (
        <>
          <details open={!manifest?.targetPeople.length}>
            <summary>
              {item.targetTreeId ? 'Đổi cây nhận hoặc phạm vi đối chiếu' : 'Chọn cây nhận'}
            </summary>
            <PreviewDestination
              key={JSON.stringify([item.targetTreeId, manifest?.targetDisclosure])}
              item={item}
              clanId={clanId}
              trees={trees}
              busy={busy}
              send={send}
            />
          </details>
          {item.targetTreeId && !item.plan?.review && (
            <button
              type="button"
              className="button button-primary"
              disabled={busy}
              onClick={() => send(() => genealogyImports.draft(item, clanId))}
            >
              Mở cây dự kiến và gợi ý ghép
            </button>
          )}
        </>
      )}
      {mutable && item?.status === 'REVIEW' && item.plan && (
        <>
          <h3>Gia phả sau khi nhập</h3>
          <p role="status">
            {currentPreview && !currentPreview.executable
              ? 'Cần xử lý các mục được đánh dấu trong bản xem trước trước khi xác nhận.'
              : active.sourceConfirmed && active.targetConfirmed
                ? target
                  ? 'Hai bên đã xác nhận. Bạn có thể thực hiện nhập.'
                  : 'Hai bên đã xác nhận. Chờ bên nhận thực hiện nhập.'
                : !active.sourceConfirmed && target && active.targetConfirmed
                  ? 'Đang chờ chủ dòng họ gửi xác nhận. Trạng thái tự cập nhật.'
                  : active.sourceConfirmed && !target
                    ? 'Bạn đã xác nhận. Chờ bên nhận hoàn tất.'
                    : 'Kiểm tra sơ đồ và các thay đổi trước khi xác nhận.'}
          </p>
          {item.plan.connection.type !== 'FOREST' && (
            <p>
              {connectionText[item.plan.connection.type]}
              {' · '}
              {item.plan.connection.type === 'PARENT_CHILD'
                ? manifest?.targetPeople.find((p) => p.id === item.plan?.connection.targetId)
                    ?.fullName || 'Người trên cây đích'
                : manifest?.sourcePeople.find((p) => p.id === item.plan?.connection.sourceId)
                    ?.fullName || 'Người bên gửi'}
              {item.plan.connection.type === 'PARENT_CHILD'
                ? ' → '
                : item.plan.connection.type === 'SAME_PERSON'
                  ? ' = '
                  : ' · '}
              {item.plan.connection.type === 'PARENT_CHILD'
                ? manifest?.sourcePeople.find((p) => p.id === item.plan?.connection.sourceId)
                    ?.fullName || 'Người bên gửi'
                : manifest?.targetPeople.find((p) => p.id === item.plan?.connection.targetId)
                    ?.fullName || 'Người trên cây đích'}
            </p>
          )}
          {item.plan.connection.type !== 'FOREST' && 'note' in item.plan.connection && (
            <p>Ghi chú điểm nối: {item.plan.connection.note}</p>
          )}
          <p>
            Bên gửi: {item.sourceConfirmed ? 'Đã xác nhận' : 'Chưa xác nhận'} · Bên nhận:{' '}
            {item.targetConfirmed ? 'Đã xác nhận' : 'Chưa xác nhận'}
          </p>
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => {
              action.reset();
              generate.mutate(item);
            }}
          >
            Tạo bản xem trước
          </button>
          {currentPreview && (
            <PreviewTree
              preview={currentPreview}
              item={active}
              onSelect={target ? setSelectedPerson : undefined}
            />
          )}
          {target && (
            <PreviewMatching
              item={active}
              clanId={clanId}
              selected={selectedPerson}
              onSelect={setSelectedPerson}
              busy={busy}
              send={send}
            />
          )}
          {currentPreview && (
            <>
              <PreviewSummary preview={currentPreview} />
              {!target && currentPreview.executable && !active.sourceConfirmed && (
                <div className="import-warning" role="alert">
                  <strong>Chuyển hẳn dữ liệu khỏi cây nguồn</strong>
                  <p>
                    {currentPreview.sourcePeople} hồ sơ và {currentPreview.branches} chi trong phạm
                    vi chuyển sẽ bị lưu trữ tại nguồn. Sau khi bên nhận thực hiện nhập, bạn không
                    thể khôi phục hay chỉnh sửa các hồ sơ này tại đây.
                  </p>
                  {treeName ? (
                    <label>
                      Nhập tên cây nguồn để xác nhận chuyển:{' '}
                      <strong data-testid="source-tree-name">{treeName}</strong>
                      <input
                        className="input"
                        autoComplete="off"
                        value={typedTree}
                        onChange={(e) => setTypedTree(e.target.value)}
                      />
                    </label>
                  ) : (
                    <p>Chưa xác định được cây nguồn. Hãy tải lại danh sách cây.</p>
                  )}
                </div>
              )}
              {currentPreview.executable && (
                <label>
                  <input
                    type="checkbox"
                    checked={reviewed}
                    onChange={(event) => setReviewed(event.target.checked)}
                  />{' '}
                  Tôi đã đối chiếu bản xem trước này.
                </label>
              )}
              <button
                type="button"
                className="button button-primary"
                disabled={busy || !mayConfirm}
                onClick={() => send(() => checkedCommand(false))}
              >
                Xác nhận phía {target ? 'nhận' : 'gửi'}
              </button>
              {target &&
                active.sourceConfirmed &&
                active.targetConfirmed &&
                currentPreview.executable && (
                  <>
                    <label>
                      <input
                        type="checkbox"
                        checked={executeAccepted}
                        onChange={(event) => setExecuteAccepted(event.target.checked)}
                      />{' '}
                      Tôi đồng ý nhập vào cây nhận và lưu trữ phần nguồn đã nhập. Bên gửi chưa thể
                      tự phục hồi.
                    </label>
                    <button
                      type="button"
                      className="button button-primary"
                      disabled={busy || !mayExecute}
                      onClick={() => send(() => checkedCommand(true))}
                    >
                      Thực hiện nhập
                    </button>
                  </>
                )}
            </>
          )}
        </>
      )}
      {mutable && (
        <details>
          <summary>Hủy đề nghị</summary>
          <form
            className="genealogy-import-form"
            onSubmit={(event) => {
              event.preventDefault();
              send(() => genealogyImports.cancel(active, clanId, cancelReason));
            }}
          >
            <label>
              Lý do hủy
              <textarea
                className="textarea"
                required
                maxLength={1000}
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value)}
              />
            </label>
            <button className="button button-danger" disabled={busy || !cancelReason.trim()}>
              Xác nhận hủy
            </button>
          </form>
        </details>
      )}
      {item?.result && (
        <div role="status">
          <p>
            Đã nhập {item.result.newPeople} hồ sơ mới và dùng lại {item.result.reusedPeople} hồ sơ.
          </p>
          {target && (
            <Link
              to={`/tree?clanId=${clanId}&treeId=${item.result.targetTreeId}&view=branches&branchId=${item.result.branchId}`}
            >
              Mở chi sau nhập
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

function PreviewSummary({ preview }: { preview: ImportPreview }) {
  const relationships = preview.projection?.relationships;
  return (
    <div className="genealogy-import-preview">
      <h4>Bản xem trước</h4>
      <p>
        {preview.newPeople} hồ sơ mới · {preview.reusedPeople} hồ sơ dùng lại ·{' '}
        {preview.relationships} quan hệ · {preview.branches} chi
      </p>
      <p>
        Hồ sơ đang có ở cây nhận: {preview.targetPeople}/{preview.memberLimit}. Giữ tại nguồn tài
        khoản, tư liệu đính kèm, sự kiện và thu chi.
      </p>
      {!!preview.dependencies?.Event && (
        <p>
          {preview.dependencies.Event} sự kiện liên quan tiếp tục ở dòng họ gửi, giữ nguyên lịch và
          trạng thái. Sự kiện giữ liên kết với hồ sơ gốc được lưu trữ; không cần hủy sự kiện để nhập
          gia phả.
        </p>
      )}
      {!preview.executable && (
        <div role="alert">
          <p>Cần xử lý trước khi xác nhận</p>
          <ul>
            {preview.blockers.map((blocker, index) => (
              <li key={index}>
                {errors[blocker.split(':')[0]] ??
                  (/^[A-Z_]+(:|$)/.test(blocker)
                    ? 'Có dữ liệu chưa hợp lệ. Hãy kiểm tra phạm vi và bản đối chiếu.'
                    : blocker)}
                {blocker.startsWith('TARGET_WEBSITE_DISCLOSURE') && (
                  <Link to="/website/edit"> Mở tùy chỉnh trang dòng họ</Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {relationships?.length ? (
        <details>
          <summary>Xem quan hệ dự kiến</summary>
          <ul>
            {relationships.map((edge, index) => {
              const label = (id: number) =>
                preview.projection?.members?.find((p) => p.targetId === id)?.profile.fullName ??
                (id > 0 ? 'Hồ sơ #' + id : 'Hồ sơ mới ' + -id);
              const type =
                edge.type === 'PARENT_CHILD'
                  ? 'Cha/mẹ – con'
                  : ['SPOUSE', 'PARTNER'].includes(edge.type)
                    ? 'Hôn phối'
                    : edge.type;
              return (
                <li key={index}>
                  {type} · {label(edge.from)} → {label(edge.to)}
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
