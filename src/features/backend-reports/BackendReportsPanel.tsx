import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useConfirmNavigation, useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import {
  NativeEmpty,
  NativeError,
  NativeLoading,
  NativeNotice,
  NativePager,
  NativeSection,
  useNativeCommand,
} from '@/features/backend-common';
import {
  availabilityLabels,
  concludeSchema,
  createReportSchema,
  outcomeLabels,
  reasonLabels,
  reportReasons,
  statusLabels,
  targetLabels,
} from './model';
import type { CreateReport, ReportDetail } from './model';
import { backendReportsRepository as repository } from './repository';
import './reports.css';

export function BackendReportsPanel(props: {
  clanId: number;
  identity: string;
  initialTab?: 'mine' | 'queue' | 'create';
}) {
  return (
    <div className="bkr">
      <Reports key={`${props.identity}:${props.clanId}`} {...props} />
    </div>
  );
}
function Reports({
  clanId,
  identity,
  initialTab = 'mine',
}: {
  clanId: number;
  identity: string;
  initialTab?: 'mine' | 'queue' | 'create';
}) {
  const guard = useConfirmNavigation();
  const cache = useQueryClient();
  const [tab, setTab] = useState<'mine' | 'queue' | 'create'>(initialTab);
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState<ReportDetail['status'] | ''>('');
  const [selected, select] = useState<number>();
  const prefix = ['backend-reports', identity, clanId];
  const list = useQuery({
    queryKey: [...prefix, tab, page, status],
    enabled: tab !== 'create',
    retry: false,
    queryFn: ({ signal }) =>
      tab === 'queue'
        ? repository.queue(clanId, page, status || undefined, signal)
        : repository.mine(page, status || undefined, signal),
  });
  const detail = useQuery({
    queryKey: [...prefix, tab, 'detail', selected],
    enabled: !!selected && tab !== 'create',
    retry: false,
    queryFn: ({ signal }) =>
      repository.detail(selected!, tab === 'queue' ? clanId : undefined, signal),
  });
  async function refresh() {
    await cache.invalidateQueries({ queryKey: prefix });
  }
  return (
    <NativeSection
      title="Phản ánh & kiểm tra độc lập"
      description="Phản ánh nội dung là luồng riêng, không phải đề xuất sửa gia phả và không tự thay đổi hồ sơ."
    >
      <NativeNotice>
        Phản ánh là luồng riêng với đề xuất sửa gia phả. Quản trị viên đối chiếu nội dung và ghi
        nhận kết luận; phản ánh không tự sửa hồ sơ.
      </NativeNotice>
      <div className="native-tabs" role="group" aria-label="Kênh phản ánh">
        {(
          [
            ['mine', 'Phản ánh của tôi'],
            ['queue', 'Hàng đợi chủ sở hữu'],
            ['create', 'Gửi phản ánh'],
          ] as const
        ).map(([key, label]) => (
          <button
            type="button"
            className="button button-secondary"
            aria-pressed={tab === key}
            key={key}
            onClick={() =>
              guard(() => {
                setTab(key);
                setPage(0);
                select(undefined);
              })
            }
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'create' ? (
        <CreateReportForm
          clanId={clanId}
          saved={async () => {
            setTab('mine');
            await refresh();
          }}
        />
      ) : (
        <>
          <p>
            {tab === 'mine'
              ? 'Danh sách cá nhân trên toàn tài khoản; API không có bộ lọc dòng họ.'
              : 'Chỉ chủ sở hữu được BE xác minh được mở hàng đợi của dòng họ này.'}
          </p>
          <label>
            Lọc trạng thái
            <select
              value={status}
              onChange={(event) => {
                const next = event.target.value as typeof status;
                guard(() => {
                  setStatus(next);
                  setPage(0);
                  select(undefined);
                });
              }}
            >
              <option value="">Tất cả</option>
              {Object.entries(statusLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {list.isPending ? (
            <NativeLoading />
          ) : list.isError ? (
            <NativeError error={list.error} retry={() => void list.refetch()} />
          ) : (
            <>
              {!list.data.content.length && (
                <NativeEmpty>Chưa có phản ánh trong trang này.</NativeEmpty>
              )}
              <div className="native-grid">
                {list.data.content.map((report) => (
                  <button
                    type="button"
                    className="native-card"
                    key={report.id}
                    aria-pressed={selected === report.id}
                    onClick={() => guard(() => select(report.id))}
                  >
                    <strong>Phản ánh #{report.id}</strong>
                    <p>
                      {statusLabels[report.status]} · v{report.version}
                    </p>
                    <p>{availabilityLabels[report.reviewAvailability]}</p>
                  </button>
                ))}
              </div>
              <NativePager
                page={page}
                last={list.data.last}
                busy={list.isFetching}
                onChange={(next) =>
                  guard(() => {
                    setPage(next);
                    select(undefined);
                  })
                }
              />
            </>
          )}
          {selected &&
            (detail.isPending ? (
              <NativeLoading />
            ) : detail.isError ? (
              <NativeError error={detail.error} retry={() => void detail.refetch()} />
            ) : (
              <ReportViewer
                key={`${tab}:${selected}`}
                identity={identity}
                clanId={clanId}
                managed={tab === 'queue'}
                data={detail.data}
                refresh={refresh}
              />
            ))}
        </>
      )}
    </NativeSection>
  );
}
function CreateReportForm({ clanId, saved }: { clanId: number; saved: () => Promise<void> }) {
  const command = useNativeCommand();
  const [type, setType] = useState<keyof typeof targetLabels>('CLAN_WEBSITE');
  const [treeId, setTreeId] = useState('');
  const [memberId, setMemberId] = useState('');
  const [relationshipId, setRelationshipId] = useState('');
  const [postSlug, setPostSlug] = useState('');
  const [reason, setReason] = useState('CONTENT_INACCURACY');
  const [description, setDescription] = useState('');
  const [concernsOwner, setConcernsOwner] = useState(false);
  const [problem, setProblem] = useState('');
  const previous = useRef<{ content: string; requestId: string } | undefined>(undefined);
  const { markClean } = useUnsavedChanges({
    dirty:
      !!description || !!treeId || !!memberId || !!relationshipId || !!postSlug || concernsOwner,
    pending: command.pending,
    description: 'Nội dung phản ánh chưa được máy chủ tiếp nhận.',
  });
  function submit() {
    const target: CreateReport['target'] =
      type === 'CLAN_WEBSITE'
        ? { type }
        : type === 'POST'
          ? { type, postSlug }
          : type === 'FAMILY_MEMBER'
            ? { type, treeId: Number(treeId), memberId: Number(memberId) }
            : { type, treeId: Number(treeId), relationshipId: Number(relationshipId) };
    const content = JSON.stringify({ target, reasonCode: reason, description, concernsOwner });
    if (previous.current?.content !== content)
      previous.current = { content, requestId: crypto.randomUUID() };
    const parsed = createReportSchema.safeParse({
      requestId: previous.current!.requestId,
      target,
      reasonCode: reason,
      description,
      concernsOwner,
    });
    if (!parsed.success) {
      setProblem('Kiểm tra ID số dương/slug, lý do và mô tả từ 10 đến 4.000 ký tự.');
      return;
    }
    setProblem('');
    void command.run(
      () => repository.create(clanId, parsed.data),
      () => {
        markClean();
        void saved();
      },
    );
  }
  return (
    <form
      className="native-form"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <fieldset disabled={command.pending}>
        <h4>Gửi phản ánh có căn cứ</h4>
        <div className="native-form-grid">
          <label>
            Đối tượng
            <select
              value={type}
              onChange={(event) => {
                const next = event.target.value as typeof type;
                setType(next);
                setReason(reportReasons(next)[0]!);
              }}
            >
              {Object.entries(targetLabels).map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {type === 'POST' && (
            <label>
              Slug bài viết
              <input
                required
                minLength={3}
                maxLength={100}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                value={postSlug}
                onChange={(event) => setPostSlug(event.target.value)}
              />
            </label>
          )}
          {(type === 'FAMILY_MEMBER' || type === 'FAMILY_RELATIONSHIP') && (
            <label>
              Mã cây từ BE
              <input
                required
                type="number"
                min={1}
                step={1}
                value={treeId}
                onChange={(event) => setTreeId(event.target.value)}
              />
            </label>
          )}
          {type === 'FAMILY_MEMBER' && (
            <label>
              Mã hồ sơ từ BE
              <input
                required
                type="number"
                min={1}
                step={1}
                value={memberId}
                onChange={(event) => setMemberId(event.target.value)}
              />
            </label>
          )}
          {type === 'FAMILY_RELATIONSHIP' && (
            <label>
              Mã quan hệ từ BE
              <input
                required
                type="number"
                min={1}
                step={1}
                value={relationshipId}
                onChange={(event) => setRelationshipId(event.target.value)}
              />
            </label>
          )}
          <label>
            Lý do
            <select value={reason} onChange={(event) => setReason(event.target.value)}>
              {reportReasons(type).map((key) => (
                <option value={key} key={key}>
                  {reasonLabels[key]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Mô tả cụ thể (10–4.000 ký tự)
          <textarea
            required
            minLength={10}
            maxLength={4000}
            rows={5}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <label className="native-checkbox">
          <input
            type="checkbox"
            checked={concernsOwner}
            onChange={(event) => setConcernsOwner(event.target.checked)}
          />
          Phản ánh có liên quan đến chủ sở hữu dòng họ
        </label>
        <p>
          Cùng nội dung gửi lại dùng cùng requestId trong phiên biểu mẫu; thay nội dung sẽ tạo
          requestId mới. Phản ánh không tự thực hiện sửa/xóa dữ liệu.
        </p>
        {problem && <NativeNotice>{problem}</NativeNotice>}
        {!!command.error && <NativeError error={command.error} />}
        <button type="submit" className="button button-primary">
          {command.pending ? 'Đang gửi…' : 'Gửi lên máy chủ'}
        </button>
      </fieldset>
    </form>
  );
}
function ReportViewer({
  clanId,
  identity,
  managed,
  data,
  refresh,
}: {
  clanId: number;
  identity: string;
  managed: boolean;
  data: ReportDetail;
  refresh: () => Promise<void>;
}) {
  const command = useNativeCommand();
  const history = useQuery({
    queryKey: ['backend-reports', identity, clanId, 'history', data.id],
    enabled: managed && data.reviewAvailability === 'AVAILABLE',
    retry: false,
    queryFn: ({ signal }) => repository.history(clanId, data.id, signal),
  });
  useUnsavedChanges({
    dirty: false,
    pending: command.pending,
    description: 'Thao tác nhận xem xét phản ánh đang xử lý.',
  });
  return (
    <NativeSection
      title={`Chi tiết phản ánh #${data.id}`}
      description={`${statusLabels[data.status]} · ${availabilityLabels[data.reviewAvailability]} · v${data.version}`}
    >
      {!data.submittedContent ? (
        <NativeNotice>
          BE không cấp nội dung chi tiết hoặc nội dung đã được thu hồi. Không phục hồi từ cache/mẫu.
        </NativeNotice>
      ) : (
        <div className="native-card">
          <h4>{targetLabels[data.submittedContent.target.type]}</h4>
          <p>
            {reasonLabels[data.submittedContent.reasonCode] ?? data.submittedContent.reasonCode}
          </p>
          <p style={{ whiteSpace: 'pre-wrap' }}>{data.submittedContent.description}</p>
          <p>Liên quan chủ sở hữu: {data.submittedContent.concernsOwner ? 'Có' : 'Không'}</p>
        </div>
      )}
      {data.outcomeCode && <p>Kết quả: {outcomeLabels[data.outcomeCode]}</p>}
      {data.review?.note && <p>Ghi chú: {data.review.note}</p>}
      {managed && data.reviewAvailability === 'AVAILABLE' && data.review && (
        <>
          {data.status === 'PENDING' && (
            <button
              type="button"
              className="button button-primary"
              disabled={command.pending}
              onClick={() =>
                void command.run(
                  () =>
                    repository.start(
                      clanId,
                      data.id,
                      data.version,
                      data.review!.currentTargetVersion,
                    ),
                  () => void refresh(),
                )
              }
            >
              Nhận xem xét
            </button>
          )}
          {data.status === 'REVIEWING' && (
            <ConclusionForm key={data.id} clanId={clanId} data={data} saved={refresh} />
          )}
        </>
      )}
      {!!command.error && <NativeError error={command.error} />}
      {command.success && <NativeNotice success>{command.success}</NativeNotice>}
      {managed && data.reviewAvailability !== 'AVAILABLE' && (
        <NativeNotice>
          Lịch sử và thao tác kiểm tra chỉ mở khi máy chủ xác nhận người xem có thể kiểm tra độc
          lập. Nội dung riêng tư không được khôi phục từ dữ liệu cũ.
        </NativeNotice>
      )}
      {managed && data.reviewAvailability === 'AVAILABLE' && (
        <details>
          <summary>Lịch sử xử lý từ BE</summary>
          {history.isPending ? (
            <NativeLoading />
          ) : history.isError ? (
            <NativeError error={history.error} retry={() => void history.refetch()} />
          ) : (
            <ol>
              {history.data.map((item) => (
                <li key={item.id}>
                  {
                    (
                      {
                        SUBMITTED: 'Tiếp nhận',
                        REVIEW_STARTED: 'Bắt đầu xem xét',
                        CONCLUDED: 'Kết luận',
                        CONTENT_SCRUBBED: 'Thu hồi nội dung',
                      } as const
                    )[item.eventType]
                  }{' '}
                  · phiên bản {item.reportVersion} · {item.occurredAt}
                  {item.outcomeCode ? ` · ${outcomeLabels[item.outcomeCode]}` : ''}
                </li>
              ))}
            </ol>
          )}
        </details>
      )}
    </NativeSection>
  );
}
function ConclusionForm({
  clanId,
  data,
  saved,
}: {
  clanId: number;
  data: ReportDetail;
  saved: () => Promise<void>;
}) {
  const command = useNativeCommand();
  const [decision, setDecision] = useState<'REJECTED' | 'RESOLVED'>('REJECTED');
  const [outcome, setOutcome] = useState<
    'NOT_SUBSTANTIATED' | 'NO_VIOLATION' | 'INSUFFICIENT_INFORMATION'
  >('INSUFFICIENT_INFORMATION');
  const [note, setNote] = useState('');
  const [actionType, setActionType] = useState('');
  const [actionId, setActionId] = useState('');
  const [problem, setProblem] = useState('');
  const [versions] = useState(() => ({
    report: data.version,
    target: data.review?.currentTargetVersion,
  }));
  const { markClean } = useUnsavedChanges({
    dirty:
      !!note ||
      !!actionType ||
      !!actionId ||
      decision !== 'REJECTED' ||
      outcome !== 'INSUFFICIENT_INFORMATION',
    pending: command.pending,
    description: 'Kết luận phản ánh chưa được lưu.',
  });
  return (
    <form
      className="native-form"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = concludeSchema.safeParse({
          expectedVersion: versions.report,
          expectedTargetVersion: versions.target,
          decision,
          outcomeCode: decision === 'RESOLVED' ? 'ACTION_VERIFIED' : outcome,
          note,
          ...(decision === 'RESOLVED'
            ? { actionReference: { type: actionType, id: Number(actionId) } }
            : {}),
        });
        if (!parsed.success) {
          setProblem('Kiểm tra ghi chú 10–2.000 ký tự và tham chiếu hành động hợp lệ.');
          return;
        }
        setProblem('');
        void command.run(
          () => repository.conclude(clanId, data.id, parsed.data),
          () => {
            markClean();
            void saved();
          },
        );
      }}
    >
      <fieldset disabled={command.pending}>
        <h4>Kết luận của người kiểm tra</h4>
        <label>
          Quyết định
          <select
            value={decision}
            onChange={(event) => setDecision(event.target.value as typeof decision)}
          >
            <option value="REJECTED">Không chấp nhận phản ánh</option>
            <option value="RESOLVED">Đã xử lý, cần BE xác minh hành động</option>
          </select>
        </label>
        {decision === 'REJECTED' ? (
          <label>
            Kết quả
            <select
              value={outcome}
              onChange={(event) => setOutcome(event.target.value as typeof outcome)}
            >
              {(['NOT_SUBSTANTIATED', 'NO_VIOLATION', 'INSUFFICIENT_INFORMATION'] as const).map(
                (key) => (
                  <option value={key} key={key}>
                    {outcomeLabels[key]}
                  </option>
                ),
              )}
            </select>
          </label>
        ) : (
          <>
            <NativeNotice>
              Production BE chưa duyệt loại hành động kiểm chứng. Chỉ nhập tham chiếu hành động do
              BE cung cấp; không dùng ID tự đoán, không tự tạo “đã xử lý”.
            </NativeNotice>
            <label>
              Mã loại hành động do BE cấp
              <input
                required
                pattern="[A-Z_]+"
                maxLength={64}
                value={actionType}
                onChange={(event) => setActionType(event.target.value)}
              />
            </label>
            <label>
              ID hành động do BE cấp
              <input
                required
                type="number"
                min={1}
                step={1}
                value={actionId}
                onChange={(event) => setActionId(event.target.value)}
              />
            </label>
          </>
        )}
        <label>
          Ghi chú (10–2.000 ký tự)
          <textarea
            rows={4}
            required
            minLength={10}
            maxLength={2000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        {problem && <NativeNotice>{problem}</NativeNotice>}
        {!!command.error && <NativeError error={command.error} />}
        <button className="button button-primary" type="submit">
          {command.pending ? 'Đang lưu…' : 'Gửi kết luận để BE kiểm tra'}
        </button>
      </fieldset>
    </form>
  );
}
