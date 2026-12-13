import { useId, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/client';
import { partnershipTexts } from '@/features/backend-members/labels';
import { backendWorkspaceRepository } from '@/features/backend-workspace/repository';
import type { BackendNode, ClanMember } from '@/features/backend-workspace/model';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import type { NativeRelationship } from './model';
import { RecordDialog } from './records/RecordsDialogs';
import { genealogyRepository } from './repository';
import '@/features/family-records/family-records.css';

type Tree = { id: number; name: string };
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
  return (
    <>
      <button className="button button-secondary" type="button" onClick={() => setOpen(true)}>
        Nối quan hệ giữa hai cây
      </button>
      {open && (
        <CrossTreeDialog
          userId={userId}
          clanId={clanId}
          treeId={treeId}
          treeName={treeName}
          trees={trees}
          person={person}
          onClose={() => setOpen(false)}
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
}: {
  userId: string;
  clanId: number;
  treeId: number;
  treeName: string;
  trees: readonly Tree[];
  person: BackendNode;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const lock = useRef(false);
  const [target, setTarget] = useState<ClanMember | null>(null);
  const [partnership, setPartnership] = useState<Partnership>('ACTIVE');
  const [note, setNote] = useState('');
  const targets = trees.filter((tree) => tree.id !== treeId);
  const valid = Boolean(target && note.trim());
  const mutation = useMutation({
    mutationFn: async () => {
      if (!target || !valid) throw new Error('Hãy chọn đủ hồ sơ và ghi căn cứ trước khi lưu.');
      await genealogyRepository.member(treeId, person.id);
      return genealogyRepository.createClanRelationship(clanId, {
        fromMemberId: person.id,
        toMemberId: target.member.id,
        relationshipType: 'SPOUSE',
        partnershipState: partnership,
        visibility: 'MEMBERS_ONLY',
        status: 'ACCEPTED',
        sourceNote: note.trim(),
      });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['api', userId] });
    },
    onSettled: () => {
      lock.current = false;
    },
  });
  const confirmation = target && `${person.fullName} và ${target.member.fullName} là vợ chồng.`;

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
      ) : mutation.isSuccess ? (
        <>
          <p role="status">
            <strong>Đã nối quan hệ.</strong> {confirmation}
          </p>
          <p>
            {person.fullName} · {treeName} ↔ {target?.member.fullName} · {target?.treeName}
          </p>
        </>
      ) : (
        <>
          <TreePersonField
            userId={userId}
            clanId={clanId}
            trees={targets}
            label="Điểm nối ở cây kia"
            value={target}
            onChange={setTarget}
            excluded={[person.id]}
            disabled={mutation.isPending}
          />
          <label>
            Tình trạng hôn phối
            <select
              value={partnership}
              onChange={(event) => setPartnership(event.target.value as Partnership)}
              disabled={mutation.isPending}
            >
              {Object.entries(partnershipTexts).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Căn cứ xác nhận quan hệ
            <textarea
              rows={2}
              value={note}
              maxLength={2000}
              required
              disabled={mutation.isPending}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          {confirmation && (
            <p className="fr-change-preview">
              <strong>Quan hệ sẽ thêm:</strong> {confirmation} ({target?.treeName})
            </p>
          )}
          {mutation.isError &&
            (mutation.error instanceof ApiError && mutation.error.status === 409 ? (
              <p role="alert">
                Quan hệ bị trùng hoặc mâu thuẫn với dữ liệu hiện có. Kiểm tra lại hai hồ sơ trước
                khi lưu.
              </p>
            ) : (
              <WorkspaceProblem compact error={mutation.error} scope="quan hệ giữa hai cây" />
            ))}
        </>
      )}
    </RecordDialog>
  );
}
