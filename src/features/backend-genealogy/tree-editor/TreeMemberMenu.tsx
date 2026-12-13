import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  Archive,
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpen,
  GitBranch,
  GitFork,
  Heart,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import {
  treeMemberActions,
  treeMenuPosition,
  type QuickAdd,
  type TreeMemberAction,
  type TreeMemberMenuPerson,
} from './tree-member-actions';
import './tree-member-menu.css';

const WRITE_GROUPS = new Set<TreeMemberAction['group']>(['Bổ sung gia đình', 'Quản lý']);

const icons = {
  profile: UserRound,
  story: BookOpen,
  family: Users,
  ancestors: ArrowUpFromLine,
  descendants: ArrowDownToLine,
  relationship: GitFork,
  child: Plus,
  spouse: Heart,
  parents: Users,
  branch: GitBranch,
  edit: Pencil,
  archive: Archive,
};

export type TreeMemberMenuProps = {
  anchor: HTMLElement;
  member: TreeMemberMenuPerson;
  treeId: number;
  owner: boolean;
  canManageMemberProfiles?: boolean;
  branchEditable?: boolean;
  onBranchEdit?: (mode: 'rename' | 'adoptive-child') => void;
  /** Partners recorded with this person on the tree; undefined while the whole tree is not read. */
  partners?: number;
  /** True only after a current, permitted profile has been read and its ID/tree checked. */
  ready: boolean;
  loading?: boolean;
  problem?: string | null;
  onRetry?: () => void;
  onScope: (direction: 'ANCESTORS' | 'DESCENDANTS') => void;
  /** Adding a child or spouse opens a box over the tree instead of the full form. */
  onQuickAdd?: (quick: QuickAdd) => void;
  /** Creating a family branch anchored at this person (`owner` only). */
  onCreateBranch?: (memberId: number) => void;
  onClose: () => void;
};

