import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  Flag,
  GitFork,
  Info,
  LockKeyhole,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Avatar, Badge, EmptyState, PageLoading } from '@/shared/ui';
import { readPublicPage } from '@/features/administration/repository';
import { writeDemo } from '@/shared/lib/demo-storage';
import { useSession } from '@/features/auth/session';
import { ClanLayout } from './ClanLayout';
import { copyPublicLink } from './QrImage';
import { familySlug, usePublicMember } from './public-repository';

export function PublicMemberPage() {
  const { publicId = '' } = useParams();
  return <PublicMemberContent key={publicId} publicId={publicId} />;
}

function PublicMemberContent({ publicId }: { publicId: string }) {
  const { session } = useSession();
  const [searchParams] = useSearchParams();
  const version = searchParams.has('v') ? Number(searchParams.get('v')) : undefined;
  const { data: member, isPending, isError, refetch } = usePublicMember(publicId, version);
  const [feedback, setFeedback] = useState('');
  const [report, setReport] = useState(false);
  const [reportText, setReportText] = useState('');
  const [reportError, setReportError] = useState('');
  const reportButton = useRef<HTMLButtonElement>(null);
  const reportInput = useRef<HTMLTextAreaElement>(null);
  const config = useQuery({
    queryKey: ['administration', 'development', 'public'],
    queryFn: readPublicPage,
  });
  if (config.isPending) return <PageLoading />;
  if (config.isError)
    return (
      <main className="public-profile-main">
        <EmptyState
          title="Chưa tải được trang dòng họ"
          description="Chưa thể xác định đúng không gian dòng họ của trích lục này. Vui lòng thử lại."
          action={
            <button className="button button-secondary" onClick={() => void config.refetch()}>
              Thử lại
            </button>
          }
        />
      </main>
    );
  const page = config.data;
  const clanBase = `/families/${page.slug || familySlug}`;
  const treeVisible = page.sections.find((section) => section.id === 'tree')?.visible ?? true;
  const closeReport = () => {
    setReport(false);
    setReportError('');
    reportButton.current?.focus();
  };
  return (
    <ClanLayout page={page}>
      <main className="public-profile-main">
        {isPending ? (
          <p role="status">Đang mở hồ sơ công khai…</p>
        ) : isError ? (
          <EmptyState
            title="Chưa tải được hồ sơ công khai"
            action={
              <button className="button button-secondary" onClick={() => void refetch()}>
                Thử lại
              </button>
            }
          />
        ) : !member ? (
          <EmptyState
            title="Hồ sơ công khai không khả dụng"
            description="Mã QR có thể đã thay đổi phiên bản, bị tắt trong dữ liệu cục bộ hoặc hồ sơ chưa được chọn công khai. Trang này không mở bản hồ sơ riêng tư thay thế."
            action={
              <Link className="button button-primary" to={clanBase}>
                Về trang dòng họ
              </Link>
            }
          />
        ) : (
          <>
            <div className="public-profile-notice">
              <QrCode size={24} />
              <div>
                <strong>Bạn đang xem trích lục hồ sơ phả hệ công khai</strong>
                <p>
                  Mã công khai: {member.publicId.toUpperCase()} · {page.name} · Dữ liệu hư cấu
                </p>
              </div>
              <Badge>Chỉ dữ liệu được chọn</Badge>
            </div>
            <div className="public-profile-toolbar">
              <span>
                <ShieldCheck size={17} />
                Bản hồ sơ tách biệt với dữ liệu thành viên riêng tư
              </span>
              <div className="inline-actions">
                <button
                  className="button button-secondary"
                  onClick={() => {
                    void copyPublicLink(window.location.href)
                      .then(() => setFeedback('Đã sao chép liên kết công khai.'))
                      .catch((error: unknown) =>
                        setFeedback(error instanceof Error ? error.message : 'Chưa sao chép được.'),
                      );
                  }}
                >
                  <Copy size={16} />
                  Chia sẻ
                </button>
                <button
                  className="button button-secondary"
                  ref={reportButton}
                  onClick={() => {
                    setReport(!report);
                    setReportError('');
                  }}
                  aria-expanded={report}
                  aria-controls="public-profile-report"
                >
                  <Flag size={16} />
                  Báo sai sót
                </button>
                {session?.user.clanId === 'nguyen-dinh' &&
                  session.user.role !== 'platform-admin' && (
                    <Link className="button button-secondary" to="/requests">
                      <Flag size={16} />
                      Phản ánh có theo dõi
                    </Link>
                  )}
              </div>
            </div>
            {feedback && (
              <p className="clan-inline-status" role="status">
                {feedback}
              </p>
            )}
            {report && (
              <form
                className="card clan-report-form"
                id="public-profile-report"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (reportText.trim().length < 10) {
                    setReportError('Mô tả sai sót ít nhất 10 ký tự.');
                    reportInput.current?.focus();
                    return;
                  }
                  if (
                    !writeDemo('public-profile-report', {
                      publicId,
                      message: reportText.trim(),
                      createdAt: new Date().toISOString(),
                    })
                  ) {
                    setReportError('Không lưu được phản ánh.');
                    return;
                  }
                  closeReport();
                  setReportText('');
                  setFeedback('Đã lưu phản ánh trên trình duyệt, chưa gửi tới Ban liên lạc.');
                }}
              >
                <label className="field">
                  Thông tin cần đối chiếu
                  <textarea
                    className="textarea"
                    ref={reportInput}
                    rows={3}
                    maxLength={2000}
                    value={reportText}
                    onChange={(event) => {
                      setReportText(event.target.value);
                      setReportError('');
                    }}
                    aria-invalid={!!reportError}
                    aria-describedby={reportError ? 'public-profile-report-error' : undefined}
                    autoFocus
                  />
                </label>
                {reportError && (
                  <p className="field-error" id="public-profile-report-error" role="alert">
                    {reportError}
                  </p>
                )}
                <div className="inline-actions">
                  <button className="button button-secondary" type="button" onClick={closeReport}>
                    Hủy
                  </button>
                  <button className="button button-primary" type="submit">
                    Lưu phản ánh cục bộ
                  </button>
                </div>
              </form>
            )}
            <section className="public-profile-hero card">
              <div className="public-profile-portrait">
                <Avatar name={member.name} size="lg" />
                <span>Hồ sơ công khai</span>
              </div>
              <div>
                <div className="inline-actions">
                  <Badge tone={member.deceased ? 'neutral' : 'green'}>
                    {member.deceased ? 'Đã mất' : 'Đang sống'}
                  </Badge>
                  <Badge tone="gold">Đời thứ {member.generation}</Badge>
                </div>
                <h1>{member.name}</h1>
                {member.lifeYears ? (
                  <p>
                    Năm sinh – mất: <strong>{member.lifeYears}</strong>
                  </p>
                ) : (
                  <p>Ngày sinh và thông tin liên hệ không công khai.</p>
                )}
                <p>
                  Thuộc dòng tộc: <strong>{page.name}</strong>
                </p>
                <p className="muted">
                  Trích lục phả hệ mẫu · không phải xác minh danh tính của người thật
                </p>
              </div>
            </section>
            <div className="public-profile-columns">
              <div className="public-profile-details">
                <section className="card clan-card">
                  <h2>
                    <BookOpen size={22} />
                    Thông tin phả hệ
                  </h2>
                  <dl className="public-profile-facts">
                    <div>
                      <dt>Họ và tên</dt>
                      <dd>{member.name}</dd>
                    </div>
                    <div>
                      <dt>Dòng họ</dt>
                      <dd>{page.name}</dd>
                    </div>
                    <div>
                      <dt>Đời thứ</dt>
                      <dd>Đời thứ {member.generation}</dd>
                    </div>
                    {member.lifeYears && (
                      <div>
                        <dt>Năm sinh – mất</dt>
                        <dd>{member.lifeYears}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Mã công khai</dt>
                      <dd>{member.publicId.toUpperCase()}</dd>
                    </div>
                    <div>
                      <dt>Phạm vi</dt>
                      <dd>Nội dung đã chọn riêng</dd>
                    </div>
                  </dl>
                  <div className="public-profile-private-note">
                    <LockKeyhole size={20} />
                    <p>
                      Không hiển thị ngày sinh chính xác, số điện thoại, email, địa chỉ cá nhân,
                      giấy tờ định danh hoặc minh chứng chưa công khai.
                    </p>
                  </div>
                </section>
                <section className="card clan-card">
                  <h2>
                    <GitFork size={22} />
                    Quan hệ gia đình công khai
                  </h2>
                  <p className="muted">
                    Chỉ các liên kết có trong tập dữ liệu công khai được hiển thị.
                  </p>
                  <div className="public-relative-list">
                    {member.relatives.map((relative) => (
                      <Link
                        key={`${relative.relation}-${relative.publicId}`}
                        to={`/public/members/${relative.publicId}`}
                      >
                        <Avatar name={relative.name} />
                        <span>
                          <small>{relative.relation}</small>
                          <strong>{relative.name}</strong>
                        </span>
                        <ArrowRight size={17} />
                      </Link>
                    ))}
                  </div>
                  {!member.relatives.length && <p>Chưa có quan hệ được chọn công khai.</p>}
                </section>
                <section className="card clan-card">
                  <h2>
                    <BookOpen size={22} />
                    Câu chuyện được chia sẻ
                  </h2>
                  <p>{member.story}</p>
                </section>
              </div>
              <aside className="public-profile-aside">
                <section className="card clan-card">
                  <h2>
                    <ShieldCheck size={22} />
                    Nguồn hồ sơ
                  </h2>
                  <p>Phả hệ của gia đình hư cấu phục vụ việc phát triển VietLineage.</p>
                  <ul className="public-check-list">
                    <li>
                      <Check size={16} />
                      Tập dữ liệu công khai riêng
                    </li>
                    <li>
                      <Check size={16} />
                      Không dùng trực tiếp bản hồ sơ nội bộ
                    </li>
                    <li>
                      <Check size={16} />
                      Quyền công khai thật cần BE xác nhận
                    </li>
                  </ul>
                </section>
                <section className="clan-discover-card">
                  <h2>Khám phá {page.name}</h2>
                  <p>Tìm hiểu lịch sử, những câu chuyện và tư liệu được dòng họ chọn chia sẻ.</p>
                  <Link className="button button-primary" to={clanBase}>
                    Xem trang dòng họ
                    <ArrowRight size={16} />
                  </Link>
                  {treeVisible && (
                    <Link className="button button-secondary" to={`${clanBase}#pha-he`}>
                      Gia phả công khai
                    </Link>
                  )}
                  <Link className="button button-secondary" to={`${clanBase}/join`}>
                    Gửi yêu cầu kết nối
                  </Link>
                  <small>
                    <Info size={14} />
                    Yêu cầu cần được Ban liên lạc đối chiếu trước khi cấp quyền thật.
                  </small>
                </section>
              </aside>
            </div>
          </>
        )}
      </main>
    </ClanLayout>
  );
}
