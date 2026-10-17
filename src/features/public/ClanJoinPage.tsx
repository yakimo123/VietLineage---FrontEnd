import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileUp,
  Info,
  LockKeyhole,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Brand, EmptyState } from '@/shared/ui';
import { localCalendarDate } from '@/shared/lib/calendar-date';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { requireJoinAccount } from '@/features/auth/join-transaction';
import { focusJoinResult } from '@/features/auth/join-result-focus';
import { ClanLayout } from './ClanLayout';
import { useSession } from '@/features/auth/session';
import { readPublicPage } from '@/features/administration/repository';
import {
  clanJoinSchema,
  familySlug,
  publicClanRepository,
  publicMemberFixtures,
  type ClanJoinValues,
} from './public-repository';

export function ClanJoinPage() {
  const { session } = useSession();
  const { familySlug: slug } = useParams();
  const config = useQuery({
    queryKey: ['administration', 'development', 'public'],
    queryFn: readPublicPage,
  });
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [fileError, setFileError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [requestId, setRequestId] = useState('');
  const successRef = useRef<HTMLElement>(null);
  const submitting = useRef(false);
  const mounted = useRef(true);
  const mutation = useMutation({
    mutationFn: (input: { values: ClanJoinValues; userId: string }) => {
      if (!mounted.current) throw new Error('Yêu cầu trước đã kết thúc.');
      return publicClanRepository.requestJoin(input.values, input.userId);
    },
  });
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ClanJoinValues>({
    resolver: zodResolver(clanJoinSchema),
    defaultValues: {
      name: session?.user.fullName ?? '',
      birthDate: '',
      gender: 'male',
      phone: '',
      email: session?.user.email ?? '',
      residence: '',
      relationType: 'paternal',
      relation: '',
      relative: '',
      evidence: '',
      accurate: false,
      consent: false,
    },
  });
  const pending = isSubmitting || mutation.isPending;
  const { markClean } = useUnsavedChanges({
    dirty: !requestId && (isDirty || fileNames.length > 0 || Boolean(fileError)),
    pending,
    description:
      'Thông tin quan hệ, xác nhận hoặc nguồn minh chứng của yêu cầu tham gia chưa được gửi.',
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (requestId) return focusJoinResult(successRef.current);
  }, [requestId]);
  const fieldError = (name: keyof ClanJoinValues) =>
    errors[name] && (
      <span id={`clan-join-${name}-error`} className="field-error" role="alert">
        {errors[name]?.message}
      </span>
    );
  const field = (name: keyof ClanJoinValues) => ({
    ...register(name),
    disabled: pending,
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': errors[name] ? `clan-join-${name}-error` : undefined,
  });
  const submit = async (values: ClanJoinValues) => {
    if (submitting.current || mutation.isPending || !session) return;
    setSubmitError('');
    if (fileError) return;
    submitting.current = true;
    // Resolver output and account identity are fixed for this transaction, even offline.
    const input = { values: structuredClone(values), userId: session.user.id };
    try {
      const request = await mutation.mutateAsync(input);
      if (!mounted.current) return;
      requireJoinAccount(input.userId);
      reset(input.values);
      markClean();
      setRequestId(request.id);
    } catch (error) {
      if (mounted.current)
        setSubmitError(error instanceof Error ? error.message : 'Không lưu được yêu cầu.');
    } finally {
      submitting.current = false;
    }
  };
  if (config.isPending)
    return (
      <ClanLayout join>
        <p className="clan-loading" role="status">
          Đang mở yêu cầu tham gia…
        </p>
      </ClanLayout>
    );
  if (config.isError || !config.data)
    return (
      <ClanLayout join>
        <EmptyState
          title="Chưa mở được thông tin dòng họ"
          action={
            <button className="button button-primary" onClick={() => void config.refetch()}>
              Thử lại
            </button>
          }
        />
      </ClanLayout>
    );
  const page = config.data;
  const base = `/families/${page.slug}`;
  if (slug !== familySlug && slug !== page.slug)
    return (
      <ClanLayout join page={page}>
        <EmptyState
          title="Không tìm thấy dòng họ"
          action={
            <Link className="button button-primary" to="/join">
              Tìm dòng họ khác
            </Link>
          }
        />
      </ClanLayout>
    );
  if (session?.user.clanId)
    return (
      <ClanLayout join page={page}>
        <main className="clan-join-main">
          <EmptyState
            title="Bạn đã kết nối với dòng họ"
            description="Tài khoản hiện tại đã có quyền truy cập không gian gia đình. Không cần gửi thêm yêu cầu tham gia."
            action={
              <Link className="button button-primary" to="/dashboard">
                Vào không gian dòng họ
              </Link>
            }
          />
        </main>
      </ClanLayout>
    );
  return (
    <ClanLayout join page={page}>
      <main className="clan-join-main">
        <Link className="clan-back-link" to={base}>
          <ArrowLeft size={16} />
          Trang dòng họ
        </Link>
        <header className="clan-join-heading">
          <p className="eyebrow">KẾT NỐI GIA PHẢ</p>
          <h1>Tham gia {page.name}</h1>
          <p>
            Gửi thông tin quan hệ gia đình để Ban liên lạc xác minh và kết nối bạn với gia phả phù
            hợp.
          </p>
        </header>
        <div className="clan-join-notice">
          <Info size={22} />
          <p>
            <strong>Lưu ý xác minh:</strong> yêu cầu không tự cấp quyền truy cập. Môi trường FE hiện
            lưu yêu cầu cùng mô tả quan hệ trên trình duyệt; chưa tải hồ sơ hoặc gửi thông báo tới
            BE.
          </p>
        </div>
        {requestId ? (
          <section className="card clan-join-success" role="status" ref={successRef} tabIndex={-1}>
            <CheckCircle2 size={56} />
            <h2>Yêu cầu đang chờ xác minh</h2>
            <p>
              Mã yêu cầu cục bộ: <strong>{requestId}</strong>
            </p>
            <p>
              Yêu cầu chưa gửi tới máy chủ hoặc Ban liên lạc. Khi BE sẵn sàng, bước này sẽ nhận mã
              và trạng thái xác minh từ API.
            </p>
            <Link className="button button-primary" to="/join">
              Theo dõi yêu cầu của tôi
              <ArrowRight size={17} />
            </Link>
          </section>
        ) : (
          <div className="clan-join-columns">
            <form
              className="card clan-join-form"
              noValidate
              aria-busy={pending}
              onSubmit={(event) => void handleSubmit(submit)(event)}
            >
              <header>
                <h2>Thông tin yêu cầu tham gia</h2>
                <p className="muted">Các trường có dấu * là bắt buộc.</p>
              </header>
              <section>
                <h3>
                  <span>1</span>Thông tin người gửi
                </h3>
                <div className="form-grid">
                  <label className="field">
                    Họ và tên *
                    <input
                      className="input"
                      autoComplete="name"
                      placeholder="Nhập họ và tên của bạn"
                      {...field('name')}
                    />
                    {fieldError('name')}
                  </label>
                  <label className="field">
                    Ngày sinh *
                    <input
                      className="input"
                      type="date"
                      max={localCalendarDate()}
                      {...field('birthDate')}
                    />
                    {fieldError('birthDate')}
                  </label>
                  <label className="field">
                    Giới tính *
                    <select className="select" {...field('gender')}>
                      <option value="male">Nam</option>
                      <option value="female">Nữ</option>
                      <option value="other">Khác</option>
                    </select>
                    {fieldError('gender')}
                  </label>
                  <label className="field">
                    Số điện thoại *
                    <input
                      className="input"
                      type="tel"
                      autoComplete="tel"
                      placeholder="Ví dụ: 09xxxxxxxx"
                      {...field('phone')}
                    />
                    {fieldError('phone')}
                  </label>
                  <label className="field">
                    Email
                    <input
                      className="input"
                      type="email"
                      autoComplete="email"
                      {...field('email')}
                    />
                    {fieldError('email')}
                  </label>
                  <label className="field">
                    Nơi đang sinh sống
                    <input
                      className="input"
                      autoComplete="address-level1"
                      placeholder="Tỉnh / thành phố"
                      {...field('residence')}
                    />
                    {fieldError('residence')}
                  </label>
                </div>
                <p className="clan-form-note">
                  <LockKeyhole size={16} />
                  Thông tin liên hệ chỉ dùng cho việc đối chiếu yêu cầu, không xuất hiện trên trang
                  dòng họ.
                </p>
              </section>
              <section>
                <h3>
                  <span>2</span>Mối liên hệ với dòng họ
                </h3>
                <fieldset className="clan-relation-fieldset" disabled={pending}>
                  <legend>Loại quan hệ *</legend>
                  <div className="clan-relation-options">
                    {(
                      [
                        {
                          value: 'paternal',
                          title: 'Huyết thống bên nội',
                          detail: 'Quan hệ qua gia đình bên cha',
                        },
                        {
                          value: 'maternal',
                          title: 'Huyết thống bên ngoại',
                          detail: 'Quan hệ qua gia đình bên mẹ',
                        },
                        {
                          value: 'marriage',
                          title: 'Hôn phối',
                          detail: 'Vợ hoặc chồng trong dòng họ',
                        },
                        {
                          value: 'unknown',
                          title: 'Chưa xác định',
                          detail: 'Cần Ban liên lạc hỗ trợ',
                        },
                      ] as const
                    ).map((option) => (
                      <label key={option.value}>
                        <input type="radio" value={option.value} {...field('relationType')} />
                        <span>
                          <strong>{option.title}</strong>
                          <small>{option.detail}</small>
                        </span>
                      </label>
                    ))}
                  </div>
                  {fieldError('relationType')}
                </fieldset>
                <div className="form-grid">
                  <label className="field">
                    Quan hệ với người thân *
                    <input
                      className="input"
                      placeholder="Ví dụ: con, cháu nội, vợ/chồng…"
                      {...field('relation')}
                    />
                    {fieldError('relation')}
                  </label>
                  <label className="field">
                    Người thân trong gia phả công khai
                    <select className="select" {...field('relative')}>
                      <option value="">Chưa xác định / không có trong danh sách</option>
                      {publicMemberFixtures.map((member) => (
                        <option key={member.publicId} value={member.name}>
                          {member.name} · Đời {member.generation}
                        </option>
                      ))}
                    </select>
                    {fieldError('relative')}
                  </label>
                </div>
                <label className="field">
                  Thông tin tổ tiên hoặc gia đình có thể đối chiếu *
                  <textarea
                    className="textarea"
                    rows={4}
                    placeholder="Tên cha mẹ, ông bà, quê quán hoặc tư liệu giúp Ban liên lạc đối chiếu quan hệ…"
                    {...field('evidence')}
                  />
                  {fieldError('evidence')}
                </label>
                <p className="clan-form-note">
                  <Info size={17} />
                  Đời là thứ tự truyền đời của dòng họ; không tự gán thứ tự khi quan hệ chưa được
                  xác nhận.
                </p>
              </section>
              <section>
                <h3>
                  <span>3</span>Nguồn minh chứng
                </h3>
                <label className="clan-evidence-input">
                  <FileUp size={34} />
                  <strong>Chọn tài liệu minh chứng</strong>
                  <span>JPG, PNG, PDF · tối đa 10 MB mỗi tệp · tối đa 3 tệp</span>
                  <input
                    type="file"
                    accept="application/pdf,image/jpeg,image/png"
                    multiple
                    disabled={pending}
                    aria-invalid={Boolean(fileError)}
                    aria-describedby={fileError ? 'clan-join-files-error' : undefined}
                    onChange={(event) => {
                      if (pending || submitting.current) return;
                      const files = Array.from(event.target.files ?? []);
                      if (
                        files.length > 3 ||
                        files.some(
                          (file) =>
                            !['application/pdf', 'image/jpeg', 'image/png'].includes(file.type) ||
                            file.size === 0 ||
                            file.size > 10 * 1024 * 1024,
                        )
                      ) {
                        setFileError(
                          'Chọn tối đa 3 tệp PDF/JPG/PNG không rỗng, mỗi tệp không quá 10 MB.',
                        );
                        setFileNames([]);
                        return;
                      }
                      setFileNames(files.map((file) => file.name));
                      setFileError('');
                    }}
                  />
                </label>
                {fileNames.length > 0 && (
                  <ul className="clan-file-list">
                    {fileNames.map((name, index) => (
                      <li key={`${index}-${name}`}>
                        <Check size={15} />
                        {name}
                      </li>
                    ))}
                  </ul>
                )}
                {fileError && (
                  <p id="clan-join-files-error" className="field-error" role="alert">
                    {fileError}
                  </p>
                )}
                <p className="muted clan-upload-note">
                  Tệp và tên tệp chỉ được chọn trong phiên này, chưa lưu cùng yêu cầu hoặc tải lên
                  máy chủ. Đừng dùng giấy tờ thật trong môi trường phát triển.
                </p>
              </section>
              <section>
                <h3>
                  <span>4</span>Xác nhận & cam kết
                </h3>
                <label className="clan-check-field">
                  <input type="checkbox" {...field('accurate')} />
                  <span>Tôi xác nhận thông tin đã cung cấp là đúng theo hiểu biết của mình.</span>
                </label>
                {fieldError('accurate')}
                <label className="clan-check-field">
                  <input type="checkbox" {...field('consent')} />
                  <span>Tôi đồng ý sử dụng thông tin này nhằm xác minh quan hệ gia phả.</span>
                </label>
                {fieldError('consent')}
                <p className="clan-form-note">
                  <ShieldCheck size={17} />
                  Yêu cầu và minh chứng không được đưa vào bản hồ sơ công khai.
                </p>
              </section>
              {submitError && (
                <p className="field-error" role="alert">
                  {submitError}
                </p>
              )}
              <div className="clan-join-actions">
                <Link className="button button-secondary" to={base} aria-disabled={pending}>
                  Hủy
                </Link>
                <button className="button button-primary" type="submit" disabled={pending}>
                  <Send size={17} />
                  {pending ? 'Đang lưu…' : 'Gửi yêu cầu tham gia'}
                </button>
              </div>
            </form>
            <aside className="clan-join-aside">
              <section className="card clan-card clan-family-summary">
                <h3>Dòng họ đang đề nghị tham gia</h3>
                <Brand />
                <h2>{page.name}</h2>
                <p>Quê quán được chia sẻ: {page.hometown}</p>
                <div>
                  <span>
                    <strong>9</strong>Thành viên mẫu
                  </span>
                  <span>
                    <strong>3</strong>Đời truyền thừa
                  </span>
                </div>
                <Link to={base}>
                  Xem trang dòng họ
                  <ArrowRight size={16} />
                </Link>
              </section>
              <section className="card clan-card">
                <h3>Quy trình xác minh</h3>
                <ol className="clan-verification-steps">
                  <li>
                    <strong>Gửi yêu cầu</strong>
                    <span>Cung cấp thông tin và nguồn minh chứng.</span>
                  </li>
                  <li>
                    <strong>Ban liên lạc đối chiếu</strong>
                    <span>Kiểm tra quan hệ với gia phả đã được xác nhận.</span>
                  </li>
                  <li>
                    <strong>Nhận kết quả</strong>
                    <span>Kết quả sẽ hiển thị sau khi dịch vụ xác minh được kết nối.</span>
                  </li>
                </ol>
              </section>
              <section className="card clan-card">
                <h3>
                  <ShieldCheck size={21} />
                  Quyền riêng tư
                </h3>
                <ul className="public-check-list">
                  <li>
                    <Check size={16} />
                    Không công khai điện thoại hoặc email.
                  </li>
                  <li>
                    <Check size={16} />
                    Minh chứng dành cho người có thẩm quyền.
                  </li>
                  <li>
                    <Check size={16} />
                    Yêu cầu không tự động cấp quyền xem hồ sơ.
                  </li>
                </ul>
              </section>
            </aside>
          </div>
        )}
      </main>
    </ClanLayout>
  );
}
