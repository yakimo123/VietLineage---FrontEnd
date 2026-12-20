import type { FamilyBranch } from '@/features/backend-branches/model';
import { branchesRepository } from '@/features/backend-branches/repository';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, ImagePlus, Info, Plus, UserRound } from 'lucide-react';
import { ApiError, isServiceOutage, isUnavailableFeature } from '@/shared/api/client';
import { checkImage, uploadImage } from '@/shared/api/image-upload';
import { API_SESSION_ENDED, tokenSessionEpoch } from '@/shared/api/token-session';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import type { BackendGraph, BackendNode } from '@/features/backend-workspace/model';
import {
  draftToDate,
  emptyDateDraft,
  validateLifeDateOrder,
  type DateDraft,
} from '@/features/backend-members/date-draft';
import {
  isAllowedParentGender,
  validateParentLinksBeforeSave,
} from '@/features/backend-members/member-guards';
import { GenealogyDateField } from '@/features/backend-members/GenealogyDateField';
import { DuplicateNameWarning } from '@/features/backend-members/DuplicateNameWarning';
import { SpouseTermsFields } from '@/features/backend-members/RelationTermsFields';
import {
  DEFAULT_RELATION_SOURCE,
  initialParentTerms,
  childParentPlans,
  initialSpouseTerms,
  resetSpouseConfirmation,
  parentKindChoices,
  partneredOn,
  spousePlan,
  unionWord,
  type ParentRole,
  type ParentTerms,
  type RelationPlan,
  type SpouseTerms,
} from '@/features/backend-members/relation-terms';
import { memberCreateSchema, type MemberCreate } from '../model';

/** A stand-in id for the temporary other-parent profile while the box only checks its input. */
const UNSAVED = -1;
/** A parent's marriage to a profile not known by name: married, its state and dates unknown. */
const unknownUnion: SpouseTerms = {
  spouseType: 'SPOUSE',
  spouseState: 'UNKNOWN',
  spouseFrom: emptyDateDraft(),
  spouseUntil: emptyDateDraft(),
};
import { genealogyRepository } from '../repository';
import { relationshipSavedSummary } from '../relationship-review';
import { familyOf } from '../family-layout';
import type { QuickAdd } from './tree-member-actions';
import { childSummary } from './quick-add-summary';
import '@/features/backend-members/api-members.css';
import './tree-quick-add.css';
import { withoutDirectionMarks } from '@/shared/lib/plain-text';

type Gender = NonNullable<MemberCreate['gender']>;
type Draft = {
  fullName: string;
  gender: Gender;
  alias: string;
  deceased: boolean;
  birth: DateDraft;
  death: DateDraft;
  anniversary: DateDraft;
  hometown: string;
  biography: string;
  restricted: boolean;
  avatarUrl: string | null;
  /** Child: the person's role, and the other parent picked among their partners. */
  role: ParentRole | null;
  /** `unnamed`: a biological child's other parent is not known by name (a temporary profile). */
  otherParent: 'choose' | 'none' | 'unnamed' | number;
  relationSource: string;
} & ParentTerms &
  SpouseTerms;

/** Couples who parted (a widow or widower did not): their partner is not the default parent. */
const apart = new Set<string>(['DIVORCED', 'SEPARATED', 'ANNULLED', 'ENDED']);
const opposite: Record<string, Gender> = { MALE: 'FEMALE', FEMALE: 'MALE' };
const roleOf = (gender: string | null | undefined): ParentRole | null =>
  gender === 'MALE' ? 'FATHER' : gender === 'FEMALE' ? 'MOTHER' : null;

/**
 * Adds a profile in place. When opened from a person, the same box records the family links.
 */
