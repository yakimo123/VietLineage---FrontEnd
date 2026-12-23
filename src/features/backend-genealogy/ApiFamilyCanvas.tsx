import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import { CornerDownRight, Grip, Heart, HeartCrack, Info, MoreHorizontal } from 'lucide-react';
import { Avatar } from '@/shared/ui';
import {
  memberCursorKey,
  type ProjectedBranchMarker,
  type ProjectedMemberContinuation,
} from '@/features/backend-branches/branch-graph-state';
import type { MemberExpansionKind } from '@/features/backend-branches/model';
import { bloodlineInk, type Bloodline } from './bloodline';
import { kinOf } from './kin';
import { CARD_HEIGHT, CARD_WIDTH, PADDING, ROW_GAP, type FamilyLayout } from './family-layout';
import { lifeYears } from './lineage';
import { cardCaption, referenceWhere, statusDotClass } from './tree-text';
import { snapPosition, type CardKey, type Point } from './tree-editor/tree-arrangement';
import type { BranchState } from './tree-collapse';

export const memberDomId = (id: number) => `api-tree-member-${id}`;

/** CSS custom properties for the motion styles in api-tree.css. */
const vars = (values: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [`--${key}`, value]),
  ) as CSSProperties;
/** How long the pointer stays on a card before its family lights up (a sweep lights nothing). */
const EXPLORE_DELAY = 70;
const cardOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>('[data-person-id]') : null;
/** Row of a drawing position (0 = the top row), which paces the first-open growth. */
const rowAt = (y: number) => Math.max(0, Math.round((y - PADDING) / (CARD_HEIGHT + ROW_GAP)));

