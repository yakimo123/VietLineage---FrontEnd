export type TreeMemberMenuPerson = {
  id: number;
  fullName: string;
  gender?: string | null;
  archived?: boolean;
};

export type TreeMemberAction = {
  id: string;
  label: string;
  group: 'Xem hồ sơ' | 'Khám phá' | 'Bổ sung gia đình' | 'Quản lý';
  icon:
    | 'profile'
    | 'story'
    | 'family'
    | 'ancestors'
    | 'descendants'
    | 'relationship'
    | 'child'
    | 'spouse'
    | 'parents'
    | 'branch'
    | 'edit'
    | 'archive';
  href?: string;
  scope?: 'ANCESTORS' | 'DESCENDANTS';
  /** Opens the quick box over the tree; `href` stays as the full form for other callers. */
  quick?: QuickAdd;
  /** Opens the branch creation form anchored at this member (`owner` only). */
  createBranchFor?: number;
  /** A short note under the label, read as the item's description. */
  hint?: string;
};

/**
 * BE cc80755 saves a biological child with both parents, who must already be partners on the
 * tree (`otherParentId`). Shown beside “Thêm con” while the person has no partner yet.
 */
export const CHILD_NEEDS_PARTNER = 'Con ruột cần cha mẹ là vợ chồng trên cây';

/**
 * A person with no partner on the tree is led to add one first, as a biological child needs it.
 * `partners` is undefined while that is not known (the whole tree is not read): keep the order.
 */
export const spouseFirst = (partners: number | undefined) => partners === 0;

/** Adding a child or a spouse in a box over the tree, without leaving it. */
export type QuickAdd = { kind: 'child'; role: 'FATHER' | 'MOTHER' | null } | { kind: 'spouse' };

const validId = (value: number) => Number.isSafeInteger(value) && value > 0;

/**
 * Only the verified owner gets write shortcuts. A role label never grants these actions. Forms
 * opened from the tree (`from=tree`) bring the person back to the tree after saving.
 */
