import { useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  BookOpen,
  FileCheck,
  GitFork,
  ImagePlus,
  Info,
  LockKeyhole,
  Save,
  Send,
  UserRound,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Avatar, EmptyState, PageHeading, PageLoading } from '@/shared/ui';
import {
  memberRepository,
  useMembers,
  useSubmitMemberProposal,
  useUpdateMember,
} from './repository';
import {
  createMemberSchema,
  memberDraftSchema,
  restoreDraftSpouseId,
  type MemberFormValues,
} from './schema';
import type { Member, NewMember } from './types';
import { useSession } from '@/features/auth/session';
import { canEditMember, requiresMemberReview } from './access';
import { canManageClan } from '@/features/auth/access';
import { SpouseSelector } from './SpouseSelector';
import { useMemberPortrait } from './use-member-portrait';
import { localCalendarDate } from '@/shared/lib/calendar-date';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { memberDraftChanged, memberDraftSnapshot } from './member-draft-state';

export function MemberEditPage() {
  const { session } = useSession();
  const { memberId } = useParams();
  const { data: members = [], isPending, isError, refetch } = useMembers();
  if (!canEditMember(session?.user, memberId ?? ''))
    return (
      <EmptyState
        title="Không có quyền chỉnh sửa hồ sơ"
        description="Bạn có thể đề xuất chỉnh sửa hồ sơ liên kết với tài khoản của mình."
        action={
          <Link className="button button-primary" to="/members">
            Về danh sách
          </Link>
        }
      />
    );
  if (isPending) return <PageLoading embedded />;
  if (isError)
    return (
      <EmptyState
        title="Chưa tải được hồ sơ"
        action={
          <button className="button button-secondary" onClick={() => void refetch()}>
            Thử lại
          </button>
        }
      />
    );
  const member = members.find((person) => person.id === memberId);
  if (!member)
    return (
      <EmptyState
        title="Không tìm thấy hồ sơ"
        action={
          <Link className="button button-primary" to="/members">
            Về danh sách
          </Link>
        }
      />
    );
  return <MemberEditForm key={member.id} member={member} members={members} />;
}

