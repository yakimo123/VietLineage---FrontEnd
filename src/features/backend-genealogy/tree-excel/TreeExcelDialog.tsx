import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { excelRepository as repository, type ExcelPreview } from './excel-repository';
import './tree-excel.css';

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
  const [file, setFile] = useState<File | null>(null);
  const [prepared, setPrepared] = useState<{
    file: File;
    preview: ExcelPreview;
    key: string;
  } | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [message, setMessage] = useState('');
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
      setMessage('Đã chuẩn bị tệp ' + filename);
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
      setMessage(
        'Đã nhập ' + result.members + ' thành viên và ' + result.relationships + ' quan hệ.',
      );
      setPrepared(null);
      setAccepted(false);
      setFile(null);
      onImported();
    },
  });
  const busy = download.isPending || preview.isPending || confirm.isPending;
  return (
    <PanelDialog title="Nhập / xuất Excel" subtitle={treeName} wide busy={busy} onClose={onClose}>
      <div className="tree-excel-panel">
        <section>
          <h3>Xuất dữ liệu hoặc tải mẫu</h3>
          <p>
            Xuất hồ sơ đang hoạt động và quan hệ nội bộ của cây, kể cả khi sơ đồ đang lọc. Không kèm
            tài khoản, tệp đính kèm, ảnh hoặc quan hệ liên cây.
          </p>
          <div className="inline-actions">
            <button
              type="button"
              className="button button-primary"
              disabled={busy}
              onClick={() => download.mutate('export')}
            >
              Xuất Excel
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => download.mutate('template')}
            >
              Tải file mẫu
            </button>
          </div>
          {download.isError && (
            <WorkspaceProblem error={download.error} scope="tải Excel" compact />
          )}
        </section>
        <section>
          <h3>Nhập thêm thành viên và quan hệ</h3>
          <p className="notice">
            Chỉ thêm mới, không ghi đè hồ sơ hiện có. Giữ nguyên tên sheet và tiêu đề cột của mẫu.
            Tối đa 500 thành viên, 2.000 quan hệ, 2 MiB.
          </p>
          <label>
            Chọn file Excel (.xlsx)
            <input
              className="input"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={busy}
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setPrepared(null);
                setAccepted(false);
                preview.reset();
                confirm.reset();
              }}
            />
          </label>
          <button
            type="button"
            className="button button-secondary"
            disabled={busy || !file}
            onClick={() => {
              if (file) {
                setPrepared(null);
                setAccepted(false);
                preview.mutate(file);
              }
            }}
          >
            Kiểm tra và xem trước
          </button>
          {preview.isError && (
            <WorkspaceProblem error={preview.error} scope="kiểm tra Excel" compact />
          )}
          {prepared && prepared.file === file && (
            <div className="notice">
              <h3>Kết quả kiểm tra</h3>
              <p>
                {prepared.preview.members} thành viên mới · {prepared.preview.relationships} quan hệ
                mới.
              </p>
              <p>
                Không ghi đè dữ liệu. Hãy kiểm tra tên, ngày tháng và quan hệ trong file trước khi
                xác nhận.
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={accepted}
                  disabled={busy}
                  onChange={(event) => setAccepted(event.target.checked)}
                />{' '}
                Tôi xác nhận thêm mới toàn bộ dữ liệu hợp lệ.
              </label>
              <button
                type="button"
                className="button button-primary"
                disabled={busy || !accepted}
                onClick={() => confirm.mutate()}
              >
                Xác nhận nhập Excel
              </button>
            </div>
          )}
          {confirm.isError && (
            <>
              <WorkspaceProblem error={confirm.error} scope="nhập Excel" compact />
              <p>
                Nếu phản hồi bị gián đoạn, gửi lại xác nhận trên cùng file và bản xem trước. Nếu cây
                đã đổi, hãy xem trước lại.
              </p>
            </>
          )}
        </section>
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
      </div>
    </PanelDialog>
  );
}
