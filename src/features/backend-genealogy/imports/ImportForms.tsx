import { MemberPicker, foldVietnamese as folded } from '@/features/backend-members/MemberPicker';
import '@/features/backend-members/api-members.css';
import { Avatar } from '@/shared/ui';
import { Search, FileText } from 'lucide-react';
import { genealogyRepository } from '../repository';
import { useEffect, useState, type FormEvent } from 'react';
import { formatGenealogyDate } from '@/features/backend-workspace/model';
import { RecipientPicker } from './ReceiveLink';
import { DraftConnectionDiagram } from './DraftConnectionDiagram';
import { useQuery } from '@tanstack/react-query';
import { branchesRepository } from '@/features/backend-branches/repository';
import { backendWorkspaceRepository } from '@/features/backend-workspace/repository';
import type { BackendTree } from '@/features/backend-workspace/model';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import {
  genealogyImports,
  keepSource,
  shareFields,
  type ImportRequest,
  type ImportPlan,
  type SourceDisclosure,
  type TargetDisclosure,
} from './repository';

const labels = [
  'Họ và tên',
  'Giới tính',
  'Ngày sinh',
  'Ngày mất',
  'Ngày giỗ',
  'Tình trạng',
  'Chưa rõ tên',
  'Tiểu sử',
  'Quê quán',
  'Tên khác',
];
const defaultFields = shareFields.slice(0, 7);
type Send = (action: () => Promise<ImportRequest>) => void;
type Props = { clanId: number; trees: BackendTree[]; busy: boolean; send: Send };
const text = (form: FormData, key: string) => String(form.get(key) ?? '').trim();
const number = (form: FormData, key: string) => Number(text(form, key));
function fields(form: FormData) {
  return shareFields.filter((field) => field === 'fullName' || form.has(field));
}
function disclosure(form: FormData): SourceDisclosure {
  return {
    fields: fields(form),
    evidenceIds: form.getAll('evidence').map(Number),
    excludedMemberIds: form.getAll('exclude').map(Number),
  };
}
function submit(event: FormEvent<HTMLFormElement>, action: (data: FormData) => void) {
  event.preventDefault();
  action(new FormData(event.currentTarget));
}
function Fields({ selected = defaultFields }: { selected?: readonly string[] }) {
  return (
    <fieldset className="genealogy-import-options">
      <legend>Thông tin được chia sẻ</legend>
      {shareFields.map((field, index) => (
        <label key={field}>
          <input
            type="checkbox"
            name={field}
            defaultChecked={field === 'fullName' || selected.includes(field)}
            disabled={field === 'fullName'}
          />{' '}
          {labels[index]}
        </label>
      ))}
    </fieldset>
  );
}
function useBranches(treeId: number, scope: string) {
  return useQuery({
    queryKey: ['genealogy-import-branches', scope, treeId],
    enabled: treeId > 0,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const first = await branchesRepository.list(treeId, { page: 0, size: 100 }, signal);
      const all = [...first.content];
      for (let page = 1; page < first.totalPages; page++) {
        all.push(...(await branchesRepository.list(treeId, { page, size: 100 }, signal)).content);
      }
      return all;
    },
  });
}
async function pages<T>(load: (page: number) => Promise<{ content: T[]; totalPages: number }>) {
  const first = await load(0),
    rows = [...first.content];
  for (let page = 1; page < first.totalPages; page++) rows.push(...(await load(page)).content);
  return rows;
}
function NameFilter({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="field">
      {label}
      <span className="api-picker-box">
        <Search size={17} aria-hidden="true" />
        <input
          className="api-picker-input"
          type="search"
          placeholder="Gõ tên có dấu hoặc không dấu"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
        />
      </span>
    </label>
  );
}
type Person = NonNullable<ImportRequest['manifest']>['sourcePeople'][number];
function PersonSelect({
  label,
  people,
  value,
  onChange,
}: {
  label: string;
  people: Person[];
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="import-person-picker">
      <MemberPicker
        label={label}
        required
        value={value || null}
        onChange={(id) => onChange(id ?? 0)}
        people={people
          .filter((p) => !p.unavailable)
          .map((p) => ({ id: p.id, fullName: p.fullName || 'Chưa rõ tên', archived: false }))}
        details={(node) => 'Hồ sơ #' + node.id}
      />
      {people.length <= 12 && (
        <div className="import-person-cards" aria-label={label + ' — chọn nhanh'}>
          {people
            .filter((p) => !p.unavailable)
            .map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={value === p.id}
                onClick={() => onChange(p.id)}
              >
                <Avatar name={p.fullName || 'Chưa rõ tên'} size="sm" />
                <span>
                  {p.fullName || 'Chưa rõ tên'}
                  <small>
                    {p.birthDate ? 'Sinh ' + formatGenealogyDate(p.birthDate) : 'Chưa rõ năm sinh'}{' '}
                    · #{p.id}
                  </small>
                </span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
function SourceChoices({
  tree,
  branch,
  clan,
  item,
}: {
  tree: number;
  branch: number;
  clan: number;
  item?: ImportRequest;
}) {
  const saved = item?.manifest?.sourceDisclosure;
  const [term, setTerm] = useState('');
  const [excluded, setExcluded] = useState(saved?.excludedMemberIds ?? []);
  const q = useQuery({
    queryKey: ['import-source-list', tree, branch, clan, item?.id, item?.version],
    gcTime: 0,
    enabled: !!tree,
    queryFn: async ({ signal }) => {
      const members = branch
        ? (await branchesRepository.expandBranchGraph(tree, branch, { depth: 20 }, signal)).graph
            .nodes
        : (
            await pages((page) =>
              backendWorkspaceRepository.clanMembers(clan, '', page, tree, signal),
            )
          )
            .filter((r) => r.treeId === tree)
            .map((r) => r.member);
      const allowed = item?.manifest
        ? new Set([
            ...item.manifest.sourcePeople.map((p) => p.id),
            ...(saved?.excludedMemberIds ?? []),
          ])
        : null;
      const names = new Map(
        members
          .filter((p) => !p.archived && (!allowed || allowed.has(p.id)))
          .map((p) => [p.id, p.fullName]),
      );
      return {
        names,
        evidence: await pages((page) => genealogyRepository.evidence(tree, page, signal)),
      };
    },
  });
  if (!tree) return null;
  if (!q.data)
    return (
      <>
        {q.isError ? (
          <WorkspaceProblem compact error={q.error} retry={() => void q.refetch()} />
        ) : (
          <p role="status">Đang tải hồ sơ và tư liệu…</p>
        )}
      </>
    );
  const evidence = q.data.evidence.filter(
    (e) => q.data.names.has(e.memberId) && !excluded.includes(e.memberId),
  );
  return (
    <>
      <p role="status">Đã chọn {q.data.names.size - excluded.length} hồ sơ để chuyển.</p>
      <details>
        <summary>Tùy chỉnh thông tin chia sẻ</summary>
        <input type="hidden" name="optionsReady" value="yes" />
        <fieldset className="genealogy-import-options">
          <legend>Người không chuyển</legend>
          <NameFilter label="Lọc hồ sơ nguồn" value={term} onChange={setTerm} />
          {!Array.from(q.data.names.values()).some((name) =>
            folded(name).includes(folded(term)),
          ) && <p>Không tìm thấy hồ sơ phù hợp.</p>}
          {excluded.map((id) => (
            <input key={id} type="hidden" name="exclude" value={id} />
          ))}
          <div className="import-choice-list">
            {Array.from(q.data.names)
              .filter(([, name]) => folded(name).includes(folded(term)))
              .map(([id, name]) => (
                <label key={id} className="import-choice-row">
                  <input
                    type="checkbox"
                    value={id}
                    checked={excluded.includes(id)}
                    onChange={(e) =>
                      setExcluded(
                        e.target.checked ? [...excluded, id] : excluded.filter((i) => i !== id),
                      )
                    }
                  />{' '}
                  <span aria-hidden="true">
                    <Avatar name={name} size="sm" />
                  </span>
                  <strong>{name}</strong>
                </label>
              ))}
          </div>
        </fieldset>
        <fieldset className="genealogy-import-options">
          <legend>Tư liệu cho phép đối chiếu</legend>
          {!evidence.length && <p>Chưa có tư liệu trong các hồ sơ được chia sẻ.</p>}
          <div className="import-choice-list">
            {evidence.map((e) => (
              <label key={e.id} className="import-choice-row">
                <input
                  type="checkbox"
                  name="evidence"
                  value={e.id}
                  defaultChecked={saved?.evidenceIds.includes(e.id)}
                />{' '}
                <FileText size={20} aria-hidden="true" />
                <span>
                  <strong>{e.title}</strong> <small>({q.data.names.get(e.memberId)})</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </details>
    </>
  );
}
function TreeOptions({ trees }: { trees: BackendTree[] }) {
  return (
    <>
      <option value="">Chọn cây gia phả</option>
      {trees.map((tree) => (
        <option key={tree.id} value={tree.id}>
          {tree.name}
        </option>
      ))}
    </>
  );
}
export function NewImport({ clanId, trees, busy, send }: Props) {
  const [targetClan, setTargetClan] = useState(0);
  const [treeId, setTreeId] = useState(trees.length === 1 ? trees[0].id : 0);
  const [branch, setBranch] = useState(0);
  const branches = useBranches(treeId, String(clanId));
  return (
    <form
      className="genealogy-import-form"
      onSubmit={(event) =>
        submit(
          event,
          (form) =>
            form.has('optionsReady') &&
            form.has('targetClan') &&
            send(() =>
              genealogyImports.create(clanId, {
                ...disclosure(form),
                sourceTreeId: treeId,
                sourceBranchId: number(form, 'sourceBranch') || undefined,
                targetClanId: number(form, 'targetClan'),
              }),
            ),
        )
      }
    >
      <fieldset disabled={busy}>
        <legend>Gửi đề nghị nhập gia phả</legend>
        <label className="field">
          Cây muốn chuyển
          <select
            className="select"
            required
            value={treeId || ''}
            onChange={(event) => {
              setTreeId(Number(event.target.value));
              setBranch(0);
            }}
          >
            <TreeOptions trees={trees} />
          </select>
        </label>
        <label className="field">
          Bạn muốn chuyển gì?
          <select
            className="select"
            key={treeId}
            name="sourceBranch"
            onChange={(e) => setBranch(Number(e.target.value))}
          >
            <option value="">Toàn bộ cây</option>
            {branches.data
              ?.filter((b) => b.rootMemberId && b.status === 'ACTIVE')
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
        </label>
        {branches.isFetching && <p role="status">Đang tải danh sách chi…</p>}
        {branches.isError && (
          <WorkspaceProblem compact error={branches.error} retry={() => void branches.refetch()} />
        )}
        <RecipientPicker clanId={clanId} onSelect={setTargetClan} />
        <p>
          Chia sẻ thông tin cơ bản về tên, giới tính, ngày sinh, ngày mất và tình trạng. Tiểu sử,
          quê quán và tên khác chỉ gửi khi bạn chọn thêm.
        </p>
        <details>
          <summary>Chọn thêm thông tin cá nhân</summary>
          <Fields />
        </details>
        <SourceChoices key={treeId + '-' + branch} tree={treeId} branch={branch} clan={clanId} />
        <label className="field">
          <input required type="checkbox" /> Tôi đồng ý chia sẻ phạm vi và dữ kiện đã chọn với chủ
          dòng họ nhận.
        </label>
        <button
          className="button button-primary"
          disabled={!targetClan || !treeId || branches.isFetching || branches.isError}
        >
          Gửi đề nghị
        </button>
      </fieldset>
    </form>
  );
}
export function SourceSharing({
  item,
  clanId,
  busy,
  send,
}: Omit<Props, 'trees'> & { item: ImportRequest }) {
  const saved = item.manifest?.sourceDisclosure;
  return (
    <form
      className="genealogy-import-form"
      onSubmit={(event) =>
        submit(
          event,
          (form) =>
            form.has('optionsReady') &&
            send(() => genealogyImports.discloseSource(item, clanId, disclosure(form))),
        )
      }
    >
      <fieldset disabled={busy}>
        <legend>Cập nhật chia sẻ nguồn</legend>
        <p>Lưu lại phạm vi sẽ xóa kế hoạch và hai xác nhận hiện tại.</p>
        <Fields selected={saved?.fields} />
        <SourceChoices
          key={item.id + '-' + item.version}
          tree={item.sourceTreeId}
          branch={0}
          clan={clanId}
          item={item}
        />
        <label className="field">
          <input required type="checkbox" /> Tôi xác nhận chia sẻ lại dữ kiện đã chọn.
        </label>
        <button className="button button-secondary">Lưu chia sẻ nguồn</button>
      </fieldset>
    </form>
  );
}
export function TargetSharing({
  item,
  clanId,
  trees,
  busy,
  send,
}: Props & { item: ImportRequest }) {
  const [treeId, setTreeId] = useState(item.targetTreeId ?? (trees.length === 1 ? trees[0].id : 0));
  const [term, setTerm] = useState('');
  const [selected, setSelected] = useState(item.manifest?.targetPeople ?? []);
  const evidence = useQuery({
    queryKey: ['genealogy-import-target-evidence', clanId, treeId],
    enabled: treeId > 0 && selected.length > 0,
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => pages((page) => genealogyRepository.evidence(treeId, page, signal)),
  });
  const choices = evidence.data?.filter((e) => selected.some((p) => p.id === e.memberId)) ?? [];
  const matches = useQuery({
    queryKey: ['genealogy-import-target-members', clanId, treeId],
    enabled: treeId > 0,
    gcTime: 0,
    queryFn: ({ signal }) =>
      pages((page) => backendWorkspaceRepository.clanMembers(clanId, '', page, treeId, signal)),
  });
  const visible = matches.data?.filter(
    (p) =>
      p.treeId === treeId && !p.member.archived && folded(p.member.fullName).includes(folded(term)),
  );
  return (
    <form
      className="genealogy-import-form"
      onSubmit={(event) =>
        submit(event, (form) => {
          if (
            !treeId ||
            !selected.length ||
            evidence.isFetching ||
            (evidence.isError && item.manifest?.targetDisclosure?.evidenceIds.length)
          )
            return;
          const draft: TargetDisclosure = {
            targetTreeId: treeId,
            memberIds: selected.map((p) => p.id),
            fields: fields(form),
            evidenceIds: form.getAll('evidence').map(Number),
          };
          send(() => genealogyImports.discloseTarget(item, clanId, draft));
        })
      }
    >
      <fieldset disabled={busy}>
        <legend>Cây nhận và hồ sơ cho đối chiếu</legend>
        <label className="field">
          Cây nhận
          <select
            className="select"
            aria-label="Cây nhận"
            required
            value={treeId || ''}
            onChange={(event) => {
              setTreeId(Number(event.target.value));
              setSelected([]);
              setTerm('');
            }}
          >
            <TreeOptions trees={trees} />
          </select>
        </label>
        <NameFilter label="Tìm hồ sơ trong cây nhận" value={term} onChange={setTerm} />
        {matches.isFetching && <p role="status">Đang tìm hồ sơ…</p>}
        {matches.isError && (
          <WorkspaceProblem compact error={matches.error} retry={() => void matches.refetch()} />
        )}
        {visible && !visible.length && <p>Không tìm thấy hồ sơ.</p>}
        {visible?.map(({ member }) => (
          <button
            type="button"
            className="button button-secondary"
            key={member.id}
            disabled={selected.some((p) => p.id === member.id)}
            onClick={() => setSelected([...selected, member])}
          >
            Chọn {member.fullName} (#{member.id})
          </button>
        ))}
        <p>Hồ sơ sẽ chia sẻ với bên nguồn</p>
        {!selected.length && <p>Chưa chọn hồ sơ đối chiếu.</p>}
        {selected.map((p) => (
          <button
            type="button"
            className="button button-secondary"
            key={p.id}
            onClick={() => setSelected(selected.filter((candidate) => candidate.id !== p.id))}
          >
            Bỏ {p.fullName} (#{p.id})
          </button>
        ))}
        <Fields
          selected={
            item.manifest?.targetDisclosure?.fields ?? item.manifest?.sourceDisclosure.fields
          }
        />
        {selected.length > 0 && (
          <fieldset className="genealogy-import-options">
            <legend>Tư liệu đích cho phép đối chiếu</legend>
            {evidence.isPending ? (
              <p role="status">Đang tìm tư liệu…</p>
            ) : evidence.isError ? (
              <WorkspaceProblem
                compact
                error={evidence.error}
                retry={() => void evidence.refetch()}
              />
            ) : !choices.length ? (
              <p>Chưa có tư liệu gắn với hồ sơ đã chọn.</p>
            ) : (
              choices.map((e) => (
                <label key={e.id} className="import-choice-row">
                  <input
                    name="evidence"
                    type="checkbox"
                    value={e.id}
                    defaultChecked={item.manifest?.targetDisclosure?.evidenceIds.includes(e.id)}
                  />
                  {e.title} · {selected.find((p) => p.id === e.memberId)?.fullName}
                </label>
              ))
            )}
          </fieldset>
        )}
        <label className="field">
          <input required type="checkbox" /> Tôi đồng ý cho chủ dòng họ nguồn đối chiếu các hồ sơ và
          dữ kiện trên.
        </label>
        <button
          className="button button-primary"
          disabled={
            !selected.length ||
            evidence.isFetching ||
            (evidence.isError && Boolean(item.manifest?.targetDisclosure?.evidenceIds.length))
          }
        >
          Tiếp tục chọn cách ghép
        </button>
      </fieldset>
    </form>
  );
}

export function PlanForm({
  item,
  clanId,
  busy,
  send,
}: Omit<Props, 'trees'> & { item: ImportRequest }) {
  const manifest = item.manifest!;
  const [kind, setKind] = useState<ImportPlan['connection']['type']>(
    item.plan?.connection.type === 'FOREST'
      ? 'UNRESOLVED'
      : (item.plan?.connection.type ?? 'UNRESOLVED'),
  );
  const [customRoot, setCustomRoot] = useState<number | null>(
    item.plan && item.plan.branch.rootSourceMemberId !== item.plan.connection.sourceId
      ? item.plan.branch.rootSourceMemberId
      : null,
  );
  const [editingRoot, setEditingRoot] = useState(false);
  const [from, setFrom] = useState(
    item.plan?.connection.sourceId ??
      (manifest.sourcePeople.length === 1 ? manifest.sourcePeople[0].id : 0),
  );
  const root = customRoot ?? from;
  const [to, setTo] = useState(
    item.plan?.connection.targetId ??
      (manifest.targetPeople.length === 1 ? manifest.targetPeople[0].id : 0),
  );
  const [existing, setExisting] = useState(!!(item.plan && 'existingBranchId' in item.plan.branch));
  const branches = useBranches(item.targetTreeId ?? 0, String(clanId));
  const candidates = useQuery({
    queryKey: ['genealogy-import-candidates', clanId, item.id, item.version],
    queryFn: ({ signal }) => genealogyImports.candidates(item.id, signal),
    gcTime: 0,
  });
  const targetIds = new Set(manifest.targetPeople.map((p) => p.id));
  const sourceNames = new Map(manifest.sourcePeople.map((p) => [p.id, p.fullName]));
  const targetNames = new Map(manifest.targetPeople.map((p) => [p.id, p.fullName]));
  const [nameEdited, setNameEdited] = useState(false);
  const [branchName, setBranchName] = useState(
    item.plan && 'name' in item.plan.branch
      ? item.plan.branch.name
      : root
        ? 'Chi ' + (sourceNames.get(root) ?? '')
        : '',
  );
  useEffect(() => {
    if (!nameEdited && !(item.plan && 'name' in item.plan.branch)) {
      setBranchName(root ? 'Chi ' + (sourceNames.get(root) ?? '') : '');
    }
  }, [root, nameEdited, item.plan]);
  const pairs = candidates.data ?? [];
  const availableEvidence = [
    ...new Set([
      ...manifest.sourceDisclosure.evidenceIds,
      ...(manifest.targetDisclosure?.evidenceIds ?? []),
    ]),
  ];
  const same = kind === 'SAME_PERSON';
  const blocked = pairs.some((pair) => !targetIds.has(pair.targetId));
  const missingFields = manifest.sourceDisclosure.fields.some(
    (field) => !manifest.targetDisclosure?.fields.includes(field),
  );
  return (
    <form
      className="genealogy-import-form"
      onSubmit={(event) =>
        submit(event, (form) => {
          const evidenceIds = form.getAll('connectionEvidence').map(Number);
          const pair = { sourceId: from, targetId: to };
          const connection: ImportPlan['connection'] =
            kind === 'SAME_PERSON'
              ? { ...pair, type: kind, evidenceIds }
              : kind === 'PARENT_CHILD'
                ? {
                    ...pair,
                    type: kind,
                    evidenceIds,
                    kind: text(form, 'parentKind') as 'BIOLOGICAL' | 'ADOPTIVE' | 'LEGAL',
                    role: text(form, 'parentRole') as 'FATHER' | 'MOTHER' | 'UNSPECIFIED',
                  }
                : { ...pair, type: kind, note: text(form, 'note') };
          const branch: ImportPlan['branch'] = existing
            ? { rootSourceMemberId: root, existingBranchId: number(form, 'branchId') }
            : {
                rootSourceMemberId: root,
                name: text(form, 'branchName'),
                parentBranchId: number(form, 'branchId') || undefined,
              };
          const members: ImportPlan['members'] = manifest.sourcePeople.map((person) =>
            same && person.id === from
              ? {
                  sourceId: person.id,
                  targetId: to,
                  fields: Object.fromEntries(
                    manifest.sourceDisclosure.fields.map((field) => [
                      field,
                      { take: 'TARGET' as const },
                    ]),
                  ),
                }
              : { sourceId: person.id },
          );
          const distinctPairs = pairs
            .filter((p) => !(same && p.sourceId === from && p.targetId === to))
            .map((p) => ({
              ...p,
              reason: text(form, 'distinct-' + p.sourceId + '-' + p.targetId),
            }));
          send(() =>
            genealogyImports.plan(item, clanId, {
              connection,
              branch,
              members,
              distinctPairs,
              visibility: text(form, 'visibility') === 'RESTRICTED' ? 'RESTRICTED' : 'MEMBERS_ONLY',
              dependencies: keepSource as ImportPlan['dependencies'],
            }),
          );
        })
      }
    >
      <fieldset disabled={busy}>
        <legend>Chọn hai người và quan hệ để ghép</legend>
        <p>
          Chọn một người ở gia phả của bạn và một người trong gia phả được gửi. Bản minh họa bên
          dưới thay đổi theo lựa chọn.
        </p>
        <div className="import-connection" aria-label="Hai người sẽ được ghép">
          <p>
            <strong>{sourceNames.get(from) || 'Chọn người được chuyển'}</strong>
            <span>Bên gửi</span>
          </p>
          <span aria-hidden="true">↔</span>
          <p>
            <strong>{targetNames.get(to) || 'Chọn người trên cây của bạn'}</strong>
            <span>Bên nhận</span>
          </p>
        </div>
        <PersonSelect
          label="Người được chuyển"
          people={manifest.sourcePeople}
          value={from}
          onChange={setFrom}
        />
        <PersonSelect
          label="Người trên cây của bạn"
          people={manifest.targetPeople}
          value={to}
          onChange={setTo}
        />
        <fieldset className="import-kind-choices">
          <legend>Hai người này có quan hệ gì?</legend>
          {(
            [
              [
                'PARENT_CHILD',
                'Cha/mẹ – con',
                'Người trên gia phả của bạn là cha hoặc mẹ của người được gửi.',
              ],
              [
                'SAME_PERSON',
                'Cùng một người',
                'Hai hồ sơ ghi cùng một người. Dùng lại hồ sơ trên gia phả của bạn.',
              ],
              [
                'UNRESOLVED',
                'Chưa rõ quan hệ',
                'Nhập phần được gửi và giữ hai nhánh riêng cho đến khi có căn cứ.',
              ],
            ] as const
          ).map(([value, title, description]) => (
            <label key={value} className="import-kind-card">
              <input
                type="radio"
                name="connectionKind"
                value={value}
                checked={kind === value}
                onChange={() => setKind(value)}
              />
              <span>
                <strong>{title}</strong>
                <small>{description}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <DraftConnectionDiagram
          item={item}
          sourceId={from}
          targetId={to}
          kind={kind}
          onSource={setFrom}
          onTarget={setTo}
        />
        {kind === 'UNRESOLVED' ? (
          <label className="field">
            Ghi chú quan hệ
            <textarea
              className="textarea"
              name="note"
              required
              maxLength={1000}
              defaultValue={item.plan?.connection.type === kind ? item.plan.connection.note : ''}
            />
          </label>
        ) : (
          <fieldset className="genealogy-import-options">
            <legend>Tư liệu chứng minh điểm nối</legend>
            {!availableEvidence.length && (
              <p>Cần chia sẻ tư liệu ở phần cấp phạm vi trước khi chọn cách nối này.</p>
            )}
            {availableEvidence.map((evidenceId) => (
              <label key={evidenceId}>
                <input
                  type="checkbox"
                  name="connectionEvidence"
                  value={evidenceId}
                  defaultChecked={
                    item.plan?.connection.type !== 'UNRESOLVED' &&
                    item.plan?.connection.type !== 'FOREST' &&
                    item.plan?.connection.evidenceIds.includes(evidenceId)
                  }
                />{' '}
                Tư liệu #{evidenceId}
              </label>
            ))}
          </fieldset>
        )}
        {same && (
          <p>
            Giữ dữ kiện hồ sơ đích cho người được dùng lại. Các hồ sơ nguồn khác sẽ nhận mã mới.
          </p>
        )}
        {same && missingFields && (
          <p role="alert">Hãy cấp đủ các trường tương ứng ở cây nhận trước khi dùng lại hồ sơ.</p>
        )}
        {kind === 'PARENT_CHILD' && (
          <>
            <p>
              <strong>{targetNames.get(to) || 'Người trên gia phả của bạn'}</strong> là cha hoặc mẹ
              của <strong>{sourceNames.get(from) || 'người bên gửi'}</strong>.
            </p>
            <label className="field">
              Loại cha mẹ – con
              <select
                className="select"
                name="parentKind"
                defaultValue={item.plan?.connection.type === kind ? item.plan.connection.kind : ''}
                required
              >
                <option value="" disabled>
                  Chọn loại quan hệ
                </option>
                <option value="ADOPTIVE">Nuôi</option>
                <option value="BIOLOGICAL">Ruột</option>
                <option value="LEGAL">Pháp lý</option>
              </select>
            </label>
            <label className="field">
              Người trên cây của bạn là
              <select
                className="select"
                name="parentRole"
                defaultValue={
                  item.plan?.connection.type === kind ? item.plan.connection.role : 'UNSPECIFIED'
                }
              >
                <option value="UNSPECIFIED">Chưa ghi vai trò</option>
                <option value="FATHER">Cha</option>
                <option value="MOTHER">Mẹ</option>
              </select>
            </label>
          </>
        )}
        <div>
          <p role="status" aria-label="Người gốc của chi sau nhập">
            Người gốc của chi sau nhập{' '}
            <strong>{sourceNames.get(root) || 'Chưa chọn người được chuyển'}</strong>.
          </p>
          <p className="muted">
            {customRoot === null
              ? 'Mặc định dùng người bên gửi vừa chọn. Khi bạn đổi người được chuyển, người gốc sẽ đổi theo.'
              : 'Đang dùng người gốc bạn chọn riêng.'}
          </p>
          <div className="inline-actions">
            <button
              type="button"
              className="button button-secondary"
              disabled={!from}
              aria-expanded={editingRoot}
              onClick={() => setEditingRoot(!editingRoot)}
            >
              {editingRoot ? 'Đóng chọn người gốc' : 'Đổi người gốc'}
            </button>
            {customRoot !== null && (
              <button
                type="button"
                className="button button-ghost"
                onClick={() => {
                  setCustomRoot(null);
                  setEditingRoot(false);
                }}
              >
                Dùng người đang chuyển
              </button>
            )}
          </div>
          {editingRoot && (
            <PersonSelect
              label="Chọn người gốc khác"
              people={manifest.sourcePeople}
              value={root}
              onChange={setCustomRoot}
            />
          )}
        </div>
        {!existing && (
          <label className="field">
            Tên chi mới
            <input
              className="input"
              name="branchName"
              required
              maxLength={120}
              value={branchName}
              onChange={(event) => {
                setNameEdited(true);
                setBranchName(event.target.value);
              }}
              placeholder={
                root ? 'Chi ' + (sourceNames.get(root) ?? '') : 'Nhập tên chi sau khi ghép'
              }
            />
          </label>
        )}
        <details open={existing}>
          <summary>Tùy chỉnh chi và quyền xem</summary>
          <label className="field">
            <input
              type="checkbox"
              checked={existing}
              onChange={(e) => setExisting(e.target.checked)}
            />{' '}
            Nhập vào chi đã có cùng người gốc
          </label>
          <label className="field">
            {existing ? 'Chi hiện có' : 'Chi cha (nếu có)'}
            <select
              className="select"
              key={String(existing)}
              name="branchId"
              required={existing}
              defaultValue={
                item.plan
                  ? (('existingBranchId' in item.plan.branch
                      ? item.plan.branch.existingBranchId
                      : item.plan.branch.parentBranchId) ?? '')
                  : ''
              }
            >
              <option value="">{existing ? 'Chọn chi' : 'Không có chi cha'}</option>
              {branches.data
                ?.filter((b) => b.status === 'ACTIVE')
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </select>
          </label>
          {branches.isError && (
            <WorkspaceProblem
              error={branches.error}
              compact
              retry={() => void branches.refetch()}
            />
          )}
          <label className="field">
            Hiển thị hồ sơ và quan hệ mới
            <select
              className="select"
              name="visibility"
              defaultValue={item.plan?.visibility ?? 'MEMBERS_ONLY'}
            >
              <option value="MEMBERS_ONLY">Thành viên dòng họ</option>
              <option value="RESTRICTED">Hạn chế</option>
            </select>
          </label>
        </details>
        {candidates.isPending && <p role="status">Đang đối chiếu tên trùng…</p>}
        {candidates.isError && (
          <WorkspaceProblem
            compact
            error={candidates.error}
            retry={() => void candidates.refetch()}
          />
        )}
        {blocked && (
          <p role="alert">
            Có hồ sơ trùng tên ngoài phạm vi. Chọn thêm hồ sơ tại phần chia sẻ đích:{' '}
            {pairs
              .filter((p) => !targetIds.has(p.targetId))
              .map((p) => '#' + p.targetId)
              .join(', ')}
            .
          </p>
        )}
        {pairs
          .filter(
            (p) => targetIds.has(p.targetId) && !(same && p.sourceId === from && p.targetId === to),
          )
          .map((p) => (
            <label key={p.sourceId + ':' + p.targetId}>
              Lý do xác định {sourceNames.get(p.sourceId)} (#{p.sourceId}) và{' '}
              {targetNames.get(p.targetId)} (#{p.targetId}) là hai người khác nhau
              <input
                className="input"
                name={'distinct-' + p.sourceId + '-' + p.targetId}
                required
                maxLength={1000}
              />
            </label>
          ))}
        <button
          className="button button-primary"
          disabled={
            !from ||
            !to ||
            !root ||
            !candidates.isSuccess ||
            blocked ||
            (same && missingFields) ||
            (kind !== 'UNRESOLVED' && !availableEvidence.length)
          }
        >
          Lưu kế hoạch và xem trước
        </button>
      </fieldset>
    </form>
  );
}