/** A menu opened from a tree card, never a second place that mutates genealogy data. */
export function TreeMemberMenu({
  anchor,
  member,
  treeId,
  owner,
  canManageMemberProfiles,
  branchEditable,
  onBranchEdit,
  partners,
  ready,
  loading = false,
  problem,
  onRetry,
  onScope,
  onQuickAdd,
  onCreateBranch,
  onClose,
}: TreeMemberMenuProps) {
  const labelId = useId();
  const menu = useRef<HTMLDivElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: -1000, top: -1000 });
  const callbacks = useRef({ onClose, onScope, onRetry, onQuickAdd, onCreateBranch });
  callbacks.current = { onClose, onScope, onRetry, onQuickAdd, onCreateBranch };
  // Viewing and exploring need nothing beyond the card already on screen, so they show at once;
  // adding and editing wait for the fresh profile read. A failed read hides every action.
  const actions = problem
    ? []
    : treeMemberActions({ member, treeId, owner, partners, canManageMemberProfiles }).filter(
        (action) =>
          (!branchEditable || action.id !== 'edit') && (ready || !WRITE_GROUPS.has(action.group)),
      );
  const checking = !ready && !problem;
  const signature = actions.map((item) => item.id).join(':');
  const close = (restoreFocus: boolean) => {
    if (restoreFocus && anchor.isConnected) anchor.focus({ preventScroll: true });
    callbacks.current.onClose();
  };

  useLayoutEffect(() => {
    const root = shell.current;
    if (!root) return;
    const place = () => {
      if (!anchor.isConnected) {
        callbacks.current.onClose();
        return;
      }
      const rect = root.getBoundingClientRect();
      const panel = document.querySelector<HTMLElement>('.genealogy-member-panel');
      const panelRect = panel?.getBoundingClientRect();
      const safeWidth =
        panelRect && panelRect.width > 0 && panelRect.left > 480
          ? Math.min(window.innerWidth, panelRect.left - 8)
          : window.innerWidth;
      setPosition(
        treeMenuPosition(anchor.getBoundingClientRect(), rect, {
          width: safeWidth,
          height: window.innerHeight,
        }),
      );
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    const observe = new ResizeObserver(place);
    observe.observe(root);
    return () => {
      observe.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor, signature, loading, problem]);

  useLayoutEffect(() => {
    const root = menu.current;
    if (!root) return;
    // Focus the first action on opening; when edit actions arrive later, keep the user's place.
    const frame = requestAnimationFrame(() => {
      if (root.contains(document.activeElement)) return;
      root.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [signature, loading, problem]);

  useLayoutEffect(() => {
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !shell.current?.contains(event.target) &&
        !anchor.contains(event.target)
      )
        callbacks.current.onClose();
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [anchor]);

  const keyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    const root = menu.current;
    if (!root) return;
    const items = [...root.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const index = items.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (event.key === 'ArrowDown') next = (index + 1) % items.length;
    if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = items.length - 1;
    if (next !== null && items[next]) {
      event.preventDefault();
      items[next].focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Tab') {
      // Restore the invoking card before normal Tab order advances out of the menu.
      close(true);
    } else if (event.key === ' ' && event.target instanceof HTMLAnchorElement) {
      event.preventDefault();
      event.target.click();
    }
  };

  const activated = (action: TreeMemberAction) => {
    if (problem || (!ready && WRITE_GROUPS.has(action.group))) return;
    if (action.scope) {
      close(true);
      callbacks.current.onScope(action.scope);
    } else if (action.quick && callbacks.current.onQuickAdd) {
      const quick = action.quick;
      close(false);
      callbacks.current.onQuickAdd(quick);
    } else if (action.createBranchFor && callbacks.current.onCreateBranch) {
      const targetId = action.createBranchFor;
      close(false);
      callbacks.current.onCreateBranch(targetId);
    } else close(false);
  };

  return createPortal(
    <div ref={shell} className="tree-member-menu" style={position}>
      <div className="tree-member-menu-heading">
        <div>
          <span>Thao tác thành viên</span>
          <strong id={labelId}>{member.fullName}</strong>
        </div>
        <button
          type="button"
          className="icon-button tree-member-menu-close"
          aria-label="Đóng thao tác thành viên"
          onClick={() => close(true)}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div
        ref={menu}
        role="menu"
        aria-labelledby={labelId}
        aria-busy={loading}
        onKeyDown={keyboard}
        className="tree-member-menu-items"
      >
        {problem && (
          <p className="tree-member-menu-feedback" role="alert">
            {problem}
          </p>
        )}
        {problem && onRetry && (
          <button
            role="menuitem"
            tabIndex={-1}
            type="button"
            onClick={() => callbacks.current.onRetry?.()}
          >
            <RefreshCw size={16} />
            Thử lại
          </button>
        )}
        {actions.map((action, index) => {
          const Icon = icons[action.icon];
          const textId = `${labelId}-${action.id}`;
          const named = action.hint
            ? { 'aria-labelledby': textId, 'aria-describedby': `${textId}-hint` }
            : {};
          const text = action.hint ? (
            <span className="tree-member-menu-text">
              <span id={textId}>{action.label}</span>
              <small id={`${textId}-hint`}>{action.hint}</small>
            </span>
          ) : (
            <span>{action.label}</span>
          );
          return (
            <div key={action.id} role="none">
              {actions[index - 1]?.group !== action.group && (
                <div className="tree-member-menu-group" role="presentation">
                  {action.group}
                </div>
              )}
              {action.href && !(action.quick && onQuickAdd) ? (
                <Link
                  role="menuitem"
                  tabIndex={-1}
                  to={action.href}
                  {...named}
                  onClick={() => activated(action)}
                >
                  <Icon size={16} />
                  {text}
                </Link>
              ) : (
                <button
                  role="menuitem"
                  tabIndex={-1}
                  type="button"
                  {...named}
                  onClick={() => activated(action)}
                >
                  <Icon size={16} />
                  {text}
                </button>
              )}
            </div>
          );
        })}
        {branchEditable && ready && !problem && (
          <>
            <button
              role="menuitem"
              type="button"
              tabIndex={-1}
              onClick={() => {
                close(false);
                onBranchEdit?.('adoptive-child');
              }}
            >
              <Plus size={16} />
              Thêm con
            </button>
            <button
              role="menuitem"
              type="button"
              tabIndex={-1}
              onClick={() => {
                close(false);
                onBranchEdit?.('rename');
              }}
            >
              <Pencil size={16} />
              Sửa hồ sơ trong chi
            </button>
          </>
        )}
        {checking && (
          <p className="tree-member-menu-feedback" role="status">
            <LoaderCircle size={16} className="spin" />
            Đang kiểm tra quyền thêm, sửa…
          </p>
        )}
        <div role="separator" className="tree-member-menu-separator" />
        <button role="menuitem" tabIndex={-1} type="button" onClick={() => close(true)}>
          <X size={16} />
          Đóng menu
        </button>
      </div>
    </div>,
    document.body,
  );
}
