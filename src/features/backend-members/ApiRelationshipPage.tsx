import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, Download, GitFork, Info, Search, UserRound } from 'lucide-react';
import { Avatar, Badge, EmptyState, PageHeading } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { backendWorkspaceRepository } from '@/features/backend-workspace/repository';
import type {
  BackendGraph,
  BackendNode,
  KinshipVocabulary,
} from '@/features/backend-workspace/model';
import { familyOf } from '@/features/backend-genealogy/family-layout';
import { lifeYears, traceLineage } from '@/features/backend-genealogy/lineage';
import type { TreeGenerations } from '@/features/backend-genealogy/generations';
import { useTreeFacts } from './queries';
import { MemberPicker, foldVietnamese } from './MemberPicker';
import { TreeMissing } from './TreeMissing';
import { lifeStatusText, lifeTone } from './labels';
import {
  descendantLevels,
  descentPath,
  missingFactTexts,
  readableKinship,
  relativeGeneration,
  stepLabel,
  walkOf,
} from './kinship-text';
import '@/features/genealogy/genealogy.css';
import '@/features/members/members.css';
import './api-members.css';

type Facts = { graph: BackendGraph; generations: TreeGenerations; byId: Map<number, BackendNode> };

const idParam = (value: string | null) =>
  value && /^[1-9]\d{0,15}$/.test(value) ? Number(value) : null;

type KinshipAnswer = Awaited<ReturnType<typeof backendWorkspaceRepository.kinship>>;
/** Current relations before historical ones, then the shortest walk first. */
function rankRelations(answer: KinshipAnswer | undefined) {
  const temporal = (state?: string | null) =>
    state === 'HISTORICAL' || state === 'INACTIVE' ? 1 : 0;
  const length = (relation: KinshipAnswer['relations'][number]) =>
    Math.min(99, ...relation.paths.map((path) => walkOf(path).length));
  return [...(answer?.relations ?? [])].sort(
    (a, b) => temporal(a.temporalState) - temporal(b.temporalState) || length(a) - length(b),
  );
}

