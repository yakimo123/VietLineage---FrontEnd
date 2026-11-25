import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { proofViewProblem } from './finance-text';
import { eventFinanceRepository as repository } from './repository';

export const sizeLabel = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('vi-VN')} KB`
    : `${(bytes / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`;

type Shown = { id: number; index: number; url: string; kind: 'image' | 'pdf' | 'file' };
const previewable = ['image/jpeg', 'image/png', 'image/webp'];
const extension: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

/**
 * Ready evidence of one receipt or expense, opened on demand; the file lives only as a
 * page-local link, and the server's short-lived download link never leaves the repository.
 */
export function ProofFiles({
  clanId,
  eventId,
  proofIds,
  subject,
  fileStem,
  headingId,
  empty,
}: {
  clanId: number;
  eventId: number;
  proofIds: number[];
  /** Whose files these are, in the image description: “phiếu PT-…”, “khoản chi …”. */
  subject: string;
  /** The start of a downloaded file's name. */
  fileStem: string;
  headingId: string;
  empty: string;
}) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [type, setType] = useState('');
  const view = useMutation({
    mutationFn: async ({ id }: { id: number; index: number }) => {
      const epoch = tokenSessionEpoch();
      const blob = await repository.proofFile(clanId, eventId, id);
      if (tokenSessionEpoch() !== epoch)
        throw new ApiError('Phiên tài khoản đã thay đổi nên tệp không được mở.', 401);
      return blob;
    },
    onSuccess: (blob, { id, index }) => {
      const kind = blob.type.split(';')[0]!.trim().toLowerCase();
      // Only images and PDF open in the page; anything else is offered as a plain download.
      const safe = previewable.includes(kind)
        ? 'image'
        : kind === 'application/pdf'
          ? 'pdf'
          : 'file';
      const file = new Blob([blob], { type: safe === 'file' ? 'application/octet-stream' : kind });
      setType(kind);
      setShown({ id, index, url: URL.createObjectURL(file), kind: safe });
    },
  });
  useEffect(() => {
    if (!shown) return;
    return () => URL.revokeObjectURL(shown.url);
  }, [shown]);
  const problem = view.isError ? proofViewProblem(view.error) : null;
  return (
    <section className="finance-cash-proofs" aria-labelledby={headingId}>
      <h4 id={headingId}>
        <FileText size={17} aria-hidden="true" />
        Minh chứng
      </h4>
      {proofIds.length ? (
        <ul>
          {proofIds.map((id, index) => (
            <li key={id}>
              <button
                type="button"
                className="button button-secondary"
                disabled={view.isPending}
                aria-pressed={shown?.id === id}
                onClick={() => view.mutate({ id, index })}
              >
                {view.isPending && view.variables?.id === id
                  ? 'Đang mở…'
                  : `Xem minh chứng ${index + 1}`}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="finance-plan-note">{empty}</p>
      )}
      {problem ? (
        <WorkspaceProblem
          error={problem}
          scope="tệp minh chứng"
          compact
          title="Chưa mở được minh chứng"
          description={problem instanceof Error ? problem.message : undefined}
          retry={view.variables ? () => view.mutate(view.variables!) : undefined}
        />
      ) : null}
      {shown && (
        <figure className="finance-cash-proof">
          {shown.kind === 'image' ? (
            <img src={shown.url} alt={`Minh chứng ${shown.index + 1} của ${subject}`} />
          ) : (
            <p>
              {shown.kind === 'pdf'
                ? `Minh chứng ${shown.index + 1} là tệp PDF.`
                : `Minh chứng ${shown.index + 1} không xem trực tiếp được; hãy tải về để mở.`}
            </p>
          )}
          <figcaption className="inline-actions">
            {shown.kind === 'pdf' && (
              <a className="text-link" href={shown.url} target="_blank" rel="noopener noreferrer">
                Mở tệp PDF
              </a>
            )}
            <a
              className="text-link"
              href={shown.url}
              download={`minh-chung-${fileStem}-${shown.index + 1}.${extension[type] ?? 'bin'}`}
            >
              Tải về
            </a>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setShown(null)}
            >
              Đóng
            </button>
          </figcaption>
        </figure>
      )}
    </section>
  );
}
