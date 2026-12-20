import { useId, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { backendClanRepository } from '@/features/backend-clan/repository';
import { isEmailAddress } from '@/features/backend-clan/model';
import type { KnownClanAccount } from './queries';

type Props = {
  clanId: number;
  label: string;
  value: number | null;
  onChange: (userId: number | null) => void;
  options: readonly KnownClanAccount[];
  excludeUserIds?: readonly number[];
  optional?: boolean;
  emptyLabel?: string;
  canSearchByEmail?: boolean;
  disabled?: boolean;
  hint?: string;
};

export function SuccessionAccountField({
  clanId,
  label,
  value,
  onChange,
  options,
  excludeUserIds = [],
  optional = false,
  emptyLabel = '— Không chọn —',
  canSearchByEmail = false,
  disabled = false,
  hint,
}: Props) {
  const inputId = useId();
  const excluded = new Set(excludeUserIds);
  const [discovered, setDiscovered] = useState<KnownClanAccount[]>([]);
  const baseMerged = [
    ...options,
    ...discovered.filter((d) => !options.some((o) => o.userId === d.userId)),
  ].filter((item) => !excluded.has(item.userId));

  const merged =
    value !== null && !excluded.has(value) && !baseMerged.some((item) => item.userId === value)
      ? [...baseMerged, { userId: value, name: `Tài khoản số ${value} (chưa có tên để đối chiếu)` }]
      : baseMerged;

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');

  const lookup = useMutation({
    mutationFn: (targetEmail: string) => backendClanRepository.candidate(clanId, targetEmail),
    onSuccess: (candidate) => {
      if (!candidate.alreadyMember || candidate.membershipStatus !== 'ACTIVE') {
        setEmailError('Tài khoản này chưa phải là thành viên đang hoạt động của dòng họ.');
        return;
      }
      if (excluded.has(candidate.userId)) {
        setEmailError(
          'Tài khoản này không được trùng với người đang giữ quyền hoặc vị trí đã chọn.',
        );
        return;
      }
      setEmailError('');
      setDiscovered((prev) =>
        prev.some((item) => item.userId === candidate.userId)
          ? prev
          : [
              ...prev,
              {
                userId: candidate.userId,
                name: candidate.fullName,
                note: candidate.email,
              },
            ],
      );
      onChange(candidate.userId);
    },
    onError: (err) => {
      setEmailError(
        err instanceof ApiError && err.status === 404
          ? 'Không tìm thấy tài khoản nào với địa chỉ email này.'
          : err instanceof Error
            ? err.message
            : 'Chưa tra cứu được tài khoản.',
      );
    },
  });

  return (
    <div className="api-succession-account-field">
      <label htmlFor={inputId} className="field-label">
        {label}
      </label>

      <select
        id={inputId}
        className="select"
        disabled={disabled}
        value={value ?? ''}
        onChange={(event) => {
          const next = event.target.value ? Number(event.target.value) : null;
          onChange(next);
        }}
      >
        <option value="">
          {optional
            ? emptyLabel
            : merged.length === 0
              ? '— Chưa có thành viên khác đang hoạt động trong dòng họ —'
              : '— Chọn thành viên đang hoạt động —'}
        </option>
        {merged.map((account) => (
          <option key={account.userId} value={account.userId}>
            {account.name}
            {account.note ? ` · ${account.note}` : ''}
          </option>
        ))}
      </select>

      {canSearchByEmail && (
        <div className="api-succession-email-lookup">
          <input
            type="email"
            className="input"
            disabled={disabled || lookup.isPending}
            value={email}
            placeholder="Tìm thêm thành viên bằng email…"
            aria-label="Nhập email thành viên để tra cứu"
            onChange={(event) => {
              setEmail(event.target.value);
              setEmailError('');
            }}
          />
          <button
            type="button"
            className="button button-secondary"
            disabled={disabled || !email.trim() || lookup.isPending}
            onClick={() => {
              const trimmed = email.trim();
              if (!isEmailAddress(trimmed)) {
                setEmailError('Vui lòng nhập đúng định dạng email.');
                return;
              }
              setEmailError('');
              lookup.mutate(trimmed);
            }}
          >
            <Search size={15} aria-hidden="true" />
            {lookup.isPending ? 'Đang tìm…' : 'Tìm email'}
          </button>
        </div>
      )}

      {emailError && (
        <small className="field-error" role="alert">
          {emailError}
        </small>
      )}
      {hint && <small className="muted">{hint}</small>}
    </div>
  );
}