export function ApiRelationshipPage() {
  const { tree, trees, setTreeId, clan } = useActiveClan();
  const [params, setParams] = useSearchParams();
  const generationsView = params.get('view') === 'generations';
  const viewGlide = useGlide<HTMLDivElement>(generationsView);
  const facts = useTreeFacts(tree?.id);
  if (!tree) return <TreeMissing title="Tra xưng hô" />;
  const switchView = (generations: boolean) => {
    const next = new URLSearchParams(params);
    if (generations) next.set('view', 'generations');
    else next.delete('view');
    setParams(next);
  };
  return (
    <div className="relationship-page">
      <PageHeading
        title={generationsView ? 'Tra cứu Đời & Thế hệ' : 'Tra xưng hô'}
        description={
          generationsView
            ? 'Tìm thành viên theo Đời và xác định vị trí trên tuyến gia phả đã ghi nhận.'
            : 'Tra cứu mọi quan hệ gia đình đã ghi nhận giữa hai thành viên trong gia phả.'
        }
        actions={
          <div ref={viewGlide.ref} className="relationship-view-tabs">
            <button type="button" aria-pressed={!generationsView} onClick={() => switchView(false)}>
              Quan hệ giữa hai người
            </button>
            <button type="button" aria-pressed={generationsView} onClick={() => switchView(true)}>
              Tra cứu Đời & Thế hệ
            </button>
            {viewGlide.pill}
          </div>
        }
      />
      <div className="api-relationship-scope-bar">
        <p className="relationship-scope">
          Phạm vi: {clan.name}
          {trees.length > 1 ? ` · Cây “${tree.name}”` : ''}
        </p>
        {trees.length > 1 && (
          <label className="api-members-tree-switch is-inline">
            <GitFork size={15} aria-hidden="true" />
            <span className="sr-only">Đổi cây gia phả</span>
            <select
              className="select"
              value={tree.id}
              onChange={(event) => {
                setTreeId(Number(event.target.value));
                const next = new URLSearchParams(params);
                next.delete('from');
                next.delete('to');
                setParams(next, { replace: true });
              }}
            >
              {trees.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {facts.isPending ? (
        <WorkspaceSkeleton rows={3} label="Đang tải cây gia phả…" />
      ) : facts.isError ? (
        <WorkspaceProblem
          error={facts.error}
          scope="cây gia phả"
          retry={() => void facts.refetch()}
        />
      ) : !facts.facts?.graph.nodes.length ? (
        <EmptyState
          title="Chưa có thành viên"
          description="Cây gia phả chưa có hồ sơ nào để tra cứu."
          action={
            <Link className="button button-primary" to="/members">
              Về danh sách thành viên
            </Link>
          }
        />
      ) : generationsView ? (
        <GenerationLookup facts={facts.facts} />
      ) : (
        <TwoPeople facts={facts.facts} treeId={tree.id} />
      )}
    </div>
  );
}

function TwoPeople({ facts, treeId }: { facts: Facts; treeId: number }) {
  const { userId } = useActiveClan();
  const [params, setParams] = useSearchParams();
  const requestedFrom = idParam(params.get('from'));
  const requestedTo = idParam(params.get('to'));
  const [fromId, setFromId] = useState(requestedFrom);
  const [toId, setToId] = useState(requestedTo);
  useEffect(() => {
    setFromId(requestedFrom);
    setToId(requestedTo);
  }, [requestedFrom, requestedTo]);
  const known = (id: number | null) => id !== null && facts.byId.has(id);
  const submitted =
    known(requestedFrom) && known(requestedTo) && fromId === requestedFrom && toId === requestedTo;
  const same = submitted && requestedFrom === requestedTo;
  const [vocabulary, setVocabulary] = useState<KinshipVocabulary | ''>('');
  const primary = useQuery({
    queryKey: ['api', userId, 'kinship', treeId, requestedFrom, requestedTo, 'FAMILY', vocabulary],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      backendWorkspaceRepository.kinship(
        treeId,
        {
          fromMemberId: requestedFrom!,
          toMemberId: requestedTo!,
          asOf: '',
          kinshipVocabulary: vocabulary || undefined,
        },
        signal,
      ),
    retry: false,
    staleTime: 60_000,
    enabled: submitted && !same,
  });
  const error = primary.error;
  const answer = submitted && !same && !error ? primary.data : undefined;
  const loading = primary.isFetching;
  const people = useMemo(() => {
    const map = new Map(facts.byId);
    answer?.pathNodes.forEach((node) => map.set(node.id, map.get(node.id) ?? node));
    return map;
  }, [answer, facts.byId]);
  const from = requestedFrom ? people.get(requestedFrom) : undefined;
  const to = requestedTo ? people.get(requestedTo) : undefined;
  const relations = useMemo(() => rankRelations(answer), [answer]);
  const best = relations[0];
  const walk = best?.paths.length
    ? walkOf([...best.paths].sort((a, b) => walkOf(a).length - walkOf(b).length)[0]!)
        .map((id) => people.get(id))
        .filter((node): node is BackendNode => Boolean(node))
    : [];
  // How the first person calls each one along the path: the server's own answer for each pair
  // (the last one is the result above), asked the same way as the result.
  const between = walk.slice(1, -1);
  const callsAlong = useQueries({
    queries: between.map((person) => ({
      queryKey: ['api', userId, 'kinship', treeId, requestedFrom, person.id, 'FAMILY', vocabulary],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        backendWorkspaceRepository.kinship(
          treeId,
          {
            fromMemberId: requestedFrom!,
            toMemberId: person.id,
            asOf: '',
            kinshipVocabulary: vocabulary || undefined,
          },
          signal,
        ),
      enabled: requestedFrom !== null,
      retry: false,
      staleTime: 60_000,
    })),
  });
  const callAlong = (index: number) => {
    if (index === 0) return '';
    if (index === walk.length - 1) return callsTo;
    const relation = rankRelations(callsAlong[index - 1]?.data)[0];
    return relation ? readableKinship(relation.fromCallsTo, walk[index]) : '';
  };
  const generation = (id: number) => facts.generations.of.get(id);
  const submit = (next: { from?: number | null; to?: number | null }) => {
    const query = new URLSearchParams(params);
    const f = next.from === undefined ? fromId : next.from;
    const t = next.to === undefined ? toId : next.to;
    if (f) query.set('from', String(f));
    else query.delete('from');
    if (t) query.set('to', String(t));
    else query.delete('to');
    query.delete('mode');
    setParams(query);
  };
  const compare = (person: BackendNode) => {
    const { parents } = familyOf(facts.graph, person.id);
    const father = parents.find(
      (p) => p.edge.role === 'FATHER' || (p.edge.role !== 'MOTHER' && p.node.gender === 'MALE'),
    );
    const mother = parents.find(
      (p) => p.edge.role === 'MOTHER' || (p.edge.role !== 'FATHER' && p.node.gender === 'FEMALE'),
    );
    return (
      <section className="relationship-comparison-person" key={person.id}>
        <h4>
          <Avatar name={person.fullName} size="sm" />
          {person.fullName}
        </h4>
        <dl>
          <div>
            <dt>Đời thứ</dt>
            <dd>{generation(person.id) ?? 'Chưa xác định'}</dd>
          </div>
          <div>
            <dt>Năm sinh – mất</dt>
            <dd>{lifeYears(person)}</dd>
          </div>
          <div>
            <dt>Tình trạng</dt>
            <dd>{lifeStatusText(person.lifeStatus)}</dd>
          </div>
          <div>
            <dt>Thân phụ</dt>
            <dd>{father?.node.fullName ?? 'Chưa ghi nhận'}</dd>
          </div>
          <div>
            <dt>Thân mẫu</dt>
            <dd>{mother?.node.fullName ?? 'Chưa ghi nhận'}</dd>
          </div>
        </dl>
      </section>
    );
  };
  const callsTo = best ? readableKinship(best.fromCallsTo, to) : '';
  const callsFrom = best ? readableKinship(best.toCallsFrom, from) : '';
  const missing = [...new Set(relations.flatMap((relation) => relation.missingFacts))];

  return (
    <>
      <form
        className="relationship-form card"
        onSubmit={(event) => {
          event.preventDefault();
          if (known(fromId) && known(toId)) submit({});
        }}
      >
        <h2>Chọn hai thành viên cần tra cứu</h2>
        <div className="relationship-fields">
          <MemberPicker
            variant="card"
            label="Người thứ nhất"
            value={fromId}
            onChange={setFromId}
            people={facts.graph.nodes}
            generations={facts.generations.of}
          />
          <button
            className="relationship-swap"
            type="button"
            aria-label="Đổi vị trí hai thành viên"
            title="Đổi vị trí"
            disabled={!fromId || !toId}
            onClick={() => {
              setFromId(toId);
              setToId(fromId);
              if (submitted) submit({ from: toId, to: fromId });
            }}
          >
            <ArrowLeftRight size={20} />
          </button>
          <MemberPicker
            variant="card"
            label="Người thứ hai"
            value={toId}
            onChange={setToId}
            people={facts.graph.nodes}
            generations={facts.generations.of}
          />
        </div>
        <div className="relationship-form-actions">
          <label className="field">
            Từ ngữ vùng miền
            <select
              className="select"
              value={vocabulary}
              onChange={(event) => setVocabulary(event.target.value as KinshipVocabulary | '')}
            >
              <option value="">Mặc định của cây</option>
              <option value="NORTHERN">Miền Bắc</option>
              <option value="CENTRAL">Miền Trung</option>
              <option value="SOUTHERN">Miền Nam</option>
            </select>
          </label>
          <div>
            <button
              className="button button-ghost"
              type="button"
              onClick={() => {
                setFromId(null);
                setToId(null);
                submit({ from: null, to: null });
              }}
            >
              Đặt lại
            </button>
            <button
              className="button button-primary"
              type="submit"
              disabled={!known(fromId) || !known(toId)}
            >
              <Search size={17} />
              Tìm quan hệ
            </button>
          </div>
        </div>
      </form>
      <div className="relationship-output" aria-live="polite">
        {same && from ? (
          <section className="relationship-result card">
            <div className="relationship-conclusion">
              <h3>Cùng một người</h3>
              <p>
                Hai lựa chọn cùng là hồ sơ <strong>{from.fullName}</strong>. Hãy chọn một người khác
                ở ô thứ hai.
              </p>
            </div>
          </section>
        ) : submitted && loading && !answer ? (
          <WorkspaceSkeleton rows={3} label="Đang tìm quan hệ…" />
        ) : submitted && error ? (
          <WorkspaceProblem
            error={error}
            scope="quan hệ giữa hai người"
            retry={() => void primary.refetch()}
          />
        ) : submitted && best && from && to ? (
          <section className="relationship-result card">
            <div className="relationship-result-head">
              <h2>Kết quả quan hệ</h2>
              <span>
                <i />
                Toàn bộ quan hệ gia đình
              </span>
            </div>
            <div className="relationship-conclusion">
              <h3>{callsTo.charAt(0).toUpperCase() + callsTo.slice(1)}</h3>
              {/* These are forms of address: a southern uncle says “con” to his nephew. */}
              <p>
                <strong>{from.fullName}</strong> gọi <strong>{to.fullName}</strong> là {callsTo}.
                {callsFrom && (
                  <>
                    {' '}
                    Ngược lại, {to.fullName} gọi {from.fullName} là {callsFrom}.
                  </>
                )}
              </p>
              <div className="inline-actions">
                <Badge tone="green">Quan hệ đã ghi nhận</Badge>
                {generation(from.id) && generation(from.id) === generation(to.id) && (
                  <Badge tone="neutral">Cùng Đời thứ {generation(from.id)}</Badge>
                )}
                {walk.length > 1 && <Badge tone="neutral">{walk.length - 1} liên kết</Badge>}
                {answer?.status === 'AMBIGUOUS' && (
                  <Badge tone="gold">Có dữ kiện chưa chắc chắn</Badge>
                )}
              </div>
            </div>
            {missing.length > 0 && (
              <ul className="api-kinship-notes">
                {missing.map((code) => (
                  <li key={code}>
                    <Info size={15} aria-hidden="true" />
                    {missingFactTexts[code] ??
                      'Một số dữ kiện còn thiếu nên cách gọi có thể chưa đầy đủ.'}
                  </li>
                ))}
              </ul>
            )}
            {walk.length > 1 && (
              <>
                <h3 className="relationship-section-title">
                  <GitFork size={20} />
                  Đường dẫn quan hệ
                </h3>
                <p className="relationship-path-note">
                  Mỗi bước ghi người kế tiếp là gì của người trước; “gọi là” là cách {from.fullName}{' '}
                  gọi người đó.
                </p>
                <div className="relationship-path-scroll">
                  {/* Drawn one step at a time like ink; a new result draws afresh. */}
                  <ol
                    className="relationship-path relationship-path--ink"
                    key={`${from.id}-${to.id}`}
                  >
                    {walk.map((person, index) => {
                      const call = callAlong(index);
                      return (
                        <li
                          key={`${person.id}-${index}`}
                          style={{ '--step': index } as CSSProperties}
                        >
                          {index > 0 && (
                            <span className="relationship-step-label">
                              {stepLabel(facts.graph, walk[index - 1]!, person)}
                              <span />
                            </span>
                          )}
                          <Link
                            className={`relationship-person${index === 0 || index === walk.length - 1 ? ' relationship-person-end' : ''}`}
                            to={`/members/${person.id}`}
                          >
                            <strong>{person.fullName}</strong>
                            <small>
                              {generation(person.id) ? `Đời thứ ${generation(person.id)} · ` : ''}
                              {lifeYears(person)}
                            </small>
                            {index === 0 ? (
                              <span className="relationship-calls is-self">Người thứ nhất</span>
                            ) : (
                              call && (
                                <span className="relationship-calls">
                                  gọi là <b>{call}</b>
                                </span>
                              )
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </>
            )}
            {relations.length > 1 && (
              <details className="api-kinship-more">
                <summary>Xem thêm cách liên hệ khác</summary>
                <ul>
                  {relations.slice(1, 6).map((relation, index) => (
                    <li key={index}>{readableKinship(relation.fromCallsTo, to)}</li>
                  ))}
                </ul>
              </details>
            )}
            <h3 className="relationship-section-title">
              <ArrowLeftRight size={20} />
              So sánh hai thành viên
            </h3>
            <div className="relationship-comparison">
              {compare(from)}
              {compare(to)}
            </div>
            <div className="relationship-explanation">
              <h4>
                <Info size={17} />
                Cách hiểu kết quả tra cứu
              </h4>
              <ul>
                <li>“Đời thứ” tính từ người đứng đầu cây gia phả theo quan hệ cha mẹ – con.</li>
                <li>Cách gọi được viết theo góc nhìn của người thứ nhất.</li>
                <li>
                  Đường dẫn thể hiện các liên kết gia đình đã ghi nhận, gồm cha mẹ – con và hôn
                  phối.
                </li>
                <li>Chỉ các quan hệ đã ghi nhận và bạn được phép xem mới được xét.</li>
              </ul>
            </div>
            <div className="relationship-result-actions">
              <button
                className="button button-secondary"
                type="button"
                onClick={() =>
                  document.querySelector<HTMLInputElement>('.relationship-form input')?.focus()
                }
              >
                Tra cứu lại
              </button>
              <Link className="button button-primary" to={`/tree?focus=${from.id}`}>
                <GitFork size={17} />
                Xem trên cây gia phả
              </Link>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => downloadSummary(from, to, callsTo, walk, facts.graph)}
              >
                <Download size={17} />
                Xuất sơ đồ quan hệ
              </button>
            </div>
          </section>
        ) : submitted && answer ? (
          <EmptyState
            title="Chưa tìm thấy quan hệ đã ghi nhận"
            description={
              answer.status === 'SEARCH_LIMIT_REACHED'
                ? 'Cây quá rộng để tìm hết các đường liên hệ trong một lần. Hãy thử hai người gần nhau hơn.'
                : 'Hai hồ sơ chưa được nối với nhau qua cha, mẹ, con hoặc vợ/chồng trong dữ liệu bạn được xem.'
            }
          />
        ) : (
          <div className="relationship-prompt card">
            <Search size={29} aria-hidden="true" />
            <h2>Khám phá mối liên kết</h2>
            <p>
              Chọn hai thành viên rồi nhấn “Tìm quan hệ” để xem cách xưng hô và đường nối trong gia
              đình.
            </p>
          </div>
        )}
      </div>
    </>
  );
}

function downloadSummary(
  from: BackendNode,
  to: BackendNode,
  term: string,
  walk: BackendNode[],
  graph: BackendGraph,
) {
  const lines = [
    'VietLineage — Kết quả tra cứu quan hệ',
    '',
    `${from.fullName} gọi ${to.fullName} là ${term}.`,
    '',
    'Đường dẫn quan hệ:',
    ...walk.map((person, index) =>
      index === 0
        ? `  ${person.fullName} (${lifeYears(person)})`
        : `  → ${stepLabel(graph, walk[index - 1]!, person)}: ${person.fullName} (${lifeYears(person)})`,
    ),
    '',
    `Xuất ngày ${new Date().toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}.`,
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `quan-he-${foldVietnamese(from.fullName).replace(/\s+/g, '-')}-${foldVietnamese(to.fullName).replace(/\s+/g, '-')}.txt`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

type Side = 'paternal' | 'maternal' | 'search';

function GenerationLookup({ facts }: { facts: Facts }) {
  const [params, setParams] = useSearchParams();
  const selectedId = idParam(params.get('from'));
  const founderId = facts.generations.founder?.id ?? facts.graph.nodes[0]!.id;
  const [query, setQuery] = useState(() =>
    selectedId ? (facts.byId.get(selectedId)?.fullName ?? '') : '',
  );
  const [ordinal, setOrdinal] = useState('');
  const [relative, setRelative] = useState('');
  const [anchorId, setAnchorId] = useState(founderId);
  const [applied, setApplied] = useState<{
    query: string;
    ordinal: string;
    relative: string;
    anchorId: number;
  } | null>(null);
  const [side, setSide] = useState<Side>('paternal');
  const sideGlide = useGlide<HTMLDivElement>(side);
  const [status, setStatus] = useState('all');
  const select = (id: number | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('from', String(id));
    else next.delete('from');
    setParams(next, { replace: true });
  };
  const member = selectedId ? facts.byId.get(selectedId) : undefined;
  const people = facts.graph.nodes.filter((node) => !node.archived);
  const generation = (id: number) => facts.generations.of.get(id);
  const ordinals = Array.from({ length: facts.generations.count }, (_, index) => index + 1);
  const draftLevels = useMemo(
    () => descendantLevels(facts.graph, anchorId),
    [facts.graph, anchorId],
  );
  const relativeOptions = [...new Set(draftLevels.values())].sort((a, b) => a - b);
  const results = useMemo(() => {
    if (!applied) return [];
    const levels = descendantLevels(facts.graph, applied.anchorId);
    const words = foldVietnamese(applied.query).split(/\s+/).filter(Boolean);
    return people
      .filter((node) => words.every((word) => foldVietnamese(node.fullName).includes(word)))
      .filter((node) => !applied.ordinal || generation(node.id) === Number(applied.ordinal))
      .filter((node) => !applied.relative || levels.get(node.id) === Number(applied.relative))
      .map((node) => ({ node, level: levels.get(node.id) }))
      .sort(
        (a, b) =>
          (generation(a.node.id) ?? 99) - (generation(b.node.id) ?? 99) ||
          a.node.fullName.localeCompare(b.node.fullName, 'vi'),
      );
    // `generation` reads the same tree facts the memo already depends on.
  }, [applied, facts.graph, people]);
  const lineage = useMemo(() => {
    if (!member) return { people: [] as BackendNode[], cyclic: false };
    if (side === 'search' && applied)
      return {
        people: descentPath(facts.graph, applied.anchorId, member.id)
          .map((id) => facts.byId.get(id))
          .filter((node): node is BackendNode => Boolean(node)),
        cyclic: false,
      };
    return traceLineage(facts.graph, member.id, side === 'maternal' ? 'maternal' : 'paternal');
  }, [member, side, applied, facts]);
  const anchor =
    side === 'search' && applied ? facts.byId.get(applied.anchorId) : lineage.people[0];
  const levels = useMemo(
    () =>
      anchor && !lineage.cyclic
        ? descendantLevels(facts.graph, anchor.id)
        : new Map<number, number>(),
    [anchor, lineage.cyclic, facts.graph],
  );
  const level = member ? levels.get(member.id) : undefined;
  const cohort = member
    ? people.filter(
        (person) =>
          person.id !== member.id &&
          level !== undefined &&
          levels.get(person.id) === level &&
          (status === 'all' ||
            (status === 'living'
              ? person.lifeStatus === 'ALIVE'
              : person.lifeStatus === 'DECEASED')),
      )
    : [];
  const parentsOf = (id: number) => {
    const { parents } = familyOf(facts.graph, id);
    const father = parents.find(
      (p) => p.edge.role === 'FATHER' || (p.edge.role !== 'MOTHER' && p.node.gender === 'MALE'),
    );
    const mother = parents.find(
      (p) => p.edge.role === 'MOTHER' || (p.edge.role !== 'FATHER' && p.node.gender === 'FEMALE'),
    );
    return { father: father?.node, mother: mother?.node };
  };
  const reset = () => {
    select(null);
    setQuery('');
    setOrdinal('');
    setRelative('');
    setAnchorId(founderId);
    setApplied(null);
    setStatus('all');
    setSide('paternal');
  };
  return (
    <>
      <form
        className="relationship-form card generation-lookup-form"
        onSubmit={(event) => {
          event.preventDefault();
          const filters = { query: query.trim(), ordinal, relative, anchorId };
          setApplied(filters);
          setSide('search');
          setStatus('all');
          const levelsNow = descendantLevels(facts.graph, anchorId);
          const words = foldVietnamese(filters.query).split(/\s+/).filter(Boolean);
          const first = people.find(
            (node) =>
              words.every((word) => foldVietnamese(node.fullName).includes(word)) &&
              (!ordinal || generation(node.id) === Number(ordinal)) &&
              (!relative || levelsNow.get(node.id) === Number(relative)),
          );
          if (!member || !first || first.id !== member.id) select(first?.id ?? null);
        }}
      >
        <h2>Tra cứu thành viên trong gia phả</h2>
        <div className="generation-search">
          <label className="field">
            Tên thành viên
            <input
              className="input"
              type="search"
              placeholder="Nhập họ tên…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label className="field">
            Đời thứ
            <select
              className="select"
              value={ordinal}
              onChange={(event) => setOrdinal(event.target.value)}
            >
              <option value="">Tất cả các Đời</option>
              {ordinals.map((value) => (
                <option value={value} key={value}>
                  Đời thứ {value}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Thế hệ
            <select
              className="select"
              value={relative}
              onChange={(event) => setRelative(event.target.value)}
            >
              <option value="">Tất cả thế hệ</option>
              {relativeOptions.map((value) => (
                <option value={value} key={value}>
                  {relativeGeneration(value)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Mốc tính thế hệ
            <select
              className="select"
              value={anchorId}
              onChange={(event) => {
                setAnchorId(Number(event.target.value));
                setRelative('');
              }}
            >
              {[...people]
                .sort((a, b) => (generation(a.id) ?? 99) - (generation(b.id) ?? 99))
                .map((person) => (
                  <option value={person.id} key={person.id}>
                    {person.fullName}
                    {generation(person.id) ? ` · Đời ${generation(person.id)}` : ''}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <p className="generation-search-help">
          Đời thứ tính từ người đứng đầu cây. Thế hệ tính theo liên kết cha/mẹ từ mốc đã chọn; không
          suy ra từ tuổi hay quan hệ hôn phối.
        </p>
        <div className="relationship-form-actions">
          <button className="button button-ghost" type="button" onClick={reset}>
            Đặt lại bộ lọc
          </button>
          <button className="button button-primary" type="submit">
            <Search size={17} />
            Tra cứu
          </button>
        </div>
      </form>
      {applied && (
        <section
          className="card generation-cohort generation-search-results"
          aria-labelledby="generation-results-title"
        >
          <div className="generation-cohort-heading">
            <div>
              <h2 id="generation-results-title">Kết quả tra cứu</h2>
              <p role="status">
                Tìm thấy {results.length} thành viên · Mốc:{' '}
                {facts.byId.get(applied.anchorId)?.fullName}
              </p>
            </div>
          </div>
          {results.length > 0 ? (
            <div className="table-wrap">
              <table aria-label="Kết quả tra cứu thành viên">
                <thead>
                  <tr>
                    <th>Thành viên</th>
                    <th>Năm sinh – mất</th>
                    <th>Đời thứ</th>
                    <th>Thế hệ theo mốc</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map(({ node, level: resultLevel }) => (
                    <tr key={node.id} data-selected={node.id === selectedId}>
                      <td>
                        <Link to={`/members/${node.id}`}>{node.fullName}</Link>
                      </td>
                      <td>{lifeYears(node)}</td>
                      <td>
                        {generation(node.id) ? `Đời thứ ${generation(node.id)}` : 'Chưa xác định'}
                      </td>
                      <td>{relativeGeneration(resultLevel)}</td>
                      <td>
                        <button
                          type="button"
                          className="button button-secondary"
                          aria-pressed={node.id === selectedId}
                          onClick={() => {
                            select(node.id);
                            setSide('search');
                            setStatus('all');
                          }}
                        >
                          {node.id === selectedId ? 'Đang xem' : 'Xem kết quả'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="generation-cohort-empty">
              Không có thành viên phù hợp. Hãy thử tên khác, đổi Đời/Thế hệ hoặc đặt lại bộ lọc.
            </p>
          )}
        </section>
      )}
      {!member && !applied && (
        <div className="relationship-prompt card">
          <Search size={29} aria-hidden="true" />
          <h2>Tìm thành viên trong gia phả</h2>
          <p>Nhập tên hoặc chọn Đời/Thế hệ rồi nhấn “Tra cứu” để xem kết quả.</p>
        </div>
      )}
      {member && (
        <>
          <section className="generation-profile card">
            <Avatar name={member.fullName} size="lg" />
            <div>
              <div className="inline-actions">
                <h2>{member.fullName}</h2>
                <Badge tone={lifeTone(member.lifeStatus)}>
                  {lifeStatusText(member.lifeStatus)}
                </Badge>
              </div>
              <p>
                {lifeYears(member)} · Thân phụ:{' '}
                {parentsOf(member.id).father?.fullName ?? 'Chưa ghi nhận'} · Thân mẫu:{' '}
                {parentsOf(member.id).mother?.fullName ?? 'Chưa ghi nhận'}
              </p>
            </div>
            <div className="generation-profile-actions">
              <Link className="button button-secondary" to={`/members/${member.id}`}>
                <UserRound size={16} />
                Xem hồ sơ thành viên
              </Link>
              <Link className="button button-primary" to={`/tree?focus=${member.id}`}>
                <GitFork size={16} />
                Xem trên cây gia phả
              </Link>
            </div>
          </section>
          <div
            ref={sideGlide.ref}
            className="generation-side-tabs"
            aria-label="Tuyến huyết thống đang xem"
          >
            {applied && (
              <button
                type="button"
                aria-pressed={side === 'search'}
                onClick={() => setSide('search')}
              >
                <Search size={17} />
                <span>
                  Theo mốc tra cứu
                  <small>{facts.byId.get(applied.anchorId)?.fullName}</small>
                </span>
              </button>
            )}
            <button
              type="button"
              aria-pressed={side === 'paternal'}
              onClick={() => setSide('paternal')}
            >
              <GitFork size={17} />
              <span>
                Bên nội – Họ cha<small>Theo các liên kết cha đã ghi nhận</small>
              </span>
            </button>
            <button
              type="button"
              aria-pressed={side === 'maternal'}
              onClick={() => setSide('maternal')}
            >
              <GitFork size={17} />
              <span>
                Bên ngoại – Họ mẹ<small>Bắt đầu từ hồ sơ mẹ đã ghi nhận</small>
              </span>
            </button>
            {sideGlide.pill}
          </div>
          <div className="generation-stat-grid">
            <section className="card">
              <span>ĐỜI THỨ</span>
              <h2>
                {generation(member.id) ? `Đời thứ ${generation(member.id)}` : 'Chưa xác định'}
              </h2>
              <p>
                {facts.generations.founder
                  ? `Tính từ ${facts.generations.founder.fullName}, người đứng đầu cây.`
                  : 'Cây chưa có quan hệ cha mẹ – con để đánh số đời.'}
              </p>
            </section>
            <section className="card">
              <span>THẾ HỆ</span>
              <h2>{relativeGeneration(level)}</h2>
              <p>Vị trí huyết thống tương đối so với mốc đang hiển thị.</p>
            </section>
            <section className="card">
              <span>MỐC PHẢ HỆ</span>
              <h2>
                {lineage.cyclic ? 'Cần kiểm tra liên kết' : (anchor?.fullName ?? 'Chưa xác định')}
              </h2>
              <p>
                {lineage.cyclic
                  ? 'Tuyến cha mẹ có vòng lặp; chưa thể xác định thế hệ.'
                  : anchor
                    ? `${generation(anchor.id) ? `Đời thứ ${generation(anchor.id)} · ` : ''}${side === 'search' ? 'Mốc đã chọn khi tra cứu.' : 'Người đầu tiên có hồ sơ trên tuyến này.'}`
                    : 'Chưa ghi nhận mốc phù hợp.'}
              </p>
            </section>
          </div>
          <div className="generation-lineage-layout">
            <section className="relationship-result card">
              <h2 className="relationship-section-title">
                <GitFork size={20} />
                {side === 'search'
                  ? 'Tuyến huyết thống theo mốc tra cứu'
                  : `Tuyến huyết thống ${side === 'paternal' ? 'bên nội' : 'bên ngoại'}`}
              </h2>
              <div className="relationship-path-scroll">
                {lineage.people.length <= 1 && (
                  <p className="generation-search-help">
                    {side === 'search'
                      ? `Chưa có tuyến cha mẹ – con từ ${anchor?.fullName ?? 'mốc đã chọn'} xuống thành viên này.`
                      : 'Chưa ghi nhận tổ tiên trên tuyến này trong cây gia phả.'}
                  </p>
                )}
                {lineage.people.length > 1 && (
                  <ol className="relationship-path">
                    {lineage.people.map((person, index) => (
                      <li key={person.id}>
                        {index > 0 && (
                          <span className="relationship-step-label">
                            {stepLabel(facts.graph, person, lineage.people[index - 1]!)} của
                            <span />
                          </span>
                        )}
                        <Link
                          className={`relationship-person${person.id === member.id ? ' relationship-person-end' : index === 0 ? ' relationship-person-anchor' : ''}`}
                          to={`/members/${person.id}`}
                        >
                          {(person.id === member.id || index === 0) && (
                            <span className="generation-node-label">
                              {person.id === member.id ? 'Đang tra cứu' : 'Mốc phả hệ'}
                            </span>
                          )}
                          <strong>{person.fullName}</strong>
                          <small>
                            {generation(person.id) ? `Đời thứ ${generation(person.id)} · ` : ''}
                            {relativeGeneration(levels.get(person.id))}
                          </small>
                        </Link>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </section>
            <aside className="relationship-explanation generation-explanation card">
              <h3>
                <Info size={18} />
                Cách hiểu kết quả
              </h3>
              <ul>
                <li>
                  <strong>Đời thứ</strong> tính từ người đứng đầu cây theo quan hệ cha mẹ – con;
                  vợ/chồng nhận cùng đời với người bạn đời.
                </li>
                <li>
                  <strong>Thế hệ</strong> được tính từ mốc hồ sơ trên tuyến đang xem, không phải Đời
                  thứ trừ một.
                </li>
                <li>Quan hệ hôn phối không tạo ra thế hệ huyết thống.</li>
                <li>Không suy đoán tổ tiên khi thiếu hồ sơ.</li>
              </ul>
            </aside>
          </div>
          <section className="card generation-cohort">
            <div className="generation-cohort-heading">
              <div>
                <h2>
                  Thành viên cùng{' '}
                  {level === undefined ? 'thế hệ' : relativeGeneration(level).toLowerCase()}
                </h2>
                <p>
                  {level === undefined
                    ? 'Chưa xác định được thế hệ theo mốc này nên chưa thể lập danh sách cùng thế hệ.'
                    : `Cùng cấp huyết thống so với ${anchor?.fullName}; không gộp người chỉ trùng số Đời.`}
                </p>
              </div>
              <label className="field">
                Tình trạng
                <select
                  className="select"
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                >
                  <option value="all">Tất cả</option>
                  <option value="living">Đang sống</option>
                  <option value="deceased">Đã mất</option>
                </select>
              </label>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Thành viên</th>
                    <th>Năm sinh – mất</th>
                    <th>Đời thứ</th>
                    <th>Thế hệ</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {cohort.map((person) => (
                    <tr key={person.id}>
                      <td>
                        <Link to={`/members/${person.id}`}>{person.fullName}</Link>
                      </td>
                      <td>{lifeYears(person)}</td>
                      <td>
                        {generation(person.id)
                          ? `Đời thứ ${generation(person.id)}`
                          : 'Chưa xác định'}
                      </td>
                      <td>{relativeGeneration(levels.get(person.id))}</td>
                      <td>
                        <Link to={`/relationships?from=${member.id}&to=${person.id}`}>
                          Xem quan hệ
                        </Link>
                      </td>
                    </tr>
                  ))}
                  {cohort.length === 0 && (
                    <tr>
                      <td colSpan={5} className="generation-cohort-empty">
                        Chưa có thành viên khác cùng thế hệ đáp ứng bộ lọc trong dữ liệu hiện tại.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
