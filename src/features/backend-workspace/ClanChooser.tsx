import { useEffect, useRef } from 'react';
import { givenName } from './names';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronsUpDown,
  KeyRound,
  PlusCircle,
  RefreshCw,
  Trees,
  X,
} from 'lucide-react';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { isDialogBackdropClick } from '@/shared/lib/dialog-backdrop';
import { useConfirmNavigation } from '@/shared/lib/use-unsaved-changes';
import { WorkspaceProblem } from './WorkspaceStates';
import { useApiClan, useClanDirectory } from './clan-context';
import type { BackendClan } from './model';
import './api-shell.css';

/** “Dòng họ Lê Đình — Tiên Điền” → “L”: the first meaningful word of the clan name. */
export function clanInitial(name: string) {
  const words = name
    .replace(/[—–-]/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !/^(dòng|họ|gia|tộc|chi)$/i.test(word));
  return (words[0] ?? name).trim().slice(0, 1).toUpperCase() || 'V';
}
/**
 * Strips a leading “Dòng họ” or “Họ” so the clan can be named inside a sentence
 * (“Dòng họ Trần”, never “Dòng họ Họ Trần”).
 */
export function clanShortName(name: string) {
  return (
    name
      .replace(/^(dòng\s+)?họ\s+/i, '')
      .split(/\s+[—–]\s+/)[0]!
      .trim() || name
  );
}

export function ClanSwitcher({ onOpen }: { onOpen?: () => void }) {
  const { clan, clanId, state, openChooser, chooserOpen } = useApiClan();
  const label =
    clan?.name ?? (clanId !== null && state === 'loading' ? 'Đang mở dòng họ…' : 'Chọn dòng họ');
  return (
    <button
      type="button"
      className={`clan-switcher${clan ? '' : ' is-empty'}`}
      aria-haspopup="dialog"
      aria-expanded={chooserOpen}
      onClick={() => {
        onOpen?.();
        openChooser();
      }}
    >
      <span className="clan-switcher-mark" aria-hidden="true">
        {clan ? clanInitial(clan.name) : <Trees size={18} />}
      </span>
      <span className="clan-switcher-copy">
        <small>{clan ? 'Dòng họ đang xem' : 'Chưa chọn dòng họ'}</small>
        <strong title={clan?.name}>{label}</strong>
      </span>
      <ChevronsUpDown size={17} aria-hidden="true" />
    </button>
  );
}

function ClanCard({
  clan,
  selected,
  onChoose,
  index,
}: {
  clan: BackendClan;
  selected: boolean;
  onChoose: () => void;
  index: number;
}) {
  return (
    <li style={{ ['--stagger' as string]: index }}>
      <button
        type="button"
        className={`clan-card${selected ? ' is-selected' : ''}`}
        aria-pressed={selected}
        onClick={onChoose}
      >
        <span className="clan-card-mark" aria-hidden="true">
          {clanInitial(clan.name)}
        </span>
        <span className="clan-card-copy">
          <strong>{clan.name}</strong>
          {clan.description ? <em>{clan.description}</em> : <small>Chưa có lời giới thiệu</small>}
        </span>
        {selected ? (
          <Check size={18} aria-hidden="true" />
        ) : (
          <ArrowRight size={18} aria-hidden="true" />
        )}
      </button>
    </li>
  );
}

