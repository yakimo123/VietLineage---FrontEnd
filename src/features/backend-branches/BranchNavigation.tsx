import { ChevronDown, ChevronRight, LoaderCircle } from 'lucide-react';
import type { ProjectedBranchCanvas } from './branch-graph-state';

export function BranchNavigation({
  view,
  expanding,
  onToggle,
}: {
  view: ProjectedBranchCanvas;
  expanding: ReadonlySet<number>;
  onToggle: (branchId: number) => void;
}) {
  if (view.markersByBranch.size === 0) return null;
  const names = new Map(view.graph.nodes.map((node) => [node.id, node.fullName]));
  return (
    <div className="api-branch-navigation" role="group" aria-label="Các chi trong sơ đồ">
      {[...view.markersByBranch.values()].map((marker) => {
        const busy = expanding.has(marker.branchId);
        const Icon = busy ? LoaderCircle : marker.isOpen ? ChevronDown : ChevronRight;
        return (
          <button
            className="button button-secondary"
            type="button"
            key={marker.branchId}
            aria-pressed={marker.isOpen}
            aria-busy={busy || undefined}
            disabled={busy || (!marker.canCollapse && !marker.canExpand)}
            onClick={() => onToggle(marker.branchId)}
          >
            <Icon size={15} aria-hidden="true" />
            <span>
              <strong>{marker.name}</strong>
              <small>{names.get(marker.rootMemberId)}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}