export function treeMemberActions({
  member,
  treeId,
  owner,
  partners,
  canManageMemberProfiles = false,
}: {
  member: TreeMemberMenuPerson;
  treeId: number;
  owner: boolean;
  canManageMemberProfiles?: boolean;
  /** Partners recorded with this person on the tree; undefined while not known. */
  partners?: number;
}): TreeMemberAction[] {
  if (!validId(member.id) || !validId(treeId)) return [];
  // Redacted archived connector nodes on branch-graph never open profile detail or edit forms for non-owner members.
  if (member.archived && !owner) return [];
  const profile = `/members/${member.id}`;
  const actions: TreeMemberAction[] = [
    { id: 'profile', label: 'Xem hồ sơ', group: 'Xem hồ sơ', icon: 'profile', href: profile },
    {
      id: 'story',
      label: 'Xem tiểu sử',
      group: 'Xem hồ sơ',
      icon: 'story',
      href: `${profile}?tab=story`,
    },
    {
      id: 'family',
      label: 'Xem cha mẹ, vợ/chồng và con',
      group: 'Xem hồ sơ',
      icon: 'family',
      href: `/family-records?member=${member.id}`,
    },
    {
      id: 'descendants',
      label: 'Xem nhánh hậu duệ',
      group: 'Khám phá',
      icon: 'descendants',
      scope: 'DESCENDANTS',
    },
    {
      id: 'ancestors',
      label: 'Xem tổ tiên',
      group: 'Khám phá',
      icon: 'ancestors',
      scope: 'ANCESTORS',
    },
    {
      id: 'relationship',
      label: 'Tìm quan hệ',
      group: 'Khám phá',
      icon: 'relationship',
      href: `/relationships?from=${member.id}`,
    },
  ];
  if (!member.archived) {
    if (owner) {
      const roles: ('FATHER' | 'MOTHER')[] =
        member.gender === 'MALE'
          ? ['FATHER']
          : member.gender === 'FEMALE'
            ? ['MOTHER']
            : ['FATHER', 'MOTHER'];
      const first = spouseFirst(partners);
      const children = roles.map((role): TreeMemberAction => ({
        id: `child-${role.toLowerCase()}`,
        label:
          roles.length === 1 ? 'Thêm con' : `Thêm con (vai ${role === 'FATHER' ? 'cha' : 'mẹ'})`,
        group: 'Bổ sung gia đình',
        icon: 'child',
        href: `/members/new?parent=${member.id}&role=${role}&tree=${treeId}&from=tree`,
        quick: { kind: 'child', role },
        ...(first ? { hint: CHILD_NEEDS_PARTNER } : {}),
      }));
      const spouse: TreeMemberAction = {
        id: 'spouse',
        label: 'Thêm vợ/chồng',
        group: 'Bổ sung gia đình',
        icon: 'spouse',
        href: `/members/new?spouse=${member.id}&tree=${treeId}&from=tree`,
        quick: { kind: 'spouse' },
      };
      actions.push(...(first ? [spouse, ...children] : [...children, spouse]), {
        id: 'parents',
        label: 'Bổ sung cha/mẹ',
        group: 'Bổ sung gia đình',
        icon: 'parents',
        href: `${profile}/edit?section=relations&from=tree`,
      });
    }
    actions.push({
      id: 'edit',
      label: owner || canManageMemberProfiles ? 'Chỉnh sửa hồ sơ' : 'Đề xuất chỉnh sửa',
      group: 'Quản lý',
      icon: 'edit',
      href: `${profile}/edit?from=tree`,
    });
    if (owner) {
      actions.push({
        id: 'create-branch',
        label: 'Tạo chi tại người này',
        group: 'Quản lý',
        icon: 'branch',
        createBranchFor: member.id,
      });
    }
  }
  if (owner)
    actions.push({
      id: 'lifecycle',
      label: member.archived ? 'Quản lý khôi phục hồ sơ…' : 'Quản lý lưu trữ hồ sơ…',
      group: 'Quản lý',
      icon: 'archive',
      href: `${profile}?tab=overview#member-management`,
    });
  return actions;
}

type Rect = { left: number; right: number; top: number };

/** A fixed-position portal stays inside the browser even beside a zoomed/scrolled card. */
export function treeMenuPosition(
  anchor: Rect,
  menu: { width: number; height: number },
  viewport: { width: number; height: number },
) {
  const gap = 8;
  const right = anchor.right + gap;
  const desiredLeft =
    right + menu.width <= viewport.width - gap ? right : anchor.left - menu.width - gap;
  return {
    left: Math.max(gap, Math.min(desiredLeft, Math.max(gap, viewport.width - menu.width - gap))),
    top: Math.max(gap, Math.min(anchor.top, Math.max(gap, viewport.height - menu.height - gap))),
  };
}

/** Route hints are not authority; only parse positive safe integers before querying the BE. */
export function shortcutMemberId(value: string | null) {
  if (!value || !/^[1-9]\d{0,15}$/.test(value)) return null;
  const id = Number(value);
  return validId(id) ? id : null;
}

export type MemberShortcut =
  | { kind: 'parent'; memberId: number; role: 'FATHER' | 'MOTHER' | null }
  | { kind: 'spouse'; memberId: number };

export function memberShortcut(params: URLSearchParams, treeId: number): MemberShortcut | null {
  const hintedTree = params.get('tree');
  if (hintedTree !== null && shortcutMemberId(hintedTree) !== treeId) return null;
  const parent = params.get('parent');
  const spouse = params.get('spouse');
  if ((parent !== null) === (spouse !== null)) return null;
  if (parent !== null) {
    const memberId = shortcutMemberId(parent);
    const role = params.get('role');
    if (!memberId || (role !== null && role !== 'FATHER' && role !== 'MOTHER')) return null;
    return { kind: 'parent', memberId, role };
  }
  const memberId = shortcutMemberId(spouse);
  return memberId ? { kind: 'spouse', memberId } : null;
}
