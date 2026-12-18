import { useId, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { parentKindTexts, partnershipTexts } from '@/features/backend-members/labels';
import { backendWorkspaceRepository } from '@/features/backend-workspace/repository';
import type { BackendNode, ClanMember } from '@/features/backend-workspace/model';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import type { NativeRelationship, RelationshipInput } from './model';
import { RecordDialog } from './records/RecordsDialogs';
import { genealogyRepository } from './repository';
import { HistoricalRecordFields } from './RelationshipReview';
import { emptyHistory, historyFields, relationshipSavedSummary } from './relationship-review';
import '@/features/family-records/family-records.css';

type Tree = { id: number; name: string };
type Direction = 'SPOUSE' | 'PARENT' | 'CHILD';
type ParentKind = NonNullable<NativeRelationship['parentageKind']>;
type ParentRole = NonNullable<NativeRelationship['parentRole']>;
type Partnership = NonNullable<NativeRelationship['partnershipState']>;

function TreePersonField({
  userId,
  clanId,
  trees,
  label,
  value,
  onChange,
  excluded,
  disabled,
}: {
  userId: string;
  clanId: number;
  trees: readonly Tree[];
  label: string;
  value: ClanMember | null;
  onChange: (member: ClanMember | null) => void;
  excluded: readonly number[];
  disabled: boolean;
}) {
  const labelId = useId();
  const [treeId, setTreeId] = useState<number | undefined>();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const members = useQuery({
    queryKey: ['api', userId, 'cross-tree-picker', clanId, treeId, search, page],
    queryFn: async ({ signal }) => {
      const result = await backendWorkspaceRepository.clanMembers(
        clanId,
        search,
        page,
        treeId,
        signal,
      );
      if (result.pageNumber !== page || result.content.some((entry) => entry.treeId !== treeId))
        throw new Error('Danh sách hồ sơ không thuộc cây được chọn.');
      return result;
    },
    enabled: treeId !== undefined,
    retry: false,
  });
  const options = (members.data?.content ?? []).filter(
    (entry) => !entry.member.archived && !excluded.includes(entry.member.id),
  );
  const items =
    value && !options.some(({ member }) => member.id === value.member.id)
      ? [value, ...options]
      : options;
  function find() {
    setSearch(draft.trim());
    setPage(0);
  }
  return (
    <fieldset className="api-cross-tree-picker" aria-labelledby={labelId} disabled={disabled}>
      <legend id={labelId}>{label}</legend>
      <label>
        Cây của {label.toLowerCase()}
        <select
          aria-label={`Cây của ${label.toLowerCase()}`}
          value={treeId ?? ''}
          onChange={(event) => {
            setTreeId(Number(event.target.value) || undefined);
            setDraft('');
            setSearch('');
            setPage(0);
            onChange(null);
          }}
        >
          <option value="">Chọn cây</option>
          {trees.map((tree) => (
            <option key={tree.id} value={tree.id}>
              {tree.name}
            </option>
          ))}
        </select>
      </label>
      {treeId !== undefined && (
        <>
          <label>
            Tìm {label.toLowerCase()}
            <input
              type="search"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  find();
                }
              }}
            />
          </label>
          <button className="button button-secondary" type="button" onClick={find}>
            Tìm hồ sơ
          </button>
          {members.isPending ? (
            <p role="status">Đang tải hồ sơ…</p>
          ) : members.isError ? (
            <WorkspaceProblem
              compact
              error={members.error}
              scope="hồ sơ của cây"
              retry={() => void members.refetch()}
            />
          ) : (
            <>
              {options.length === 0 && <p role="status">Không có hồ sơ phù hợp trên trang này.</p>}
              <label>
                {label}
                <select
                  aria-label={label}
                  value={value?.member.id ?? ''}
                  onChange={(event) =>
                    onChange(
                      items.find(({ member }) => member.id === Number(event.target.value)) ?? null,
                    )
                  }
                >
                  <option value="">Chọn hồ sơ</option>
                  {items.map(({ member }) => (
                    <option key={member.id} value={member.id}>
                      {member.fullName}
                      {member.birthYear ? ` · ${member.birthYear}` : ''} · #{member.id}
                    </option>
                  ))}
                </select>
              </label>
              {(page > 0 || !members.data.last) && (
                <div className="inline-actions">
                  <button
                    type="button"
                    className="button button-ghost"
                    disabled={page === 0}
                    onClick={() => setPage(page - 1)}
                  >
                    Trang trước
                  </button>
                  <span>Trang {page + 1}</span>
                  <button
                    type="button"
                    className="button button-ghost"
                    disabled={members.data.last}
                    onClick={() => setPage(page + 1)}
                  >
                    Trang sau
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </fieldset>
  );
}

export function CrossTreeRelationship({
  userId,
  clanId,
  treeId,
  treeName,
  trees,
  person,
}: {
  userId: string;
  clanId: number;
  treeId: number;
  treeName: string;
  trees: readonly Tree[];
  person: BackendNode;
}) {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <>
      <button
        className="button button-secondary"
        type="button"
        onClick={() => {
          setNotice(null);
          setOpen(true);
        }}
      >
        Nối quan hệ giữa hai cây
      </button>
      {notice !== null && (
        <p role="status">
          Đã nối quan hệ. {notice}{' '}
          <Link to={`/members/${person.id}#cross-tree-links`}>Xem liên kết</Link>
        </p>
      )}
      {open && (
        <CrossTreeDialog
          userId={userId}
          clanId={clanId}
          treeId={treeId}
          treeName={treeName}
          trees={trees}
          person={person}
          onClose={() => setOpen(false)}
          onSaved={(result) => {
            setNotice(relationshipSavedSummary(result));
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function CrossTreeDialog({
  userId,
  clanId,
  treeId,
  treeName,
  trees,
  person,
  onClose,
  onSaved,
}: {
  userId: string;
  clanId: number;
  treeId: number;
  treeName: string;
  trees: readonly Tree[];
  person: BackendNode;
  onClose: () => void;
  onSaved: (result: NativeRelationship) => void;
}) {
  const client = useQueryClient();
  const lock = useRef(false);
  const [target, setTarget] = useState<ClanMember | null>(null);
  const [direction, setDirection] = useState<Direction>('SPOUSE');
  const [parentKind, setParentKind] = useState<ParentKind>('BIOLOGICAL');
  const [parentRole, setParentRole] = useState<ParentRole>('UNSPECIFIED');
  const [partnership, setPartnership] = useState<Partnership>('ACTIVE');
  const [otherParent, setOtherParent] = useState<ClanMember | null>(null);
  const [note, setNote] = useState('');
  const [history, setHistory] = useState(emptyHistory);
  const reconfirmHistory = () => setHistory((current) => ({ ...current, confirmed: false }));
  const targets = trees.filter((tree) => tree.id !== treeId);
  const spouse = direction === 'SPOUSE';
  const needsOtherParent = !spouse && parentKind === 'BIOLOGICAL';
  const parent = direction === 'CHILD' ? target?.member : person;
  const child = direction === 'CHILD' ? person : target?.member;
  const blocked = [person.id, ...(target ? [target.member.id] : [])];
  const valid = Boolean(
    target &&
    note.trim() &&
    (!needsOtherParent || (otherParent && !blocked.includes(otherParent.member.id))),
  );
  const mutation = useMutation({
    mutationFn: async () => {
      if (!target || !valid) throw new Error('Hãy chọn đủ hồ sơ và ghi căn cứ trước khi lưu.');
      await genealogyRepository.member(treeId, person.id);
      const input: RelationshipInput = {
        fromMemberId: spouse ? person.id : parent!.id,
        toMemberId: spouse ? target.member.id : child!.id,
        relationshipType: spouse ? 'SPOUSE' : 'PARENT_CHILD',
        parentageKind: spouse ? null : parentKind,
        parentRole: spouse ? null : parentRole,
        otherParentId: needsOtherParent ? otherParent!.member.id : null,
        partnershipState: spouse ? partnership : null,
        visibility: 'MEMBERS_ONLY',
        status: 'ACCEPTED',
        sourceNote: note.trim(),
      };
      return genealogyRepository.createClanRelationship(clanId, {
        ...input,
        ...(spouse ? historyFields(history, input) : {}),
      });
    },
    onSuccess: (result) => {
      void client.invalidateQueries({ queryKey: ['api', userId] });
      onSaved(result);
    },
    onSettled: () => {
      lock.current = false;
    },
  });
  const confirmation =
    target &&
    (spouse
      ? `${person.fullName} và ${target.member.fullName} là vợ chồng.`
      : `${parent?.fullName} là cha/mẹ của ${child?.fullName}.`);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || lock.current || mutation.isSuccess) return;
    lock.current = true;
    mutation.mutate();
  }

  return (
    <RecordDialog
      eyebrow="Gia phả"
      title="Nối quan hệ giữa hai cây"
      subtitle={`${person.fullName} · ${treeName}`}
      busy={mutation.isPending}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            disabled={mutation.isPending}
          >
            Đóng
          </button>
          {mutation.isError && (
            <WorkspaceProblem compact error={mutation.error} scope="quan hệ giữa hai cây" />
          )}
          {!mutation.isSuccess && (
            <button
              type="submit"
              className="button button-primary"
              disabled={!valid || mutation.isPending}
            >
              {mutation.isPending ? 'Đang lưu…' : 'Lưu quan hệ'}
            </button>
          )}
        </>
      }
    >
      <p>
        Chọn một hồ sơ ở cây khác trong cùng dòng họ. Hệ thống lưu thêm quan hệ giữa hai hồ sơ. Hai
        cây giữ nguyên hồ sơ và quan hệ đã có.
      </p>
      {targets.length === 0 ? (
        <p role="status">Dòng họ cần có thêm một cây gia phả để chọn điểm nối.</p>
      ) : (
        <>
          <TreePersonField
            userId={userId}
            clanId={clanId}
            trees={targets}
            label="Điểm nối ở cây kia"
            value={target}
            onChange={(entry) => {
              setTarget(entry);
              setOtherParent(null);
              reconfirmHistory();
            }}
            excluded={[person.id]}
            disabled={mutation.isPending}
          />
          <label>
            Quan hệ
            <select
              value={direction}
              disabled={mutation.isPending}
              onChange={(event) => {
                setDirection(event.target.value as Direction);
                setOtherParent(null);
                reconfirmHistory();
              }}
            >
              <option value="SPOUSE">Hai người là vợ chồng</option>
              <option value="PARENT">Người đang xem là cha hoặc mẹ</option>
              <option value="CHILD">Người đang xem là con</option>
            </select>
          </label>
          {spouse ? (
            <label>
              Tình trạng hôn phối
              <select
                value={partnership}
                onChange={(event) => {
                  setPartnership(event.target.value as Partnership);
                  reconfirmHistory();
                }}
                disabled={mutation.isPending}
              >
                {Object.entries(partnershipTexts).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <label>
                Loại cha mẹ – con
                <select
                  value={parentKind}
                  onChange={(event) => setParentKind(event.target.value as ParentKind)}
                  disabled={mutation.isPending}
                >
                  {Object.entries(parentKindTexts).map(([value, label]) => (
                    <option key={value} value={value}>
                      Con {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Vai trò của {parent?.fullName || 'người làm cha/mẹ'}
                <select
                  value={parentRole}
                  onChange={(event) => setParentRole(event.target.value as ParentRole)}
                  disabled={mutation.isPending}
                >
                  <option value="UNSPECIFIED">Chưa xác định</option>
                  <option value="FATHER">Cha</option>
                  <option value="MOTHER">Mẹ</option>
                </select>
              </label>
              {needsOtherParent && target && (
                <>
                  <p>
                    Quan hệ huyết thống cần chọn cha hoặc mẹ còn lại đã có quan hệ hôn phối được xác
                    nhận với {parent?.fullName}.
                  </p>
                  <TreePersonField
                    userId={userId}
                    clanId={clanId}
                    trees={trees}
                    label="Cha hoặc mẹ còn lại"
                    value={otherParent}
                    onChange={setOtherParent}
                    excluded={blocked}
                    disabled={mutation.isPending}
                  />
                </>
              )}
            </>
          )}
          <label>
            Căn cứ xác nhận quan hệ
            <textarea
              rows={2}
              value={note}
              maxLength={2000}
              required
              disabled={mutation.isPending}
              onChange={(event) => {
                setNote(event.target.value);
                reconfirmHistory();
              }}
            />
          </label>
          {confirmation && (
            <p className="fr-change-preview">
              <strong>Quan hệ sẽ thêm:</strong> {confirmation} ({target?.treeName})
            </p>
          )}
          {spouse && (
            <HistoricalRecordFields
              value={history}
              onChange={setHistory}
              disabled={mutation.isPending}
            />
          )}
        </>
      )}
    </RecordDialog>
  );
}
