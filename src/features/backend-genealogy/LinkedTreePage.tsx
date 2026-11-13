import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Minus, Plus } from 'lucide-react';
import { EmptyState, PageSkeleton } from '@/shared/ui';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { useApiClan } from '@/features/backend-workspace/clan-context';
import { ApiFamilyCanvas } from './ApiFamilyCanvas';
import { layoutFamily } from './family-layout';
import { treeNavigationApi } from './tree-navigation';
import './api-tree.css';
import '@/features/genealogy/genealogy.css';

export function LinkedTreePage() {
  const [params] = useSearchParams();
  const from = Number(params.get('from'));
  const back = Number.isSafeInteger(from) && from > 0 ? `/tree?focus=${from}` : '/tree';
  const { userId } = useApiClan();
  const raw = Number(useParams().linkId);
  const linkId = Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  const result = useQuery({
    queryKey: ['linked-tree', userId, linkId],
    queryFn: ({ signal }) => treeNavigationApi.graph(linkId!, signal),
    enabled: linkId !== null,
    retry: false,
    staleTime: 0,
  });
  const [chosen, setChosen] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const layout = useMemo(
    () => (result.data ? layoutFamily(result.data.graph, []) : null),
    [result.data],
  );
  const graph = result.data?.graph;
  const focusId = graph?.nodes.some((node) => node.id === chosen)
    ? chosen
    : (graph?.focusMemberId ?? null);
  const selected = graph?.nodes.find((node) => node.id === focusId);

  return (
    <div className="genealogy-page api-tree-page">
      <header className="genealogy-page-heading">
        <div>
          <Link className="button button-ghost" to={back}>
            <ArrowLeft size={16} /> Quay lại cây của mình
          </Link>
          <h1>Gia phả liên kết</h1>
          {result.data && (
            <p>
              {result.data.targetClanName} · {result.data.targetTreeName} · Chỉ xem
            </p>
          )}
        </div>
      </header>
      {linkId === null ? (
        <EmptyState
          title="Liên kết không hợp lệ"
          description="Hãy mở từ một hồ sơ trong cây gia phả của bạn."
        />
      ) : result.isPending ? (
        <PageSkeleton variant="tree" label="Đang tải cây được chia sẻ…" heading={false} />
      ) : result.isError ? (
        <WorkspaceProblem
          error={result.error}
          scope="gia phả liên kết"
          retry={() => void result.refetch()}
        />
      ) : graph && layout ? (
        <section className="genealogy-workspace card">
          <div className="genealogy-toolbar">
            <strong>{result.data.targetTreeName}</strong>
            <span>
              Chỉ xem · {graph.nodes.length}
              {graph.limitReached ? '+' : ''} hồ sơ
            </span>
            <div className="genealogy-zoom">
              <button
                type="button"
                aria-label="Thu nhỏ cây"
                disabled={zoom <= 0.3}
                onClick={() =>
                  setZoom((value) => Math.max(0.3, Math.round((value - 0.1) * 10) / 10))
                }
              >
                <Minus size={15} />
              </button>
              <span>{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                aria-label="Phóng to cây"
                disabled={zoom >= 1.5}
                onClick={() =>
                  setZoom((value) => Math.min(1.5, Math.round((value + 0.1) * 10) / 10))
                }
              >
                <Plus size={15} />
              </button>
            </div>
          </div>
          {graph.limitReached && <p role="status">Cây lớn hơn phạm vi đang hiển thị.</p>}
          <div className="genealogy-body">
            <div className="genealogy-canvas-area">
              <div
                className="genealogy-scroll"
                role="region"
                tabIndex={0}
                aria-label="Cây gia phả được chia sẻ"
              >
                <div
                  style={{
                    width: layout.width * zoom,
                    height: layout.height * zoom,
                    position: 'relative',
                  }}
                >
                  <ApiFamilyCanvas
                    layout={layout}
                    focusId={focusId}
                    onSelect={setChosen}
                    zoom={zoom}
                  />
                </div>
              </div>
            </div>
            <aside className="genealogy-member-panel">
              <h2>{selected?.fullName ?? 'Chọn một hồ sơ trên cây'}</h2>
              <p>Thông tin được chủ dòng họ đích chia sẻ để đọc. Không thể sửa từ liên kết này.</p>
              <p>
                <Link className="button button-secondary" to={back}>
                  Quay lại cây của mình
                </Link>
              </p>
            </aside>
          </div>
        </section>
      ) : null}
    </div>
  );
}
