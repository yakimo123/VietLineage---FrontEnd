import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  BookOpenCheck,
  GitBranch,
  History,
  Link2,
  ListChecks,
  Settings2,
  ShieldCheck,
  UsersRound,
} from 'lucide-react';
import { useConfirmNavigation } from '@/shared/lib/use-unsaved-changes';
import {
  MembersPanel,
  RelationshipsPanel,
  ProposalsPanel,
  HistoryPanel,
  scopeKey,
} from './RecordsPanels';
import type { GenealogyScope } from './RecordsPanels';
import {
  AccountLinksPanel,
  PrivacyPanel,
  SettingsPanel,
  SiblingOrdersPanel,
} from './AdvancedPanels';
import { EvidencePanel } from './EvidencePanel';
import { DuplicatesPanel } from './DuplicatesPanel';
import './genealogy.css';
const sections = [
  { id: 'members', label: 'Hồ sơ', icon: UsersRound },
  { id: 'relationships', label: 'Quan hệ', icon: GitBranch },
  { id: 'proposals', label: 'Đề xuất & duyệt', icon: ListChecks },
  { id: 'history', label: 'Lịch sử', icon: History },
  { id: 'evidence', label: 'Nguồn tư liệu', icon: BookOpenCheck },
  { id: 'links', label: 'Liên kết tài khoản', icon: Link2 },
  { id: 'privacy', label: 'Riêng tư', icon: ShieldCheck },
  { id: 'duplicates', label: 'Rà soát trùng', icon: UsersRound },
  { id: 'siblings', label: 'Thứ bậc', icon: GitBranch },
  { id: 'settings', label: 'Quy tắc cây', icon: Settings2 },
] as const;
type Section = (typeof sections)[number]['id'];
export type BackendGenealogyPanelProps = GenealogyScope;
export function BackendGenealogyPanel(props: BackendGenealogyPanelProps) {
  return <ScopedGenealogy key={`${props.identity}:${props.clanId}:${props.treeId}`} {...props} />;
}
function ScopedGenealogy(props: GenealogyScope) {
  const [section, setSection] = useState<Section>('members');
  const cache = useQueryClient();
  const confirm = useConfirmNavigation();
  const scope: GenealogyScope = {
    ...props,
    onChanged: () => {
      void cache.invalidateQueries({ queryKey: scopeKey(props) });
      props.onChanged?.();
    },
  };
  return (
    <section className="backend-genealogy" aria-label="Quản lý gia phả kết nối máy chủ">
      <div className="bg-heading">
        <span className="bg-heading-icon" aria-hidden="true">
          <GitBranch size={26} />
        </span>
        <div>
          <p className="bg-eyebrow">GIA PHẢ · DỮ LIỆU MÁY CHỦ</p>
          <h2>Gìn giữ từng mối liên hệ</h2>
          <p>Hồ sơ, nhiều hôn phối, nguồn tư liệu và quy trình xét duyệt trong cùng một cây.</p>
        </div>
      </div>
      <div className="bg-tabs" aria-label="Các phần gia phả">
        {sections.map(({ id, label, icon: Icon }) => (
          <button
            type="button"
            key={id}
            className={section === id ? 'is-active' : ''}
            aria-pressed={section === id}
            onClick={() => {
              if (id !== section) confirm(() => setSection(id));
            }}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <div className="bg-content" key={section}>
        {section === 'members' && <MembersPanel {...scope} />}
        {section === 'relationships' && <RelationshipsPanel {...scope} />}
        {section === 'proposals' && <ProposalsPanel {...scope} />}
        {section === 'history' && <HistoryPanel {...scope} />}
        {section === 'evidence' && <EvidencePanel {...scope} />}
        {section === 'links' && <AccountLinksPanel {...scope} />}
        {section === 'privacy' && <PrivacyPanel {...scope} />}
        {section === 'duplicates' && <DuplicatesPanel {...scope} />}
        {section === 'siblings' && <SiblingOrdersPanel {...scope} />}
        {section === 'settings' && <SettingsPanel {...scope} />}
      </div>
      <p className="bg-footer">
        Quyền đọc/ghi do BE kiểm tra cho mỗi yêu cầu. Vai trò trên giao diện không thay thế quyền
        chủ dòng họ; không có dữ liệu mẫu thay thế khi máy chủ từ chối.
      </p>
    </section>
  );
}
