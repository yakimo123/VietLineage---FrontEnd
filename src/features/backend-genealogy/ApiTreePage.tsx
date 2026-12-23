import {
  Component,
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
  type CSSProperties,
} from 'react';
import { Link, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Crosshair,
  Download,
  FileSpreadsheet,
  GitBranch,
  GitFork,
  Heart,
  Info,
  ListTree,
  LoaderCircle,
  Maximize,
  Move,
  Minus,
  Pencil,
  Palette,
  Plus,
  Redo2,
  RotateCcw,
  SlidersHorizontal,
  Users,
  Undo2,
  X,
} from 'lucide-react';
import { Avatar, Badge, EmptyState, MoreActions, PageSkeleton, SavedMark } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { preferredScrollBehavior as scrollBehavior } from '@/shared/lib/motion';
import { intentProps } from '@/shared/lib/intent';
import { Shared, sharedName } from '@/shared/lib/shared-transition';
import { useMemberIntent } from '@/features/backend-members/member-query';
import { useActiveClan, apiKeys } from '@/features/backend-workspace/clan-context';
import { RelationshipSaveNotice } from './RelationshipReview';
import { ProfileShareButton } from '@/features/backend-profile-share/ProfileShareButton';
import { backendWorkspaceRepository } from '@/features/backend-workspace/repository';
import {
  formatGenealogyDate,
  type BackendEdge,
  type BackendGraph,
  type BackendNode,
} from '@/features/backend-workspace/model';
import { problemKind, WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { clanShortName } from '@/features/backend-workspace/ClanChooser';
import { ApiFamilyCanvas, memberDomId } from './ApiFamilyCanvas';
import { lifeLabels } from './tree-text';
import { completeFamilySource, panelFamily } from './panel-family';
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  familyOf,
  layoutFamily,
  type FamilyLayout,
} from './family-layout';
import { bloodlineToFounder, type Bloodline } from './bloodline';
import {
  GROWTH_CARD_LIMIT,
  cancelTreeMotion,
  motionAllowed,
  playRearrange,
  playZoom,
  snapshotCards,
} from './tree-motion';
import { treeGenerations } from './generations';
import { lifeYears } from './lineage';
import { useMyProfileLink, useSiblingOrders, useTreeGraph, type GraphScope } from './queries';
import { labels } from './model';
import { treePath } from './tree-path';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { TreeMemberMenu } from './tree-editor/TreeMemberMenu';
import { TreeQuickAddDialog } from './tree-editor/TreeQuickAddDialog';
import { AncestorPreviewDialog } from './tree-editor/AncestorPreviewDialog';
import { CHILD_NEEDS_PARTNER, spouseFirst, type QuickAdd } from './tree-editor/tree-member-actions';
import { branchLayoutScope } from './tree-editor/presentation-store';
import { useTreeArrangement } from './tree-editor/use-tree-arrangement';
import { scaleFamilyLayout } from './tree-editor/tree-arrangement';
import {
  useTreeAppearance,
  treeFontFamily,
  treeAppearanceStyle,
} from './tree-editor/tree-appearance';
import { TreeAppearancePanel } from './tree-editor/TreeAppearancePanel';
import { TreeExportDialog } from './tree-export/TreeExportDialog';
import { TreeExcelDialog } from './tree-excel/TreeExcelDialog';
import { PlanLimit } from '@/features/backend-subscription/PlanLimit';
import { subscriptionKeys } from '@/features/backend-subscription/queries';

import { TreeNavigationPanel } from './TreeNavigationPanel';
import { CrossTreeRelationship } from './CrossTreeRelationship';
import { filterTreeGraph } from './tree-filter';
import {
  FOLD_FROM_GENERATION,
  FOLD_MIN_HIDDEN,
  branchesToShow,
  foldTree,
  foldableTree,
} from './tree-collapse';
import { TreeDirectoryView } from './TreeDirectoryView';
import { TreeKinshipBar } from './TreeKinshipBar';
import { TreeMinimap } from './TreeMinimap';
import { MemberPicker } from '@/features/backend-members/MemberPicker';
import {
  DEFAULT_BRANCH_EXPAND_DEPTH,
  DEFAULT_BRANCH_MAX_EDGES,
  DEFAULT_BRANCH_MAX_NODES,
  DEFAULT_BRANCH_OVERVIEW_DEPTH,
  MOBILE_BRANCH_MAX_EDGES,
  MOBILE_BRANCH_MAX_NODES,
  type FamilyBranch,
} from '@/features/backend-branches/model';
import { memberCursorKey } from '@/features/backend-branches/branch-graph-state';
import {
  useAllTreeBranches,
  useBranchGraphController,
  useTreeActiveBranchesProbe,
} from '@/features/backend-branches/queries';
import { branchMemberIds } from '@/features/backend-branches/branch-member-scope';
import {
  BranchTreeEditorDialog,
  type BranchTreeEditMode,
} from '@/features/backend-branches/BranchTreeEditorDialog';
import { BranchManagerDrawer } from '@/features/backend-branches/BranchManagerDrawer';
import { BranchDetailDrawer } from '@/features/backend-branches/BranchDetailDrawer';
import { BranchFormDialog } from '@/features/backend-branches/BranchFormDialog';
import { BranchNavigation } from '@/features/backend-branches/BranchNavigation';
import { TreeScopeNavigator } from './TreeScopeNavigator';
import { readTreeScope, treeScopeKey, writeTreeScope, type TreeReadingScope } from './tree-scope';
import '@/features/backend-branches/api-branches.css';
import '@/features/backend-members/api-members.css';
import './tree-editor/tree-editor.css';
import './tree-editor/tree-appearance.css';
import '@/features/genealogy/genealogy.css';
import './api-tree.css';

/**
 * "Vừa màn hình" never goes below the smallest zoom the "−" button allows (N6-8: a 150-person
 * tree used to drop to 15 %, cards became dots and the right side was still cut off).
 */
const MIN_FIT_ZOOM = 0.3;

/** The drawing area inside the scroll box's padding. */
function innerSize(viewport: HTMLElement) {
  const style = getComputedStyle(viewport);
  return {
    width: viewport.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
    height: viewport.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
  };
}

function centerSelected(
  viewport: HTMLDivElement | null,
  focusId: number | null,
  behavior: ScrollBehavior = scrollBehavior(),
) {
  if (!viewport || focusId === null) return;
  const node = document.getElementById(memberDomId(focusId));
  if (!node) return;
  const viewportRect = viewport.getBoundingClientRect();
  const nodeRect = node.getBoundingClientRect();
  viewport.scrollTo({
    left: Math.max(
      0,
      viewport.scrollLeft +
        nodeRect.left -
        viewportRect.left -
        viewport.clientWidth / 2 +
        nodeRect.width / 2,
    ),
    top: Math.max(
      0,
      viewport.scrollTop +
        nodeRect.top -
        viewportRect.top -
        viewport.clientHeight / 2 +
        nodeRect.height / 2,
    ),
    behavior,
  });
}

/**
 * On a laptop or projector the drawing area runs past the bottom of the window, and a fitted or
 * re-centred tree sits in the middle of that area — below the fold. Scroll the page just enough
 * to bring that middle into view, never past the top of the tree card, so the zoom buttons stay
 * reachable. Nothing moves when the middle is already in sight.
 */
function revealDrawing(viewport: HTMLElement | null) {
  if (!viewport) return;
  const area = viewport.getBoundingClientRect();
  const middle = area.top + area.height / 2;
  const margin = 80;
  if (middle >= margin && middle <= window.innerHeight - margin) return;
  const card = viewport.closest('.genealogy-workspace') ?? viewport;
  const by = Math.min(card.getBoundingClientRect().top, middle - window.innerHeight / 2);
  window.scrollBy({ top: by, behavior: scrollBehavior() });
}

/** Trees already grown in this page session: the growth plays on the first open only. */
const grownTrees = new Set<string>();
const noEdges: BackendEdge[] = [];

type RearrangeProps = {
  layout: FamilyLayout;
  zoom: number;
  /** False while the first-open growth plays: cards are already animating in. */
  animate: boolean;
  viewport: RefObject<HTMLDivElement | null>;
  /** Positions the viewport before the new card positions are measured. */
  onPlaced: () => void;
  children: ReactNode;
};
type RearrangeSnapshot = { boxes: Map<string, DOMRect> | null };
/**
 * Keeps the drawing readable when a new layout replaces it: reads the cards' screen boxes just
 * before React swaps the drawing, lets the page re-centre, then glides the cards from where they
 * were. A class component because only getSnapshotBeforeUpdate runs before the DOM changes.
 */
class Rearrange extends Component<RearrangeProps> {
  componentDidMount() {
    this.props.onPlaced();
  }
  getSnapshotBeforeUpdate(previous: Readonly<RearrangeProps>): RearrangeSnapshot | null {
    if (previous.layout === this.props.layout) return null;
    const viewport = this.props.viewport.current;
    // A zoom in the same step (finding someone in a folded branch) has its own animation.
    const glide = this.props.animate && previous.zoom === this.props.zoom;
    const snapshot = {
      boxes: glide && viewport && motionAllowed() ? snapshotCards(viewport) : null,
    };
    // Capture the currently drawn positions, then remove the previous effect before measuring
    // the incoming layout. Rapid changes should not stack offsets or revive old connectors.
    if (viewport) cancelTreeMotion(viewport);
    return snapshot;
  }
  componentDidUpdate(
    _previous: Readonly<RearrangeProps>,
    _state: unknown,
    snapshot: RearrangeSnapshot | null,
  ) {
    if (!snapshot) return;
    this.props.onPlaced();
    const viewport = this.props.viewport.current;
    if (snapshot.boxes && viewport) playRearrange(viewport, snapshot.boxes, this.props.zoom);
  }
  render() {
    return this.props.children;
  }
}

type ZoomIntent = {
  from: number;
  /** Screen point kept still (the middle of the view); null when fitting the whole tree. */
  screen: { x: number; y: number } | null;
  /** The drawing point under `screen`, in the drawing's own pixels. */
  point: { x: number; y: number } | null;
  /** Or the person to bring under `screen`, placed once the new drawing (an opened branch) exists. */
  person?: number;
};
const partnerStates: Record<string, string> = labels.partnership;
const isPartial = (graph: BackendGraph) =>
  graph.limitReached || graph.hasMore || graph.completeness === 'LIMIT_REACHED';

/** Stitch “Cây gia phả” with the server family graph (several marriages, exact parents). */
export function ApiTreePage() {
  const { clan, trees, tree, setTreeId, isOwner, userId } = useActiveClan();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const owner = isOwner === true;
  const selected = params.has('treeId')
    ? trees.find(
        (item) =>
          (!params.has('clanId') || params.get('clanId') === String(clan.id)) &&
          String(item.id) === params.get('treeId'),
      )
    : tree;
  useEffect(() => {
    if (params.has('treeId') && selected && tree?.id !== selected.id) setTreeId(selected.id);
  }, [params, selected, setTreeId, tree?.id]);
  if (!selected) {
    if (!params.has('treeId')) return <NoTree owner={owner} clanName={clan.name} />;
    return (
      <EmptyState
        title="Không mở được cây gia phả này"
        description="Cây không còn trong danh sách bạn được xem. Hãy chọn một cây khác."
        action={
          <Link to="/trees" className="button button-primary">
            Danh sách cây gia phả
          </Link>
        }
      />
    );
  }
  return (
    <TreeWorkspace
      key={`${userId}:${clan.id}:${selected.id}`}
      treeId={selected.id}
      treeName={selected.name}
      clanName={clan.name}
      trees={trees}
      onTree={(id) => {
        if (!trees.some((item) => item.id === id)) return;
        setTreeId(id);
        void navigate(treePath(clan.id, id));
      }}
      owner={owner}
    />
  );
}

