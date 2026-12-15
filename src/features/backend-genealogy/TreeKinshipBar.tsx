import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, ArrowRight, LoaderCircle, RotateCcw, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { backendWorkspaceRepository } from '@/features/backend-workspace/repository';
import type { BackendEdge, BackendNode } from '@/features/backend-workspace/model';
import {
  generationGap,
  pastOnlyByDeath,
  readableKinship,
  walkOf,
} from '@/features/backend-members/kinship-text';
import type { TreeGenerations } from './generations';

export function TreeKinshipBar({
  userId,
  treeId,
  nodes,
  edges,
  generations,
  fromId,
  toId,
  onPickFrom,
  onPickTo,
  onSwap,
  onReset,
  onClose,
}: {
  userId: string;
  treeId: number;
  nodes: BackendNode[];
  edges: BackendEdge[];
  generations: TreeGenerations | null;
  fromId: number | null;
  toId: number | null;
  onPickFrom: (id: number | null) => void;
  onPickTo: (id: number | null) => void;
  onSwap: () => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const fromNode = fromId ? byId.get(fromId) : undefined;
  const toNode = toId ? byId.get(toId) : undefined;
  const ready = Boolean(fromId && toId && fromId !== toId);

  const kinship = useQuery({
    queryKey: ['api', userId, 'kinship', treeId, fromId, toId, 'FAMILY'],
    queryFn: ({ signal }) =>
      backendWorkspaceRepository.kinship(
        treeId,
        { fromMemberId: fromId!, toMemberId: toId!, asOf: '' },
        signal,
      ),
    enabled: ready,
    retry: false,
    staleTime: 60_000,
  });

  const best = useMemo(() => {
    const relations = kinship.data?.relations ?? [];
    if (!relations.length) return null;
    return [...relations].sort((a, b) => {
      const aHist = a.temporalState === 'HISTORICAL' || a.temporalState === 'INACTIVE' ? 1 : 0;
      const bHist = b.temporalState === 'HISTORICAL' || b.temporalState === 'INACTIVE' ? 1 : 0;
      const aLen = Math.min(99, ...a.paths.map((p) => walkOf(p).length));
      const bLen = Math.min(99, ...b.paths.map((p) => walkOf(p).length));
      return aHist - bHist || aLen - bLen;
    })[0]!;
  }, [kinship.data]);

  const genDiff = useMemo(() => {
    if (!fromId || !toId || !generations) return null;
    const gFrom = generations.of.get(fromId);
    const gTo = generations.of.get(toId);
    if (gFrom === undefined || gTo === undefined) return null;
    return generationGap(gFrom, gTo);
  }, [fromId, toId, generations]);

  const pastByDeath = useMemo(
    () => (best ? pastOnlyByDeath(best, { nodes, edges }) : false),
    [best, nodes, edges],
  );
  const fromCallsTo = best
    ? readableKinship(best.fromCallsTo, toNode, { pastOnlyByDeath: pastByDeath })
    : '';
  const toCallsFrom = best
    ? readableKinship(best.toCallsFrom, fromNode, { pastOnlyByDeath: pastByDeath })
    : '';

  return (
    <div className="api-tree-kinship-bar" role="region" aria-label="Tra cứu nhanh quan hệ xưng hô">
      <div className="api-tree-kinship-head">
        <div className="api-tree-kinship-title">
          <ArrowLeftRight size={15} aria-hidden="true" />
          <strong>Tra cứu xưng hô trực tiếp trên phả đồ</strong>
          {!fromNode ? (
            <span>· Bấm chọn Người 1 trên sơ đồ hoặc danh sách</span>
          ) : !toNode ? (
            <span>· Đã chọn {fromNode.fullName} — bấm chọn tiếp Người 2</span>
          ) : null}
        </div>
        <div className="api-tree-kinship-head-actions">
          {ready && (
            <button type="button" className="api-tree-dir-btn" onClick={onSwap}>
              <ArrowLeftRight size={13} aria-hidden="true" />
              Đổi chiều
            </button>
          )}
          {(fromId !== null || toId !== null) && (
            <button type="button" className="api-tree-dir-btn" onClick={onReset}>
              <RotateCcw size={13} aria-hidden="true" />
              Chọn lại
            </button>
          )}
          <button
            type="button"
            className="icon-button api-tree-kinship-close"
            aria-label="Đóng chế độ tra xưng hô"
            onClick={onClose}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="api-tree-kinship-pickers">
        <label className="api-tree-kinship-slot is-a">
          <span>Người 1</span>
          <select
            className="select"
            aria-label="Chọn người thứ nhất"
            value={fromId ?? ''}
            onChange={(event) => onPickFrom(event.target.value ? Number(event.target.value) : null)}
          >
            <option value="">Chọn trên cây hoặc tại đây…</option>
            {nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.fullName}
              </option>
            ))}
          </select>
        </label>
        <span className="api-tree-kinship-arrow" aria-hidden="true">
          <ArrowLeftRight size={15} />
        </span>
        <label className="api-tree-kinship-slot is-b">
          <span>Người 2</span>
          <select
            className="select"
            aria-label="Chọn người thứ hai"
            value={toId ?? ''}
            onChange={(event) => onPickTo(event.target.value ? Number(event.target.value) : null)}
          >
            <option value="">Chọn trên cây hoặc tại đây…</option>
            {nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.fullName}
              </option>
            ))}
          </select>
        </label>
      </div>

      {fromId && toId && fromId === toId ? (
        <p className="api-tree-kinship-status">Hãy chọn hai thành viên khác nhau để xem xưng hô.</p>
      ) : ready ? (
        <div className="api-tree-kinship-result" aria-live="polite">
          {kinship.isFetching ? (
            <p className="api-tree-kinship-status">
              <LoaderCircle className="spin" size={14} aria-hidden="true" />
              Đang xác định quan hệ xưng hô…
            </p>
          ) : kinship.isError ? (
            <p className="api-tree-kinship-status">
              Chưa tra cứu được quan hệ lúc này. Bạn có thể mở trang Quan hệ để thử lại.
            </p>
          ) : best ? (
            <div className="api-tree-kinship-answer">
              <div className="api-tree-kinship-cards">
                <div>
                  <small>
                    {fromNode?.fullName} gọi {toNode?.fullName} là
                  </small>
                  <strong>{fromCallsTo || 'Chưa xác định rõ cách gọi'}</strong>
                </div>
                <div>
                  <small>
                    {toNode?.fullName} gọi {fromNode?.fullName} là
                  </small>
                  <strong>{toCallsFrom || 'Chưa xác định rõ cách gọi'}</strong>
                </div>
              </div>
              <div className="api-tree-kinship-foot">
                {genDiff && <span className="api-tree-kinship-badge">{genDiff}</span>}
                <Link className="text-link" to={`/relationships?from=${fromId}&to=${toId}`}>
                  Xem đầy đủ sơ đồ huyết thống
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : (
            <p className="api-tree-kinship-status">
              Chưa ghi nhận đường liên hệ gia đình trực tiếp giữa {fromNode?.fullName} và{' '}
              {toNode?.fullName}.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
