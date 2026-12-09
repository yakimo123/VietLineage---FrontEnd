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
  const merged = [
    ...options,
    ...discovered.filter((d) => !options.some((o) => o.userId === d.userId)),
  ].filter((item) => !excluded.has(item.userId));

  const valueInOptions = value === null || merged.some((item) => item.userId === value);
  const [manualMode, setManualMode] = useState(() => !valueInOptions || merged.length === 0);
  const [manualText, setManualText] = useState(() => (value ? String(value) : ''));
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
      setManualMode(false);
      setManualText(String(candidate.userId));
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

  const handleManualChange = (raw: string) => {
    const digits = raw.replace(/[^\d]/g, '');
    setManualText(digits);
    if (!digits) {
      onChange(null);
      return;
    }
    const parsed = Number(digits);
    if (Number.isSafeInteger(parsed) && parsed > 0 && !excluded.has(parsed)) {
      onChange(parsed);
    } else {
      onChange(null);
    }
  };

  return (
    <div className="api-succession-account-field">
      <div className="api-succession-account-mode">
        <label htmlFor={inputId} className="field-label">
          {label}
        </label>
        {merged.length > 0 && (
          <button
            type="button"
            className="api-succession-mode-link"
            disabled={disabled}
            onClick={() => {
              const nextManual = !manualMode;
              setManualMode(nextManual);
              if (nextManual) {
                setManualText(value ? String(value) : '');
              }
            }}
          >
            {manualMode ? 'Chọn từ danh sách thành viên đã biết' : 'Nhập mã tài khoản thành viên'}
          </button>
        )}
      </div>

      {manualMode ? (
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          className="input"
          disabled={disabled}
          value={manualText}
          placeholder={
            optional
              ? 'Để trống hoặc nhập mã tài khoản (ví dụ: 12)'
              : 'Nhập mã tài khoản thành viên (ví dụ: 12)'
          }
          onChange={(event) => handleManualChange(event.target.value)}
        />
      ) : (
        <select
          id={inputId}
          className="select"
          disabled={disabled}
          value={value ?? ''}
          onChange={(event) => {
            const next = event.target.value ? Number(event.target.value) : null;
            setManualText(next ? String(next) : '');
            onChange(next);
          }}
        >
          <option value="">{optional ? emptyLabel : '— Chọn thành viên đang hoạt động —'}</option>
          {merged.map((account) => (
            <option key={account.userId} value={account.userId}>
              {account.name}
              {account.note ? ` · ${account.note}` : ''} (#{account.userId})
            </option>
          ))}
        </select>
      )}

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
      {manualMode && manualText && excluded.has(Number(manualText)) && (
        <small className="field-error" role="alert">
          Tài khoản này không được trùng với người đang giữ quyền hoặc vị trí đã chọn.
        </small>
      )}
      {hint && <small className="muted">{hint}</small>}
    </div>
  );
}
