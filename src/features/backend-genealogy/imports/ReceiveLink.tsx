import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { genealogyImports } from './repository';

export function ReceiveLink({ clanId }: { clanId: number }) {
  const [copied, setCopied] = useState(false);
  const create = useMutation({ mutationFn: () => genealogyImports.receiveLink(clanId) });
  const url = create.data
    ? `${window.location.origin}/genealogy-imports#receive=${encodeURIComponent(create.data.token)}`
    : '';
  return (
    <section className="card genealogy-import-panel">
      <h2>Nhận gia phả từ dòng họ khác</h2>
      <p>
        Tạo liên kết và gửi cho chủ dòng họ nguồn. Liên kết có hiệu lực 7 ngày; việc nhập vẫn cần
        hai chủ đối chiếu và xác nhận.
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
        Tạo liên kết nhận gia phả
      </button>
      {create.isError && <WorkspaceProblem compact error={create.error} />}
      {url && (
        <>
          <label className="field">
            Liên kết nhận gia phả
            <input className="input" readOnly value={url} onFocus={(e) => e.target.select()} />
          </label>
          <button
            type="button"
            className="button button-secondary"
            onClick={() =>
              void navigator.clipboard
                .writeText(url)
                .then(() => setCopied(true))
                .catch(() => setCopied(false))
            }
          >
            Sao chép liên kết
          </button>
          <p role="status">
            {copied
              ? 'Đã sao chép liên kết.'
              : 'Bạn cũng có thể chọn và sao chép liên kết trong ô trên.'}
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
  return (
    <div>
      <label className="field">
        Dán mã hoặc liên kết nhận
        <input
          className="input"
          value={value}
          maxLength={2048}
          disabled={resolve.isPending}
          onChange={(e) => {
            setValue(e.target.value);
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
          resolve.mutate();
        }}
      >
        {resolve.isPending ? 'Đang kiểm tra…' : 'Kiểm tra dòng họ nhận'}
      </button>
      {resolve.isError && (
        <WorkspaceProblem
          compact
          error={resolve.error}
          description="Không xác nhận được liên kết. Liên kết có thể đã hết hạn hoặc chủ dòng họ đã thay đổi. Hãy nhờ chủ họ nhận gửi liên kết mới."
        />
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