function TreeWorkspace({
  treeId,
  treeName,
  clanName,
  trees,
  onTree,
  owner,
}: {
  treeId: number;
  treeName: string;
  clanName: string;
  trees: { id: number; name: string }[];
  onTree: (id: number) => void;
  owner: boolean;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [excelOpen, setExcelOpen] = useState(false);
  const addingMember = searchParams.get('addMember') === '1';
  const showMemberDialog = (open: boolean) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (open) next.set('addMember', '1');
        else next.delete('addMember');
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  const { userId, refresh, clan, canManageEvents, canManageMemberProfiles } = useActiveClan();
  const profileWriter = owner || canManageMemberProfiles === true;
  const editableBranches = useAllTreeBranches(treeId, 'all', !owner);
  const [branchEdit, setBranchEdit] = useState<{
    branch: FamilyBranch;
    memberId: number;
    mode: BranchTreeEditMode;
  } | null>(null);
  const navigate = useNavigate();
  const warm = useMemberIntent();
  const requestedFocus = Number(searchParams.get('focus'));
  const navigationType = useNavigationType();
  const readingScope = readTreeScope(searchParams);
  const readingKey = treeScopeKey(readingScope);
  const initialBranchView =
    searchParams.get('view') === 'branches' || readingScope.kind !== 'overview';
  const [branchDirectoryOpen, setBranchDirectoryOpen] = useState(false);
  const [scopeMode, setScopeMode] = useState<'all' | 'BRANCHES' | GraphScope['direction']>(() =>
    initialBranchView ? 'BRANCHES' : 'all',
  );
  const userChoseScope = useRef(initialBranchView);
  const chooseScopeMode = (
    next: 'all' | 'BRANCHES' | GraphScope['direction'],
    selectedMemberId?: number,
  ) => {
    userChoseScope.current = true;
    setScopeMode(next);
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current);
        if (next === 'BRANCHES') params.set('view', 'branches');
        else {
          params.delete('view');
          params.delete('scopeBranch');
          params.delete('scopeRoot');
          if (next !== 'all' && selectedMemberId !== undefined) {
            params.set('focus', String(selectedMemberId));
          }
        }
        return params;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  useEffect(() => {
    if (initialBranchView) {
      userChoseScope.current = true;
      setScopeMode('BRANCHES');
    }
  }, [initialBranchView, readingKey]);
  const [depth, setDepth] = useState(3);
  const isNarrowScreen = () =>
    typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches === true;
  const branchStartMemberId = readingScope.kind === 'member' ? readingScope.id : null;
  const rootBranchId = readingScope.kind === 'branch' ? readingScope.id : null;
  const [branchOverviewDepth, setBranchOverviewDepth] = useState(DEFAULT_BRANCH_OVERVIEW_DEPTH);
  const [branchExpandDepth, setBranchExpandDepth] = useState(DEFAULT_BRANCH_EXPAND_DEPTH);
  const [branchMaxNodes, setBranchMaxNodes] = useState(() =>
    isNarrowScreen() ? MOBILE_BRANCH_MAX_NODES : DEFAULT_BRANCH_MAX_NODES,
  );
  const [branchMaxEdges, setBranchMaxEdges] = useState(() =>
    isNarrowScreen() ? MOBILE_BRANCH_MAX_EDGES : DEFAULT_BRANCH_MAX_EDGES,
  );
  const requestedBranchId = Number(searchParams.get('branchId'));
  const [branchDrawer, setBranchDrawer] = useState<
    'list' | { detailId: number; fromList?: boolean } | null
  >(() =>
    Number.isSafeInteger(requestedBranchId) && requestedBranchId > 0
      ? { detailId: requestedBranchId }
      : searchParams.get('panel') === 'branches'
        ? 'list'
        : null,
  );
  const [branchForm, setBranchForm] = useState<
    { mode: 'create'; rootMemberId: number | null } | { mode: 'edit'; branch: FamilyBranch } | null
  >(null);
  const [branchFeedback, setBranchFeedback] = useState('');
  useEffect(() => {
    if (!branchFeedback) return;
    const timer = window.setTimeout(() => setBranchFeedback(''), 6000);
    return () => window.clearTimeout(timer);
  }, [branchFeedback]);

  const branchProbe = useTreeActiveBranchesProbe(treeId);
  const waitingInitialBranchProbe =
    !userChoseScope.current && scopeMode === 'all' && branchProbe.isPending;
  useEffect(() => {
    if (
      !userChoseScope.current &&
      scopeMode === 'all' &&
      branchProbe.data &&
      branchProbe.data.anchoredCount > 0
    ) {
      setScopeMode('BRANCHES');
    }
  }, [branchProbe.data, scopeMode]);

  const inBranchMode =
    scopeMode === 'BRANCHES' ||
    (!userChoseScope.current &&
      scopeMode === 'all' &&
      Boolean(branchProbe.data && branchProbe.data.anchoredCount > 0));
  const [pendingExpandBranchId, setPendingExpandBranchId] = useState<number | null>(null);
  const branchCanvas = useBranchGraphController({
    treeId,
    enabled: inBranchMode,
    focusMemberId: branchStartMemberId,
    selectedMemberId:
      Number.isSafeInteger(requestedFocus) && requestedFocus > 0 ? requestedFocus : null,
    rootBranchId,
    overviewDepth: branchOverviewDepth,
    expandDepth: branchExpandDepth,
    maxNodes: branchMaxNodes,
    maxEdges: branchMaxEdges,
  });
  const branchCenterIntent = useRef<{
    id: number;
    open: boolean;
    screen?: { x: number; y: number };
  } | null>(null);
  const toggleCanvasBranch = (branchId: number) => {
    const marker = branchCanvas.projected?.markersByBranch.get(branchId);
    if (!marker || branchCanvas.expandingIds.has(branchId)) return;
    if (!marker.canExpand && !marker.canCollapse) return;
    const rect = document.getElementById(memberDomId(marker.rootMemberId))?.getBoundingClientRect();
    const viewport = canvas.current?.getBoundingClientRect();
    branchCenterIntent.current = {
      id: branchId,
      open: !marker.isOpen,
      screen:
        rect &&
        viewport &&
        rect.top >= viewport.top &&
        rect.bottom <= viewport.bottom &&
        rect.left >= viewport.left &&
        rect.right <= viewport.right
          ? { x: rect.left, y: rect.top }
          : undefined,
    };
    branchCanvas.toggleBranchMarker(branchId);
  };
  useEffect(() => {
    if (
      !inBranchMode ||
      readingScope.kind !== 'overview' ||
      pendingExpandBranchId === null ||
      !branchCanvas.projected
    )
      return;
    const target = pendingExpandBranchId;
    setPendingExpandBranchId(null);
    if (!branchCanvas.projected.markersByBranch.get(target)?.isOpen) {
      const marker = branchCanvas.projected.markersByBranch.get(target);
      void branchCanvas.expandBranch(target, marker?.sourceSliceId ?? null);
    }
  }, [branchCanvas, inBranchMode, pendingExpandBranchId, readingScope.kind]);

  const [zoom, setZoom] = useState(1);
  // N6-8: true after "Vừa màn hình" stopped at the readable zoom because the tree is wider.
  const [fitTooWide, setFitTooWide] = useState(false);
  // P1-9: decided on the first drawing. A tree too large to read whole at the smallest zoom opens
  // folded from Đời 4 ('on'); 'all' shows everyone. `large` remembers it so it can fold again.
  const [fold, setFold] = useState<'unknown' | 'on' | 'all'>('unknown');
  const [large, setLarge] = useState(false);
  const [openBranches, setOpenBranches] = useState<ReadonlySet<number>>(() => new Set());
  const canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const link = useMyProfileLink(treeId);
  const focusFromUrl =
    Number.isSafeInteger(requestedFocus) && requestedFocus > 0 ? requestedFocus : null;
  const scope: GraphScope | null =
    scopeMode === 'all' || scopeMode === 'BRANCHES' || focusFromUrl === null
      ? null
      : { focusMemberId: focusFromUrl, direction: scopeMode, depth };
  // A new scope, person or depth keeps the tools and the current drawing (marked as updating)
  // until the server answers, instead of blanking the whole card on every choice.
  const legacyGraph = useTreeGraph(
    inBranchMode || waitingInitialBranchProbe ? undefined : treeId,
    scope,
    { keepShown: true },
  );
  const graph:
    | {
        isPending: true;
        isError: false;
        isSuccess: false;
        data: undefined;
        error: null;
        refetch: () => Promise<unknown>;
      }
    | {
        isPending: false;
        isError: true;
        isSuccess: false;
        data: undefined;
        error: unknown;
        refetch: () => Promise<unknown>;
      }
    | {
        isPending: false;
        isError: false;
        isSuccess: true;
        data: BackendGraph;
        error: null;
        refetch: () => Promise<unknown>;
      } = inBranchMode
    ? branchCanvas.projected
      ? {
          isPending: false,
          isError: false,
          isSuccess: true,
          data: branchCanvas.projected.graph,
          error: null,
          refetch: branchCanvas.overviewQuery.refetch,
        }
      : branchCanvas.overviewQuery.isError
        ? {
            isPending: false,
            isError: true,
            isSuccess: false,
            data: undefined,
            error: branchCanvas.overviewQuery.error,
            refetch: branchCanvas.overviewQuery.refetch,
          }
        : {
            isPending: true,
            isError: false,
            isSuccess: false,
            data: undefined,
            error: null,
            refetch: branchCanvas.overviewQuery.refetch,
          }
    : legacyGraph.isPending
      ? {
          isPending: true,
          isError: false,
          isSuccess: false,
          data: undefined,
          error: null,
          refetch: legacyGraph.refetch,
        }
      : legacyGraph.isError
        ? {
            isPending: false,
            isError: true,
            isSuccess: false,
            data: undefined,
            error: legacyGraph.error,
            refetch: legacyGraph.refetch,
          }
        : {
            isPending: false,
            isError: false,
            isSuccess: true,
            data: legacyGraph.data,
            error: null,
            refetch: legacyGraph.refetch,
          };
  const updating = inBranchMode
    ? (branchCanvas.overviewQuery.isFetching && Boolean(branchCanvas.projected)) ||
      branchCanvas.expandingIds.size > 0 ||
      branchCanvas.expandingMemberKeys.size > 0 ||
      branchCanvas.loadingMoreRoots
    : legacyGraph.isPlaceholderData;
  // Scoped branch-graph mode never fetches the full 10k-node tree snapshot or full sibling-orders list (spec §5.6).
  const wholeGraph = useTreeGraph(
    inBranchMode || waitingInitialBranchProbe ? undefined : treeId,
    null,
  );
  const siblingOrders = useSiblingOrders(
    inBranchMode || waitingInitialBranchProbe ? undefined : treeId,
  );
  const partialGraph = Boolean(graph.data && isPartial(graph.data));
  const generations = useMemo(
    () =>
      wholeGraph.data && !isPartial(wholeGraph.data)
        ? treeGenerations(wholeGraph.data)
        : inBranchMode && graph.data && readingScope.kind === 'overview' && !isPartial(graph.data)
          ? treeGenerations(graph.data)
          : null,
    [wholeGraph.data, inBranchMode, graph.data, readingScope.kind],
  );
  const numbered = generations && generations.of.size > 0 ? generations : null;
  const [viewMode, setViewMode] = useState<'diagram' | 'directory'>('diagram');
  const viewGlide = useGlide<HTMLDivElement>(viewMode);
  const [hideSpouses, setHideSpouses] = useState(false);
  const [hideProfilePhoto, setHideProfilePhoto] = useState(() => {
    try {
      return localStorage.getItem('vl.tree.hideProfilePhoto') === '1';
    } catch {
      return false;
    }
  });
  const toggleProfilePhoto = () => {
    setHideProfilePhoto((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('vl.tree.hideProfilePhoto', next ? '1' : '0');
      } catch {
        // Ignore storage errors in restricted contexts.
      }
      return next;
    });
  };
  const [maxGeneration, setMaxGeneration] = useState<number | null>(null);
  const [kinshipOpen, setKinshipOpen] = useState(false);
  const [kinshipFrom, setKinshipFrom] = useState<number | null>(null);
  const [kinshipTo, setKinshipTo] = useState<number | null>(null);
  const filtered = useMemo(
    () =>
      graph.data ? filterTreeGraph(graph.data, numbered, { hideSpouses, maxGeneration }) : null,
    [graph.data, numbered, hideSpouses, maxGeneration],
  );
  const nodes = graph.data?.nodes;
  const shown = (id: number | undefined) =>
    id !== undefined && nodes?.some((node) => node.id === id) ? id : null;
  // Open on the reader's own profile, else on the founder at the top of the tree.
  const baseFocus =
    (focusFromUrl !== null && nodes?.some((node) => node.id === focusFromUrl)
      ? focusFromUrl
      : null) ??
    shown(link.data?.memberId) ??
    shown(numbered?.founder?.id);
  // Folding applies to the whole tree; a partial read is numbered on what the server sent.
  const foldNumbers = useMemo(
    () => (scopeMode !== 'all' || !graph.data ? null : (numbered ?? treeGenerations(graph.data))),
    [scopeMode, graph.data, numbered],
  );
  const foldable = useMemo(
    () => (filtered && foldNumbers ? foldableTree(filtered.graph, foldNumbers) : null),
    [filtered, foldNumbers],
  );
  // Folding is only offered when it takes away a real part of the drawing, the chosen person's
  // branch left open: a wide tree with one person in Đời 4 stays whole.
  const worthFolding = useMemo(() => {
    if (!foldable) return false;
    const open = new Set(
      baseFocus === null ? [] : branchesToShow(foldable, new Set<number>(), baseFocus),
    );
    return foldTree(foldable, open).hidden.size >= FOLD_MIN_HIDDEN;
  }, [foldable, baseFocus]);
  const folding = !inBranchMode && fold === 'on' ? foldable : null;
  const foldView = useMemo(
    () => (folding ? foldTree(folding, openBranches) : null),
    [folding, openBranches],
  );
  // The chosen person is never folded away: their branch opens with them and stays open, which
  // is also how a reader linked to a profile sees their own line on a large tree.
  if (folding && foldView && baseFocus !== null && foldView.hidden.has(baseFocus)) {
    const wanted = branchesToShow(folding, openBranches, baseFocus);
    if (wanted.length) setOpenBranches(new Set([...openBranches, ...wanted]));
    else setFold('all');
  }
  const activeGraph = foldView?.graph ?? filtered?.graph ?? graph.data;
  const autoLayout = useMemo(
    () => (activeGraph ? layoutFamily(activeGraph, siblingOrders.data ?? []) : null),
    [activeGraph, siblingOrders.data],
  );
  const filterKey = `${hideSpouses ? 'ns' : 's'}:${maxGeneration ?? 'all'}`;
  const branchSliceKey = inBranchMode
    ? `${readingKey}:${branchOverviewDepth}:${branchExpandDepth}:${branchCanvas.projected?.openBranchIds.join(',') ?? ''}:${branchCanvas.projected?.graph.nodes.length ?? 0}:${branchCanvas.projected?.graph.edges.length ?? 0}`
    : '';
  const scopeKey = `${userId}:${treeId}:${scopeMode}:${scope?.focusMemberId ?? ''}:${depth}:${branchSliceKey}:${filterKey}:${graph.data?.version ?? ''}`;
  const appearanceState = useTreeAppearance(userId, treeId, !!graph.data && !graph.isError);
  const appearance = appearanceState.appearance;
  // The same view must resolve to the same layout across accounts and graph revisions.
  const layoutScope = inBranchMode
    ? branchLayoutScope(
        readingKey,
        branchOverviewDepth,
        branchExpandDepth,
        branchCanvas.projected?.openBranchIds ?? [],
      )
    : scopeMode === 'all'
      ? 'all'
      : [scopeMode, scope?.focusMemberId, depth].join(':');
  const arrangement = useTreeArrangement(
    autoLayout,
    userId,
    treeId,
    'layout:' + layoutScope + ':' + filterKey,
  );
  const layout = useMemo(
    () =>
      arrangement.layout ? scaleFamilyLayout(arrangement.layout, appearance.fontSize / 14) : null,
    [arrangement.layout, appearance.fontSize],
  );
  const [arranging, setArranging] = useState(false);
  const [cardDragging, setCardDragging] = useState(false);
  const menuSequence = useRef(0);
  const [menuReady, setMenuReady] = useState<number | null>(null);
  const [menu, setMenu] = useState<{
    id: number;
    anchor: HTMLElement;
    scope: string;
    ticket: number;
  } | null>(null);
  // “Thêm con” / “Thêm vợ / chồng” open in a box over the tree (owner only, see the menu).
  const [quickAdd, setQuickAdd] = useState<{ mode: QuickAdd; memberId: number } | null>(null);
  const [ancestorPreview, setAncestorPreview] = useState<number | null>(null);
  const relative = quickAdd && graph.data?.nodes.find((node) => node.id === quickAdd.memberId);
  const [dialog, setDialog] = useState<{
    kind: 'appearance' | 'export';
    scope: string;
    viewport?: { x: number; y: number; width: number; height: number };
  } | null>(null);
  const latestScope = useRef(scopeKey);
  latestScope.current = scopeKey;
  useEffect(() => {
    if (!kinshipOpen) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setKinshipOpen(false);
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [kinshipOpen]);
  useEffect(() => {
    const host = canvas.current;
    if (!host) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const cancel = () => {
      if (preference.matches) cancelTreeMotion(host);
    };
    preference.addEventListener('change', cancel);
    return () => {
      preference.removeEventListener('change', cancel);
      cancelTreeMotion(host);
    };
  }, [graph.isSuccess]);
  const focusId = baseFocus ?? layout?.people[0]?.node.id ?? null;
  const selected = nodes?.find((node) => node.id === focusId);
  const branchRoots =
    editableBranches.data?.flatMap((b) => (b.rootMemberId ? [b.rootMemberId] : [])) ?? [];
  const branchGrantActive =
    branchEdit &&
    editableBranches.isSuccess &&
    !editableBranches.isFetching &&
    editableBranches.data.some(
      (b) =>
        b.id === branchEdit.branch.id &&
        b.status === 'ACTIVE' &&
        b.managementEnabled === true &&
        String(b.headUserId) === userId,
    );
  const selectedBranches =
    !owner && selected && graph.data && editableBranches.isSuccess && !editableBranches.isFetching
      ? editableBranches.data.filter(
          (b) =>
            b.status === 'ACTIVE' &&
            b.managementEnabled === true &&
            String(b.headUserId) === userId &&
            branchMemberIds(
              {
                graph: graph.data!,
                branches: [],
                branchId: b.id,
                branchVersion: b.version,
                continuations: [],
                nextRootAfterId: null,
                expansion: null,
              },
              b,
              branchRoots,
            ).has(selected.id),
        )
      : [];
  const selectedBranch = selectedBranches.length === 1 ? selectedBranches[0] : null;
  const [panelOpen, setPanelOpen] = useState(
    focusFromUrl !== null && readingScope.kind === 'overview',
  );
  const fullFamilySource =
    selected && wholeGraph.isSuccess && !wholeGraph.isPlaceholderData
      ? completeFamilySource(wholeGraph.data, selected.id)
      : undefined;
  const familyScope = selected
    ? ({ focusMemberId: selected.id, direction: 'FAMILY', depth: 1 } as const)
    : null;
  const ownFamily = useTreeGraph(
    panelOpen && selected && !selected.archived && !fullFamilySource && !wholeGraph.isLoading
      ? treeId
      : undefined,
    familyScope,
  );
  useEffect(() => {
    if (focusFromUrl !== null && readingScope.kind === 'overview') setPanelOpen(true);
  }, [focusFromUrl, readingScope.kind]);
  const select = (id: number, panel = true) => {
    if (panel) setPanelOpen(true);
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set('focus', String(id));
        next.delete('saved');
        return next;
      },
      { replace: true },
    );
  };
  type ReadingBookmark = {
    scope: TreeReadingScope;
    focus: number | null;
    zoom: number;
    left: number;
    top: number;
    branches: number[];
    version: number | null;
    overviewDepth: number;
    expandDepth: number;
    maxNodes: number;
    maxEdges: number;
  };
  const readingBookmarks = useRef(new Map<string, ReadingBookmark>());
  const readingTransitionKey = useRef<string | null>(null);
  const [readingHistory, setReadingHistory] = useState<TreeReadingScope[]>([]);
  const restoreReading = useRef<{
    key: string;
    bookmark: ReadingBookmark;
    remaining: number[];
    waiting: number | null;
    targetFocus?: number;
  } | null>(null);
  const saveReadingPosition = () => {
    if (!graph.data || !inBranchMode || updating || readingTransitionKey.current !== null) return;
    readingBookmarks.current.set(readingKey, {
      scope: readingScope,
      focus: focusId,
      zoom,
      left: canvas.current?.scrollLeft ?? 0,
      top: canvas.current?.scrollTop ?? 0,
      branches: [...(branchCanvas.projected?.openBranchIds ?? [])].filter(
        (id) => id !== rootBranchId,
      ),
      version: graph.data.version ?? null,
      overviewDepth: branchOverviewDepth,
      expandDepth: branchExpandDepth,
      maxNodes: branchMaxNodes,
      maxEdges: branchMaxEdges,
    });
    if (readingBookmarks.current.size > 20)
      readingBookmarks.current.delete(readingBookmarks.current.keys().next().value!);
  };
  const goReadingScope = (next: TreeReadingScope, remember = true, targetFocus?: number) => {
    // The URL may change before React commits the next scope. Back must cancel that pending
    // navigation even when its destination still matches the last rendered scope.
    if (
      treeScopeKey(next) === readingKey &&
      inBranchMode &&
      readingTransitionKey.current === null
    ) {
      if (targetFocus !== undefined) select(targetFocus, false);
      return;
    }
    saveReadingPosition();
    readingTransitionKey.current = treeScopeKey(next);
    if (remember) setReadingHistory((history) => [...history, readingScope].slice(-20));
    const bookmark = readingBookmarks.current.get(treeScopeKey(next));
    restoreReading.current = bookmark
      ? {
          key: treeScopeKey(next),
          bookmark,
          remaining: [...bookmark.branches],
          waiting: null,
          targetFocus,
        }
      : null;
    setPendingExpandBranchId(null);
    branchCenterIntent.current = null;
    userChoseScope.current = true;
    setScopeMode('BRANCHES');
    setPanelOpen(false);
    setBranchDirectoryOpen(false);
    setViewMode('diagram');
    setZoom(bookmark?.zoom ?? 1);
    setBranchOverviewDepth(bookmark?.overviewDepth ?? DEFAULT_BRANCH_OVERVIEW_DEPTH);
    setBranchExpandDepth(bookmark?.expandDepth ?? DEFAULT_BRANCH_EXPAND_DEPTH);
    setBranchMaxNodes(
      bookmark?.maxNodes ?? (isNarrowScreen() ? MOBILE_BRANCH_MAX_NODES : DEFAULT_BRANCH_MAX_NODES),
    );
    setBranchMaxEdges(
      bookmark?.maxEdges ?? (isNarrowScreen() ? MOBILE_BRANCH_MAX_EDGES : DEFAULT_BRANCH_MAX_EDGES),
    );
    setSearchParams(
      (current) => {
        const params = writeTreeScope(current, next);
        if (targetFocus ?? bookmark?.focus)
          params.set('focus', String(targetFocus ?? bookmark?.focus));
        return params;
      },
      { preventScrollReset: true },
    );
  };
  const backReadingScope = () => {
    const previous = readingHistory.at(-1);
    if (!previous) return;
    goReadingScope(previous, false);
    setReadingHistory((history) => history.slice(0, -1));
  };
  // Re-open branch IDs against the current server version, then restore the viewport.
  // Never restore hidden names/edges from an old snapshot after a permission change.
  useEffect(() => {
    const restore = restoreReading.current;
    if (!restore || restore.key !== readingKey) return;
    if (graph.isError || branchCanvas.sliceError) {
      restoreReading.current = null;
      readingBookmarks.current.clear();
      return;
    }
    if (!graph.data || branchCanvas.overviewQuery.isFetching || !layout || updating) return;
    if (restore.bookmark.version !== (graph.data.version ?? null)) {
      restoreReading.current = null;
      readingBookmarks.current.clear();
      setBranchFeedback('Cây đã thay đổi; đã mở phạm vi theo dữ liệu mới nhất.');
      return;
    }
    if (restore.waiting !== null) {
      if (!branchCanvas.projected?.openBranchIds.includes(restore.waiting)) return;
      restore.waiting = null;
    }
    while (restore.remaining.length) {
      const id = restore.remaining.shift()!;
      if (branchCanvas.projected?.openBranchIds.includes(id)) continue;
      const marker = branchCanvas.projected?.markersByBranch.get(id);
      // Re-read an expansion even if its marker was beyond the limited overview.
      restore.waiting = id;
      void branchCanvas.expandBranch(id, marker?.sourceSliceId ?? null);
      return;
    }
    const frame = requestAnimationFrame(() => {
      if (restoreReading.current !== restore) return;
      if (restore.targetFocus !== undefined)
        centerSelected(canvas.current, restore.targetFocus, 'instant');
      else
        canvas.current?.scrollTo({
          left: restore.bookmark.left,
          top: restore.bookmark.top,
          behavior: 'instant',
        });
      restoreReading.current = null;
      readingTransitionKey.current = null;
      setPanelOpen(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [readingKey, graph.data, graph.isError, branchCanvas, layout, updating]);
  // Capture committed viewport changes, not an event handler racing the router's popstate listener.
  useEffect(() => {
    const viewport = canvas.current;
    if (!viewport || !graph.data || !inBranchMode) return;
    const remember = () => {
      if (readingTransitionKey.current === readingKey && !updating && !restoreReading.current)
        readingTransitionKey.current = null;
      if (!restoreReading.current) saveReadingPosition();
    };
    remember();
    viewport.addEventListener('scroll', remember, { passive: true });
    return () => viewport.removeEventListener('scroll', remember);
  });
  const previousReadingKey = useRef(readingKey);
  useLayoutEffect(() => {
    if (previousReadingKey.current === readingKey) return;
    previousReadingKey.current = readingKey;
    if (navigationType !== 'POP') return;
    readingTransitionKey.current = readingKey;
    const bookmark = readingBookmarks.current.get(readingKey);
    restoreReading.current = bookmark
      ? { key: readingKey, bookmark, remaining: [...bookmark.branches], waiting: null }
      : null;
    if (bookmark) {
      setZoom(bookmark.zoom);
      setBranchOverviewDepth(bookmark.overviewDepth);
      setBranchExpandDepth(bookmark.expandDepth);
      setBranchMaxNodes(bookmark.maxNodes);
      setBranchMaxEdges(bookmark.maxEdges);
    }
    setBranchDirectoryOpen(false);
    setPanelOpen(false);
  }, [readingKey, navigationType]);
  const openBranchInContext = (branch: FamilyBranch) => {
    if (branch.rootMemberId === null) return;
    // Update scope and selected person in ONE URL mutation: router setters do not queue.
    goReadingScope({ kind: 'overview' }, true, branch.rootMemberId);
    setBranchDirectoryOpen(false);
    setViewMode('diagram');
    setPanelOpen(false);
    setPendingExpandBranchId(branch.id);
    branchCenterIntent.current = { id: branch.id, open: true };
    setBranchFeedback(
      'Đã chọn vị trí chi trong cây chung. Đoạn nối ngoài phạm vi tải sẽ chưa hiển thị.',
    );
  };

  const handleNodeSelect = (id: number) => {
    if (kinshipOpen) {
      if (kinshipFrom === null || (kinshipFrom !== null && kinshipTo !== null)) {
        setKinshipFrom(id);
        setKinshipTo(null);
      } else if (id === kinshipFrom) {
        setKinshipFrom(null);
      } else {
        setKinshipTo(id);
      }
      return;
    }
    select(id);
  };
  const kinshipPair = kinshipOpen ? { fromId: kinshipFrom, toId: kinshipTo } : null;
  // Someone reached by name (the search box, a name in the panel, a reference card) or by a link
  // from another screen glows once where they stand, after the view has flown there; from far
  // out the view first zooms in on them.
  const [reveal, setReveal] = useState<{ id: number; key: number } | null>(null);
  /** `exact`: a name picked in the search box, which always shows that person at 100 %. */
  const find = (id: number, exact = false) => {
    const zoomed = zoomOnto(id, exact);
    select(id);
    // The drawing itself comes fully into the window, so the person it centres is in sight.
    canvas.current?.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
    // Already at 100 %: the same person picked again is still brought to the middle.
    if (exact && !zoomed)
      requestAnimationFrame(() => requestAnimationFrame(() => centerSelected(canvas.current, id)));
    if (motionAllowed()) setReveal({ id, key: Date.now() });
  };
  // Folding the branch that holds the chosen person moves the choice up to its head first; the
  // branch folds once the new choice is in the address (else it would reopen for the old one).
  const foldAfterChoice = useRef<number | null>(null);
  // Keep the branch head in view even when folding also moves the selection.
  const foldAnchor = useRef<{ id: number; open: boolean; left: number; top: number } | null>(null);
  const toggleBranch = (id: number) => {
    const branch = foldView?.branches.get(id);
    if (!folding || !branch) return;
    const card = document.getElementById(memberDomId(id));
    const rect = card?.getBoundingClientRect();
    foldAnchor.current = rect ? { id, open: !branch.open, left: rect.left, top: rect.top } : null;
    const next = new Set(openBranches);
    if (branch.open) {
      next.delete(id);
      if (focusId !== null && foldTree(folding, next).hidden.has(focusId)) {
        foldAfterChoice.current = id;
        select(id, false);
        return;
      }
    } else next.add(id);
    setOpenBranches(next);
  };
  useEffect(() => {
    const head = foldAfterChoice.current;
    if (head === null || focusId !== head) return;
    foldAfterChoice.current = null;
    setOpenBranches((current) => new Set([...current].filter((item) => item !== head)));
  }, [focusId]);
  const placeTree = () => {
    if (foldAfterChoice.current !== null) return;
    const viewport = canvas.current;
    const anchor = foldAnchor.current;
    if (anchor) {
      const branch = foldView?.branches.get(anchor.id);
      if (branch && branch.open !== anchor.open) return;
      foldAnchor.current = null;
      const rect = document.getElementById(memberDomId(anchor.id))?.getBoundingClientRect();
      if (viewport && branch && rect) {
        viewport.scrollBy({
          left: rect.left - anchor.left,
          top: rect.top - anchor.top,
          behavior: 'instant',
        });
        return;
      }
    }
    // “Theo chi”: an opened or closed branch is centred on its root here, while the new drawing is
    // in place and before the cards glide; read during the glide, the root is still where it was.
    const intent = branchCenterIntent.current;
    const marker = intent && branchCanvas.projected?.markersByBranch.get(intent.id);
    if (
      intent &&
      inBranchMode &&
      marker &&
      marker.isOpen === intent.open &&
      document.getElementById(memberDomId(marker.rootMemberId))
    ) {
      branchCenterIntent.current = null;
      centerSelected(viewport, marker.rootMemberId, 'instant');
      return;
    }
    if (!arranging) centerSelected(viewport, focusId, 'instant');
  };
  const changeGenerationLimit = (limit: number | null) => {
    setMaxGeneration(limit);
    if (inBranchMode) return;
    if (limit === null) {
      setOpenBranches(new Set());
      setFold('unknown');
    } else if (limit >= FOLD_FROM_GENERATION) {
      setFold('all');
    }
  };
  const me = shown(link.data?.memberId);
  // The branch(es) that hold the reader's own profile (their own, when they head one).
  const myBranches = useMemo(
    () =>
      !folding || me === null
        ? []
        : folding.branches.has(me)
          ? [me]
          : branchesToShow(folding, new Set(), me),
    [folding, me],
  );
  const foldNote = (() => {
    if (foldView) {
      const opened = [...foldView.branches].filter(([, branch]) => branch.open);
      const mine =
        myBranches.length > 0 && myBranches.every((head) => foldView.branches.get(head)?.open);
      const extra = !opened.length
        ? ''
        : mine && opened.length === myBranches.length
          ? ' và nhánh của bạn'
          : ` và ${opened.length} nhánh đã mở${mine ? ', có nhánh của bạn' : ''}`;
      return {
        text: `Đang hiện ${FOLD_FROM_GENERATION - 1} đời đầu${extra}`,
        action: 'Mở tất cả',
        run: () => setFold('all'),
      };
    }
    const limited = maxGeneration !== null && maxGeneration >= FOLD_FROM_GENERATION;
    if (fold === 'all' && foldNumbers && (limited || (worthFolding && (large || fitTooWide))))
      return {
        text: `Đang hiện đủ ${Math.min(foldNumbers.count, maxGeneration ?? Infinity)} đời`,
        action: worthFolding ? `Thu gọn về ${FOLD_FROM_GENERATION - 1} đời đầu` : null,
        run: () => {
          setOpenBranches(new Set());
          setFold('on');
        },
      };
    return null;
  })();
  const arrival = useRef(focusFromUrl);
  if (arrival.current !== null && layout && !updating) {
    const id = arrival.current;
    arrival.current = null;
    if (motionAllowed() && layout.people.some((person) => person.node.id === id))
      setReveal({ id, key: Date.now() });
  }
  const sortedNodes = useMemo(
    () => [...(nodes ?? [])].sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi')),
    [nodes],
  );
  // A new person glides into the middle; a new drawing re-centres at once (see Rearrange).
  const hasLayout = Boolean(layout);
  useEffect(() => {
    if (!foldAnchor.current) centerSelected(canvas.current, focusId);
  }, [focusId, hasLayout]);
  useEffect(() => {
    if (!inBranchMode) {
      branchCenterIntent.current = null;
      return;
    }
    const intent = branchCenterIntent.current;
    if (!intent || viewMode !== 'diagram' || !layout) return;
    const marker = branchCanvas.projected?.markersByBranch.get(intent.id);
    if (!marker || marker.isOpen !== intent.open) return;
    const frame = requestAnimationFrame(() => {
      if (branchCenterIntent.current !== intent) return;
      branchCenterIntent.current = null;
      const rect = document
        .getElementById(memberDomId(marker.rootMemberId))
        ?.getBoundingClientRect();
      if (intent.screen && rect && canvas.current) {
        canvas.current.scrollBy({
          left: rect.left - intent.screen.x,
          top: rect.top - intent.screen.y,
          behavior: 'instant',
        });
      } else centerSelected(canvas.current, marker.rootMemberId);
    });
    return () => cancelAnimationFrame(frame);
  }, [branchCanvas.projected, inBranchMode, layout, viewMode]);
  // Back from adding or editing someone via the card menu: show that person's card in full,
  // even when it sits in the last row, below the fold of a laptop or projector screen.
  const savedFrom = searchParams.get('saved');
  const drawn = Boolean(layout) && !updating;
  // The member panel can grow after its profile arrives. Keep its scroll area separate from
  // the drawing's height, reserving the page heading and wrapped toolbar on short screens.
  useLayoutEffect(() => {
    const workspace = canvas.current?.closest<HTMLElement>('.genealogy-workspace');
    const body = workspace?.querySelector<HTMLElement>('.genealogy-body');
    if (!workspace || !body) return;
    const measure = () => {
      // Document coordinates stay stable when the page is scrolled before a resize.
      const height = Math.ceil(body.getBoundingClientRect().top + window.scrollY);
      workspace.style.setProperty('--api-tree-chrome-height', `${height}px`);
    };
    measure();
    // A note appearing above the drawing (a folded tree, a fit that cannot fit) resizes the card,
    // and measuring resizes it back: measured on the next frame, that is not a ResizeObserver loop.
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(later);
    observer?.observe(workspace);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      workspace.style.removeProperty('--api-tree-chrome-height');
    };
  }, [graph.isSuccess]);
  useEffect(() => {
    if (!savedFrom || !drawn || focusId === null) return;
    const frame = requestAnimationFrame(() => {
      centerSelected(canvas.current, focusId, 'instant');
      const card = document.getElementById(memberDomId(focusId))?.getBoundingClientRect();
      if (!card) return;
      const margin = 24;
      const below = card.bottom + margin - window.innerHeight;
      const above = card.top - margin;
      if (below > 0 || above < 0)
        window.scrollBy({ top: below > 0 ? below : above, behavior: scrollBehavior() });
    });
    return () => cancelAnimationFrame(frame);
  }, [savedFrom, drawn, focusId]);
  // Before the first paint: does the whole tree fit at the smallest readable zoom? If not, and
  // folding takes away a real part of it, it opens folded — once the reader's own profile is
  // known, so their branch opens with it.
  useLayoutEffect(() => {
    if (fold !== 'unknown' || !graph.data || updating) return;
    const viewport = canvas.current;
    if (!foldable || !viewport || !layout) {
      if (!foldable || !viewport) setFold('all');
      return;
    }
    const room = innerSize(viewport);
    const fits =
      layout.width * MIN_FIT_ZOOM <= room.width && layout.height * MIN_FIT_ZOOM <= room.height;
    if (!fits && link.isLoading) return;
    const folded = !fits && worthFolding;
    setLarge(folded);
    setFold(folded ? 'on' : 'all');
  });
  const foldReady = inBranchMode || fold !== 'unknown';
  // The first open of the whole tree in this session grows it one generation after another.
  const [growth, setGrowth] = useState<'unknown' | 'on' | 'off'>('unknown');
  if (growth === 'unknown' && layout && !updating && foldReady) {
    const grow =
      scopeMode === 'all' &&
      !arranging &&
      !partialGraph &&
      layout.people.length > 0 &&
      layout.people.length <= GROWTH_CARD_LIMIT &&
      // A tree too large to read whole opens folded and at once, without the staged growth.
      !large &&
      !grownTrees.has(`${userId}:${treeId}`) &&
      motionAllowed();
    setGrowth(grow ? 'on' : 'off');
  }
  const growing = growth === 'on';
  const rows = layout ? Math.max(0, ...layout.people.map((person) => person.depth)) : 0;
  useEffect(() => {
    if (!growing) return;
    grownTrees.add(`${userId}:${treeId}`);
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      setGrowth('off');
    };
    // Ends once the drawing's own animations have played (a slow device included), or at the
    // latest a few seconds later.
    const latest = window.setTimeout(end, rows * 120 + 4000);
    const frame = window.requestAnimationFrame(() => {
      const playing =
        canvas.current?.querySelector('.api-tree-canvas')?.getAnimations({ subtree: true }) ?? [];
      if (playing.length) void Promise.allSettled(playing.map((item) => item.finished)).then(end);
      else end();
    });
    return () => {
      ended = true;
      window.clearTimeout(latest);
      window.cancelAnimationFrame(frame);
    };
  }, [growing, rows, treeId, userId]);
  // Dòng trực hệ of the chosen person, up to the founder (or the highest ancestor shown).
  const bloodline = useMemo<Bloodline | null>(() => {
    if (!numbered || focusId === null || !graph.data) return null;
    const line = bloodlineToFounder(
      graph.data,
      { of: numbered.of, joined: numbered.joined, founderId: numbered.founder?.id ?? null },
      focusId,
    );
    return line.steps.length ? line : null;
  }, [numbered, focusId, graph.data]);
  const lineTop = bloodline ? nodes?.find((node) => node.id === bloodline.ids.at(-1)) : undefined;
  // Zoom keeps the middle of the view still and scales the drawing from its previous size.
  const zoomIntent = useRef<ZoomIntent | null>(null);
  const zoomTo = (next: number, fit = false) => {
    const viewport = canvas.current;
    if (next === zoom) {
      if (fit) viewport?.scrollTo({ left: 0, top: 0, behavior: scrollBehavior() });
      return;
    }
    const drawing = viewport?.querySelector<HTMLElement>('.api-tree-canvas');
    if (viewport && drawing) {
      const box = viewport.getBoundingClientRect();
      const screen = {
        x: box.left + viewport.clientLeft + viewport.clientWidth / 2,
        y: box.top + viewport.clientTop + viewport.clientHeight / 2,
      };
      const rect = drawing.getBoundingClientRect();
      zoomIntent.current = fit
        ? { from: zoom, screen: null, point: null }
        : {
            from: zoom,
            screen,
            point: { x: (screen.x - rect.left) / zoom, y: (screen.y - rect.top) / zoom },
          };
    }
    setZoom(next);
  };
  // From far out (below 75 %), finding someone zooms back to full size centred on them; `exact`
  // goes to 100 % from any zoom. The person's place is read after the drawing updates, since
  // someone in a folded branch is only placed once their branch has opened.
  const zoomOnto = (id: number, exact = false) => {
    const viewport = canvas.current;
    if (!viewport || (exact ? zoom === 1 : zoom >= 0.75)) return false;
    const box = viewport.getBoundingClientRect();
    zoomIntent.current = {
      from: zoom,
      screen: {
        x: box.left + viewport.clientLeft + viewport.clientWidth / 2,
        y: box.top + viewport.clientTop + viewport.clientHeight / 2,
      },
      point: null,
      person: id,
    };
    setZoom(1);
    return true;
  };
  useLayoutEffect(() => {
    const intent = zoomIntent.current;
    zoomIntent.current = null;
    const viewport = canvas.current;
    const drawing = viewport?.querySelector<HTMLElement>('.api-tree-canvas');
    if (!intent || !viewport || !drawing) return;
    const placed =
      intent.person === undefined
        ? undefined
        : layout?.people.find((item) => item.node.id === intent.person);
    const point =
      intent.point ??
      (placed && {
        x: placed.x + (layout?.cardWidth ?? CARD_WIDTH) / 2,
        y: placed.y + (layout?.cardHeight ?? CARD_HEIGHT) / 2,
      });
    if (intent.screen && point) {
      const rect = drawing.getBoundingClientRect();
      viewport.scrollLeft += rect.left + point.x * zoom - intent.screen.x;
      viewport.scrollTop += rect.top + point.y * zoom - intent.screen.y;
    } else if (!intent.screen) viewport.scrollTo({ left: 0, top: 0, behavior: 'instant' });
    if (!motionAllowed()) return;
    const rect = drawing.getBoundingClientRect();
    const origin = intent.screen
      ? `${((intent.screen.x - rect.left) / rect.width) * 100}% ${((intent.screen.y - rect.top) / rect.height) * 100}%`
      : '50% 50%';
    playZoom(drawing, intent.from / zoom, origin);
  }, [zoom, layout]);
  const familyRead = selected
    ? panelFamily(selected.id, selected.archived ? graph.data : fullFamilySource, ownFamily)
    : null;
  const family = familyRead && 'family' in familyRead ? familyRead.family : null;
  const familyLimited = familyRead?.status === 'limited';
  const missingRelative =
    familyRead?.status === 'error'
      ? 'Chưa tải được'
      : familyRead?.status === 'loading'
        ? 'Đang tải…'
        : familyLimited
          ? 'Chưa tải hết'
          : 'Chưa ghi nhận';
  const partnerCount = (memberId: number) => {
    if (memberId === selected?.id && family && !selected.archived)
      return family.partners.length || (familyRead?.status === 'ready' ? 0 : undefined);
    const source = wholeGraph.data ?? graph.data;
    if (!source) return undefined;
    const count = familyOf(source, memberId).partners.length;
    // None found in a partial read is not “none”: the usual order stays then.
    return count > 0 || (selected?.id === memberId && fullFamilySource) ? count : undefined;
  };
  const addSpouseFirst = selected ? spouseFirst(partnerCount(selected.id)) : false;
  const relativeLink = (node: BackendNode, suffix = '') => {
    const name = node.fullName + suffix;
    if (layout?.people.some((person) => person.node.id === node.id))
      return (
        <button type="button" onClick={() => find(node.id)}>
          {name}
        </button>
      );
    return node.archived && !owner ? name : <Link to={`/members/${node.id}`}>{name}</Link>;
  };
  const moreRelatives = ' và có thể còn nữa';
  // Under the account's key so saving a profile elsewhere refreshes this panel too.
  // Non-owner members never query detail on a redacted archived connector node (spec §5.3).
  const detail = useQuery({
    queryKey: ['api', userId, 'tree-member', treeId, selected?.id],
    queryFn: async ({ signal }) => {
      const profile = await backendWorkspaceRepository.member(selected!.id, signal);
      if (profile.id !== selected!.id || profile.familyTreeId !== treeId)
        throw new Error('Hồ sơ nhận về không thuộc cây gia phả đang xem.');
      return profile;
    },
    enabled: Boolean(selected && (owner || !selected.archived)),
    retry: false,
    staleTime: 30_000,
  });
  const permittedDetail =
    !detail.isError && detail.data?.id === selected?.id && detail.data?.familyTreeId === treeId
      ? detail.data
      : null;
  useEffect(() => {
    if (!menu || menu.id !== selected?.id || menu.scope !== scopeKey) return;
    let active = true;
    setMenuReady(null);
    void detail.refetch().then((result) => {
      if (
        active &&
        !result.isError &&
        result.data?.id === menu.id &&
        result.data.familyTreeId === treeId
      )
        setMenuReady(menu.ticket);
    });
    return () => {
      active = false;
    };
  }, [menu?.ticket, selected?.id, scopeKey, treeId, detail.refetch]);
  useEffect(() => {
    if (graph.isError || updating) {
      setMenu(null);
      setDialog(null);
      setCardDragging(false);
    }
  }, [graph.isError, updating]);
  useEffect(() => {
    setMenu((current) =>
      current && (current.id !== focusId || current.scope !== scopeKey) ? null : current,
    );
    setDialog((current) => (current && current.scope !== scopeKey ? null : current));
  }, [focusId, scopeKey]);
  const openMenu = (id: number, anchor: HTMLElement) => {
    if (updating || graph.isError || arranging) return;
    const targetNode = nodes?.find((node) => node.id === id);
    if (targetNode?.archived && !owner) return;
    select(id);
    setMenu((current) =>
      current?.id === id && current.anchor === anchor
        ? null
        : { id, anchor, scope: scopeKey, ticket: ++menuSequence.current },
    );
  };
  const exportViewport = () => {
    const viewport = canvas.current,
      drawing = viewport?.querySelector<HTMLElement>('.api-tree-canvas');
    if (!viewport || !drawing) return undefined;
    const view = viewport.getBoundingClientRect(),
      rect = drawing.getBoundingClientRect();
    const x = Math.max(0, (view.left - rect.left) / zoom),
      y = Math.max(0, (view.top - rect.top) / zoom);
    return {
      x,
      y,
      width: Math.max(1, Math.min((view.right - rect.left) / zoom, layout?.width ?? 1) - x),
      height: Math.max(1, Math.min((view.bottom - rect.top) / zoom, layout?.height ?? 1) - y),
    };
  };
  // “Sắp xếp bố cục” starts in “Công cụ”; “Xong sắp xếp” ends in its own bar.
  const toolsButton = useRef<HTMLButtonElement>(null);
  const arrange = (on: boolean) => {
    setMenu(null);
    setArranging(on);
    setGrowth('off');
    if (canvas.current) cancelTreeMotion(canvas.current);
  };
  const validateExportAccess = async () => {
    const epoch = tokenSessionEpoch(),
      snapshot = JSON.stringify(graph.data),
      expectedScope = scopeKey;
    const result = (await graph.refetch()) as { isError?: boolean; data?: unknown };
    const refreshedGraph =
      inBranchMode && result.data && typeof result.data === 'object' && 'graph' in result.data
        ? (result.data as { graph: unknown }).graph
        : result.data;
    return (
      !result.isError &&
      !!refreshedGraph &&
      tokenSessionEpoch() === epoch &&
      latestScope.current === expectedScope &&
      JSON.stringify(refreshedGraph) === snapshot
    );
  };

  const scopeNavigator = branchProbe.data?.supported !== false && (
    <TreeScopeNavigator
      treeId={treeId}
      treeName={treeName}
      scope={readingScope}
      rootName={
        branchStartMemberId === null
          ? undefined
          : nodes?.find((node) => node.id === branchStartMemberId)?.fullName
      }
      open={branchDirectoryOpen}
      onOpenChange={setBranchDirectoryOpen}
      onScope={goReadingScope}
      onExpand={openBranchInContext}
      onLocate={openBranchInContext}
      onBack={readingHistory.length ? backReadingScope : undefined}
      busy={updating}
    />
  );

  return (
    <div className="genealogy-page api-tree-page">
      <header className="genealogy-page-heading">
        <div className="api-tree-heading-info">
          <h1>Cây gia phả</h1>
          <p className="api-tree-summary" role="status">
            Dòng họ {clanShortName(clanName)} · {treeName} ·{' '}
            {graph.isPending
              ? 'Đang tải dữ liệu gia phả…'
              : graph.isError
                ? 'Chưa tải được dữ liệu gia phả'
                : `${graph.data.nodes.length} người đang hiển thị${graph.data.limitReached || branchCanvas.projected?.limitReached ? ' · Đang chạm giới hạn tải: Còn phần chưa tải' : partialGraph ? ' · Còn phần chưa tải' : ''}`}
          </p>
        </div>
        <div className="inline-actions">
          {graph.data && graph.data.nodes.length > 0 && (
            <>
              <div
                ref={viewGlide.ref}
                className="api-tree-view-switch"
                role="group"
                aria-label="Chế độ xem phả đồ"
              >
                <button
                  type="button"
                  aria-pressed={viewMode === 'diagram'}
                  onClick={() => setViewMode('diagram')}
                >
                  <GitFork size={14} aria-hidden="true" />
                  Sơ đồ
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === 'directory'}
                  onClick={() => {
                    setMenu(null);
                    arrangement.cancel();
                    setArranging(false);
                    setViewMode('directory');
                  }}
                >
                  <ListTree size={14} aria-hidden="true" />
                  Thư mục
                </button>
                {viewGlide.pill}
              </div>
              <button
                type="button"
                className={`button button-secondary api-tree-kinship-trigger${
                  kinshipOpen ? ' is-active' : ''
                }`}
                aria-pressed={kinshipOpen}
                onClick={() => {
                  setMenu(null);
                  setKinshipOpen((open) => !open);
                }}
              >
                <ArrowLeftRight size={15} aria-hidden="true" />
                Tra xưng hô
              </button>
            </>
          )}
          {trees.length > 1 && (
            <label className="api-tree-switch">
              <GitFork size={16} aria-hidden="true" />
              <span className="sr-only">Chọn cây gia phả</span>
              <select
                className="select"
                title={treeName}
                value={treeId}
                onChange={(event) => onTree(Number(event.target.value))}
              >
                {trees.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {owner && (
            <>
              <MoreActions text="Quản lý" icon={<GitBranch size={15} aria-hidden="true" />}>
                <PlanLimit kind="members" />
                {branchProbe.data?.supported !== false && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(null);
                      setBranchDrawer('list');
                    }}
                  >
                    Quản lý chi
                  </button>
                )}
              </MoreActions>
            </>
          )}
          {owner && (
            <button
              type="button"
              className="button button-primary api-tree-heading-add"
              onClick={() => showMemberDialog(true)}
            >
              <Plus size={17} />
              Thêm thành viên
            </button>
          )}
        </div>
      </header>
      {graph.isPending && readingScope.kind !== 'overview' && scopeNavigator}
      {graph.isPending ? (
        <PageSkeleton variant="tree" label="Đang tải cây gia phả…" heading={false} />
      ) : graph.isError && rootBranchId !== null && problemKind(graph.error) === 'missing' ? (
        <EmptyState
          title="Không tìm thấy chi này"
          action={
            <button
              type="button"
              className="button button-secondary"
              onClick={() => chooseScopeMode('all')}
            >
              Xem cả cây
            </button>
          }
        />
      ) : graph.isError ? (
        <>
          <WorkspaceProblem
            error={graph.error}
            scope="cây gia phả"
            retry={() => void graph.refetch()}
          />
          {(scope || inBranchMode) && (
            <p className="api-tree-scope-reset">
              <button
                type="button"
                className="button button-secondary"
                onClick={() => {
                  chooseScopeMode('all');
                }}
              >
                Xem toàn bộ cây
              </button>
            </p>
          )}
        </>
      ) : graph.data.nodes.length === 0 ? (
        <EmptyState
          title="Chưa có thành viên"
          description="Thêm một thành viên để bắt đầu cây gia phả."
          action={
            owner ? (
              // An empty tree has no “Công cụ” menu, and filling it from a file is the main use.
              <div className="inline-actions">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => showMemberDialog(true)}
                >
                  Thêm thành viên
                </button>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setExcelOpen(true)}
                >
                  <FileSpreadsheet size={16} aria-hidden="true" />
                  Nhập / xuất Excel
                </button>
              </div>
            ) : undefined
          }
        />
      ) : (
        <section className="genealogy-workspace card">
          <div className="genealogy-toolbar">
            {scopeNavigator}
            {/* Type part of a name (accents optional); picking someone shows them at 100 %. */}
            <div className="genealogy-search">
              <MemberPicker
                variant="search"
                label="Tìm thành viên trên cây"
                placeholder="Gõ tên để tìm người…"
                value={selected?.id ?? null}
                people={sortedNodes}
                generations={numbered?.of}
                onChange={(id) => {
                  if (id !== null) find(id, true);
                }}
              />
            </div>
            <div className="genealogy-canvas-actions">
              {selected && branchProbe.data?.supported !== false && (
                <button
                  type="button"
                  className="button button-secondary"
                  aria-label="Xem cây con từ đây"
                  title="Xem cây con từ người đang chọn"
                  onClick={() => goReadingScope({ kind: 'member', id: selected.id })}
                >
                  Cây con
                </button>
              )}
              <label className="api-tree-scope">
                <span className="sr-only">Phạm vi hiển thị</span>
                <select
                  className="select"
                  value={scopeMode}
                  onChange={(event) => {
                    const next = event.target.value as typeof scopeMode;
                    chooseScopeMode(next, selected?.id);
                  }}
                >
                  <option value="all">Toàn bộ cây (nâng cao)</option>
                  {branchProbe.data?.supported !== false && (
                    <option value="BRANCHES">Theo chi</option>
                  )}
                  <option value="FAMILY" disabled={!selected}>
                    Gia đình của người đã chọn
                  </option>
                  <option value="ANCESTORS" disabled={!selected}>
                    Tổ tiên của người đã chọn
                  </option>
                  <option value="DESCENDANTS" disabled={!selected}>
                    Hậu duệ của người đã chọn
                  </option>
                </select>
              </label>
              {scopeMode !== 'all' && scopeMode !== 'BRANCHES' && (
                <label className="api-tree-scope api-tree-depth">
                  <span className="sr-only">Số đời hiển thị</span>
                  <select
                    className="select"
                    value={depth}
                    onChange={(event) => setDepth(Number(event.target.value))}
                  >
                    {[1, 2, 3, 5, 8].map((value) => (
                      <option key={value} value={value}>
                        {value} đời
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="genealogy-zoom">
                <button
                  type="button"
                  aria-label="Thu nhỏ cây"
                  disabled={zoom <= 0.3}
                  onClick={() => zoomTo(Math.max(0.3, Math.round((zoom - 0.1) * 10) / 10))}
                >
                  <Minus size={15} />
                </button>
                <span>{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  aria-label="Phóng to cây"
                  disabled={zoom >= 1.5}
                  onClick={() => zoomTo(Math.min(1.5, Math.round((zoom + 0.1) * 10) / 10))}
                >
                  <Plus size={15} />
                </button>
              </div>
              <button
                className="genealogy-fit"
                type="button"
                onClick={() => {
                  const viewport = canvas.current;
                  if (!viewport || !layout) return;
                  const room = innerSize(viewport);
                  const next = Math.min(1, room.width / layout.width, room.height / layout.height);
                  if (next < MIN_FIT_ZOOM) {
                    // Shrinking further turns cards into dots: stop at the smallest zoom, centre
                    // the selected person and say how to see the rest.
                    setFitTooWide(true);
                    zoomTo(MIN_FIT_ZOOM);
                    requestAnimationFrame(() =>
                      requestAnimationFrame(() => centerSelected(canvas.current, focusId)),
                    );
                  } else {
                    setFitTooWide(false);
                    zoomTo(Math.floor(next * 100) / 100, true);
                  }
                  revealDrawing(viewport);
                }}
              >
                <Maximize size={15} />
                Vừa màn hình
              </button>
              <button
                className="genealogy-center"
                type="button"
                aria-label="Đưa về người đang chọn"
                title="Đưa về người đang chọn"
                onClick={() => {
                  centerSelected(canvas.current, focusId);
                  revealDrawing(canvas.current);
                }}
              >
                <Crosshair size={16} />
              </button>
              <button
                type="button"
                className="genealogy-fit tree-fullscreen"
                aria-label="Toàn màn hình"
                title="Toàn màn hình"
                onClick={async (event) => {
                  const host = event.currentTarget.closest<HTMLElement>('.api-tree-page');
                  try {
                    if (document.fullscreenElement) await document.exitFullscreen();
                    else if (host?.requestFullscreen) await host.requestFullscreen();
                    else setBranchFeedback('Trình duyệt chưa hỗ trợ toàn màn hình.');
                  } catch {
                    setBranchFeedback(
                      'Không mở được toàn màn hình. Bạn có thể tiếp tục xem tại đây.',
                    );
                  }
                }}
              >
                <Maximize size={15} aria-hidden="true" />
                <span className="sr-only">Toàn màn hình</span>
              </button>
              {/* One toolbar row: the less frequent tools wait under “Công cụ”. */}
              <MoreActions
                ref={toolsButton}
                className="api-tree-tools"
                text="Công cụ"
                icon={<SlidersHorizontal size={15} aria-hidden="true" />}
                disabled={updating}
              >
                {owner && !arranging && (
                  <button type="button" disabled={!arrangement.ready} onClick={() => arrange(true)}>
                    <Move size={15} aria-hidden="true" />
                    Sắp xếp bố cục
                  </button>
                )}
                {owner && (
                  <button
                    type="button"
                    disabled={!appearanceState.ready}
                    onClick={() => {
                      setMenu(null);
                      setDialog({ kind: 'appearance', scope: scopeKey });
                    }}
                  >
                    <Palette size={15} aria-hidden="true" />
                    Giao diện cây
                  </button>
                )}
                <button
                  type="button"
                  disabled={cardDragging}
                  onClick={() => {
                    setMenu(null);
                    setDialog({ kind: 'export', scope: scopeKey, viewport: exportViewport() });
                  }}
                >
                  <Download size={15} aria-hidden="true" />
                  Xuất sơ đồ
                </button>
                {owner && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(null);
                      setExcelOpen(true);
                    }}
                  >
                    <FileSpreadsheet size={15} aria-hidden="true" />
                    Nhập / xuất Excel
                  </button>
                )}
              </MoreActions>
            </div>
          </div>
          {branchFeedback && (
            <p className="api-tree-arrangement-notice" role="status">
              <SavedMark size={16} /> {branchFeedback}
            </p>
          )}
          <div className="api-tree-display-bar">
            {inBranchMode && viewMode === 'diagram' && branchCanvas.projected && (
              <div
                className="api-tree-scope-status"
                role="region"
                aria-label="Phạm vi xem theo chi"
              >
                <span>Gốc + {branchOverviewDepth} đời</span>
                {branchCanvas.projected.openBranchIds.length > 0 && (
                  <span>{branchCanvas.projected.openBranchIds.length} chi đang mở</span>
                )}
                <button
                  type="button"
                  className="text-link"
                  popoverTarget="api-tree-display-options"
                >
                  Tùy chọn hiển thị
                </button>
                <div id="api-tree-display-options" className="api-tree-popover" popover="auto">
                  <BranchNavigation
                    view={branchCanvas.projected}
                    expanding={branchCanvas.expandingIds}
                    onToggle={toggleCanvasBranch}
                  />
                  <div className="api-branch-scope-controls">
                    <label>
                      <span>Độ sâu tổng quan</span>
                      <select
                        className="select"
                        aria-label="Độ sâu tổng quan theo chi"
                        value={branchOverviewDepth}
                        onChange={(event) => setBranchOverviewDepth(Number(event.target.value))}
                      >
                        {[2, 3, 5, 8, 12, 20].map((val) => (
                          <option key={val} value={val}>
                            Gốc + {val} thế hệ (sâu {val})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Mở mỗi chi</span>
                      <select
                        className="select"
                        aria-label="Độ sâu mỗi lần mở chi"
                        value={branchExpandDepth}
                        onChange={(event) => setBranchExpandDepth(Number(event.target.value))}
                      >
                        {[2, 4, 6, 10].map((val) => (
                          <option key={val} value={val}>
                            Sâu {val} thế hệ
                          </option>
                        ))}
                      </select>
                    </label>
                    {branchStartMemberId === null &&
                      branchCanvas.projected.nextRootAfterId !== null && (
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={branchCanvas.loadingMoreRoots}
                          onClick={() => void branchCanvas.loadMoreRoots()}
                        >
                          {branchCanvas.loadingMoreRoots
                            ? 'Đang tải nhánh gốc…'
                            : 'Tải thêm nhánh gốc khác'}
                        </button>
                      )}
                    {selected &&
                      (() => {
                        const cont = branchCanvas.projected.continuationsByMember.get(selected.id);
                        if (!cont) return null;
                        const childBusy = branchCanvas.expandingMemberKeys.has(
                          memberCursorKey(selected.id, 'CHILDREN'),
                        );
                        const partnerBusy = branchCanvas.expandingMemberKeys.has(
                          memberCursorKey(selected.id, 'PARTNERS'),
                        );
                        return (
                          <>
                            {cont.childrenAfterRelationshipId !== null && (
                              <button
                                type="button"
                                className="text-link"
                                disabled={childBusy}
                                onClick={() =>
                                  void branchCanvas.expandMemberContinuation(
                                    selected.id,
                                    'CHILDREN',
                                  )
                                }
                              >
                                {childBusy
                                  ? `Đang tải con của ${selected.fullName}…`
                                  : `Tải tiếp con của ${selected.fullName}`}
                              </button>
                            )}
                            {cont.partnersAfterRelationshipId !== null && (
                              <button
                                type="button"
                                className="text-link"
                                disabled={partnerBusy}
                                onClick={() =>
                                  void branchCanvas.expandMemberContinuation(
                                    selected.id,
                                    'PARTNERS',
                                  )
                                }
                              >
                                {partnerBusy
                                  ? `Đang tải phối ngẫu…`
                                  : `Tải tiếp phối ngẫu của ${selected.fullName}`}
                              </button>
                            )}
                          </>
                        );
                      })()}
                    {branchCanvas.projected.limitReached && branchMaxNodes < 1000 && (
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => {
                          setBranchMaxNodes(1000);
                          setBranchMaxEdges(4000);
                        }}
                      >
                        Tăng giới hạn tải (1.000 người)
                      </button>
                    )}
                    {selected && branchStartMemberId !== selected.id && (
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => goReadingScope({ kind: 'member', id: selected.id })}
                      >
                        Xem tiếp từ {selected.fullName}
                      </button>
                    )}
                    {branchStartMemberId !== null && (
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => goReadingScope({ kind: 'overview' })}
                      >
                        Về gốc toàn cây
                      </button>
                    )}
                    {branchCanvas.projected.openBranchIds.length > 0 && (
                      <button
                        type="button"
                        className="text-link"
                        onClick={branchCanvas.collapseAll}
                      >
                        Thu gọn tất cả chi
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
            <div className="api-tree-legend-bar">
              <button type="button" className="text-link" popoverTarget="api-tree-legend-items">
                <Info size={14} aria-hidden="true" /> Chú thích
              </button>
              <div id="api-tree-legend-items" className="api-tree-popover" popover="auto">
                <div className="genealogy-legend">
                  <span>
                    <i />
                    Huyết thống
                  </span>
                  <span className="api-legend-marriage">
                    <i />
                    Hôn phối
                  </span>
                  <span className="api-legend-adoptive">
                    <i />
                    Nuôi dưỡng
                  </span>
                  {layout && layout.coParents.length > 0 && (
                    <span className="api-legend-coparent">
                      <i />
                      Chưa ghi nhận hôn phối
                    </span>
                  )}
                  {layout && layout.references.length > 0 && (
                    <span className="api-legend-reference">
                      <i />
                      Đã có ở nhánh khác
                    </span>
                  )}
                  {bloodline && !growing && (
                    <span className="api-legend-bloodline">
                      <i />
                      Dòng trực hệ
                    </span>
                  )}
                  <span className="api-legend-alive">
                    <b />
                    Đang sống
                  </span>
                  <span className="api-legend-deceased">
                    <b />
                    Đã mất
                  </span>
                  <div className="api-tree-quick-filters" role="group" aria-label="Lọc nhanh sơ đồ">
                    <button
                      type="button"
                      className={`api-tree-filter-chip${hideProfilePhoto ? ' is-active' : ''}`}
                      aria-pressed={hideProfilePhoto}
                      onClick={toggleProfilePhoto}
                    >
                      {hideProfilePhoto ? 'Hiện ảnh hồ sơ' : 'Ẩn ảnh hồ sơ'}
                    </button>
                    {numbered && numbered.count >= 2 && (
                      <label className="api-tree-gen-cap">
                        <span className="sr-only">Giới hạn số đời</span>
                        <select
                          aria-label="Giới hạn số đời"
                          value={maxGeneration ?? ''}
                          onChange={(event) =>
                            changeGenerationLimit(
                              event.target.value ? Number(event.target.value) : null,
                            )
                          }
                        >
                          <option value="">Tất cả đời</option>
                          {Array.from(
                            { length: Math.min(numbered.count, 10) - 1 },
                            (_, idx) => idx + 2,
                          ).map((gen) => (
                            <option key={gen} value={gen}>
                              Đến Đời {gen}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {(hideSpouses || maxGeneration !== null) && (
                      <button
                        type="button"
                        className="api-tree-filter-clear"
                        onClick={() => {
                          setHideSpouses(false);
                          changeGenerationLimit(null);
                        }}
                      >
                        Xóa lọc
                      </button>
                    )}
                  </div>
                  <details className="api-tree-reading">
                    <summary>
                      <Info size={15} />
                      Cách đọc sơ đồ
                    </summary>
                    <div className="api-tree-reading-note">
                      <p id="api-tree-canvas-hint">
                        Trỏ vào một người để thấy cha mẹ, vợ chồng và con · Bấm vào thẻ để xem thông
                        tin &amp; thao tác · Kéo nền hoặc dùng phím mũi tên để di chuyển cây.
                      </p>
                      <p>
                        Phân cấp chi không thay thế đường nối cha mẹ – con. Bấm một thẻ để mở các
                        thao tác. Rê chuột hoặc dùng phím Tab để làm nổi bật gia đình của người đó.
                        Nét vàng chỉ dòng trực hệ lên tổ tiên. Trái tim nối cặp vợ chồng. Đường đứt
                        biểu thị quan hệ nuôi dưỡng hoặc pháp lý. Bấm thẻ viền đứt để tới hồ sơ đang
                        hiển thị ở nhánh khác.
                      </p>
                      <p>
                        <strong>Đời thứ. </strong>
                        Đời 1 là người đứng đầu cây
                        {numbered?.founder ? ` (${numbered.founder.fullName})` : ''}. Con trực hệ ở
                        đời tiếp theo. Người kết hôn vào dòng họ được hiển thị cùng đời với vợ hoặc
                        chồng. Gia đình bên thông gia có thể không có số đời trên cây này.
                      </p>
                      <p>
                        <strong>Cách gọi theo người được chọn. </strong>
                        Tính ngược theo quan hệ cha mẹ: 1 bậc là cha mẹ, 2 bậc là ông bà, 3 bậc là
                        cụ hoặc ông bà cố (tằng tổ), 4 bậc là kỵ hoặc ông bà sơ (cao tổ). Cách gọi
                        có thể khác theo vùng và nếp từng họ. Dùng Tra xưng hô để xem đường quan hệ
                        giữa hai người.
                      </p>
                      {!!layout?.otherRelations && (
                        <p>{layout.otherRelations} quan hệ khác được ghi trong hồ sơ chi tiết.</p>
                      )}
                    </div>
                  </details>
                </div>
              </div>
            </div>
          </div>
          {inBranchMode && branchCanvas.sliceNotice && (
            <p className="api-tree-arrangement-notice" role="status">
              {branchCanvas.sliceNotice}
            </p>
          )}
          {inBranchMode && Boolean(branchCanvas.sliceError) && (
            <div style={{ margin: '0 16px 10px' }}>
              <WorkspaceProblem
                error={branchCanvas.sliceError}
                scope="mở rộng chi trên sơ đồ"
                compact
              />
            </div>
          )}
          {foldNote && viewMode === 'diagram' && (
            <div className="api-tree-fold-note">
              <p role="status">{foldNote.text}</p>
              {foldNote.action && (
                <>
                  <span aria-hidden="true">·</span>
                  <button type="button" className="text-link" onClick={foldNote.run}>
                    {foldNote.action}
                  </button>
                </>
              )}
            </div>
          )}
          {fitTooWide && Math.round(zoom * 100) === MIN_FIT_ZOOM * 100 && (
            <p className="api-tree-fit-note" role="status">
              {foldNote?.action && viewMode === 'diagram'
                ? `Ở mức thu nhỏ nhất ${MIN_FIT_ZOOM * 100}% cây vẫn lớn hơn khung. Kéo cây hoặc dùng bản đồ nhỏ ở góc dưới.`
                : `Đang ở mức thu nhỏ nhất ${MIN_FIT_ZOOM * 100}% mà cây vẫn lớn hơn khung. Kéo cây, dùng phím mũi tên, bấm vào bản đồ nhỏ ở góc dưới hoặc chọn “Đến Đời …” để chỉ hiện vài đời đầu.`}
            </p>
          )}
          {/* The scope list already names the scope and the side panel the chosen person; a screen
              reader still hears who is chosen. */}
          <p className="sr-only" role="status" aria-atomic="true">
            Đang chọn: {selected?.fullName ?? 'Chưa chọn thành viên'}
          </p>
          {(appearanceState.failed || arrangement.failed) && (
            <p className="api-tree-arrangement-notice" role="alert">
              Chưa tải được giao diện hoặc bố cục đã lưu.{' '}
              <button
                type="button"
                onClick={() => {
                  if (appearanceState.failed) void appearanceState.retry();
                  if (arrangement.failed) void arrangement.retry();
                }}
              >
                Thử lại
              </button>
            </p>
          )}
          {owner && arranging && (
            <div className="api-tree-arrangement-bar">
              <p>
                Kéo tay nắm để đặt thẻ theo lưới; thả để cập nhật đường nối. Dùng phím mũi tên khi
                chọn tay nắm (Shift để dịch nhanh). Giữ cha mẹ phía trên con; quan hệ gia đình được
                giữ nguyên. Chọn “Xong sắp xếp” để lưu bố cục này cho mọi người xem cây.
              </p>
              <div className="api-tree-editor-tools" role="group" aria-label="Sắp xếp bố cục">
                <button
                  type="button"
                  className="button button-ghost"
                  aria-label="Hoàn tác vị trí"
                  title="Hoàn tác vị trí"
                  disabled={!arrangement.canUndo || updating || arrangement.saving}
                  onClick={arrangement.undo}
                >
                  <Undo2 size={15} />
                </button>
                <button
                  type="button"
                  className="button button-ghost"
                  aria-label="Làm lại vị trí"
                  title="Làm lại vị trí"
                  disabled={!arrangement.canRedo || updating || arrangement.saving}
                  onClick={arrangement.redo}
                >
                  <Redo2 size={15} />
                </button>
                <button
                  type="button"
                  className="button button-ghost"
                  disabled={!arrangement.changed || updating || arrangement.saving}
                  onClick={arrangement.reset}
                >
                  <RotateCcw size={15} />
                  Tự sắp xếp
                </button>
                <button
                  type="button"
                  className="button button-ghost"
                  disabled={arrangement.saving}
                  onClick={() => {
                    arrangement.cancel();
                    arrange(false);
                    toolsButton.current?.focus();
                  }}
                >
                  Hủy
                </button>
                <button
                  type="button"
                  className="button button-primary"
                  disabled={updating || arrangement.saving || !arrangement.ready}
                  onClick={async () => {
                    if (!(await arrangement.finish())) return;
                    arrange(false);
                    // The bar goes away; focus returns to where arranging began.
                    toolsButton.current?.focus();
                  }}
                >
                  <Check size={15} />
                  {arrangement.saving ? 'Đang lưu…' : 'Xong sắp xếp'}
                </button>
              </div>
            </div>
          )}
          {arrangement.notice && (
            <p className="api-tree-arrangement-notice" role="status">
              {arrangement.notice}
            </p>
          )}
          <RelationshipSaveNotice />
          {(searchParams.get('saved') === 'created' || searchParams.get('saved') === 'updated') && (
            <p className="api-tree-arrangement-notice" role="status">
              {searchParams.get('saved') === 'created'
                ? 'Đã thêm thành viên vào cây gia phả.'
                : 'Đã cập nhật hồ sơ.'}
            </p>
          )}
          {kinshipOpen && (
            <TreeKinshipBar
              userId={userId}
              treeId={treeId}
              nodes={sortedNodes}
              edges={graph.data?.edges ?? noEdges}
              generations={numbered}
              fromId={kinshipFrom}
              toId={kinshipTo}
              onPickFrom={setKinshipFrom}
              onPickTo={setKinshipTo}
              onSwap={() => {
                setKinshipFrom(kinshipTo);
                setKinshipTo(kinshipFrom);
              }}
              onReset={() => {
                setKinshipFrom(null);
                setKinshipTo(null);
              }}
              onClose={() => setKinshipOpen(false)}
            />
          )}
          <div className={`genealogy-body${panelOpen && selected ? '' : ' is-panel-closed'}`}>
            <div className="genealogy-canvas-area">
              <div className="api-tree-stage">
                {viewMode === 'directory' ? (
                  <TreeDirectoryView
                    graph={graph.data}
                    generations={numbered}
                    filters={{ hideSpouses, maxGeneration }}
                    focusId={focusId}
                    kinshipPair={kinshipPair}
                    onSelect={handleNodeSelect}
                    onShowOnDiagram={(id) => {
                      setViewMode('diagram');
                      requestAnimationFrame(() => find(id));
                    }}
                  />
                ) : (
                  <div
                    ref={canvas}
                    style={
                      {
                        ...treeAppearanceStyle(appearance),
                        '--tree-font-family': treeFontFamily(appearance),
                      } as CSSProperties
                    }
                    className={`genealogy-scroll${isPanning ? ' genealogy-scroll--panning' : ''}${
                      updating ? ' genealogy-scroll--updating' : ''
                    }`}
                    role="region"
                    tabIndex={0}
                    aria-label="Sơ đồ gia phả"
                    aria-describedby="api-tree-canvas-hint"
                    aria-busy={updating}
                    onPointerDown={(event) => {
                      if (
                        event.button !== 0 ||
                        event.pointerType === 'touch' ||
                        (event.target as Element).closest('button, a')
                      )
                        return;
                      drag.current = {
                        x: event.clientX,
                        y: event.clientY,
                        left: event.currentTarget.scrollLeft,
                        top: event.currentTarget.scrollTop,
                      };
                      event.currentTarget.setPointerCapture(event.pointerId);
                      setIsPanning(true);
                    }}
                    onPointerMove={(event) => {
                      if (!drag.current) return;
                      event.currentTarget.scrollLeft =
                        drag.current.left + drag.current.x - event.clientX;
                      event.currentTarget.scrollTop =
                        drag.current.top + drag.current.y - event.clientY;
                    }}
                    onPointerUp={(event) => {
                      drag.current = null;
                      if (event.currentTarget.hasPointerCapture(event.pointerId))
                        event.currentTarget.releasePointerCapture(event.pointerId);
                      setIsPanning(false);
                    }}
                    onLostPointerCapture={() => {
                      drag.current = null;
                      setIsPanning(false);
                    }}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      const directions: Record<string, [number, number]> = {
                        ArrowLeft: [-80, 0],
                        ArrowRight: [80, 0],
                        ArrowUp: [0, -80],
                        ArrowDown: [0, 80],
                      };
                      const direction = directions[event.key];
                      if (!direction) return;
                      event.preventDefault();
                      event.currentTarget.scrollBy({
                        left: direction[0],
                        top: direction[1],
                        behavior: scrollBehavior(),
                      });
                    }}
                  >
                    {layout && foldReady && (
                      <Rearrange
                        layout={layout}
                        zoom={zoom}
                        animate={!growing && !arranging && !cardDragging}
                        viewport={canvas}
                        onPlaced={placeTree}
                      >
                        <ApiFamilyCanvas
                          layout={layout}
                          focusId={focusId}
                          onSelect={handleNodeSelect}
                          onFind={find}
                          reveal={reveal}
                          onRevealed={() => setReveal(null)}
                          zoom={zoom}
                          generations={numbered?.of ?? null}
                          bloodline={growing ? null : bloodline}
                          growing={growing}
                          onMenu={openMenu}
                          menuId={menu?.id ?? null}
                          arranging={owner && arranging && !updating && !arrangement.saving}
                          onDragState={setCardDragging}
                          connectorHalo={!!appearance.imageUrl || !!appearance.decorations?.length}
                          interactionScope={scopeKey}
                          kinshipPair={kinshipPair}
                          branches={inBranchMode ? null : (foldView?.branches ?? null)}
                          onBranch={toggleBranch}
                          branchMarkers={
                            inBranchMode ? (branchCanvas.projected?.markersByRoot ?? null) : null
                          }
                          expandingBranchIds={inBranchMode ? branchCanvas.expandingIds : null}
                          onToggleBranchMarker={toggleCanvasBranch}
                          onInspectBranchMarker={(branchId) =>
                            setBranchDrawer({ detailId: branchId, fromList: false })
                          }
                          memberContinuations={
                            inBranchMode
                              ? (branchCanvas.projected?.continuationsByMember ?? null)
                              : null
                          }
                          expandingMemberKeys={
                            inBranchMode ? branchCanvas.expandingMemberKeys : null
                          }
                          onExpandMemberContinuation={(memberId, kind) =>
                            void branchCanvas.expandMemberContinuation(memberId, kind)
                          }
                          owner={owner}
                          showAvatars={!hideProfilePhoto}
                          onMove={(key, point) => {
                            if (updating || graph.isError) return;
                            const scale = appearance.fontSize / 14;
                            arrangement.move(key, { x: point.x / scale, y: point.y / scale });
                          }}
                        />
                      </Rearrange>
                    )}
                  </div>
                )}
                {viewMode === 'diagram' && layout && foldReady && (
                  <TreeMinimap viewport={canvas} layout={layout} zoom={zoom} focusId={focusId} />
                )}
                {updating && (
                  <p className="api-tree-updating" role="status">
                    <LoaderCircle className="spin" size={15} aria-hidden="true" />
                    Đang cập nhật sơ đồ…
                  </p>
                )}
              </div>
            </div>
            {panelOpen && selected && (
              <aside className="genealogy-member-panel">
                {/* Keyed by person, so the panel settles in afresh for each choice. */}
                <Fragment key={selected.id}>
                  <div
                    className={`genealogy-selected-avatar${
                      selected.lifeStatus === 'DECEASED' ? ' is-deceased' : ''
                    }`}
                  >
                    <button
                      type="button"
                      className="icon-button api-tree-panel-close"
                      aria-label="Đóng bảng thông tin thành viên"
                      title="Đóng bảng thông tin"
                      onClick={() => setPanelOpen(false)}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                    {/* The chosen person's portrait and name travel to their profile. */}
                    {!hideProfilePhoto && (
                      <Shared name={sharedName.portrait(selected.id)}>
                        <Avatar
                          name={selected.fullName}
                          src={selected.avatarUrl ?? undefined}
                          size="lg"
                        />
                      </Shared>
                    )}
                    <h2>
                      <Shared name={sharedName.person(selected.id)}>
                        <span className="vt-text">{selected.fullName}</span>
                      </Shared>
                    </h2>
                    <p>{lifeYears(selected)}</p>
                    <div className="inline-actions">
                      {numbered?.of.has(selected.id) && (
                        <Badge tone="gold">Đời thứ {numbered.of.get(selected.id)}</Badge>
                      )}
                      {selected.lifeStatus && (
                        <Badge tone={selected.lifeStatus === 'ALIVE' ? 'green' : 'neutral'}>
                          {lifeLabels[selected.lifeStatus]}
                        </Badge>
                      )}
                      {link.data?.memberId === selected.id && (
                        <Badge tone="gold">Hồ sơ của bạn</Badge>
                      )}
                      {selected.archived && <Badge tone="neutral">Đã lưu trữ</Badge>}
                    </div>
                    {bloodline && lineTop && !growing && (
                      <p className="api-tree-bloodline-note">
                        <i aria-hidden="true" />
                        <span>
                          {numbered?.joined.has(selected.id)
                            ? 'Đây là người kết hôn vào dòng họ. Nét vàng đi qua người phối ngẫu tới'
                            : 'Nét vàng là dòng trực hệ tới'}{' '}
                          <strong>{lineTop.fullName}</strong>
                          {lineTop.id === numbered?.founder?.id ? ', người đứng đầu cây' : ''}.
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="genealogy-panel-facts">
                    <h3>Thông tin gia đình</h3>
                    <dl>
                      {(['FATHER', 'MOTHER'] as const).map((role) => {
                        const parent = family?.parents.find((item) => item.edge.role === role);
                        return (
                          <div key={role}>
                            <dt>{role === 'FATHER' ? 'Cha' : 'Mẹ'}</dt>
                            <dd>
                              {parent
                                ? relativeLink(
                                    parent.node,
                                    parent.edge.kind && parent.edge.kind !== 'BIOLOGICAL'
                                      ? ' (nuôi)'
                                      : '',
                                  )
                                : missingRelative}
                              {parent && familyLimited && moreRelatives}
                            </dd>
                          </div>
                        );
                      })}
                      {family?.parents.some(
                        (item) => (item.edge.role ?? 'UNSPECIFIED') === 'UNSPECIFIED',
                      ) && (
                        <div>
                          <dt>Cha/mẹ khác</dt>
                          <dd>
                            {family.parents
                              .filter((item) => (item.edge.role ?? 'UNSPECIFIED') === 'UNSPECIFIED')
                              .map((item, index) => (
                                <span key={item.edge.id}>
                                  {index > 0 && ', '}
                                  {relativeLink(item.node)}
                                </span>
                              ))}
                            {familyLimited && moreRelatives}
                          </dd>
                        </div>
                      )}
                      <div>
                        <dt>Vợ / chồng</dt>
                        <dd>
                          {family?.partners.length
                            ? family.partners.map((item, index) => (
                                <span key={item.edge.id}>
                                  {index > 0 && ', '}
                                  {relativeLink(item.node)}
                                  {item.edge.partnershipState &&
                                    item.edge.partnershipState !== 'ACTIVE' &&
                                    item.edge.partnershipState !== 'UNKNOWN' &&
                                    ` (${partnerStates[item.edge.partnershipState]?.toLowerCase()})`}
                                </span>
                              ))
                            : missingRelative}
                          {Boolean(family?.partners.length) && familyLimited && moreRelatives}
                        </dd>
                      </div>
                      <div>
                        <dt>Con</dt>
                        <dd>
                          {family?.children.length
                            ? family.children.map((item, index) => (
                                <span key={item.edge.id}>
                                  {index > 0 && ', '}
                                  {relativeLink(item.node)}
                                </span>
                              ))
                            : missingRelative}
                          {Boolean(family?.children.length) && familyLimited && moreRelatives}
                        </dd>
                      </div>
                      {(!selected.archived || owner) && (
                        <div>
                          <dt>Quê quán</dt>
                          <dd>
                            {detail.isPending
                              ? 'Đang tải…'
                              : permittedDetail?.hometown || 'Chưa bổ sung'}
                          </dd>
                        </div>
                      )}
                      {permittedDetail?.deathAnniversary && (
                        <div>
                          <dt>Ngày giỗ</dt>
                          <dd>{formatGenealogyDate(permittedDetail.deathAnniversary)}</dd>
                        </div>
                      )}
                      {permittedDetail?.generationLevel != null &&
                        permittedDetail.generationLevel !== numbered?.of.get(selected.id) && (
                          <div>
                            <dt>Đời ghi trong hồ sơ</dt>
                            <dd>Đời thứ {permittedDetail.generationLevel}</dd>
                          </div>
                        )}
                    </dl>
                    {familyRead?.status === 'error' && (
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => void ownFamily.refetch()}
                      >
                        Thử lại
                      </button>
                    )}
                  </div>
                  {selected.archived && !owner ? (
                    <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
                      Hồ sơ này đang được lưu trữ; thông tin riêng tư được ẩn và nút này chỉ giữ
                      đường nối phả hệ giữa các thế hệ.
                    </p>
                  ) : (
                    <>
                      <TreeNavigationPanel
                        key={`navigation:${treeId}:${selected.id}`}
                        userId={userId}
                        clanId={clan.id}
                        treeId={treeId}
                        treeName={treeName}
                        memberId={selected.id}
                        memberName={selected.fullName}
                        memberIds={graph.data.nodes.map((node) => node.id)}
                        owner={owner}
                      />
                      {owner && !selected.archived && (
                        <CrossTreeRelationship
                          key={`relationship:${treeId}:${selected.id}`}
                          userId={userId}
                          clanId={clan.id}
                          treeId={treeId}
                          treeName={treeName}
                          trees={trees}
                          person={selected}
                        />
                      )}
                      {selected.archived && owner ? (
                        <Link
                          className="button button-primary"
                          to={`/members/${selected.id}?tab=overview#member-management`}
                          {...intentProps(() => warm(selected.id))}
                        >
                          Quản lý & khôi phục hồ sơ
                          <ArrowRight size={16} />
                        </Link>
                      ) : (
                        <Link
                          className="button button-primary"
                          to={`/members/${selected.id}`}
                          {...intentProps(() => warm(selected.id))}
                        >
                          Xem hồ sơ chi tiết
                          <ArrowRight size={16} />
                        </Link>
                      )}
                      {!selected.archived && (
                        <Link
                          className="button button-secondary"
                          to={`/relationships?from=${selected.id}`}
                        >
                          <Users size={17} />
                          Tìm quan hệ
                        </Link>
                      )}
                    </>
                  )}
                  {(owner || link.data?.memberId === selected.id) &&
                    permittedDetail &&
                    !permittedDetail.archived && (
                      <ProfileShareButton
                        subject={{
                          kind: 'MEMBER',
                          treeId,
                          memberId: selected.id,
                          version: permittedDetail.version,
                        }}
                        name={selected.fullName}
                        needsConsent={
                          link.data?.memberId !== selected.id && selected.lifeStatus !== 'DECEASED'
                        }
                        preview={{
                          fullName: selected.fullName,
                          gender: permittedDetail.gender ?? undefined,
                          birthDate: permittedDetail.birthDate ?? undefined,
                          deathDate: permittedDetail.deathDate ?? undefined,
                          hometown: permittedDetail.hometown ?? undefined,
                          biography: permittedDetail.biography ?? undefined,
                        }}
                      />
                    )}
                  {owner && permittedDetail && !permittedDetail.archived && (
                    <div
                      className="api-tree-panel-add"
                      role="group"
                      aria-labelledby="api-tree-family-actions"
                    >
                      <h3 id="api-tree-family-actions">Bổ sung gia đình</h3>
                      {(addSpouseFirst
                        ? (['spouse', 'child'] as const)
                        : (['child', 'spouse'] as const)
                      ).map((kind) =>
                        kind === 'child' ? (
                          <button
                            key="child"
                            type="button"
                            className="button button-secondary"
                            disabled={updating || arranging}
                            aria-describedby={addSpouseFirst ? 'api-tree-child-hint' : undefined}
                            onClick={() =>
                              setQuickAdd({
                                mode: {
                                  kind: 'child',
                                  role:
                                    selected.gender === 'MALE'
                                      ? 'FATHER'
                                      : selected.gender === 'FEMALE'
                                        ? 'MOTHER'
                                        : null,
                                },
                                memberId: selected.id,
                              })
                            }
                          >
                            <Plus size={16} />
                            Thêm con
                          </button>
                        ) : (
                          <button
                            key="spouse"
                            type="button"
                            className="button button-secondary"
                            disabled={updating || arranging}
                            onClick={() =>
                              setQuickAdd({ mode: { kind: 'spouse' }, memberId: selected.id })
                            }
                          >
                            <Heart size={16} />
                            Thêm vợ/chồng
                          </button>
                        ),
                      )}
                      {addSpouseFirst && (
                        <p id="api-tree-child-hint" className="api-tree-panel-hint">
                          {CHILD_NEEDS_PARTNER}: thêm vợ/chồng trước.
                        </p>
                      )}
                      <button
                        type="button"
                        className="button button-ghost api-tree-ancestor-action"
                        disabled={updating || arranging}
                        onClick={() => setAncestorPreview(selected.id)}
                      >
                        <GitFork size={16} aria-hidden="true" />
                        Thêm tổ tiên
                      </button>
                    </div>
                  )}
                  {selectedBranch && permittedDetail && !permittedDetail.archived && (
                    <div
                      className="api-tree-panel-add"
                      role="group"
                      aria-label="Chỉnh sửa trong chi"
                    >
                      <h3>Bổ sung gia đình</h3>
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={updating || arranging}
                        onClick={() =>
                          setBranchEdit({
                            branch: selectedBranch,
                            memberId: selected.id,
                            mode: 'adoptive-child',
                          })
                        }
                      >
                        <Plus size={16} /> Thêm con
                      </button>
                      <button
                        type="button"
                        className="button button-ghost"
                        disabled={updating || arranging}
                        onClick={() =>
                          setBranchEdit({
                            branch: selectedBranch,
                            memberId: selected.id,
                            mode: 'rename',
                          })
                        }
                      >
                        <Pencil size={16} /> Chỉnh sửa hồ sơ
                      </button>
                    </div>
                  )}
                  {profileWriter &&
                    !selected.archived &&
                    (!permittedDetail || !permittedDetail.archived) && (
                      <Link className="button button-ghost" to={`/members/${selected.id}/edit`}>
                        <Pencil size={16} />
                        Chỉnh sửa hồ sơ
                      </Link>
                    )}
                </Fragment>
              </aside>
            )}
          </div>
        </section>
      )}
      {menu &&
        menu.scope === scopeKey &&
        menu.id === selected?.id &&
        selected &&
        !graph.isError &&
        !updating &&
        !arranging && (
          <TreeMemberMenu
            key={`${scopeKey}:${selected.id}`}
            anchor={menu.anchor}
            treeId={treeId}
            member={permittedDetail ?? selected}
            owner={owner}
            canManageMemberProfiles={profileWriter}
            branchEditable={!!selectedBranch}
            onBranchEdit={(mode) => {
              setMenu(null);
              if (selectedBranch)
                setBranchEdit({ branch: selectedBranch, memberId: selected.id, mode });
            }}
            partners={partnerCount(selected.id)}
            ready={!!permittedDetail && menuReady === menu.ticket && !detail.isFetching}
            loading={
              detail.isPending ||
              detail.isFetching ||
              (!detail.isError && menuReady !== menu.ticket)
            }
            problem={
              detail.isError ? 'Chưa thể xác nhận quyền xem hồ sơ này. Hãy thử lại.' : undefined
            }
            onRetry={() =>
              setMenu((current) =>
                current ? { ...current, ticket: ++menuSequence.current } : null,
              )
            }
            onScope={(direction) => {
              setMenu(null);
              chooseScopeMode(direction, selected.id);
            }}
            onQuickAdd={(mode) => {
              setMenu(null);
              setQuickAdd({ mode, memberId: selected.id });
            }}
            onCreateBranch={(memberId) => {
              setMenu(null);
              setBranchForm({ mode: 'create', rootMemberId: memberId });
            }}
            onClose={() => setMenu(null)}
          />
        )}
      {owner &&
        selected &&
        permittedDetail &&
        !permittedDetail.archived &&
        ancestorPreview === selected.id && (
          <AncestorPreviewDialog member={selected} onClose={() => setAncestorPreview(null)} />
        )}
      {/* Keep the open profile draft mounted while rechecking the grant. */}
      {branchEdit &&
        (branchEdit.mode === 'rename' || branchGrantActive) &&
        (branchEdit.mode === 'adoptive-child' &&
        graph.data &&
        selected?.id === branchEdit.memberId ? (
          <TreeQuickAddDialog
            treeId={treeId}
            treeName={treeName}
            branch={branchEdit.branch}
            relation={{
              person: selected,
              graph: graph.data,
              partnersComplete: false,
              mode: {
                kind: 'child',
                role:
                  selected.gender === 'MALE'
                    ? 'FATHER'
                    : selected.gender === 'FEMALE'
                      ? 'MOTHER'
                      : null,
              },
            }}
            onClose={() => setBranchEdit(null)}
            onSaved={(id) => {
              setBranchEdit(null);
              refresh();
              select(id);
              setBranchFeedback('Đã thêm người con trong chi.');
            }}
            onPartial={() => {
              setBranchEdit(null);
              refresh();
            }}
          />
        ) : (
          <BranchTreeEditorDialog
            key={`${branchEdit.branch.id}:${branchEdit.memberId}:${branchEdit.mode}`}
            {...branchEdit}
            grantActive={!!branchGrantActive}
            grantChecking={editableBranches.isFetching}
            onRecheckGrant={() => void editableBranches.refetch()}
            branchRoots={branchRoots}
            userId={userId}
            onClose={() => setBranchEdit(null)}
            onSaved={() => {
              setBranchEdit(null);
              refresh();
              setBranchFeedback('Đã lưu thay đổi trong chi.');
            }}
            onDenied={() => {
              setBranchEdit(null);
              void editableBranches.refetch();
              refresh();
            }}
          />
        ))}
      {((owner && addingMember) || (owner && quickAdd && relative && graph.data)) && (
        <TreeQuickAddDialog
          key={addingMember ? 'member' : `${quickAdd?.mode.kind}:${relative?.id}`}
          treeId={treeId}
          treeName={treeName}
          relation={
            !addingMember && quickAdd && relative && graph.data
              ? {
                  person: relative,
                  // The dialog uses the wider graph for relationship validation.
                  graph: wholeGraph.data ?? graph.data,
                  partnersComplete:
                    wholeGraph.isSuccess &&
                    !wholeGraph.isPlaceholderData &&
                    Boolean(completeFamilySource(wholeGraph.data, relative.id)),
                  mode: quickAdd.mode,
                  generation: numbered?.of.get(relative.id),
                }
              : undefined
          }
          onClose={() => {
            setQuickAdd(null);
            if (addingMember) showMemberDialog(false);
          }}
          onSaved={(id, notice) => {
            setQuickAdd(null);
            if (addingMember) setScopeMode('all');
            refresh();
            if (notice) {
              void navigate(`/members/${id}?created=1`, {
                state: { relationshipNotice: notice, relationshipNoticeUserId: userId },
              });
              return;
            }
            setSearchParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.delete('addMember');
                next.set('focus', String(id));
                next.set('saved', 'created');
                return next;
              },
              { replace: addingMember },
            );
          }}
          onPartial={(id, failed, notice) => {
            setQuickAdd(null);
            refresh();
            void navigate(`/members/${id}?created=1&relationIssues=${failed}`, {
              state: { relationshipNotice: notice, relationshipNoticeUserId: userId },
            });
          }}
        />
      )}
      {dialog?.scope === scopeKey &&
        graph.isSuccess &&
        !updating &&
        layout &&
        owner &&
        appearanceState.data &&
        dialog.kind === 'appearance' && (
          <TreeAppearancePanel
            value={appearance}
            version={appearanceState.data.version}
            onApply={appearanceState.applyAppearance}
            onClose={() => setDialog(null)}
          />
        )}
      {dialog?.scope === scopeKey &&
        graph.isSuccess &&
        !updating &&
        layout &&
        dialog.kind === 'export' && (
          <TreeExportDialog
            key={scopeKey}
            layout={layout}
            printSource={graph.data}
            siblingOrders={siblingOrders.data}
            appearance={appearance}
            title={treeName}
            scopeLabel={
              scopeMode === 'all'
                ? foldView
                  ? `${FOLD_FROM_GENERATION - 1} đời đầu và các nhánh đang mở`
                  : 'Dữ liệu cây đã tải'
                : scopeMode === 'BRANCHES'
                  ? 'Sơ đồ thu gọn và các chi đang mở'
                  : `${scopeMode === 'ANCESTORS' ? 'Tổ tiên' : scopeMode === 'DESCENDANTS' ? 'Hậu duệ' : 'Gia đình'} của ${selected?.fullName ?? 'người đang chọn'}`
            }
            partial={partialGraph}
            scopeKey={scopeKey}
            generations={numbered?.of}
            viewport={dialog.viewport}
            onClose={() => setDialog(null)}
            validateAccess={validateExportAccess}
          />
        )}
      {owner && excelOpen && (
        <TreeExcelDialog
          key={treeId}
          treeId={treeId}
          treeName={treeName}
          onClose={() => setExcelOpen(false)}
          onImported={refresh}
        />
      )}
      {branchDrawer === 'list' && (
        <BranchManagerDrawer
          treeId={treeId}
          treeName={treeName}
          owner={owner}
          people={wholeGraph.data?.nodes ?? graph.data?.nodes ?? []}
          onClose={() => setBranchDrawer(null)}
          onCreate={() => {
            setBranchDrawer(null);
            setBranchForm({ mode: 'create', rootMemberId: selected?.id ?? null });
          }}
          onOpenDetail={(branchId) => setBranchDrawer({ detailId: branchId, fromList: true })}
          onFocusOnCanvas={(branch) => {
            setBranchDrawer(null);
            openBranchInContext(branch);
          }}
        />
      )}
      {branchDrawer !== null && branchDrawer !== 'list' && (
        <BranchDetailDrawer
          userId={userId}
          clanId={clan.id}
          treeId={treeId}
          treeName={treeName}
          branchId={branchDrawer.detailId}
          owner={owner}
          canManageEvents={canManageEvents === true}
          people={wholeGraph.data?.nodes ?? graph.data?.nodes ?? []}
          onClose={() => setBranchDrawer(null)}
          onBackToList={branchDrawer.fromList ? () => setBranchDrawer('list') : undefined}
          onEdit={(targetBranch) => {
            setBranchDrawer(null);
            setBranchForm({ mode: 'edit', branch: targetBranch });
          }}
          onFocusOnCanvas={(branch) => {
            setBranchDrawer(null);
            openBranchInContext(branch);
          }}
          onPermissionDenied={() => {
            setBranchDrawer(null);
            setBranchForm(null);
            refresh();
          }}
        />
      )}
      {owner && branchForm && (
        <BranchFormDialog
          userId={userId}
          treeId={treeId}
          treeName={treeName}
          people={wholeGraph.data?.nodes ?? graph.data?.nodes ?? []}
          generations={numbered?.of}
          branch={branchForm.mode === 'edit' ? branchForm.branch : null}
          initialRootMemberId={branchForm.mode === 'create' ? branchForm.rootMemberId : null}
          onClose={() => setBranchForm(null)}
          onSaved={(saved, created) => {
            setBranchForm(null);
            if (saved.status === 'ACTIVE' && saved.rootMemberId !== null) {
              goReadingScope({ kind: 'overview' }, true, saved.rootMemberId);
            }
            void branchCanvas.overviewQuery.refetch();
            setBranchFeedback(
              created
                ? `Đã tạo chi “${saved.name}”${saved.rootMemberId ? ' và gắn điểm thu gọn trên sơ đồ' : ''}.`
                : `Đã cập nhật thông tin chi “${saved.name}”.`,
            );
          }}
          onPermissionDenied={() => {
            setBranchForm(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function NoTree({ owner, clanName }: { owner: boolean; clanName: string }) {
  const { clanId, userId, setTreeId } = useActiveClan();
  const client = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError(null);
    try {
      const tree = await backendWorkspaceRepository.createTree(
        clanId,
        String(form.get('name') ?? ''),
        String(form.get('description') ?? '') || undefined,
      );
      await client.invalidateQueries({ queryKey: apiKeys.access(userId, clanId) });
      void client.invalidateQueries({ queryKey: subscriptionKeys.usage(userId, clanId) });
      setTreeId(tree.id);
    } catch (reason) {
      setError(reason);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="genealogy-page api-tree-page">
      <header className="genealogy-page-heading">
        <div>
          <h1>Cây gia phả</h1>
          <p>Dòng họ {clanShortName(clanName)} chưa có cây gia phả</p>
        </div>
      </header>
      {owner ? (
        <section className="card api-tree-create">
          <span className="api-tree-create-icon" aria-hidden="true">
            <GitFork size={28} />
          </span>
          <div>
            <h2>Lập cây gia phả đầu tiên</h2>
            <p>
              Một dòng họ có thể có nhiều cây, ví dụ bên nội và bên ngoại, hoặc từng chi. Sau khi
              tạo cây, hãy thêm hồ sơ các đời và nối quan hệ cha mẹ, hôn phối.
            </p>
            <form className="api-tree-create-form" onSubmit={(event) => void create(event)}>
              <label className="field">
                Tên cây gia phả
                <input
                  className="input"
                  name="name"
                  required
                  minLength={2}
                  maxLength={255}
                  placeholder="Ví dụ: Gia phả chi trưởng"
                  disabled={saving}
                />
              </label>
              <label className="field">
                Mô tả ngắn
                <input
                  className="input"
                  name="description"
                  maxLength={2000}
                  placeholder="Ví dụ: Bốn đời từ cụ tổ chi trưởng"
                  disabled={saving}
                />
              </label>
              <button className="button button-primary" type="submit" disabled={saving}>
                <Plus size={17} />
                {saving ? 'Đang tạo…' : 'Tạo cây gia phả'}
              </button>
            </form>
            {error !== null && <WorkspaceProblem error={error} scope="cây gia phả" compact />}
          </div>
        </section>
      ) : (
        <EmptyState
          title="Dòng họ chưa có cây gia phả"
          description="Chủ dòng họ sẽ tạo cây gia phả và thêm hồ sơ các đời. Bạn có thể quay lại sau."
        />
      )}
    </div>
  );
}
