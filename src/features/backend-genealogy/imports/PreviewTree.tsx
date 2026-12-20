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
      {['Đề nghị', 'Tiếp nhận', 'Đối chiếu', 'Xem trước', 'Nhập cây'].map((label, i) => (
        <li key={label} aria-current={i + 1 === step ? 'step' : undefined}>
          {i + 1} {label}
        </li>
      ))}
    </ol>
  );
}

export function PreviewTree({ preview, item }: { preview: ImportPreview; item: ImportRequest }) {
  const [zoom, setZoom] = useState(1);
  const projection = preview.projection;
  if (!projection?.members?.length) return <p role="status">Chưa có sơ đồ dự kiến để xác nhận.</p>;
  const shared = new Map(item.manifest?.targetPeople.map((p) => [p.id, p.fullName]));
  const names = new Map(
    projection.members.map((p) => [
      p.targetId,
      p.profile.fullName || shared.get(p.targetId) || 'Chưa rõ tên',
    ]),
  );
  const edges: BackendEdge[] = [];
  for (const [i, r] of (projection.relationships ?? []).entries()) {
    for (const id of [r.from, r.to])
      if (!names.has(id)) names.set(id, shared.get(id) || 'Hồ sơ trong phạm vi đối chiếu');
    const type = relationshipTypeSchema.safeParse(r.type);
    if (type.success)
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
                <div
                  className={
                    'tree-person import-tree-person' +
                    (node.id === root ? ' tree-person--focus' : '')
                  }
                >
                  <Avatar name={node.fullName} />
                  <span className="tree-person-copy">
                    <strong>{node.fullName}</strong>
                    {births.get(node.id) && (
                      <span>Sinh {formatGenealogyDate(births.get(node.id))}</span>
                    )}
                    <small>
                      {node.id < 0 ? 'Hồ sơ mới' : 'Hồ sơ ở cây nhận'}
                      {node.id === root ? ' · Gốc chi' : ''}
                    </small>
                  </span>
                </div>
              </foreignObject>
            </g>
          ))}
        </svg>
      </div>
    </figure>
  );
}
