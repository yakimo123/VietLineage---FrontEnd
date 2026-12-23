import { ImportConnectionDiagram } from './ImportConnectionDiagram';
import { useState } from 'react';
import { Avatar } from '@/shared/ui';
import '@/features/genealogy/genealogy.css';
import {
  edgePath,
  formatGenealogyDate,
  layoutBackendGraph,
  NODE_HEIGHT,
  NODE_WIDTH,
  relationshipTypeSchema,
  type BackendEdge,
} from '@/features/backend-workspace/model';
import type { ImportPreview, ImportRequest } from './repository';

export function ImportSteps({ step }: { step: number }) {
  return (
    <ol className="import-steps" aria-label="Tiến trình nhập gia phả">
      {['Gửi đề nghị', 'Kiểm tra cây dự kiến'].map((label, i) => (
        <li key={label} aria-current={i + 1 === (step <= 2 ? 1 : 2) ? 'step' : undefined}>
          {i + 1} {label}
        </li>
      ))}
    </ol>
  );
}

export function PreviewTree({
  preview,
  item,
  onSelect,
}: {
  preview: ImportPreview;
  item: ImportRequest;
  onSelect?: (sourceId: number) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [before, setBefore] = useState(false);
  const [connection, setConnection] = useState(false);
  const projection = preview.projection;
  if (!projection?.members?.length) return <p role="status">Chưa có sơ đồ dự kiến để xác nhận.</p>;
  const projectedByTarget = new Map(projection.members.map((p) => [p.targetId, p]));
  const pendingSources = new Set(
    item.plan?.review?.decisions.filter((d) => !d.reviewed).map((d) => d.sourceId),
  );
  const pendingTargets = new Set(
    projection.members.filter((p) => pendingSources.has(p.sourceId ?? 0)).map((p) => p.targetId),
  );
  const shared = new Map(item.manifest?.targetPeople.map((p) => [p.id, p.fullName]));
  const names = new Map(
    projection.members.map((p) => [
      p.targetId,
      p.profile.fullName || shared.get(p.targetId) || 'Chưa rõ tên',
    ]),
  );
  for (const person of item.manifest?.targetPeople ?? []) {
    if (!person.unavailable && !names.has(person.id))
      names.set(person.id, person.fullName || 'Chưa rõ tên');
  }
  const edges: BackendEdge[] = [];
  for (const edge of item.manifest?.targetEdges ?? []) {
    if (names.has(edge.fromMemberId) && names.has(edge.toMemberId))
      edges.push({ ...edge, version: 0 });
  }
  for (const [i, r] of (projection.relationships ?? []).entries()) {
    for (const id of [r.from, r.to])
      if (!names.has(id)) names.set(id, shared.get(id) || 'Hồ sơ trong phạm vi đối chiếu');
    const type = relationshipTypeSchema.safeParse(r.type);
    if (
      type.success &&
      !edges.some((e) => e.fromMemberId === r.from && e.toMemberId === r.to && e.type === type.data)
    )
      edges.push({
        id: i + 1,
        version: 0,
        fromMemberId: r.from,
        toMemberId: r.to,
        type: type.data,
      });
  }
  const layout = layoutBackendGraph({
    treeId: item.targetTreeId ?? 0,
    version: preview.version,
    direction: 'FAMILY',
    depth: 0,
    limitReached: false,
    hasMore: false,
    completeness: 'SCOPE_COMPLETE',
    nodes: Array.from(names, ([id, fullName]) => ({ id, fullName, archived: false })),
    edges,
  });
  const nodes = layout.nodes.map((p) => ({ ...p, y: 24 + (p.y - 64) * 0.66 }));
  const positions = new Map(nodes.map((p) => [p.node.id, p]));
  const births = new Map(item.manifest?.targetPeople.map((p) => [p.id, p.birthDate]));
  for (const p of projection.members) births.set(p.targetId, p.profile.birthDate);
  const root = projection.members.find(
    (p) => p.sourceId && p.sourceId === item.plan?.branch.rootSourceMemberId,
  )?.targetId;
  const left = Math.min(...nodes.map((p) => p.x)) - 24;
  const width = Math.max(...nodes.map((p) => p.x)) - left + NODE_WIDTH + 24;
  const height = Math.max(...nodes.map((p) => p.y)) + NODE_HEIGHT + 24;
  return (
    <figure className="import-figure">
      <div className="inline-actions" role="group" aria-label="So sánh trước và sau">
        {item.plan?.connection.type !== 'FOREST' && (
          <button
            type="button"
            className="button button-secondary"
            aria-pressed={connection}
            onClick={() => setConnection(true)}
          >
            Vị trí ghép hai cây
          </button>
        )}
        <button
          type="button"
          className="button button-secondary"
          aria-pressed={!connection && before}
          onClick={() => {
            setBefore(true);
            setConnection(false);
          }}
        >
          Hồ sơ trước khi ghép
        </button>
        <button
          type="button"
          className="button button-secondary"
          aria-pressed={!connection && !before}
          onClick={() => {
            setBefore(false);
            setConnection(false);
          }}
        >
          Cây sau khi ghép
        </button>
      </div>
      {connection ? (
        <ImportConnectionDiagram item={item} preview={preview} />
      ) : before ? (
        <div className="import-before">
          <p>Chỉ hiển thị hồ sơ hai bên đã cho phép đối chiếu.</p>
          {[
            ['Bên gửi', item.manifest?.sourcePeople],
            ['Bên nhận', item.manifest?.targetPeople],
          ].map(([label, people]) => (
            <section key={String(label)}>
              <h4>{String(label)}</h4>
              <ul>
                {(
                  people as NonNullable<ImportRequest['manifest']>['sourcePeople'] | undefined
                )?.map((p) => (
                  <li key={p.id}>
                    {p.fullName || 'Chưa rõ tên'}
                    {p.birthDate ? ' · ' + formatGenealogyDate(p.birthDate) : ''}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <>
          <p className="import-legend">
            <span>● Hồ sơ mới</span>
            <span>◐ Hai hồ sơ dự kiến gộp</span>
            <span>○ Hồ sơ đã có</span>
          </p>
          <figcaption>
            <strong>Cây gia phả sau khi nhập</strong>
            <p>Hồ sơ và quan hệ dự kiến trong phạm vi hai bên chia sẻ.</p>
            <div className="inline-actions">
              <button
                className="button button-secondary"
                type="button"
                disabled={zoom <= 0.25}
                onClick={() => setZoom(zoom - 0.25)}
              >
                Thu nhỏ
              </button>
              <button className="button button-ghost" type="button" onClick={() => setZoom(1)}>
                {zoom * 100}%
              </button>
              <button
                className="button button-secondary"
                type="button"
                disabled={zoom >= 2}
                onClick={() => setZoom(zoom + 0.25)}
              >
                Phóng to
              </button>
            </div>
          </figcaption>
          <div tabIndex={0} className="import-graph-scroll">
            <svg
              width={width * zoom}
              height={height * zoom}
              viewBox={`${left} 0 ${width} ${height}`}
              role="img"
              aria-label="Sơ đồ cây gia phả sau khi nhập"
            >
              {edges.map((edge, i) => (
                <path
                  key={i}
                  d={edgePath(
                    edge,
                    positions.get(edge.fromMemberId)!,
                    positions.get(edge.toMemberId)!,
                    i,
                  )}
                  fill="none"
                  stroke="#214f3e"
                  strokeWidth="2"
                />
              ))}
              {nodes.map(({ node, x, y }) => (
                <g key={node.id}>
                  <rect x={x} y={y} width={NODE_WIDTH} height={NODE_HEIGHT} fill="none" />
                  <foreignObject x={x} y={y} width={NODE_WIDTH} height={NODE_HEIGHT}>
                    <button
                      type="button"
                      disabled={!onSelect || !projectedByTarget.get(node.id)?.sourceId}
                      onClick={() => {
                        const sourceId = projectedByTarget.get(node.id)?.sourceId;
                        if (sourceId) onSelect?.(sourceId);
                      }}
                      className={
                        'tree-person import-tree-person' +
                        (node.id < 0
                          ? ' import-person-new'
                          : projectedByTarget.get(node.id)?.sourceId
                            ? ' import-person-reused'
                            : '') +
                        (node.id === root ? ' tree-person--focus' : '') +
                        (pendingTargets.has(node.id) ? ' import-person-review' : '')
                      }
                    >
                      <Avatar name={node.fullName} />
                      <span className="tree-person-copy">
                        <strong>{node.fullName}</strong>
                        {births.get(node.id) && (
                          <span>Sinh {formatGenealogyDate(births.get(node.id))}</span>
                        )}
                        <small>
                          {node.id < 0
                            ? 'Hồ sơ mới'
                            : projectedByTarget.get(node.id)?.sourceId
                              ? 'Hai hồ sơ dự kiến gộp'
                              : 'Hồ sơ ở cây nhận'}
                          {pendingTargets.has(node.id) ? ' · Cần kiểm tra' : ''}
                          {node.id === root ? ' · Gốc chi' : ''}
                        </small>
                      </span>
                    </button>
                  </foreignObject>
                </g>
              ))}
            </svg>
          </div>
        </>
      )}
    </figure>
  );
}
