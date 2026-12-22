import { useId, useState } from 'react';
import {
  edgePath,
  NODE_WIDTH,
  NODE_HEIGHT,
  formatGenealogyDate,
} from '@/features/backend-workspace/model';
import { importDiagram } from './import-diagram';
import type { ImportRequest, ImportPreview } from './repository';

export function ImportConnectionDiagram({
  item,
  preview,
}: {
  item: ImportRequest;
  preview: ImportPreview;
}) {
  const [zoom, setZoom] = useState(1);
  const marker = useId().replaceAll(':', '');
  const scene = importDiagram(item);
  const m = item.manifest;
  const kind = item.plan?.connection.type;
  const linked = kind === 'SAME_PERSON' || kind === 'PARENT_CHILD';
  const label =
    kind === 'SAME_PERSON'
      ? 'Cùng một người'
      : kind === 'PARENT_CHILD'
        ? 'Cha/mẹ → con'
        : 'Chưa xác định quan hệ';
  const reused = new Set(
    preview.projection?.members?.filter((p) => p.sourceId && p.targetId > 0).map((p) => p.sourceId),
  );
  const draw = (side: typeof scene.source, which: 'source' | 'target', dx: number, dy: number) => {
    const points = new Map(side.nodes.map((p) => [p.node.id, p]));
    const people = which === 'source' ? m?.sourcePeople : m?.targetPeople;
    return (
      <g transform={'translate(' + dx + ',' + dy + ')'}>
        <rect
          x={0}
          y={0}
          width={side.width}
          height={side.height}
          rx={14}
          className={'import-diagram-panel ' + which}
        />
        <text x={24} y={28} className="import-diagram-heading">
          {which === 'target' ? 'Cây đích · hồ sơ đã có' : 'Cây / chi sắp nhập'}
        </text>
        {side.edges.map((e, i) => (
          <path
            key={e.id}
            d={edgePath(e, points.get(e.fromMemberId)!, points.get(e.toMemberId)!, i)}
            className="import-diagram-edge"
          />
        ))}
        {side.nodes.map(({ node, x, y }) => {
          const reusedPerson =
            which === 'source'
              ? reused.has(node.id)
              : preview.projection?.members?.some((p) => p.targetId === node.id && p.sourceId);
          const status = reusedPerson
            ? 'Dùng lại hồ sơ'
            : which === 'source'
              ? 'Mới nhập'
              : 'Đã có';
          const person = people?.find((p) => p.id === node.id);
          const selected =
            node.id ===
            (which === 'source' ? item.plan?.connection.sourceId : item.plan?.connection.targetId);
          return (
            <g key={node.id} transform={'translate(' + x + ',' + y + ')'}>
              <rect
                width={NODE_WIDTH}
                height={NODE_HEIGHT}
                rx={10}
                className={
                  'import-diagram-card ' +
                  (reusedPerson ? 'reused' : which) +
                  (selected ? ' selected' : '')
                }
              />
              <foreignObject x={8} y={8} width={NODE_WIDTH - 16} height={NODE_HEIGHT - 16}>
                <div className="import-diagram-person">
                  <strong>{node.fullName}</strong>
                  <span>
                    {person?.birthDate ? formatGenealogyDate(person.birthDate) : 'Chưa rõ năm sinh'}
                  </span>
                  <small>
                    {status}
                    {selected ? ' · Điểm ghép' : ''}
                  </small>
                </div>
              </foreignObject>
            </g>
          );
        })}
        {!side.nodes.length && (
          <text x={24} y={92}>
            Chưa có hồ sơ trong phạm vi đối chiếu.
          </text>
        )}
      </g>
    );
  };
  const c = scene.connection;
  return (
    <figure className="import-figure">
      <figcaption>
        <strong>Vị trí ghép vào cây đích</strong>
        <p>
          Cây đích bên trái, cây hoặc chi được chuyển bên phải. Chỉ hiển thị hồ sơ hai bên đã chia
          sẻ. Đường ngang đánh dấu vị trí ghép dự kiến.
        </p>
      </figcaption>
      <p className="import-legend">
        <span>● Mới nhập</span>
        <span>● Dùng lại hồ sơ</span>
        <span>○ Đã có trong cây đích</span>
      </p>
      {(!m?.sourceEdges || !m?.targetEdges) && (
        <p role="status">
          Chưa có dữ liệu quan hệ để hiển thị cấu trúc cây giữa các hồ sơ đã chia sẻ.
        </p>
      )}
      <div className="inline-actions">
        <button
          type="button"
          className="button button-secondary"
          disabled={zoom <= 0.25}
          onClick={() => setZoom((z) => z - 0.25)}
        >
          Thu nhỏ sơ đồ ghép
        </button>
        <button type="button" className="button button-ghost" onClick={() => setZoom(1)}>
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          className="button button-secondary"
          disabled={zoom >= 2}
          onClick={() => setZoom((z) => z + 0.25)}
        >
          Phóng to sơ đồ ghép
        </button>
      </div>
      <div className="import-graph-scroll" tabIndex={0} aria-label="Cuộn sơ đồ vị trí ghép">
        <svg
          width={scene.width * zoom}
          height={scene.height * zoom}
          viewBox={'0 0 ' + scene.width + ' ' + scene.height}
          role="img"
          aria-label="Cây đích và cây sắp nhập với vị trí ghép"
        >
          <defs>
            <marker id={marker} markerWidth={10} markerHeight={10} refX={9} refY={5} orient="auto">
              <path d="M0 0 L10 5 L0 10 Z" fill="#946022" />
            </marker>
          </defs>
          {draw(scene.target, 'target', 0, scene.targetY)}
          {draw(scene.source, 'source', scene.sourceX, scene.sourceY)}
          {c && linked && (
            <g className="import-diagram-connection">
              <path
                d={'M ' + c.x1 + ' ' + c.y + ' H ' + (c.x2 - 8)}
                fill="none"
                stroke="#946022"
                strokeWidth={3}
                strokeDasharray={kind === 'SAME_PERSON' ? '8 5' : undefined}
                markerEnd={'url(#' + marker + ')'}
              />
              <rect
                x={scene.target.width + 8}
                y={c.y - 34}
                width={204}
                height={28}
                rx={8}
                fill="#fffaf0"
              />
              <text x={scene.target.width + 110} y={c.y - 15} textAnchor="middle">
                {label}
              </text>
            </g>
          )}
          {c && !linked && (
            <text x={scene.target.width + 110} y={c.y} textAnchor="middle" fill="#755922">
              Chưa nối quan hệ
            </text>
          )}
        </svg>
      </div>
      <p>
        {linked
          ? label + ' — chưa thực hiện nhập.'
          : 'Nhánh được giữ riêng vì chưa xác định quan hệ. Không tạo đường cha/mẹ–con.'}
      </p>
    </figure>
  );
}
