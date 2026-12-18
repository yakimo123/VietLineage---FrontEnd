import { useEffect, useId, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CircleCheck, Download, FileSpreadsheet, FileUp } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { excelRepository as repository, type ExcelPreview } from './excel-repository';
import './tree-excel.css';

/** The server's three fixed preview notes (sent in English), told in plain Vietnamese. */
const noteText: Record<string, string> = {
  'Append only: every row creates a new member or relationship.':
    'Chỉ thêm mới: mỗi dòng trong tệp tạo một thành viên hoặc một quan hệ mới.',
  'Only relationships between workbook members are accepted.':
    'Chỉ nhận quan hệ giữa những người có trong tệp.',
  'Review the file locally; account links, branches, media and evidence attachments are not imported.':
    'Không nhập liên kết tài khoản, chi, ảnh và tư liệu đính kèm.',
};
const otherNote = 'Có lưu ý khác từ hệ thống, hãy kiểm tra lại tệp.';
function notesOf(warnings: string[]) {
  const notes = new Set(
    warnings.map((warning) =>
      warning.startsWith('HISTORICAL_PARTNERSHIP_ATTESTATION_REQUIRED:')
        ? `Cần xác nhận hôn phối lịch sử giữa các mã trong tệp: ${warning.slice('HISTORICAL_PARTNERSHIP_ATTESTATION_REQUIRED:'.length).replaceAll(':', ' – ')}.`
        : (noteText[warning] ?? otherNote),
    ),
  );
  return [...notes];
}

const maxBytes = 2 * 1024 * 1024;
const count = new Intl.NumberFormat('vi-VN');
const sizeOf = (file: File) => count.format(Math.max(1, Math.ceil(file.size / 1024))) + ' KB';

/**
 * Only the status and code of a refusal reach the app (the server's English text is dropped),
 * so the Excel box explains by those. Refusals at check and at import come from the same rules.
 */
function excelProblem(error: unknown, step: 'check' | 'import') {
  if (error instanceof ApiError && error.errorCode?.startsWith('CONSANGUINITY_'))
    return { title: 'Cần kiểm tra quan hệ trong tệp', description: error.message };
  if (error instanceof ApiError && error.status === 409)
    return {
      title: 'Chưa nhập được tệp này',
      description:
        'Có thể tệp đã được nhập trước đó, có người trùng tên và năm sinh với người đã có trong dòng họ, cây vừa thay đổi, hoặc vượt giới hạn gói. Hãy bấm “Kiểm tra lại”; nếu vẫn báo lỗi, hãy xem lại nội dung tệp.',
    };
  if (error instanceof ApiError && error.status === 400)
    return {
      title: 'Tệp chưa hợp lệ',
      description:
        'Tệp chưa đúng mẫu hoặc có dòng chưa hợp lệ. Hãy tải file mẫu, đối chiếu rồi thử lại.',
    };
  // Network, permission and outage keep the shared wording; a check refused here gets a title.
  return error instanceof ApiError
    ? {}
    : { title: step === 'check' ? 'Chưa kiểm tra được tệp' : 'Chưa nhập được tệp này' };
}

