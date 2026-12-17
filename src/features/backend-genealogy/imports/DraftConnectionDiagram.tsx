import { edgePath, NODE_HEIGHT, NODE_WIDTH } from '@/features/backend-workspace/model';
import { importDiagram } from './import-diagram';
import type { ImportRequest, ImportPlan } from './repository';

export function DraftConnectionDiagram({
  item,
  sourceId,
  targetId,
  kind,
  onSource,
  onTarget,
}: {
  item: ImportRequest;
  sourceId: number;
  targetId: number;
  kind: ImportPlan['connection']['type'];
  onSource: (id: number) => void;
  onTarget: (id: number) => void;
}) {
  const scene = importDiagram(item, { sourceId, targetId });
  const draw = (side: typeof scene.source, which: 'source' | 'target', dx: number, dy: number) => {
    const positions = new Map(side.nodes.map((p) => [p.node.id, p]));
    return (
      <g transform={`translate(${dx},${dy})`}>
        <rect
          width={side.width}
          height={side.height}
          rx={14}
          className={`import-diagram-panel ${which}`}
        />
        <text x={24} y={28} className="import-diagram-heading">
          {which === 'target' ? 'Gia phả của bạn' : 'Gia phả được gửi'}
        </text>
        {side.edges.map((edge, index) => (
          <path
            key={edge.id}
            d={edgePath(
              edge,
              positions.get(edge.fromMemberId)!,
              positions.get(edge.toMemberId)!,
              index,
            )}
            className="import-diagram-edge"
          />
        ))}
        {side.nodes.map(({ node, x, y }) => {
          const selected = node.id === (which === 'target' ? targetId : sourceId);
          const person = (
            which === 'target' ? item.manifest?.targetPeople : item.manifest?.sourcePeople
          )?.find((p) => p.id === node.id);
          return (
            <g key={node.id} transform={`translate(${x},${y})`}>
              <rect
                width={NODE_WIDTH}
                height={NODE_HEIGHT}
                rx={10}
                className={`import-diagram-card ${which}${selected ? ' selected' : ''}`}
              />
              <foreignObject x={5} y={5} width={NODE_WIDTH - 10} height={NODE_HEIGHT - 10}>
                <button
                  type="button"
                  className="import-draft-person"
                  aria-pressed={selected}
                  aria-label={`Chọn ${node.fullName} trên ${which === 'target' ? 'gia phả của bạn' : 'gia phả được gửi'}`}
                  onClick={() => (which === 'target' ? onTarget : onSource)(node.id)}
                >
                  <strong>{node.fullName}</strong>
                  <small>
                    {person?.birthDate ? `Sinh ${person.birthDate}` : `Hồ sơ #${node.id}`}
                  </small>
                </button>
              </foreignObject>
            </g>
          );
        })}
      </g>
    );
  };
  return (
    <figure className="import-figure import-draft-figure">
      <figcaption>
        <strong>Vị trí ghép dự kiến</strong>
        <p>
          Bấm vào một người trên mỗi gia phả, hoặc tìm theo tên ở phía trên. Sơ đồ chỉ gồm hồ sơ đã
          được chia sẻ.
        </p>
      </figcaption>
      <div className="import-graph-scroll" tabIndex={0} aria-label="Cuộn sơ đồ chọn điểm ghép">
        <svg
          width={scene.width}
          height={scene.height}
          role="img"
          aria-label="Hai gia phả và hai người được chọn"
        >
          {draw(scene.target, 'target', 0, scene.targetY)}
          {draw(scene.source, 'source', scene.sourceX, scene.sourceY)}
          {scene.connection && kind !== 'UNRESOLVED' && (
            <g className="import-diagram-connection">
              <path
                d={`M ${scene.connection.x1} ${scene.connection.y} H ${scene.connection.x2 - 8}`}
                fill="none"
                stroke="#946022"
                strokeWidth={3}
                strokeDasharray={kind === 'SAME_PERSON' ? '8 5' : undefined}
              />
              <text x={scene.target.width + 110} y={scene.connection.y - 12} textAnchor="middle">
                {kind === 'SAME_PERSON' ? 'Cùng một người' : 'Cha/mẹ → con'}
              </text>
            </g>
          )}
        </svg>
      </div>
      <p role="status">
        {kind === 'UNRESOLVED'
          ? 'Hai phần sẽ nằm trong cây nhận nhưng chưa có đường quan hệ nối giữa hai người.'
          : kind === 'SAME_PERSON'
            ? 'Hồ sơ bên nhận sẽ được dùng lại. Các quan hệ được chia sẻ từ bên gửi sẽ nối vào hồ sơ này.'
            : 'Người trên gia phả của bạn sẽ là cha hoặc mẹ của người bên gửi. Quan hệ nội bộ của phần được gửi sẽ được giữ lại.'}
      </p>
      <small>
        Bản minh họa này chưa kiểm tra xung đột. Bản xem trước ở bước tiếp theo sẽ kiểm tra dữ liệu
        chính thức.
      </small>
    </figure>
  );
}