function DirectoryList({ variant }: { variant: 'dialog' | 'page' }) {
  const { clanId, choose } = useApiClan();
  const confirm = useConfirmNavigation();
  const directory = useClanDirectory(true);
  if (directory.pending)
    return (
      <div className="clan-directory-skeleton" role="status" aria-label="Đang tải dòng họ…">
        {[0, 1, 2].map((index) => (
          <span key={index} />
        ))}
      </div>
    );
  if (directory.error)
    return (
      <WorkspaceProblem
        error={directory.error}
        scope="danh sách dòng họ"
        retry={directory.refetch}
        compact
      />
    );
  return (
    <div className={`clan-directory clan-directory--${variant}`}>
      {directory.mine.length > 0 ? (
        <ul className="clan-card-list" aria-label="Dòng họ của bạn">
          {directory.mine.map((clan, index) => (
            <ClanCard
              key={clan.id}
              clan={clan}
              index={index}
              selected={clan.id === clanId}
              onChoose={() => confirm(() => choose(clan.id))}
            />
          ))}
        </ul>
      ) : (
        <ClanOnboarding compact={variant === 'dialog'} />
      )}
      {directory.others.length > 0 && (
        <details className="clan-directory-others">
          <summary>
            Dòng họ khác trên VietLineage <span>{directory.others.length}</span>
          </summary>
          <p>
            Bạn chưa là thành viên của các dòng họ này. Hãy nhờ quản trị viên gửi mã mời tới email
            của bạn.
          </p>
          <ul>
            {directory.others.map((clan) => (
              <li key={clan.id}>
                <span className="clan-card-mark is-muted" aria-hidden="true">
                  {clanInitial(clan.name)}
                </span>
                <span>{clan.name}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function ClanOnboarding({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`clan-onboarding${compact ? ' is-compact' : ''}`}>
      <Link className="clan-onboarding-card" to="/join">
        <span className="clan-onboarding-icon" aria-hidden="true">
          <KeyRound size={22} />
        </span>
        <strong>Nhập mã lời mời</strong>
        <small>Quản trị viên dòng họ gửi mã mời tới email của bạn.</small>
      </Link>
      <Link className="clan-onboarding-card" to="/join?tab=create">
        <span className="clan-onboarding-icon" aria-hidden="true">
          <PlusCircle size={22} />
        </span>
        <strong>Tạo dòng họ mới</strong>
        <small>Bạn sẽ là quản trị viên đầu tiên của không gian dòng họ.</small>
      </Link>
    </div>
  );
}

export function ClanChooserDialog() {
  const { chooserOpen, closeChooser } = useApiClan();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (chooserOpen && !dialog?.open) dialog?.showModal();
    if (!chooserOpen && dialog?.open) dialog.close();
  }, [chooserOpen]);
  return (
    <dialog
      ref={ref}
      className="info-dialog clan-chooser-dialog"
      aria-labelledby="clan-chooser-title"
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        closeChooser();
      }}
      onClose={closeChooser}
      onClick={(event) => {
        if (isDialogBackdropClick(event)) closeChooser();
      }}
    >
      <div className="card-header">
        <div>
          <p className="eyebrow">KHÔNG GIAN DÒNG HỌ</p>
          <h2 id="clan-chooser-title">Chọn dòng họ</h2>
        </div>
        <button className="icon-button" type="button" aria-label="Đóng" onClick={closeChooser}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {chooserOpen && <DirectoryList variant="dialog" />}
      <div className="clan-chooser-actions">
        <Link className="button button-secondary" to="/join" onClick={closeChooser}>
          <KeyRound size={16} aria-hidden="true" />
          Nhập mã lời mời
        </Link>
        <Link className="button button-secondary" to="/join?tab=create" onClick={closeChooser}>
          <PlusCircle size={16} aria-hidden="true" />
          Tạo dòng họ mới
        </Link>
      </div>
    </dialog>
  );
}

/** Main-area state while no clan is open: choose one, or join/create the first. */
export function ClanScopeGate({ name }: { name: string }) {
  const { state, error, forget, refresh, clan } = useApiClan();
  const given = givenName(name);
  if (state === 'denied' || state === 'missing' || state === 'error')
    return (
      <div className="clan-scope">
        <WorkspaceProblem
          error={error}
          title={
            state === 'denied'
              ? `Bạn chưa là thành viên của ${clan?.name ?? 'dòng họ này'}`
              : state === 'missing'
                ? 'Dòng họ không còn tồn tại'
                : undefined
          }
          description={
            state === 'denied'
              ? 'Tài khoản có thể đã rời dòng họ hoặc chưa được thêm vào. Hãy chọn dòng họ khác hoặc nhờ quản trị viên gửi lời mời.'
              : undefined
          }
          scope="dòng họ này"
          retry={state === 'error' ? refresh : undefined}
        />
        <button type="button" className="button button-primary" onClick={forget}>
          <RefreshCw size={16} aria-hidden="true" />
          Chọn dòng họ khác
        </button>
      </div>
    );
  return (
    <div className="clan-scope">
      <header className="page-heading">
        <div>
          <p className="eyebrow">CHÀO {given.toUpperCase()}</p>
          <h1>Chọn dòng họ của bạn</h1>
          <p className="muted">
            Mỗi dòng họ là một không gian riêng gồm cây gia phả, sự kiện, website và quỹ đóng góp.
          </p>
        </div>
      </header>
      <DirectoryList variant="page" />
    </div>
  );
}