export function TreeQuickAddDialog({
  treeId,
  treeName,
  relation,
  branch,
  onSaved,
  onPartial,
  onClose,
}: {
  treeId: number;
  treeName: string;
  branch?: FamilyBranch;
  relation?: {
    person: BackendNode;
    graph: BackendGraph;
    /** Only the successful whole-tree read can establish that no other partner was omitted. */
    partnersComplete: boolean;
    mode: QuickAdd;
    generation?: number;
  };
  onSaved: (memberId: number, notice?: string) => void;
  /** Saved, but some links were refused: the profile page shows what to finish. */
  onPartial: (memberId: number, failed: number, notice?: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const child = relation?.mode.kind === 'child' ? relation : undefined;
  const spouse = relation?.mode.kind === 'spouse' ? relation : undefined;
  const graph = relation?.graph;
  const personId = relation?.person.id;
  const completePartners =
    relation?.partnersComplete &&
    graph &&
    !graph.limitReached &&
    !graph.hasMore &&
    graph.completeness === 'SCOPE_COMPLETE' &&
    graph.direction === 'FAMILY' &&
    graph.focusMemberId == null;
  const partners = useMemo(
    () =>
      graph && personId !== undefined
        ? familyOf(graph, personId).partners.map(({ node, edge }) => ({
            node,
            ended: apart.has(edge.partnershipState ?? ''),
          }))
        : [],
    [graph, personId],
  );
  const current = partners.filter((partner) => !partner.ended);
  const [draft, setDraft] = useState<Draft>(() => ({
    fullName: '',
    gender: child ? 'MALE' : (opposite[spouse?.person.gender ?? ''] ?? 'UNKNOWN'),
    alias: '',
    deceased: false,
    birth: emptyDateDraft(),
    death: emptyDateDraft(),
    anniversary: emptyDateDraft('LUNAR'),
    hometown: '',
    biography: '',
    restricted: false,
    avatarUrl: null,
    role:
      relation?.mode.kind === 'child'
        ? (relation.mode.role ?? roleOf(relation.person.gender))
        : null,
    // One partner still together is the usual other parent, shown and easy to change; with
    // several (or only past ones) the owner picks, so a child never lands under the wrong mother.
    otherParent: !completePartners
      ? 'choose'
      : partners.length === 0
        ? 'none'
        : partners.length === 1 && current.length === 1
          ? current[0]!.node.id
          : 'choose',
    relationSource: DEFAULT_RELATION_SOURCE,
    ...initialParentTerms(),
    ...initialSpouseTerms(),
  }));
  const [initial] = useState(draft);
  const [otherParentChosen, setOtherParentChosen] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [photo, setPhoto] = useState<{ state: 'idle' | 'uploading' | 'failed'; message?: string }>({
    state: 'idle',
  });
  const submitting = useRef(false);
  const mounted = useRef(false);
  const sessionEpoch = useRef(tokenSessionEpoch());
  const photoTransfer = useRef<AbortController | null>(null);
  const isCurrent = () => mounted.current && tokenSessionEpoch() === sessionEpoch.current;
  useEffect(() => {
    mounted.current = true;
    const cancelPhoto = () => photoTransfer.current?.abort();
    window.addEventListener(API_SESSION_ENDED, cancelPhoto);
    return () => {
      mounted.current = false;
      cancelPhoto();
      window.removeEventListener(API_SESSION_ENDED, cancelPhoto);
    };
  }, []);
  // The box opens on the name: the dialog itself is shown first (parent effects run later).
  const nameField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    nameField.current?.focus({ preventScroll: true });
  }, []);
  const patch = (values: Partial<Draft>) =>
    setDraft((previous) => resetSpouseConfirmation(previous, values));
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const otherRole: ParentRole | null = draft.role
    ? draft.role === 'FATHER'
      ? 'MOTHER'
      : 'FATHER'
    : null;
  const otherParentId = typeof draft.otherParent === 'number' ? draft.otherParent : null;
  // A biological child needs both parents, already partners (BE cc80755): no “Chưa rõ” for it.
  const biological = draft.parentKind === 'BIOLOGICAL';
  // A later partial re-read must not preserve an automatic choice as if the owner confirmed it.
  const needsParentChoice =
    draft.otherParent === 'choose' ||
    (!completePartners && !otherParentChosen) ||
    (biological && draft.otherParent === 'none') ||
    (!biological && draft.otherParent === 'unnamed');
  // Keep temporary profiles short and free of names from other, possibly restricted profiles.
  const unnamedName = child && `${otherRole === 'MOTHER' ? 'Mẹ' : 'Cha'} chưa rõ tên`;
  const nameOf = (memberId: number) =>
    memberId === relation?.person.id
      ? relation.person.fullName
      : (graph?.nodes.find((node) => node.id === memberId)?.fullName ?? '');

  const selectPhoto = async (file: File) => {
    if (!isCurrent()) return;
    const problem = checkImage(file, 'FAMILY_MEMBER_AVATAR');
    if (problem) {
      setPhoto({ state: 'failed', message: problem });
      return;
    }
    const transfer = new AbortController();
    photoTransfer.current?.abort();
    photoTransfer.current = transfer;
    setPhoto({ state: 'uploading' });
    try {
      const avatarUrl = await uploadImage(file, 'FAMILY_MEMBER_AVATAR', transfer.signal);
      if (!isCurrent() || transfer.signal.aborted) return;
      patch({ avatarUrl });
      setPhoto({ state: 'idle' });
    } catch (cause) {
      if (!isCurrent() || transfer.signal.aborted) return;
      setPhoto({
        state: 'failed',
        message:
          isUnavailableFeature(cause) || isServiceOutage(cause)
            ? 'Hiện chưa thể tải ảnh lên. Hồ sơ vẫn lưu được, ảnh có thể thêm sau.'
            : cause instanceof Error
              ? cause.message
              : 'Chưa tải được ảnh.',
      });
    } finally {
      if (photoTransfer.current === transfer) photoTransfer.current = null;
    }
  };

  /**
   * The profile and the links the box records; throws a plain reason when not ready. With an
   * other parent not known by name, `unnamed` is that temporary profile: it is saved after the
   * child and `unnamedId` is its id (a stand-in while checking), married first, then named as the
   * child's other parent, as the server asks of a biological child.
   */
  const build = (memberId: number, name: string, unnamedId = UNSAVED) => {
    const fullName = withoutDirectionMarks(draft.fullName).trim();
    if (!fullName) throw new Error('Hãy nhập họ và tên.');
    if (!/\p{L}/u.test(fullName)) throw new Error('Họ tên cần có ít nhất một chữ cái.');
    const sourceNote = draft.relationSource.trim();
    if (relation && !sourceNote) throw new Error('Hãy ghi nguồn thông tin cho quan hệ gia đình.');
    const alias = draft.alias.trim();
    const profile: MemberCreate = {
      familyTreeId: treeId,
      fullName,
      gender: draft.gender,
      lifeStatus: draft.deceased ? 'DECEASED' : 'ALIVE',
      visibility: draft.restricted ? 'RESTRICTED' : 'MEMBERS_ONLY',
      unknownName: false,
      names: alias ? [{ value: alias, nameType: 'ALIAS', visibility: 'MEMBERS_ONLY' }] : [],
      birthDate: draftToDate(draft.birth, 'Ngày sinh'),
      deathDate: draft.deceased ? draftToDate(draft.death, 'Ngày mất') : null,
      deathAnniversary: draft.deceased ? draftToDate(draft.anniversary, 'Ngày giỗ') : null,
      biography: draft.biography.trim() || null,
      hometown: draft.hometown.trim() || null,
      avatarUrl: draft.avatarUrl,
      generationLevel: null,
    };
    validateLifeDateOrder(profile.birthDate, profile.deathDate, undefined, profile.lifeStatus);
    const plans: RelationPlan[] = [];
    let unnamed: MemberCreate | null = null;
    if (child) {
      if (branch && !biological && otherParentId !== null)
        throw Error(
          'Trong chi, hãy thêm con nuôi hoặc con pháp lý với một cha/mẹ mỗi lần. Chọn Chưa rõ cho người còn lại.',
        );
      if (!draft.role)
        throw new Error(`Hãy chọn ${child.person.fullName} là cha hay mẹ của người con.`);
      if (branch && biological && needsParentChoice)
        throw new Error(
          'Con ruột cần đủ cha và mẹ. Hãy chọn người còn lại hoặc nhờ chủ dòng họ bổ sung hồ sơ.',
        );
      if (needsParentChoice)
        throw new Error(
          `Hãy chọn ${otherRole === 'MOTHER' ? 'mẹ' : 'cha'} của người con, hoặc chọn “${biological ? 'Chưa rõ tên' : 'Chưa rõ'}”.`,
        );
      const otherNode =
        otherParentId != null ? graph?.nodes.find((node) => node.id === otherParentId) : undefined;
      validateParentLinksBeforeSave({
        childBirth: profile.birthDate,
        parents: [
          { node: child.person, role: draft.role },
          ...(otherNode && otherRole ? [{ node: otherNode, role: otherRole }] : []),
        ],
        graph,
      });
      const person = child.person.id;
      let otherId = otherParentId;
      if (draft.otherParent === 'unnamed' && otherRole && unnamedName) {
        unnamed = {
          familyTreeId: treeId,
          fullName: unnamedName,
          gender: otherRole === 'MOTHER' ? 'FEMALE' : 'MALE',
          lifeStatus: 'UNKNOWN',
          visibility: profile.visibility,
          unknownName: true,
          names: [],
          birthDate: null,
          deathDate: null,
          deathAnniversary: null,
          biography: 'Chưa rõ tên thật. Đây là hồ sơ tạm; có thể sửa tên khi biết thông tin.',
          hometown: null,
          avatarUrl: null,
          generationLevel: null,
        };
        // Check the second profile before creating the child, so local validation cannot leave
        // a saved child behind. The server may still refuse a later write independently.
        if (!memberCreateSchema.safeParse(unnamed).success)
          throw new Error('Thông tin hồ sơ cha/mẹ chưa rõ tên chưa hợp lệ. Vui lòng kiểm tra lại.');
        otherId = unnamedId;
        plans.push(
          spousePlan({
            fromId: person,
            toId: unnamedId,
            terms: unknownUnion,
            sourceNote,
            title: `Ghi nhận hôn phối của ${child.person.fullName} với ${unnamedName}`,
          }),
        );
      }
      const known = partneredOn(graph?.edges ?? []);
      plans.push(
        ...childParentPlans({
          childId: memberId,
          childName: name,
          chosen: [
            { id: person, role: draft.role },
            ...(otherId && otherRole ? [{ id: otherId, role: otherRole }] : []),
          ],
          // The temporary profile is married to the parent just before the child is linked.
          partnered: (a, b) =>
            known(a, b) ||
            (unnamed != null && [a, b].includes(person) && [a, b].includes(otherId!)),
          nameOf: (id) => (id === otherId && unnamedName && unnamed ? unnamedName : nameOf(id)),
          terms: draft,
          sourceNote,
        }),
      );
    } else if (spouse)
      plans.push(
        spousePlan({
          fromId: memberId,
          toId: spouse.person.id,
          terms: draft,
          sourceNote,
          title: `Ghi nhận ${unionWord(draft)} của ${name} với ${spouse.person.fullName}`,
        }),
      );
    return { profile, plans, unnamed };
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isCurrent() || submitting.current || photo.state === 'uploading') return;
    setError('');
    try {
      build(1, draft.fullName.trim());
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : 'Thông tin chưa hợp lệ.';
      setError(msg);
      if (msg === 'Hãy nhập họ và tên.') nameField.current?.focus();
      return;
    }
    submitting.current = true;
    setBusy(true);
    // Handed over to the tree or the profile page: the lock stays until this box is gone, or a
    // second click while it closes would add the person twice (round 7, P0-1).
    let done = false;
    try {
      if (branch) {
        if (!child || !draft.role || !graph)
          throw Error('Vui lòng chọn người cha hoặc mẹ trên cây.');
        const input = build(1, draft.fullName.trim());
        if (input.unnamed) throw Error('Chủ dòng họ cần bổ sung hồ sơ cha/mẹ chưa rõ tên trước.');
        const created = await branchesRepository.createChild(branch, {
          member: input.profile,
          expectedTreeVersion: graph.version,
          parentMemberId: child.person.id,
          parentageKind: draft.parentKind,
          parentRole: draft.role,
          ...(biological && otherParentId ? { otherParentId } : {}),
          sourceNote: draft.relationSource,
        });
        if (isCurrent()) {
          done = true;
          onSaved(created.id);
        }
        return;
      }
      const created = await genealogyRepository.createMember(
        build(1, draft.fullName.trim()).profile,
      );
      if (!isCurrent()) return;
      const pending = build(created.id, created.fullName).unnamed;
      let unnamedId: number | undefined;
      if (pending) {
        try {
          unnamedId = (await genealogyRepository.createMember(pending)).id;
        } catch {
          // Without that profile no parent link can be saved: finish it from the child's page.
          if (isCurrent()) {
            done = true;
            onPartial(created.id, 1);
          }
          return;
        }
        if (!isCurrent()) return;
      }
      let failed = 0;
      const notes: string[] = [];
      for (const plan of build(created.id, created.fullName, unnamedId).plans) {
        if (!isCurrent()) return;
        try {
          notes.push(
            relationshipSavedSummary(
              await genealogyRepository.saveRelationship(treeId, plan.input),
            ),
          );
          if (!isCurrent()) return;
        } catch (cause) {
          if (cause instanceof Error) notes.push(cause.message);
          // A stale session or an unmounted box ends the entire operation, not just one link.
          if (!isCurrent()) return;
          failed += 1;
        }
      }
      if (!isCurrent()) return;
      done = true;
      if (failed) onPartial(created.id, failed, notes.filter(Boolean).join(' '));
      else onSaved(created.id, notes.filter(Boolean).join(' '));
    } catch (cause) {
      if (!isCurrent()) return;
      setError(
        cause instanceof ApiError && cause.status === 403
          ? branch
            ? 'Không thể thêm con trong phạm vi chi được giao. Hãy kiểm tra quyền quản lý chi và hồ sơ của cả cha lẫn mẹ, hoặc nhờ chủ dòng họ hỗ trợ.'
            : 'Tài khoản không còn quyền thêm hồ sơ vào cây này.'
          : cause instanceof Error
            ? cause.message
            : 'Chưa lưu được hồ sơ. Vui lòng thử lại.',
      );
    } finally {
      if (!done) {
        submitting.current = false;
        if (isCurrent()) setBusy(false);
      }
    }
  };

  // Closing with something typed asks first, so a stray click outside never loses it.
  const close = () => {
    if (dirty && !leaving) setLeaving(true);
    else onClose();
  };
  const formId = `${id}-form`;
  const otherWord = otherRole === 'FATHER' ? 'Cha' : 'Mẹ';
  // The child box sums up the family being recorded, names as the tree has them.
  const subtitle = child
    ? childSummary({
        parent: child.person.fullName,
        role: draft.role,
        other: needsParentChoice
          ? null
          : otherParentId !== null
            ? nameOf(otherParentId) || null
            : biological && draft.otherParent === 'unnamed'
              ? `${otherWord.toLowerCase()} chưa rõ tên`
              : null,
        kind: draft.parentKind,
        generation: child.generation,
      })
    : relation
      ? `Từ: ${relation.person.fullName}${relation.generation ? ` (đời ${relation.generation})` : ''}`
      : treeName;
  return (
    <PanelDialog
      title={child ? 'Thêm con' : spouse ? 'Thêm vợ / chồng' : 'Thêm thành viên'}
      subtitle={subtitle}
      busy={busy}
      className="tree-quick-add"
      onClose={close}
      footer={
        leaving ? (
          <>
            {/* Keyed apart from the normal buttons: a reused element could turn the button just
                clicked into “Thêm vào gia phả” while the click still runs, and save. */}
            <span key="leave-question" className="tree-quick-add-leave" role="alert">
              Bỏ thông tin đang nhập?
            </span>
            <button
              key="leave-continue"
              type="button"
              className="button button-secondary"
              onClick={() => setLeaving(false)}
            >
              Nhập tiếp
            </button>
            <button
              key="leave-discard"
              type="button"
              className="button button-danger"
              onClick={onClose}
            >
              Bỏ và đóng
            </button>
          </>
        ) : (
          <>
            <button
              key="cancel"
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={close}
            >
              Hủy
            </button>
            <button
              key="save"
              type="submit"
              form={formId}
              className="button button-primary"
              disabled={busy || photo.state === 'uploading'}
            >
              <Plus size={17} />
              {busy ? 'Đang lưu…' : 'Thêm vào gia phả'}
            </button>
          </>
        )
      }
    >
      <form
        id={formId}
        className="tree-quick-add-form"
        aria-busy={busy}
        noValidate
        onSubmit={(event) => void submit(event)}
      >
        <fieldset disabled={busy} className="tree-quick-add-fields">
          {/* First the tie to the person clicked on the tree, then the new person. */}
          {child ? (
            <section className="tree-quick-add-family" aria-label="Cha mẹ của người con">
              <div className="tree-quick-add-parents">
                {draft.role ? (
                  <div>
                    <span className="tree-quick-add-caption">
                      {draft.role === 'FATHER' ? 'Cha' : 'Mẹ'}
                    </span>
                    <strong>{child.person.fullName}</strong>
                  </div>
                ) : (
                  <label className="field">
                    <span className="tree-quick-add-caption">{child.person.fullName} là</span>
                    <select
                      className="select"
                      value=""
                      onChange={(event) => patch({ role: event.target.value as ParentRole })}
                    >
                      <option value="" disabled>
                        Chọn cha hoặc mẹ
                      </option>
                      {isAllowedParentGender(child.person.gender, 'FATHER') && (
                        <option value="FATHER">Cha</option>
                      )}
                      {isAllowedParentGender(child.person.gender, 'MOTHER') && (
                        <option value="MOTHER">Mẹ</option>
                      )}
                    </select>
                  </label>
                )}
                <label className="field">
                  <span className="tree-quick-add-caption">{otherWord}</span>
                  <select
                    className="select"
                    value={needsParentChoice ? 'choose' : String(draft.otherParent)}
                    onChange={(event) => {
                      const value = event.target.value;
                      setOtherParentChosen(true);
                      patch({
                        otherParent:
                          value === 'none' || value === 'choose' || value === 'unnamed'
                            ? value
                            : Number(value),
                      });
                    }}
                  >
                    {needsParentChoice && (
                      <option value="choose" disabled>
                        Chọn {otherWord.toLowerCase()}
                      </option>
                    )}
                    {partners
                      .filter(
                        ({ node }) =>
                          !otherRole ||
                          isAllowedParentGender(node.gender, otherRole) ||
                          node.id === otherParentId,
                      )
                      .map(({ node, ended }) => (
                        <option key={node.id} value={node.id}>
                          {node.fullName}
                          {ended ? ' (đã chia tay)' : ''}
                        </option>
                      ))}
                    {biological ? (
                      branch ? null : (
                        <option value="unnamed">Chưa rõ tên</option>
                      )
                    ) : (
                      <option value="none">Chưa rõ</option>
                    )}
                  </select>
                </label>
                <label className="field">
                  <span className="tree-quick-add-caption">Là con</span>
                  <select
                    className="select"
                    value={draft.parentKind}
                    onChange={(event) =>
                      patch({ parentKind: event.target.value as ParentTerms['parentKind'] })
                    }
                  >
                    {(Object.keys(parentKindChoices) as ParentTerms['parentKind'][]).map((kind) => (
                      <option key={kind} value={kind}>
                        {parentKindChoices[kind]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {!branch && draft.parentKind !== 'BIOLOGICAL' && (
                <GenealogyDateField
                  compact
                  label="Ngày nhận (không bắt buộc)"
                  value={draft.parentFrom}
                  onChange={(parentFrom) => patch({ parentFrom })}
                />
              )}
              <p className="tree-quick-add-hint">
                <Info size={15} aria-hidden="true" />
                {branch
                  ? 'Con ruột cần cả cha và mẹ đã có trong chi và đã ghi nhận hôn phối. Chọn loại con phù hợp ở ô Là con.'
                  : biological && draft.otherParent === 'unnamed' && !needsParentChoice
                    ? `Sẽ thêm hồ sơ tạm “${unnamedName}” làm ${otherWord.toLowerCase()} của người con. Khi biết tên thật, chỉ cần sửa tên trong hồ sơ đó.`
                    : !completePartners
                      ? `Cây chưa tải đủ thông tin vợ/chồng. Hãy chọn cha/mẹ còn lại trong danh sách đã tải hoặc chọn “${biological ? 'Chưa rõ tên' : 'Chưa rõ'}”.`
                      : partners.length
                        ? 'Con được ghi dưới cặp cha mẹ này; đời thứ tự tính theo cây.'
                        : biological
                          ? `Con ruột cần đủ cả cha và mẹ. Chưa biết ${otherWord.toLowerCase()} thì chọn “Chưa rõ tên”; con nuôi thì chọn ở ô “Là con”.`
                          : `${child.person.fullName} chưa có vợ/chồng trên cây. Thêm vợ/chồng trước thì đường nối con đi từ giữa hai người.`}
              </p>
            </section>
          ) : (
            spouse && (
              <section className="tree-quick-add-family" aria-label="Hôn phối với người được chọn">
                <SpouseTermsFields
                  compact
                  value={draft}
                  onChange={patch}
                  partnerName={spouse.person.fullName}
                />
              </section>
            )
          )}

          <section className="tree-quick-add-person" aria-labelledby={`${id}-person`}>
            <div className="tree-quick-add-person-head">
              <h3 id={`${id}-person`}>
                {child ? 'Người con' : spouse ? 'Vợ / chồng mới' : 'Hồ sơ mới'}
              </h3>
              {!branch && (
                <label className="tree-quick-add-switch">
                  <input
                    type="checkbox"
                    role="switch"
                    disabled={!!branch}
                    checked={draft.restricted}
                    onChange={(event) => patch({ restricted: event.target.checked })}
                  />
                  <span>
                    Ẩn thành viên này <small>(chỉ quản trị viên xem)</small>
                  </span>
                </label>
              )}
            </div>
            <div className="tree-quick-add-identity">
              <div className="tree-quick-add-photo-column">
                <label
                  className={`tree-quick-add-photo is-${draft.gender.toLowerCase()}`}
                  htmlFor={`${id}-photo`}
                >
                  {draft.avatarUrl ? (
                    <img
                      src={draft.avatarUrl}
                      alt="Ảnh đại diện xem trước"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <UserRound size={40} aria-hidden="true" />
                  )}
                  <span className="tree-quick-add-photo-button">
                    <ImagePlus size={15} aria-hidden="true" />
                    {photo.state === 'uploading' ? 'Đang tải…' : 'Ảnh'}
                  </span>
                  <input
                    id={`${id}-photo`}
                    type="file"
                    aria-label="Chọn ảnh đại diện"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={photo.state === 'uploading'}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) void selectPhoto(file);
                    }}
                  />
                </label>
                {draft.avatarUrl && (
                  <button
                    type="button"
                    className="tree-quick-add-link"
                    onClick={() => patch({ avatarUrl: null })}
                  >
                    Bỏ ảnh
                  </button>
                )}
              </div>
              <div className="tree-quick-add-identity-fields">
                <div className="tree-quick-add-pair">
                  <label className="field">
                    Họ và tên *
                    <input
                      className="input"
                      autoComplete="off"
                      maxLength={255}
                      ref={nameField}
                      aria-invalid={error === 'Hãy nhập họ và tên.'}
                      placeholder={(() => {
                        const surname = (child?.person.fullName ?? spouse?.person.fullName ?? '')
                          .trim()
                          .split(/\s+/)[0];
                        return surname ? `Ví dụ: ${surname} Văn Bình` : 'Nhập họ và tên đầy đủ';
                      })()}
                      value={draft.fullName}
                      onChange={(event) => {
                        patch({ fullName: event.target.value });
                        if (error === 'Hãy nhập họ và tên.') setError('');
                      }}
                    />
                    {error === 'Hãy nhập họ và tên.' && (
                      <span className="field-error" role="alert">
                        {error}
                      </span>
                    )}
                  </label>
                  <label className="field">
                    Giới tính *
                    <select
                      className="select"
                      value={draft.gender}
                      onChange={(event) => patch({ gender: event.target.value as Gender })}
                    >
                      <option value="MALE">Nam</option>
                      <option value="FEMALE">Nữ</option>
                      <option value="OTHER">Khác</option>
                      <option value="UNKNOWN">Chưa rõ</option>
                    </select>
                  </label>
                </div>
                {/* Right under the name, so the field being typed in never moves and dates below never collide. */}
                {!branch && (
                  <DuplicateNameWarning
                    className="tree-quick-add-duplicate"
                    treeId={treeId}
                    name={draft.fullName}
                    year={draft.birth.year}
                    fatherId={child?.person.id ?? null}
                    motherId={
                      child && typeof draft.otherParent === 'number' ? draft.otherParent : null
                    }
                  />
                )}
                <div className="tree-quick-add-dates">
                  <GenealogyDateField
                    compact
                    label="Ngày sinh"
                    value={draft.birth}
                    onChange={(birth) => patch({ birth })}
                  />
                  <div className="tree-quick-add-death">
                    <label className="api-inline-check tree-quick-add-deceased">
                      <input
                        type="checkbox"
                        checked={draft.deceased}
                        onChange={(event) => patch({ deceased: event.target.checked })}
                      />
                      Đã mất
                    </label>
                    <GenealogyDateField
                      compact
                      label="Ngày mất"
                      disabled={!draft.deceased}
                      value={draft.death}
                      onChange={(death) => patch({ death })}
                    />
                  </div>
                </div>
              </div>
            </div>
            {photo.message && (
              <span className="field-error" role="alert">
                {photo.message}
              </span>
            )}
            {(error.includes('Ngày sinh') ||
              error.includes('Ngày mất') ||
              error.includes('Ngày giỗ')) && (
              <span className="field-error" role="alert">
                {error}
              </span>
            )}
          </section>

          <div className="tree-quick-add-more">
            <button
              type="button"
              className="tree-quick-add-more-toggle"
              aria-expanded={more}
              aria-controls={`${id}-more`}
              onClick={() => setMore((open) => !open)}
            >
              <ChevronDown size={16} aria-hidden="true" />
              Thông tin thêm (tên gọi khác, quê quán, ngày giỗ, câu chuyện…)
            </button>
            <div id={`${id}-more`} hidden={!more} className="tree-quick-add-more-body">
              <div className="tree-quick-add-pair">
                <label className="field">
                  Tên gọi khác
                  <input
                    className="input"
                    maxLength={255}
                    placeholder="Tên thường gọi, tên ở nhà…"
                    value={draft.alias}
                    onChange={(event) => patch({ alias: event.target.value })}
                  />
                </label>
                <label className="field">
                  Quê quán
                  <input
                    className="input"
                    maxLength={255}
                    placeholder="Ví dụ: Nghi Xuân, Hà Tĩnh"
                    value={draft.hometown}
                    onChange={(event) => patch({ hometown: event.target.value })}
                  />
                </label>
              </div>
              {draft.deceased && (
                <GenealogyDateField
                  compact
                  kind="anniversary"
                  label="Ngày giỗ"
                  value={draft.anniversary}
                  onChange={(anniversary) => patch({ anniversary })}
                />
              )}
              <label className="field">
                Câu chuyện cuộc đời
                <textarea
                  className="textarea"
                  rows={3}
                  maxLength={5000}
                  value={draft.biography}
                  onChange={(event) => patch({ biography: event.target.value })}
                />
              </label>
              {relation && (
                <label className="field">
                  Nguồn thông tin quan hệ *
                  <input
                    className="input"
                    maxLength={2000}
                    value={draft.relationSource}
                    onChange={(event) => patch({ relationSource: event.target.value })}
                  />
                  <small className="muted">
                    Ví dụ: Gia phả bản 1990, lời kể của ông Lê Đình Hòa.
                  </small>
                </label>
              )}
              <p className="muted tree-quick-add-note">
                Tên húy, tên tự và các mục khác bổ sung trong hồ sơ sau khi lưu.
              </p>
            </div>
          </div>

          {error &&
            error !== 'Hãy nhập họ và tên.' &&
            !error.includes('Ngày sinh') &&
            !error.includes('Ngày mất') &&
            !error.includes('Ngày giỗ') && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
          <p className="sr-only" aria-live="polite">
            {busy ? `Đang lưu hồ sơ ${draft.fullName.trim()}` : ''}
          </p>
        </fieldset>
      </form>
    </PanelDialog>
  );
}
