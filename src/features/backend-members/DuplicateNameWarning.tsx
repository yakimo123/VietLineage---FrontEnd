import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { checkDuplicateName } from './duplicate-repository';
import { useActiveClan } from '@/features/backend-workspace/clan-context';

export function DuplicateNameWarning({
  treeId,
  name,
  year,
  fatherId,
  motherId,
}: {
  treeId: number;
  name: string;
  year: string;
  fatherId: number | null;
  motherId: number | null;
}) {
  const { userId, clanId } = useActiveClan();
  const [scopeEpoch] = useState(tokenSessionEpoch);
  const input = JSON.stringify({
    fullName: name.trim(),
    birthYear: /^[1-9]\d{0,3}$/.test(year) ? Number(year) : null,
    parentIds: [...new Set([fatherId, motherId].filter((id) => id !== null))],
  });
  const [settled, setSettled] = useState('');
  const [dismissed, setDismissed] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (tokenSessionEpoch() === scopeEpoch) setSettled(input);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [input, scopeEpoch]);
  const query = useQuery({
    queryKey: ['api', userId, 'duplicate-name', scopeEpoch, treeId, settled],
    queryFn: ({ signal }) => {
      if (tokenSessionEpoch() !== scopeEpoch)
        throw new ApiError('Phiên tài khoản đã thay đổi.', 401);
      return checkDuplicateName(treeId, settled, signal);
    },
    enabled: tokenSessionEpoch() === scopeEpoch && Boolean(name.trim()) && settled === input,
    retry: false,
  });
  if (
    tokenSessionEpoch() !== scopeEpoch ||
    !name.trim() ||
    settled !== input ||
    dismissed === input
  )
    return null;
  if (query.isPending) return <p role="status">Đang kiểm tra tên trong cây gia phả…</p>;
  if (query.isError)
    return (
      <p role="status">
        Chưa kiểm tra được tên trùng. Bạn vẫn có thể lưu hồ sơ.
        <button type="button" className="text-link" onClick={() => void query.refetch()}>
          Thử lại
        </button>
      </p>
    );
  if (!query.data.candidates.length) return null;
  return (
    <aside className="members-notice" aria-label="Cảnh báo trùng tên">
      <div>
        <strong>Có {query.data.total} hồ sơ có tên trùng hoặc gần giống</strong>
        <ul>
          {query.data.candidates.map((person) => (
            <li key={person.memberId}>
              <strong>{person.fullName}</strong>
              {person.birthYear ? ` · Sinh năm ${person.birthYear}` : ''}
              {person.parents.length > 0 && (
                <span> · Cha/mẹ: {person.parents.map((p) => p.fullName).join(', ')}</span>
              )}
              <p>
                {person.sharedParent || person.sameBirthYear
                  ? 'Có thể hồ sơ này đã tồn tại.'
                  : person.exactName
                    ? 'Trùng họ tên.'
                    : 'Tên gần giống (khác dấu).'}
              </p>
              <Link
                target="_blank"
                rel="noopener noreferrer"
                to={`/members/${person.memberId}?clanId=${clanId}`}
              >
                Xem hồ sơ
              </Link>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => setDismissed(input)}
        >
          Vẫn thêm người mới
        </button>
      </div>
    </aside>
  );
}
