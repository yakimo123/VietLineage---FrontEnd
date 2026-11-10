import { useState } from 'react';
import { Link } from 'react-router-dom';
import { GitFork } from 'lucide-react';
import { Badge } from '@/shared/ui';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';

export function AncestorPreviewDialog({
  member,
  onClose,
}: {
  member: { id: number; fullName: string };
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('Cha');
  return (
    <PanelDialog
      title="Thêm tổ tiên"
      subtitle={`Bổ sung cha hoặc mẹ cho ${member.fullName}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button button-secondary" onClick={onClose}>
            Đóng
          </button>
          <Link
            className="button button-primary"
            to={`/members/${member.id}/edit?section=relations&from=tree`}
          >
            Liên kết cha/mẹ đã có
          </Link>
        </>
      }
    >
      <div className="api-ancestor-preview">
        <Badge tone="gold">Đang hoàn thiện</Badge>
        <p className="muted">
          Thử cách một hồ sơ tổ tiên mới sẽ hiện trên cây. Phần tạo và lưu hồ sơ tổ tiên đang chờ
          tích hợp. Bạn có thể liên kết với cha hoặc mẹ đã có hồ sơ.
        </p>
        <div className="api-ancestor-fields">
          <label className="field">
            Họ và tên tổ tiên
            <input
              className="input"
              maxLength={255}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="field">
            Quan hệ với người đang chọn
            <select
              className="select"
              value={role}
              onChange={(event) => setRole(event.target.value)}
            >
              <option>Cha</option>
              <option>Mẹ</option>
            </select>
          </label>
        </div>
        <div className="api-ancestor-example" aria-label="Xem trước quan hệ">
          <strong>{name.trim() || 'Hồ sơ tổ tiên mới'}</strong>
          <span>
            <GitFork size={16} aria-hidden="true" /> {role} của
          </span>
          <strong>{member.fullName}</strong>
        </div>
      </div>
    </PanelDialog>
  );
}