function MemberEditForm({ member, members }: { member: Member; members: Member[] }) {
  const { session } = useSession();
  const navigate = useNavigate();
  const update = useUpdateMember();
  const proposal = useSubmitMemberProposal();
  const submitting = useRef(false);
  // Background query refreshes must not silently advance the revision of the
  // still-open form. Compare against what the editor originally displayed.
  const revisionBaseline = useRef(structuredClone(member));
  const { portrait, portraitError, portraitPending, selectPortrait, replacePortrait } =
    useMemberPortrait(member.portraitDataUrl);
  const [visibility, setVisibility] = useState(member.familyVisibility ?? 'family');
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState('');
  const [feedback, setFeedback] = useState('');
  const [localError, setLocalError] = useState('');
  const [reasonError, setReasonError] = useState('');
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  const schema = useMemo(() => createMemberSchema(members, member.id), [members, member.id]);
  const initial: MemberFormValues = {
    ...member,
    deathDate: member.deathDate ?? '',
    generation: String(member.generation),
    fatherId: member.fatherId ?? '',
    motherId: member.motherId ?? '',
    spouseId: member.spouseId ?? '',
  };
  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    control,
    reset,
    formState: { errors },
  } = useForm<MemberFormValues>({ resolver: zodResolver(schema), defaultValues: initial });
  const watched = useWatch({ control });
  const spouseId = useWatch({ control, name: 'spouseId' }) ?? '';
  const draft = memberDraftSnapshot(watched, {
    portraitDataUrl: portrait,
    familyVisibility: visibility,
    reason,
    evidenceName: evidence,
  });
  const [savedDraft, setSavedDraft] = useState(() =>
    memberDraftSnapshot(initial, {
      portraitDataUrl: member.portraitDataUrl,
      familyVisibility: member.familyVisibility,
    }),
  );
  const dirty = memberDraftChanged(draft, savedDraft);
  const saving = update.isPending || proposal.isPending;
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty: dirty || portraitPending,
    pending: saving,
    description:
      'Thông tin, ảnh đại diện hoặc lý do chỉnh sửa chưa được lưu nháp hay gửi xét duyệt.',
  });
  const requiresReview = requiresMemberReview(session?.user, member, spouseId);
  const today = localCalendarDate();
  const error = (name: keyof MemberFormValues) =>
    errors[name] && (
      <span className="field-error" id={`edit-${name}-error`} role="alert">
        {errors[name]?.message}
      </span>
    );
  const inputProps = (name: keyof MemberFormValues) => ({
    ...register(name),
    disabled: saving,
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': errors[name] ? `edit-${name}-error` : undefined,
  });
  const submit = async (values: MemberFormValues) => {
    if (submitting.current || saving || portraitPending) return;
    setFeedback('');
    setLocalError('');
    setReasonError('');
    if (requiresReview && reason.trim().length < 10) {
      setReasonError(
        'Vui lòng mô tả lý do chỉnh sửa ít nhất 10 ký tự; chọn tệp minh chứng không thay thế lý do.',
      );
      reasonInput.current?.focus();
      return;
    }
    submitting.current = true;
    const submittedDraft = memberDraftSnapshot(values, {
      portraitDataUrl: portrait,
      familyVisibility: visibility,
      reason,
      evidenceName: evidence,
    });
    const input: NewMember = {
      fullName: values.fullName.trim(),
      gender: values.gender,
      birthDate: values.birthDate,
      ...(values.deathDate ? { deathDate: values.deathDate } : {}),
      generation: Number(values.generation),
      hometown: values.hometown,
      occupation: values.occupation,
      biography: values.biography,
      ...(values.fatherId ? { fatherId: values.fatherId } : {}),
      ...(values.motherId ? { motherId: values.motherId } : {}),
      ...(values.spouseId ? { spouseId: values.spouseId } : {}),
      ...(portrait ? { portraitDataUrl: portrait } : {}),
      familyVisibility: visibility,
    };
    try {
      if (!requiresReview) {
        await update.mutateAsync({ memberId: member.id, input, before: revisionBaseline.current });
        setSavedDraft(submittedDraft);
        markClean();
        void navigate(`/members/${member.id}?updated=1`);
      } else {
        await proposal.mutateAsync({
          memberId: member.id,
          input,
          reason: evidence
            ? `${reason}\nMinh chứng đã chọn: ${evidence} (chưa tải lên máy chủ).`
            : reason,
        });
        reset(values);
        setSavedDraft(submittedDraft);
        markClean();
        setFeedback('Đã gửi đề xuất vào danh sách chờ duyệt cục bộ. Hồ sơ hiện tại chưa thay đổi.');
      }
    } catch {
      /* Error is displayed from the mutation below. */
    } finally {
      submitting.current = false;
    }
  };
  const restoreDraft = () => {
    const result = memberDraftSchema.safeParse(memberRepository.readDraft(member.id));
    if (!result.success) {
      setLocalError('Chưa có bản nháp hợp lệ cho hồ sơ này.');
      return;
    }
    const restored = { ...result.data, spouseId: restoreDraftSpouseId(result.data, member) };
    reset(restored);
    replacePortrait(result.data.portraitDataUrl ?? member.portraitDataUrl ?? '');
    setVisibility(result.data.familyVisibility ?? member.familyVisibility ?? 'family');
    setReason(result.data.reason ?? '');
    setEvidence(result.data.evidenceName ?? '');
    setSavedDraft(
      memberDraftSnapshot(restored, {
        portraitDataUrl: result.data.portraitDataUrl ?? member.portraitDataUrl,
        familyVisibility: result.data.familyVisibility ?? member.familyVisibility,
        reason: result.data.reason,
        evidenceName: result.data.evidenceName,
      }),
    );
    markClean();
    setReasonError('');
    setLocalError('');
    setFeedback('Đã khôi phục bản nháp đã lưu trên trình duyệt.');
  };
  return (
    <div className="member-create-page member-edit-page">
      <Link className="members-back-link" to={`/members/${member.id}`}>
        <ArrowLeft size={17} />
        Về hồ sơ {member.fullName}
      </Link>
      <PageHeading
        title="Cập nhật thành viên"
        description="Chỉnh sửa thông tin hồ sơ và gửi thay đổi để xét duyệt."
        actions={
          <button
            className="button button-secondary"
            disabled={saving}
            onClick={() => (dirty ? confirmDiscard(restoreDraft) : restoreDraft())}
          >
            Khôi phục bản nháp
          </button>
        }
      />
      <p className="muted">
        {!requiresReview
          ? 'Thay đổi hồ sơ mới được lưu trên thiết bị này, chưa đồng bộ lên máy chủ.'
          : 'Thay đổi hồ sơ gia phả sẽ được gửi để một quản trị viên khác xét duyệt.'}
      </p>
      <form
        className="card member-create-form"
        aria-busy={saving}
        noValidate
        onSubmit={(event) => void handleSubmit(submit)(event)}
      >
        <section>
          <h2>
            <UserRound size={21} />
            Thông tin cá nhân
          </h2>
          <p className="muted member-form-helper">
            Các trường có dấu * là bắt buộc. Mã hồ sơ: VL-{member.id.toUpperCase()}.
          </p>
          <div className="member-basic-layout">
            <div className="member-portrait-input">
              <label className="member-portrait-upload" htmlFor="edit-portrait">
                {portrait ? (
                  <img src={portrait} alt="Ảnh đại diện hồ sơ" />
                ) : (
                  <Avatar name={member.fullName} size="lg" />
                )}
                <span>
                  <ImagePlus size={17} />
                  Đổi ảnh
                </span>
                <input
                  type="file"
                  id="edit-portrait"
                  aria-label="Chọn ảnh đại diện hồ sơ"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={update.isPending || proposal.isPending}
                  aria-describedby={portraitError ? 'edit-portrait-error' : undefined}
                  aria-invalid={Boolean(portraitError)}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (!file) return;
                    void selectPortrait(file);
                  }}
                />
              </label>
              <p>
                PNG, JPG, WebP · tối đa 1 MB
                <br />
                Lưu cục bộ cùng đề xuất.
              </p>
              {portraitError && (
                <span className="field-error" id="edit-portrait-error" role="alert">
                  {portraitError}
                </span>
              )}
              {portraitPending && <small role="status">Đang kiểm tra ảnh đại diện…</small>}
            </div>
            <div className="form-grid">
              <label className="field">
                Họ và tên *<input className="input" {...inputProps('fullName')} />
                {error('fullName')}
              </label>
              <label className="field">
                Giới tính *
                <select className="select" {...inputProps('gender')}>
                  <option value="male">Nam</option>
                  <option value="female">Nữ</option>
                  <option value="other">Khác</option>
                </select>
                {error('gender')}
              </label>
              <label className="field">
                Ngày sinh *
                <input className="input" type="date" max={today} {...inputProps('birthDate')} />
                {error('birthDate')}
              </label>
              <label className="field">
                Ngày mất (để trống nếu đang sống)
                <input className="input" type="date" max={today} {...inputProps('deathDate')} />
                {error('deathDate')}
              </label>
              <label className="field">
                Quê quán
                <input className="input" {...inputProps('hometown')} />
                {error('hometown')}
              </label>
              <label className="field">
                Đời thứ *
                <select className="select" {...inputProps('generation')}>
                  {Array.from({ length: 20 }, (_, index) => (
                    <option key={index} value={index + 1}>
                      Đời thứ {index + 1}
                    </option>
                  ))}
                </select>
                {error('generation')}
              </label>
              <label className="field">
                Nghề nghiệp
                <input className="input" {...inputProps('occupation')} />
                {error('occupation')}
              </label>
              <label className="field">
                Vai trò trong dòng họ
                <input className="input" value="Thành viên" disabled />
                <small>Vai trò được quản lý tại Ban liên lạc & phân quyền.</small>
              </label>
            </div>
          </div>
          <label className="field member-edit-bio">
            Tiểu sử
            <textarea className="textarea" rows={5} {...inputProps('biography')} />
            {error('biography')}
          </label>
        </section>
        <section>
          <h2>
            <GitFork size={21} />
            Quan hệ gia đình
          </h2>
          <div className="members-notice">
            <Info size={18} />
            <p>
              Thay đổi quan hệ ảnh hưởng đến cây gia phả. Hệ thống kiểm tra đời, ngày sinh và quan
              hệ vòng lặp trước khi gửi.
            </p>
          </div>
          <div className="form-grid">
            {(['fatherId', 'motherId'] as const).map((field) => (
              <label key={field} className="field">
                {field === 'fatherId' ? 'Cha' : 'Mẹ'}
                <select className="select" {...inputProps(field)}>
                  <option value="">Chưa có thông tin</option>
                  {members
                    .filter(
                      (person) =>
                        person.id !== member.id &&
                        person.gender === (field === 'fatherId' ? 'male' : 'female'),
                    )
                    .map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.fullName} · Đời {person.generation}
                      </option>
                    ))}
                </select>
                {error(field)}
              </label>
            ))}
            <fieldset disabled={saving} style={{ display: 'contents' }}>
              <div>
                <input type="hidden" {...register('spouseId')} />
                <SpouseSelector
                  members={members}
                  memberId={member.id}
                  value={spouseId}
                  onChange={(value) =>
                    setValue('spouseId', value, { shouldDirty: true, shouldValidate: true })
                  }
                  invalid={!!errors.spouseId}
                  errorId={errors.spouseId ? 'edit-spouseId-error' : undefined}
                />
                {error('spouseId')}
              </div>
            </fieldset>
          </div>
          <p className="member-form-helper muted">
            Đề xuất hôn phối không thay đổi Đời hoặc Thế hệ huyết thống. Con cái được đối chiếu từ
            quan hệ cha/mẹ trên hồ sơ; không thay đổi ngầm khi cập nhật hôn phối.
          </p>
        </section>
        <section>
          <h2>
            <LockKeyhole size={21} />
            Cài đặt riêng tư
          </h2>
          <label className="member-edit-privacy">
            <span>
              <strong>Hiển thị với thành viên dòng họ</strong>
              <small>
                Không đồng nghĩa với công khai trên Internet. Bản FE chỉ lưu lựa chọn để tích hợp
                BE.
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              disabled={saving}
              checked={visibility === 'family'}
              onChange={(event) => setVisibility(event.target.checked ? 'family' : 'private')}
            />
          </label>
        </section>
        <section>
          <h2>
            <FileCheck size={21} />
            Nguồn minh chứng & lý do
          </h2>
          <label className="field">
            Tài liệu minh chứng
            <input
              className="input"
              type="file"
              disabled={saving}
              accept="application/pdf,image/png,image/jpeg"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) {
                  setEvidence('');
                  return;
                }
                if (
                  !['application/pdf', 'image/png', 'image/jpeg'].includes(file.type) ||
                  file.size > 10 * 1024 * 1024
                ) {
                  setLocalError('Minh chứng cần là PDF, PNG hoặc JPG tối đa 10 MB.');
                  event.target.value = '';
                  setEvidence('');
                  return;
                }
                setEvidence(file.name);
                setLocalError('');
              }}
            />
            <small>Chỉ tên tệp được lưu cục bộ. Tệp gốc chưa tải lên BE.</small>
            {evidence && <small>Tên minh chứng đã lưu: {evidence}</small>}
          </label>
          <label className="field member-edit-bio">
            Lý do chỉnh sửa {requiresReview && '*'}
            <textarea
              ref={reasonInput}
              disabled={saving}
              className="textarea"
              rows={3}
              maxLength={1000}
              aria-required={requiresReview}
              aria-invalid={Boolean(reasonError)}
              aria-describedby={reasonError ? 'edit-reason-error' : undefined}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                if (event.target.value.trim().length >= 10) setReasonError('');
              }}
              placeholder="Mô tả thông tin cần sửa và nguồn đối chiếu (ít nhất 10 ký tự)."
            />
            {reasonError && (
              <span className="field-error" id="edit-reason-error" role="alert">
                {reasonError}
              </span>
            )}
          </label>
        </section>
        {feedback && (
          <div className="members-notice" role="status">
            {feedback}
            {canManageClan(session?.user) && (
              <Link to="/administration/approvals">
                Mở danh sách xét duyệt <BookOpen size={16} />
              </Link>
            )}
          </div>
        )}
        {(localError || update.error?.message || proposal.error?.message) && (
          <p className="field-error" role="alert">
            {localError || update.error?.message || proposal.error?.message}
          </p>
        )}
        <div className="member-form-actions">
          <Link className="button button-secondary" to={`/members/${member.id}`}>
            Hủy
          </Link>
          <button
            className="button button-secondary"
            type="button"
            disabled={portraitPending || update.isPending || proposal.isPending}
            onClick={() => {
              const values = {
                ...getValues(),
                portraitDataUrl: portrait,
                familyVisibility: visibility,
                reason,
                evidenceName: evidence,
              };
              void memberRepository
                .saveDraft(member.id, values)
                .then(() => {
                  setSavedDraft(memberDraftSnapshot(values, values));
                  markClean();
                  setFeedback('Đã lưu nháp cục bộ; chưa gửi xét duyệt.');
                  setLocalError('');
                })
                .catch((error: unknown) =>
                  setLocalError(error instanceof Error ? error.message : 'Không lưu được nháp.'),
                );
            }}
          >
            <Save size={17} />
            Lưu nháp
          </button>
          <button
            className="button button-primary"
            type="submit"
            disabled={update.isPending || proposal.isPending || portraitPending}
          >
            <Send size={17} />
            {update.isPending || proposal.isPending
              ? 'Đang lưu…'
              : !requiresReview
                ? 'Lưu thay đổi'
                : 'Gửi đề xuất chỉnh sửa'}
          </button>
        </div>
        {dirty && <p className="muted member-edit-dirty">Có thay đổi chưa được lưu.</p>}
      </form>
    </div>
  );
}
