import { useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { Map as MapIcon, X } from 'lucide-react';
import { CARD_HEIGHT, CARD_WIDTH, type FamilyLayout } from './family-layout';

const WIDTH = 160;
const HEIGHT = 100;
const INSET = 5;

type View = { x: number; y: number; width: number; height: number };

/** The part of the drawing the window shows, in the drawing's own pixels. */
function viewOf(viewport: HTMLElement, zoom: number): View | null {
  const drawing = viewport.querySelector<HTMLElement>('.api-tree-canvas');
  if (!drawing) return null;
  const box = viewport.getBoundingClientRect();
  const rect = drawing.getBoundingClientRect();
  return {
    x: (box.left + viewport.clientLeft - rect.left) / zoom,
    y: (box.top + viewport.clientTop - rect.top) / zoom,
    width: viewport.clientWidth / zoom,
    height: viewport.clientHeight / zoom,
  };
}

/**
 * The whole drawing at 160 × 100 px in the corner of a large tree, with the window shown in gold.
 * Pressing or dragging on it moves the window there. Shown only while part of the tree is out of
 * sight; the same moves stay available from the keyboard (arrow keys on the drawing), so the map's
 * picture is left out of the accessibility tree, unlike the buttons that open and fold it. One path
 * draws every card, so a tree of hundreds stays light.
 */
export function TreeMinimap({
  viewport,
  layout,
  zoom,
  focusId,
}: {
  viewport: RefObject<HTMLDivElement | null>;
  layout: FamilyLayout;
  zoom: number;
  focusId: number | null;
}) {
  const [view, setView] = useState<View | null>(null);
  const preference = 'vietlineage:minimap';
  const [userExpanded, setExpanded] = useState<boolean | null>(() => {
    try {
      const value = localStorage.getItem(preference);
      return value === 'open' ? true : value === 'closed' ? false : null;
    } catch {
      return null;
    }
  });
  const setUserExpanded = (value: boolean) => {
    setExpanded(value);
    try {
      localStorage.setItem(preference, value ? 'open' : 'closed');
    } catch {
      /* unavailable in private sessions */
    }
  };
  const expanded = userExpanded ?? (window.innerHeight >= 800 && layout.people.length >= 16);
  useEffect(() => {
    const host = viewport.current;
    if (!host) return;
    let frame = 0;
    let active = true;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setView(viewOf(host, zoom)));
    };
    update();
    // A zoom step plays as a scale animation on the drawing: measure again once it has ended.
    const drawing = host.querySelector('.api-tree-canvas');
    void Promise.allSettled(drawing?.getAnimations().map((item) => item.finished) ?? []).then(
      () => active && update(),
    );
    host.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    observer?.observe(host);
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      host.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [viewport, zoom, layout]);
  const scale = Math.min((WIDTH - 2 * INSET) / layout.width, (HEIGHT - 2 * INSET) / layout.height);
  const left = (WIDTH - layout.width * scale) / 2;
  const top = (HEIGHT - layout.height * scale) / 2;
  const cards = useMemo(() => {
    const width = ((layout.cardWidth ?? CARD_WIDTH) * scale).toFixed(1);
    const height = ((layout.cardHeight ?? CARD_HEIGHT) * scale).toFixed(1);
    return layout.people
      .map(
        (person) =>
          `M${(left + person.x * scale).toFixed(1)} ${(top + person.y * scale).toFixed(1)}h${width}v${height}h-${width}z`,
      )
      .join('');
  }, [layout, scale, left, top]);
  const dragging = useRef(false);
  const focus = layout.people.find((person) => person.node.id === focusId);
  if (
    !view ||
    (view.x <= 1 &&
      view.y <= 1 &&
      view.x + view.width >= layout.width - 1 &&
      view.y + view.height >= layout.height - 1)
  )
    return null;
  const moveTo = (event: PointerEvent<HTMLDivElement>) => {
    const host = viewport.current;
    const drawing = host?.querySelector<HTMLElement>('.api-tree-canvas');
    if (!host || !drawing) return;
    const map = event.currentTarget.getBoundingClientRect();
    const point = {
      x: Math.min(layout.width, Math.max(0, (event.clientX - map.left - left) / scale)),
      y: Math.min(layout.height, Math.max(0, (event.clientY - map.top - top) / scale)),
    };
    const box = host.getBoundingClientRect();
    const rect = drawing.getBoundingClientRect();
    host.scrollBy({
      left: rect.left + point.x * zoom - (box.left + host.clientLeft + host.clientWidth / 2),
      top: rect.top + point.y * zoom - (box.top + host.clientTop + host.clientHeight / 2),
      behavior: 'instant',
    });
  };
  const frame = {
    x: Math.max(0, view.x),
    y: Math.max(0, view.y),
    right: Math.min(layout.width, view.x + view.width),
    bottom: Math.min(layout.height, view.y + view.height),
  };
  if (!expanded) {
    return (
      <button
        type="button"
        className="api-tree-minimap-pill"
        aria-label="Mở bản đồ cây"
        onClick={() => setUserExpanded(true)}
      >
        <MapIcon size={14} aria-hidden="true" />
        <span>Bản đồ cây</span>
      </button>
    );
  }
  return (
    <div
      className="api-tree-minimap"
      title="Bản đồ phần cây đang hiển thị: bấm hoặc kéo để di chuyển"
      onPointerDown={(event) => {
        if ((event.target as HTMLElement).closest('button')) return;
        if (event.button !== 0) return;
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        moveTo(event);
      }}
      onPointerMove={(event) => dragging.current && moveTo(event)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
      onLostPointerCapture={() => (dragging.current = false)}
    >
      <button
        type="button"
        className="api-tree-minimap-close"
        aria-label="Thu gọn bản đồ cây"
        title="Thu gọn bản đồ"
        onClick={(event) => {
          event.stopPropagation();
          setUserExpanded(false);
        }}
      >
        <X size={12} aria-hidden="true" />
      </button>
      <span className="api-tree-minimap-scope">Phần cây đang hiển thị</span>
      <svg
        width={WIDTH}
        height={HEIGHT}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        aria-hidden="true"
        focusable="false"
      >
        <path className="api-tree-minimap-cards" d={cards} />
        {focus && (
          <rect
            className="api-tree-minimap-focus"
            x={left + focus.x * scale - 1}
            y={top + focus.y * scale - 1}
            width={(layout.cardWidth ?? CARD_WIDTH) * scale + 2}
            height={(layout.cardHeight ?? CARD_HEIGHT) * scale + 2}
          />
        )}
        <rect
          className="api-tree-minimap-view"
          x={left + frame.x * scale}
          y={top + frame.y * scale}
          width={Math.max(4, (frame.right - frame.x) * scale)}
          height={Math.max(4, (frame.bottom - frame.y) * scale)}
        />
      </svg>
    </div>
  );
}