/** The family drawing: cards and connectors only; selection is lifted to the page. */
export function ApiFamilyCanvas({
  layout,
  focusId,
  onSelect,
  onFind = onSelect,
  reveal = null,
  onRevealed,
  zoom,
  generations = null,
  bloodline = null,
  growing = false,
  onMenu,
  menuId = null,
  arranging = false,
  onMove,
  onDragState,
  connectorHalo = false,
  interactionScope = '',
  kinshipPair = null,
  branches = null,
  onBranch,
  branchMarkers = null,
  expandingBranchIds = null,
  onToggleBranchMarker,
  onInspectBranchMarker,
  memberContinuations = null,
  expandingMemberKeys = null,
  onExpandMemberContinuation,
  owner = false,
  showAvatars = true,
}: {
  layout: FamilyLayout;
  focusId: number | null;
  onSelect: (id: number) => void;
  /** A reference card leads to the person's full card elsewhere on the drawing. */
  onFind?: (id: number) => void;
  /** Someone just found: a gold ring glows once around their card. */
  reveal?: { id: number; key: number } | null;
  onRevealed?: () => void;
  zoom: number;
  /** “Đời thứ” per person, from the whole tree; null while it cannot be counted reliably. */
  generations?: ReadonlyMap<number, number> | null;
  /** Dòng trực hệ of the chosen person, drawn in gold over the connectors. */
  bloodline?: Bloodline | null;
  /** First open of the tree: rows appear one generation after another. */
  growing?: boolean;
  onMenu?: (id: number, anchor: HTMLElement) => void;
  menuId?: number | null;
  arranging?: boolean;
  onMove?: (key: CardKey, point: Point) => void;
  onDragState?: (active: boolean) => void;
  connectorHalo?: boolean;
  interactionScope?: string;
  kinshipPair?: { fromId: number | null; toId: number | null } | null;
  /** A large tree folded from Đời 4: the Đời 3 heads, with how many people each branch holds. */
  branches?: ReadonlyMap<number, BranchState> | null;
  onBranch?: (id: number) => void;
  /** Server-projected family branches (`/branch-graph` & `/branches/{id}/graph`), keyed by `rootMemberId`. */
  branchMarkers?: ReadonlyMap<number, ProjectedBranchMarker> | null;
  expandingBranchIds?: ReadonlySet<number> | null;
  onToggleBranchMarker?: (branchId: number) => void;
  onInspectBranchMarker?: (branchId: number) => void;
  /** Per-member relationship continuations (`0` is a valid cursor; `null` = none). */
  memberContinuations?: ReadonlyMap<number, ProjectedMemberContinuation> | null;
  expandingMemberKeys?: ReadonlySet<string> | null;
  onExpandMemberContinuation?: (memberId: number, kind: MemberExpansionKind) => void;
  owner?: boolean;
  showAvatars?: boolean;
}) {
  const cardWidth = layout.cardWidth ?? CARD_WIDTH;
  const cardHeight = layout.cardHeight ?? CARD_HEIGHT;
  const scale = layout.fontScale ?? 1;
  const drag = useRef<{
    key: CardKey;
    from: Point;
    pointer: Point;
    moved: boolean;
    base: FamilyLayout;
    zoom: number;
    scope: string;
  } | null>(null);
  const [ghost, setGhost] = useState<{ key: CardKey; point: Point; name: string } | null>(null);
  const startDrag = (event: PointerEvent<HTMLButtonElement>, key: CardKey, point: Point) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    drag.current = {
      key,
      from: point,
      pointer: { x: event.clientX, y: event.clientY },
      moved: false,
      base: layout,
      zoom,
      scope: interactionScope,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    onDragState?.(true);
  };
  const draggedPoint = (event: PointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (
      !current ||
      current.base !== layout ||
      current.zoom !== zoom ||
      current.scope !== interactionScope ||
      !arranging
    )
      return null;
    const dx = (event.clientX - current.pointer.x) / zoom;
    const dy = (event.clientY - current.pointer.y) / zoom;
    current.moved ||= Math.abs(dx) + Math.abs(dy) >= 4;
    return snapPosition({ x: current.from.x + dx, y: current.from.y + dy });
  };
  const endDrag = () => {
    drag.current = null;
    setGhost(null);
    onDragState?.(false);
  };
  useEffect(() => {
    drag.current = null;
    setGhost(null);
    onDragState?.(false);
  }, [layout, zoom, arranging, interactionScope, onDragState]);
  const controls = (key: CardKey, id: number, name: string, point: Point, reference = false) => (
    <button
      type="button"
      className={`api-tree-card-tool${arranging ? ' is-grip' : ''}${
        !arranging && id === focusId ? ' is-selected' : ''
      }`}
      style={{
        left: point.x + cardWidth - 30 * scale,
        top: point.y + 5 * scale,
        width: 25 * scale,
        height: 25 * scale,
      }}
      aria-label={
        arranging
          ? `Di chuyển ${name}${reference ? ' (thẻ tham chiếu)' : ''}`
          : `Thao tác với ${name}`
      }
      aria-haspopup={arranging ? undefined : 'menu'}
      aria-expanded={arranging ? undefined : menuId === id}
      title={arranging ? 'Kéo để sắp xếp; phím mũi tên để dịch chuyển' : 'Thao tác với thành viên'}
      onClick={(event) => {
        if (!arranging) onMenu?.(id, event.currentTarget);
      }}
      onPointerDown={(event) => arranging && startDrag(event, key, point)}
      onPointerMove={(event) => {
        const target = draggedPoint(event);
        if (target && drag.current?.moved) setGhost({ key, point: target, name });
      }}
      onPointerUp={(event) => {
        const target = draggedPoint(event);
        if (drag.current?.moved && target) onMove?.(key, target);
        endDrag();
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onKeyDown={(event) => {
        if (!arranging) return;
        if (event.key === 'Escape') {
          endDrag();
          return;
        }
        const step = event.shiftKey ? 32 : 8;
        const directions: Record<string, Point> = {
          ArrowLeft: { x: -step, y: 0 },
          ArrowRight: { x: step, y: 0 },
          ArrowUp: { x: 0, y: -step },
          ArrowDown: { x: 0, y: step },
        };
        const delta = directions[event.key];
        if (!delta) return;
        event.preventDefault();
        event.stopPropagation();
        onMove?.(key, snapPosition({ x: point.x + delta.x, y: point.y + delta.y }));
      }}
    >
      {arranging ? <Grip size={14 * scale} /> : <MoreHorizontal size={15 * scale} />}
    </button>
  );
  const related = useMemo(() => {
    const ids = new Set<number>();
    if (focusId === null) return ids;
    for (const family of layout.families)
      if (family.parentIds.includes(focusId) || family.childIds.includes(focusId)) {
        family.parentIds.forEach((id) => ids.add(id));
        family.childIds.forEach((id) => ids.add(id));
      }
    for (const partner of layout.partners)
      if (partner.fromId === focusId || partner.toId === focusId) {
        ids.add(partner.fromId);
        ids.add(partner.toId);
      }
    for (const link of layout.coParents)
      if (link.ids.includes(focusId)) link.ids.forEach((id) => ids.add(id));
    ids.delete(focusId);
    return ids;
  }, [focusId, layout]);
  const ink = useMemo(
    () => (bloodline ? bloodlineInk(layout, bloodline) : null),
    [bloodline, layout],
  );
  // Exploring: while the pointer (or keyboard focus) rests on a card, that person's parents,
  // partners and children light up in gold with the lines that join them; the rest steps back.
  // Tied to the drawing it was made on, so a new drawing starts plain.
  const [explored, setExplored] = useState<{ layout: FamilyLayout; id: number } | null>(null);
  const exploring = explored?.layout === layout ? explored.id : null;
  const wait = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(wait.current), []);
  const explore = (id: number | null, delay = EXPLORE_DELAY) => {
    clearTimeout(wait.current);
    wait.current = setTimeout(
      () =>
        setExplored((current) =>
          id === null
            ? null
            : current?.layout === layout && current.id === id
              ? current
              : { layout, id },
        ),
      delay,
    );
  };
  const kin = useMemo(
    () => (exploring === null ? null : kinOf(layout, exploring)),
    [exploring, layout],
  );
  const revealed = reveal ? layout.people.find((person) => person.node.id === reveal.id) : null;
  const depthOf = useMemo(
    () => new Map(layout.people.map((person) => [person.node.id, person.depth])),
    [layout],
  );
  // While growing, solid lines are measured as length 1 so they can be drawn in; dashed and
  // dotted lines keep their pattern and simply fade in.
  const drawn = growing ? { pathLength: 1 } : {};
  return (
    <div
      className={`genealogy-tree-scale api-tree-canvas${growing ? ' is-growing' : ''}${arranging ? ' is-arranging' : ''}${
        kin ? ' is-exploring' : ''
      }`}
      style={{ zoom, width: layout.width, height: layout.height, ...vars({ 'card-scale': scale }) }}
      onPointerOver={(event) => {
        // Not while a finger taps or the drawing is dragged: only a resting pointer explores.
        if (event.pointerType === 'touch' || event.buttons) return;
        const card = cardOf(event.target);
        explore(card ? Number(card.dataset.personId) : null);
      }}
      onPointerLeave={() => explore(null)}
      onFocus={(event) => {
        const card = cardOf(event.target);
        if (card) explore(Number(card.dataset.personId), 0);
      }}
      onBlur={(event) => {
        if (!cardOf(event.relatedTarget)) explore(null, 0);
      }}
    >
      <svg
        className="tree-connectors"
        width={layout.width}
        height={layout.height}
        aria-hidden="true"
        focusable="false"
      >
        {layout.families.map((family) => {
          const selected =
            focusId !== null &&
            (family.parentIds.includes(focusId) || family.childIds.includes(focusId));
          return (
            <g
              key={family.id}
              className={`tree-lineage${selected ? ' tree-lineage--selected' : ''}`}
              data-tree-parents={family.parentIds.join(',')}
              style={growing ? vars({ row: depthOf.get(family.parentIds[0]!) ?? 0 }) : undefined}
            >
              {connectorHalo && (
                <>
                  <path d={family.trunk} className="tree-connector-underlay" />
                  {family.drops.map((drop) => (
                    <path
                      key={`${drop.childId}:${drop.reference ? 'r' : 'p'}`}
                      d={drop.path}
                      className="tree-connector-underlay"
                    />
                  ))}
                </>
              )}
              <path d={family.trunk} {...drawn} />
              {family.drops.map((drop) => (
                <path
                  key={`${drop.childId}:${drop.reference ? 'r' : 'p'}`}
                  d={drop.path}
                  data-tree-child={drop.childId}
                  className={drop.adoptive ? 'tree-lineage--adoptive' : undefined}
                  {...(drop.adoptive ? {} : drawn)}
                />
              ))}
            </g>
          );
        })}
        {layout.partners.map((partner) => (
          <Fragment key={partner.id}>
            {connectorHalo && (
              <path d={partner.path} className="tree-connector-underlay is-marriage" />
            )}
            <path
              d={partner.path}
              className={`tree-marriage-line${partner.ended ? ' is-ended' : ''}`}
              style={growing ? vars({ row: depthOf.get(partner.fromId) ?? 0 }) : undefined}
              {...(partner.ended ? {} : drawn)}
            />
          </Fragment>
        ))}
        {layout.coParents.map((link) => (
          <Fragment key={link.ids.join('-')}>
            {connectorHalo && (
              <path d={link.path} className="tree-connector-underlay is-coparent" />
            )}
            <path
              d={link.path}
              className="tree-coparent-line"
              style={growing ? vars({ row: depthOf.get(link.ids[0]) ?? 0 }) : undefined}
            />
          </Fragment>
        ))}
        {ink && (
          // Keyed by the line, so choosing someone else draws the new line from the start.
          <g
            key={ink.d}
            className="api-tree-bloodline"
            style={vars({ 'bloodline-steps': Math.min(ink.steps, 8) })}
          >
            <path className="api-tree-bloodline-glow" d={ink.d} pathLength={1} />
            <path className="api-tree-bloodline-ink" d={ink.d} pathLength={1} />
          </g>
        )}
        {kin && kin.paths.length > 0 && (
          // Keyed by the person, so moving to someone else spreads the ink afresh from them.
          <g key={exploring} className="api-tree-kin">
            <path className="api-tree-kin-glow" d={kin.paths.join(' ')} />
            {kin.paths.map((d, index) => (
              <path key={index} className="api-tree-kin-ink" d={d} pathLength={1} />
            ))}
          </g>
        )}
      </svg>
      {layout.partners
        .filter((partner) => partner.heart)
        .map((partner) => (
          <span
            key={partner.id}
            className={`api-tree-heart${partner.ended ? ' is-ended' : ''}${
              exploring !== null && (partner.fromId === exploring || partner.toId === exploring)
                ? ' is-kin'
                : ''
            }`}
            style={{
              left: partner.heart!.x,
              top: partner.heart!.y,
              ...(growing ? vars({ row: rowAt(partner.heart!.y - CARD_HEIGHT / 2) }) : {}),
            }}
            aria-hidden="true"
          >
            {partner.ended ? <HeartCrack size={13} /> : <Heart size={13} />}
          </span>
        ))}
      {layout.coParents.map((link) => (
        <span
          key={link.ids.join('-')}
          className={`api-tree-ring${
            exploring !== null && link.ids.includes(exploring) ? ' is-kin' : ''
          }`}
          style={{
            left: link.ring.x,
            top: link.ring.y,
            ...(growing ? vars({ row: rowAt(link.ring.y - CARD_HEIGHT / 2) }) : {}),
          }}
          aria-hidden="true"
        />
      ))}
      {layout.people.map(({ node, x, y, depth }) => {
        const focused = node.id === focusId;
        const deceased = node.lifeStatus === 'DECEASED';
        const isKinshipA = kinshipPair?.fromId === node.id;
        const isKinshipB = kinshipPair?.toId === node.id;
        const dot = statusDotClass(node.lifeStatus);
        const lineOrder = ink?.order.get(node.id);
        const branch = arranging ? undefined : branches?.get(node.id);
        const branchMarker = arranging ? undefined : branchMarkers?.get(node.id);
        const markerExpanding = Boolean(
          branchMarker && expandingBranchIds?.has(branchMarker.branchId),
        );
        const continuation = arranging ? undefined : memberContinuations?.get(node.id);
        const showChildrenContinuation = Boolean(
          continuation &&
          continuation.childrenAfterRelationshipId !== null &&
          !(branchMarker && !branchMarker.isOpen && branchMarker.canExpand),
        );
        const showPartnersContinuation = Boolean(
          continuation && continuation.partnersAfterRelationshipId !== null,
        );
        const childrenExpanding = Boolean(
          expandingMemberKeys?.has(memberCursorKey(node.id, 'CHILDREN')),
        );
        const partnersExpanding = Boolean(
          expandingMemberKeys?.has(memberCursorKey(node.id, 'PARTNERS')),
        );
        const canOpenNodeMenu = Boolean(onMenu && (!node.archived || owner));
        return (
          <Fragment key={node.id}>
            <button
              id={memberDomId(node.id)}
              type="button"
              data-motion-key={`p:${node.id}`}
              data-person-id={node.id}
              className={`tree-person api-tree-person${zoom < 0.7 ? ' is-name-only' : ''}${focused ? ' tree-person--focus' : ''}${
                deceased ? ' is-deceased' : ''
              }${node.archived ? ' is-archived' : ''}${isKinshipA ? ' is-kinship-a' : ''}${isKinshipB ? ' is-kinship-b' : ''}${
                related.has(node.id) ? ' is-related' : ''
              }${lineOrder !== undefined ? ' is-bloodline' : ''}${
                node.gender === 'FEMALE' ? ' is-female' : ''
              }${kin?.ids.has(node.id) ? ' is-kin' : ''}${node.id === exploring ? ' is-explored' : ''}`}
              style={{
                left: x,
                top: y,
                width: cardWidth,
                ...(zoom < 0.7
                  ? ({
                      '--compact-name': Math.min((cardHeight - 10) / 2.2, 12 / zoom) + 'px',
                    } as React.CSSProperties)
                  : {}),
                height: cardHeight,
                ...vars({
                  ...(growing ? { row: depth } : {}),
                  ...(lineOrder !== undefined ? { 'bloodline-order': lineOrder } : {}),
                }),
              }}
              title={zoom < 0.7 ? node.fullName : undefined}
              aria-pressed={focused}
              onClick={() => {
                onSelect(node.id);
              }}
              onContextMenu={(event) => {
                if (canOpenNodeMenu && !arranging && !kinshipPair) {
                  event.preventDefault();
                  onSelect(node.id);
                  onMenu!(node.id, event.currentTarget);
                }
              }}
            >
              {(isKinshipA || isKinshipB) && (
                <span className="api-tree-kinship-tag" aria-hidden="true">
                  {isKinshipA ? '1' : '2'}
                </span>
              )}
              {showAvatars && <Avatar name={node.fullName} src={node.avatarUrl ?? undefined} />}
              <span className="tree-person-copy">
                <strong>{node.fullName}</strong>
                <span>{lifeYears(node)}</span>
                <small>
                  {dot !== null && <i className={dot} />}
                  <span className="api-tree-caption">
                    {cardCaption(node, generations?.get(node.id))}
                  </span>
                </small>
              </span>
            </button>
            {(canOpenNodeMenu || arranging) &&
              controls(`p:${node.id}`, node.id, node.fullName, { x, y })}
            {branch && (
              // At the foot of the Đời 3 card: a separate control, as a button cannot hold one.
              <button
                type="button"
                data-motion-key={`b:${node.id}`}
                className={`api-tree-branch${branch.open ? ' is-open' : ''}`}
                style={{
                  left: x + cardWidth / 2,
                  top: y + cardHeight,
                  ...(growing ? vars({ row: depth }) : {}),
                }}
                aria-expanded={branch.open}
                aria-label={
                  branch.open
                    ? `Thu gọn nhánh của ${node.fullName} (${branch.count} người)`
                    : `Mở nhánh của ${node.fullName}: ${branch.count} người`
                }
                onClick={() => onBranch?.(node.id)}
              >
                {branch.open ? '▾ Thu gọn' : `▸ ${branch.count} người`}
              </button>
            )}
            {!branch && branchMarker && (
              <div
                data-motion-key={`bm:${branchMarker.branchId}`}
                className={`api-tree-branch-marker${branchMarker.isOpen ? ' is-open' : ''}`}
                style={{
                  left: x + cardWidth / 2,
                  top: y + cardHeight,
                  ...(growing ? vars({ row: depth }) : {}),
                }}
              >
                {branchMarker.canCollapse || branchMarker.canExpand ? (
                  <button
                    type="button"
                    className="api-tree-branch-toggle"
                    disabled={markerExpanding}
                    aria-expanded={branchMarker.isOpen}
                    aria-label={
                      branchMarker.isOpen
                        ? `Thu gọn ${branchMarker.name}`
                        : `Mở ${branchMarker.name}`
                    }
                    onClick={() => onToggleBranchMarker?.(branchMarker.branchId)}
                  >
                    {markerExpanding
                      ? `Đang mở ${branchMarker.name}…`
                      : branchMarker.isOpen
                        ? `▾ Thu gọn · ${branchMarker.name}`
                        : `▸ Mở ${branchMarker.name}`}
                  </button>
                ) : (
                  <span className="api-tree-branch-static">{branchMarker.name}</span>
                )}
                {onInspectBranchMarker && (
                  <button
                    type="button"
                    className="api-tree-branch-info"
                    aria-label={`Chi tiết ${branchMarker.name}`}
                    title={`Xem chi tiết ${branchMarker.name}`}
                    onClick={() => onInspectBranchMarker(branchMarker.branchId)}
                  >
                    <Info size={12} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
            {!branch && (showChildrenContinuation || showPartnersContinuation) && (
              <div
                data-motion-key={`mc:${node.id}`}
                className="api-tree-continuation-bar"
                style={{
                  left: x + cardWidth / 2,
                  top: y + cardHeight + (branchMarker ? 30 : 0),
                  ...(growing ? vars({ row: depth }) : {}),
                }}
              >
                {showChildrenContinuation && (
                  <button
                    type="button"
                    className="api-tree-continuation-btn"
                    disabled={childrenExpanding}
                    aria-label={`Tải tiếp con của ${node.fullName}`}
                    title="Hiển thị thêm quan hệ cha/mẹ – con đã có"
                    onClick={() => onExpandMemberContinuation?.(node.id, 'CHILDREN')}
                  >
                    {childrenExpanding ? 'Đang tải con…' : 'Tải tiếp con'}
                  </button>
                )}
                {showPartnersContinuation && (
                  <button
                    type="button"
                    className="api-tree-continuation-btn"
                    disabled={partnersExpanding}
                    aria-label={`Tải tiếp phối ngẫu của ${node.fullName}`}
                    title="Hiển thị thêm quan hệ phối ngẫu đã có"
                    onClick={() => onExpandMemberContinuation?.(node.id, 'PARTNERS')}
                  >
                    {partnersExpanding ? 'Đang tải…' : 'Tải tiếp phối ngẫu'}
                  </button>
                )}
              </div>
            )}
          </Fragment>
        );
      })}
      {layout.references.map((reference) => {
        const where = referenceWhere(reference);
        return (
          <Fragment key={reference.key}>
            <button
              type="button"
              data-motion-key={`r:${reference.key}`}
              className={`tree-person api-tree-reference${
                reference.node.id === focusId ? ' is-target' : ''
              }${reference.node.lifeStatus === 'DECEASED' ? ' is-deceased' : ''}${
                reference.node.archived ? ' is-archived' : ''
              }${ink?.references.has(reference.key) ? ' is-bloodline' : ''}${
                kin && (kin.ids.has(reference.node.id) || reference.node.id === exploring)
                  ? ' is-kin'
                  : ''
              }`}
              style={{
                left: reference.x,
                top: reference.y,
                width: cardWidth,
                height: cardHeight,
                ...(growing ? vars({ row: rowAt(reference.y) }) : {}),
              }}
              aria-label={`${reference.node.fullName}, ${where.toLowerCase()}. Đến thẻ đầy đủ trên cây`}
              title="Đến thẻ đầy đủ trên cây"
              onClick={() => onFind(reference.node.id)}
            >
              {showAvatars && (
                <Avatar
                  name={reference.node.fullName}
                  src={reference.node.avatarUrl ?? undefined}
                />
              )}
              <span className="tree-person-copy">
                <strong>{reference.node.fullName}</strong>
                <small>
                  <CornerDownRight size={12} aria-hidden="true" />
                  <span>{where}</span>
                </small>
              </span>
            </button>
            {arranging &&
              controls(
                `r:${reference.key}`,
                reference.node.id,
                reference.node.fullName,
                reference,
                true,
              )}
          </Fragment>
        );
      })}
      {revealed && (
        <span
          key={reveal!.key}
          className="api-tree-reveal"
          style={{ left: revealed.x, top: revealed.y, width: cardWidth, height: cardHeight }}
          aria-hidden="true"
          onAnimationEnd={() => onRevealed?.()}
        />
      )}
      {ghost &&
        arranging &&
        drag.current?.base === layout &&
        drag.current.scope === interactionScope && (
          <div
            className="api-tree-drag-ghost"
            aria-hidden="true"
            style={{
              left: ghost.point.x,
              top: ghost.point.y,
              width: cardWidth,
              height: cardHeight,
            }}
          >
            <Grip size={18} />
            <strong>{ghost.name}</strong>
            <small>Thả để áp dụng vị trí</small>
          </div>
        )}
    </div>
  );
}
