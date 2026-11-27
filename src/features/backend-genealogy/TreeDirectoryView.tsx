import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  GitFork,
  Heart,
  Search,
} from 'lucide-react';
import { Avatar } from '@/shared/ui';
import type { BackendGraph } from '@/features/backend-workspace/model';
import { foldVietnamese } from '@/features/backend-members/MemberPicker';
import type { TreeGenerations } from './generations';
import { lifeYears } from './lineage';
import { buildDirectoryTree, type DirectoryEntry, type TreeFilterOptions } from './tree-filter';

function collectExpandableIds(entries: DirectoryEntry[], bucket: Set<number>) {
  for (const entry of entries) {
    if (entry.children.length > 0) {
      bucket.add(entry.node.id);
      collectExpandableIds(entry.children, bucket);
    }
  }
}

function filterEntriesByQuery(entries: DirectoryEntry[], query: string): DirectoryEntry[] {
  if (!query) return entries;
  const result: DirectoryEntry[] = [];
  for (const entry of entries) {
    const selfMatch = foldVietnamese(entry.node.fullName).includes(query);
    const spouseMatch = entry.spouses.some((spouse) =>
      foldVietnamese(spouse.fullName).includes(query),
    );
    const matchedChildren = filterEntriesByQuery(entry.children, query);
    if (selfMatch || spouseMatch || matchedChildren.length > 0) {
      result.push({
        ...entry,
        children: selfMatch || spouseMatch ? entry.children : matchedChildren,
      });
    }
  }
  return result;
}

export function TreeDirectoryView({
  graph,
  generations,
  filters,
  focusId,
  kinshipPair,
  onSelect,
  onShowOnDiagram,
}: {
  graph: BackendGraph;
  generations: TreeGenerations | null;
  filters: TreeFilterOptions;
  focusId: number | null;
  kinshipPair: { fromId: number | null; toId: number | null } | null;
  onSelect: (id: number) => void;
  onShowOnDiagram: (id: number) => void;
}) {
  const [query, setQuery] = useState('');
  const roots = useMemo(
    () => buildDirectoryTree(graph, generations, filters),
    [graph, generations, filters],
  );
  const allExpandable = useMemo(() => {
    const ids = new Set<number>();
    collectExpandableIds(roots, ids);
    return ids;
  }, [roots]);
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());
  const foldedQuery = foldVietnamese(query.trim());
  const visibleRoots = useMemo(
    () => filterEntriesByQuery(roots, foldedQuery),
    [roots, foldedQuery],
  );

  const toggle = (id: number) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const expandAll = () => setCollapsed(new Set());
  const collapseAll = () => setCollapsed(new Set(allExpandable));

  const renderEntry = (entry: DirectoryEntry, depth: number) => {
    const { node, generation, spouses, children } = entry;
    const isExpanded = foldedQuery.length > 0 || !collapsed.has(node.id);
    const isFocused = node.id === focusId;
    const isDeceased = node.lifeStatus === 'DECEASED';
    const kinshipRole =
      kinshipPair?.fromId === node.id
        ? 'Người 1'
        : kinshipPair?.toId === node.id
          ? 'Người 2'
          : null;

    return (
      <li key={node.id} className="api-tree-dir-item">
        <div
          className={`api-tree-dir-row${isFocused ? ' is-selected' : ''}${
            isDeceased ? ' is-deceased' : ''
          }${kinshipRole ? ' is-kinship-picked' : ''}`}
          style={{ paddingLeft: `${12 + Math.min(depth, 7) * 22}px` }}
        >
          {children.length > 0 ? (
            <button
              type="button"
              className="api-tree-dir-toggle"
              aria-expanded={isExpanded}
              aria-label={
                isExpanded ? `Thu gọn nhánh ${node.fullName}` : `Mở nhánh ${node.fullName}`
              }
              onClick={() => toggle(node.id)}
            >
              {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </button>
          ) : (
            <span className="api-tree-dir-leaf-dot" aria-hidden="true" />
          )}
          <button type="button" className="api-tree-dir-main" onClick={() => onSelect(node.id)}>
            <Avatar name={node.fullName} size="sm" />
            <span className="api-tree-dir-copy">
              <span className="api-tree-dir-name">
                <strong>{node.fullName}</strong>
                {generation !== null && <em className="api-tree-dir-gen">Đời {generation}</em>}
                {kinshipRole && <em className="api-tree-dir-pick">{kinshipRole}</em>}
              </span>
              <span className="api-tree-dir-meta">
                <span>{lifeYears(node)}</span>
                {isDeceased && <span>· Đã mất</span>}
                {children.length > 0 && <span>· {children.length} con</span>}
              </span>
            </span>
          </button>
          {spouses.length > 0 && (
            <div className="api-tree-dir-spouses" aria-label="Hôn phối">
              {spouses.map((spouse) => (
                <button
                  key={spouse.id}
                  type="button"
                  className={`api-tree-dir-spouse${spouse.lifeStatus === 'DECEASED' ? ' is-deceased' : ''}${
                    spouse.id === focusId ? ' is-selected' : ''
                  }`}
                  onClick={() => onSelect(spouse.id)}
                >
                  <Heart size={12} aria-hidden="true" />
                  {spouse.fullName}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="api-tree-dir-jump"
            title="Mở vị trí trên sơ đồ"
            aria-label={`Xem ${node.fullName} trên sơ đồ`}
            onClick={() => onShowOnDiagram(node.id)}
          >
            <GitFork size={14} aria-hidden="true" />
            <span>Sơ đồ</span>
          </button>
        </div>
        {children.length > 0 && isExpanded && (
          <ul className="api-tree-dir-branch">
            {children.map((child) => renderEntry(child, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className="api-tree-directory" role="region" aria-label="Danh sách phả đồ dạng thư mục">
      <div className="api-tree-dir-bar">
        <label className="api-tree-dir-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={query}
            placeholder="Lọc nhanh tên thành viên trong thư mục…"
            aria-label="Lọc nhanh tên thành viên trong thư mục"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="api-tree-dir-actions">
          <button type="button" className="api-tree-dir-btn" onClick={expandAll}>
            <ChevronsUpDown size={14} aria-hidden="true" />
            Mở hết
          </button>
          <button type="button" className="api-tree-dir-btn" onClick={collapseAll}>
            <ChevronsDownUp size={14} aria-hidden="true" />
            Thu gọn
          </button>
        </div>
      </div>
      {visibleRoots.length === 0 ? (
        <p className="api-tree-dir-empty">
          Không tìm thấy thành viên nào khớp với “{query.trim()}”.
        </p>
      ) : (
        <ul className="api-tree-dir-list">{visibleRoots.map((entry) => renderEntry(entry, 0))}</ul>
      )}
    </div>
  );
}