export function TreeExcelDialog({
  treeId,
  treeName,
  onClose,
  onImported,
}: {
  treeId: number;
  treeName: string;
  onClose: () => void;
  onImported: () => void;
}) {
  const ids = useId();
  const resultRef = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileProblem, setFileProblem] = useState('');
  const [prepared, setPrepared] = useState<{
    file: File;
    preview: ExcelPreview;
    key: string;
  } | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [downloaded, setDownloaded] = useState('');
  const [imported, setImported] = useState<{ members: number; relationships: number } | null>(null);
  const download = useMutation({
    mutationFn: (kind: 'export' | 'template') => repository.download(treeId, kind),
    onSuccess: ({ filename, blob }) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.append(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDownloaded('Đã chuẩn bị tệp ' + filename + '.');
    },
  });
  const preview = useMutation({
    mutationFn: (input: File) => repository.preview(treeId, input),
    onSuccess: (result, input) => {
      setPrepared({ file: input, preview: result, key: crypto.randomUUID() });
      setAccepted(false);
    },
  });
  const confirm = useMutation({
    mutationFn: () => {
      if (!prepared || prepared.file !== file || !accepted)
        throw new Error('Cần xem trước đúng tệp và xác nhận.');
      return repository.confirm(treeId, prepared.file, prepared.preview, prepared.key);
    },
    onSuccess: (result) => {
      setImported({ members: result.members, relationships: result.relationships });
      setPrepared(null);
      setAccepted(false);
      setFile(null);
      onImported();
    },
  });
  const busy = download.isPending || preview.isPending || confirm.isPending;
  const checked = prepared && prepared.file === file ? prepared.preview : null;
  // 1 choose, 2 check, 3 confirm; a refused file stays on step 1.
  const step = !file || fileProblem ? 1 : checked ? 3 : 2;
  const steps = ['Chọn tệp', 'Kiểm tra', 'Xác nhận nhập'];

  // Bring the result and its “Nhập vào cây” button into view on a short window.
  useEffect(() => {
    if (checked) resultRef.current?.scrollIntoView({ block: 'nearest' });
  }, [checked]);

  function choose(next: File | null) {
    setFile(next);
    setFileProblem(
      next && (!next.name.toLowerCase().endsWith('.xlsx') || next.size < 1 || next.size > maxBytes)
        ? 'Hãy chọn tệp Excel .xlsx không quá 2 MB.'
        : '',
    );
    setPrepared(null);
    setAccepted(false);
    setImported(null);
    preview.reset();
    confirm.reset();
  }

  return (
    <PanelDialog title="Nhập / xuất Excel" subtitle={treeName} wide busy={busy} onClose={onClose}>
      <div className="tree-excel-panel">
        <section className="tree-excel-export" aria-labelledby={ids + '-export'}>
          <h3 id={ids + '-export'}>Xuất ra Excel</h3>
          <p>Tệp gồm 3 trang: Hướng dẫn, Thành viên, Quan hệ.</p>
          <p className="tree-excel-muted">
            “Tải cả cây” lấy mọi hồ sơ và quan hệ trong cây này, kể cả khi sơ đồ đang lọc. Không kèm
            tài khoản, ảnh, tư liệu hay quan hệ với cây khác.
          </p>
          <div className="inline-actions">
            <button
              type="button"
              className="button button-primary"
              disabled={busy}
              onClick={() => download.mutate('export')}
            >
              <Download size={16} aria-hidden="true" />
              Tải cả cây
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => download.mutate('template')}
            >
              <FileSpreadsheet size={16} aria-hidden="true" />
              Tải file mẫu
            </button>
          </div>
          {download.isError && (
            <WorkspaceProblem error={download.error} scope="tệp Excel" compact />
          )}
          {downloaded && !download.isError && (
            <p className="tree-excel-muted" role="status">
              {downloaded}
            </p>
          )}
        </section>

        <section className="tree-excel-import" aria-labelledby={ids + '-import'}>
          <h3 id={ids + '-import'}>Nhập từ Excel</h3>
          <p className="muted">Lưu thẳng vào cây (chỉ chủ dòng họ).</p>
          {imported && (
            <div className="notice tree-excel-done" role="status">
              <CircleCheck size={18} aria-hidden="true" />
              <p>
                Đã thêm {count.format(imported.members)} thành viên và{' '}
                {count.format(imported.relationships)} quan hệ vào cây {treeName}.
              </p>
              <button type="button" className="button button-secondary" onClick={onClose}>
                Đóng
              </button>
            </div>
          )}
          <ol className="tree-excel-steps" aria-label="Các bước nhập từ Excel">
            {steps.map((label, index) => {
              const number = index + 1;
              const state = number < step ? 'done' : number === step ? 'active' : 'pending';
              return (
                <li
                  key={label}
                  data-state={state}
                  aria-current={state === 'active' ? 'step' : undefined}
                >
                  <span className="tree-excel-step-number" aria-hidden="true">
                    {number}
                  </span>
                  {label}
                </li>
              );
            })}
          </ol>

          <label className="tree-excel-drop" htmlFor={ids + '-file'}>
            <FileUp size={22} aria-hidden="true" />
            <span className="tree-excel-drop-action" id={ids + '-pick'}>
              Chọn tệp .xlsx
            </span>
            {file ? (
              <span className="tree-excel-chosen">
                <strong>{file.name}</strong> · {sizeOf(file)}
              </span>
            ) : (
              <span className="tree-excel-muted">Chưa chọn tệp nào.</span>
            )}
          </label>
          <input
            id={ids + '-file'}
            className="tree-excel-file-input"
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={busy}
            aria-labelledby={ids + '-pick'}
            aria-describedby={ids + '-limits'}
            onChange={(event) => {
              choose(event.currentTarget.files?.[0] ?? null);
              // Choosing the same file again after editing it still counts as a new choice.
              event.currentTarget.value = '';
            }}
          />
          <p className="tree-excel-muted" id={ids + '-limits'}>
            Tệp .xlsx, tối đa 2 MB, 500 người và 2.000 quan hệ. Chỉ thêm người mới, không sửa hay
            xóa người đã có. Giữ nguyên tên trang và tiêu đề cột của file mẫu.
          </p>
          {fileProblem && (
            <p className="field-error" role="alert">
              {fileProblem}
            </p>
          )}

          <div className="inline-actions">
            <button
              type="button"
              className={`button ${step === 2 ? 'button-primary' : 'button-secondary'}`}
              disabled={busy || !file || !!fileProblem}
              onClick={() => {
                if (!file) return;
                setPrepared(null);
                setAccepted(false);
                confirm.reset();
                preview.mutate(file);
              }}
            >
              {preview.isPending
                ? 'Đang kiểm tra…'
                : prepared || preview.isError || confirm.isError
                  ? 'Kiểm tra lại'
                  : 'Kiểm tra tệp'}
            </button>
          </div>
          {preview.isError && (
            <WorkspaceProblem
              error={preview.error}
              scope="tệp Excel"
              compact
              {...excelProblem(preview.error, 'check')}
            />
          )}

          {checked && (
            <div className="tree-excel-result" ref={resultRef}>
              <h4>Kết quả kiểm tra</h4>
              <div className="tree-excel-figures">
                <p className="tree-excel-figure">
                  Sẽ thêm <strong>{count.format(checked.members)}</strong> thành viên
                </p>
                <p className="tree-excel-figure">
                  Sẽ thêm <strong>{count.format(checked.relationships)}</strong> quan hệ
                </p>
              </div>
              {checked.warnings.length > 0 && (
                <div className="tree-excel-notes">
                  <h5>Lưu ý</h5>
                  <ul>
                    {notesOf(checked.warnings).map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="tree-excel-confirm">
                <label>
                  <input
                    type="checkbox"
                    checked={accepted}
                    disabled={busy}
                    onChange={(event) => setAccepted(event.target.checked)}
                  />
                  {checked.warnings.some((warning) =>
                    warning.startsWith('HISTORICAL_PARTNERSHIP_ATTESTATION_REQUIRED:'),
                  )
                    ? 'Đây là dữ liệu cũ, tôi đã kiểm lại các hôn phối nêu trên và đồng ý nhập tệp này.'
                    : 'Tôi đã xem kết quả và muốn thêm những người này vào cây.'}
                </label>
                <button
                  type="button"
                  className="button button-primary"
                  disabled={busy || !accepted}
                  onClick={() => confirm.mutate()}
                >
                  {confirm.isPending ? 'Đang nhập…' : 'Nhập vào cây'}
                </button>
              </div>
            </div>
          )}
          {confirm.isError && (
            <>
              <WorkspaceProblem
                error={confirm.error}
                scope="tệp Excel"
                compact
                {...excelProblem(confirm.error, 'import')}
              />
              {confirm.error instanceof ApiError && ![400, 409].includes(confirm.error.status) && (
                <p className="tree-excel-muted">
                  Khi mạng ổn định, bấm “Nhập vào cây” lần nữa; tệp sẽ không bị nhập hai lần.
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </PanelDialog>
  );
}
