import { useEffect, useRef, useState } from 'react';
import { receiveError } from './receive-error';
import { useMutation } from '@tanstack/react-query';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { genealogyImports } from './repository';

export function ReceiveLink({ clanId }: { clanId: number }) {
  const [copied, setCopied] = useState(false);
  const create = useMutation({ mutationFn: () => genealogyImports.receiveLink(clanId) });
  const code = create.data?.token ?? '';
  return (
    <section className="card genealogy-import-panel">
      <h2>Nhận gia phả từ dòng họ khác</h2>
      <p>
        Tạo mã và gửi cho chủ dòng họ nguồn. Mã có hiệu lực 7 ngày, việc nhập vẫn cần hai chủ đối
        chiếu và xác nhận.
      </p>
      <button
        type="button"
        className="button button-secondary"
        disabled={create.isPending}
        onClick={() => {
          setCopied(false);
          create.mutate();
        }}
      >
        Tạo mã nhận gia phả
      </button>
      {create.isError && <WorkspaceProblem compact error={create.error} />}
      {code && (
        <>
          <label className="field">
            Mã nhận gia phả
            <input className="input" readOnly value={code} onFocus={(e) => e.target.select()} />
          </label>
          <button
            type="button"
            className="button button-secondary"
            onClick={() =>
              void navigator.clipboard
                .writeText(code)
                .then(() => setCopied(true))
                .catch(() => setCopied(false))
            }
          >
            Sao chép mã
          </button>
          <p role="status">
            {copied ? 'Đã sao chép mã.' : 'Bạn cũng có thể chọn và sao chép mã trong ô trên.'}
          </p>
        </>
      )}
    </section>
  );
}

export function RecipientPicker({
  clanId,
  onSelect,
}: {
  clanId: number;
  onSelect: (id: number) => void;
}) {
  const [value, setValue] = useState(
    () => new URLSearchParams(window.location.hash.slice(1)).get('receive') ?? '',
  );
  const [confirmed, setConfirmed] = useState(false);
  const resolve = useMutation({
    mutationFn: () => {
      let token = value.trim();
      if (token.includes('://')) {
        const url = new URL(token);
        if (url.origin !== window.location.origin || url.pathname !== '/genealogy-imports')
          throw new Error('Liên kết nhận không hợp lệ.');
        token = new URLSearchParams(url.hash.slice(1)).get('receive') ?? '';
      }
      return genealogyImports.resolveRecipient(clanId, token);
    },
  });
  const attempted = useRef('');
  useEffect(() => {
    const code = value.trim();
    if (!code || code === attempted.current || resolve.isPending) return;
    const timer = setTimeout(() => {
      attempted.current = code;
      resolve.mutate();
    }, 700);
    return () => clearTimeout(timer);
  }, [value, resolve]);
  return (
    <div>
      <label className="field">
        Dán mã nhận
        <input
          className="input"
          value={value}
          maxLength={2048}
          disabled={resolve.isPending}
          onChange={(e) => {
            setValue(e.target.value);
            attempted.current = '';
            resolve.reset();
            setConfirmed(false);
            onSelect(0);
          }}
        />
      </label>
      <button
        type="button"
        className="button button-secondary"
        disabled={!value.trim() || resolve.isPending}
        onClick={() => {
          setConfirmed(false);
          onSelect(0);
          attempted.current = value.trim();
          resolve.mutate();
        }}
      >
        {resolve.isPending ? 'Đang kiểm tra…' : 'Kiểm tra dòng họ nhận'}
      </button>
      {resolve.isError && (
        <div role="alert" className="field-error">
          <strong>Chưa xác nhận được dòng họ nhận</strong>
          <p>{receiveError(resolve.error).message}</p>
          <small>Mã lỗi {receiveError(resolve.error).code}</small>
        </div>
      )}
      {resolve.data && (
        <div>
          <p>
            Dòng họ nhận: <strong>{resolve.data.name}</strong>{' '}
            {resolve.data.code && `(${resolve.data.code})`}
          </p>
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => {
                setConfirmed(e.target.checked);
                onSelect(e.target.checked ? resolve.data!.clanId : 0);
              }}
            />{' '}
            Tôi xác nhận đúng dòng họ nhận.
          </label>
          {confirmed && <input type="hidden" name="targetClan" value={resolve.data.clanId} />}
        </div>
      )}
    </div>
  );
}
