import { useRef, useState } from 'react';
import {
  TREE_ART,
  treeAppearanceStyle,
  type TreeAppearance,
  type TreeArt,
} from './tree-appearance';

export function TreeArtEditor({
  value,
  onChange,
}: {
  value: TreeAppearance;
  onChange: (items: TreeArt[]) => void;
}) {
  const items = value.decorations ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const active = items.find((item) => item.id === selected);
  const drag = useRef<{
    pointer: number;
    x: number;
    y: number;
    item: TreeArt;
    width: number;
    height: number;
  } | null>(null);
  const update = (id: string, patch: Partial<TreeArt>) =>
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  const clamp = (value: number) => Math.max(0, Math.min(100, value));
  return (
    <section className="tree-art-editor" aria-label="Trang trí cây gia phả">
      <h3>Rồng phượng và họa tiết</h3>
      <p className="muted">
        Chọn hình để thêm. Kéo hình trong khung xem trước hoặc chỉnh bằng thanh trượt. Tối đa 6
        hình.
      </p>
      <div className="tree-art-library">
        {Object.entries(TREE_ART).map(([art, entry]) => (
          <button
            type="button"
            key={art}
            disabled={items.length >= 6}
            onClick={() => {
              const item: TreeArt = {
                id:
                  crypto.randomUUID?.() ??
                  Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
                art: art as TreeArt['art'],
                x: items.length % 2 ? 90 : 10,
                y: 10,
                size: 25,
              };
              onChange([...items, item]);
              setSelected(item.id);
            }}
          >
            <img src={entry.url} alt="" />
            <span>Thêm {entry.label}</span>
          </button>
        ))}
      </div>
      <div className="tree-art-preview" style={treeAppearanceStyle({ ...value, decorations: [] })}>
        <div className="tree-art-sample" aria-hidden="true">
          Gia phả
          <br />
          <span>Thế hệ trước</span>
          <br />│<br />
          <span>Thế hệ sau</span>
        </div>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className="tree-art-object"
            aria-label={'Điều chỉnh ' + TREE_ART[item.art].label}
            aria-pressed={selected === item.id}
            style={{
              left: item.x + '%',
              top: item.y + '%',
              width: item.size + '%',
              transform: `translate(-${item.x}%, -${item.y}%)`,
            }}
            onClick={() => setSelected(item.id)}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.preventDefault();
              setSelected(item.id);
              const bounds = event.currentTarget.parentElement!.getBoundingClientRect();
              const own = event.currentTarget.getBoundingClientRect();
              drag.current = {
                pointer: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                item,
                width: Math.max(1, bounds.width - own.width),
                height: Math.max(1, bounds.height - own.height),
              };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const start = drag.current;
              if (!start || start.pointer !== event.pointerId || start.item.id !== item.id) return;
              update(item.id, {
                x: clamp(start.item.x + (100 * (event.clientX - start.x)) / start.width),
                y: clamp(start.item.y + (100 * (event.clientY - start.y)) / start.height),
              });
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
            onKeyDown={(event) => {
              const offsets: Record<string, [number, number]> = {
                ArrowLeft: [-1, 0],
                ArrowRight: [1, 0],
                ArrowUp: [0, -1],
                ArrowDown: [0, 1],
              };
              const offset = offsets[event.key];
              if (offset) {
                event.preventDefault();
                update(item.id, { x: clamp(item.x + offset[0]), y: clamp(item.y + offset[1]) });
              }
            }}
          >
            <img src={TREE_ART[item.art].url} alt="" draggable={false} />
          </button>
        ))}
      </div>
      {!!items.length && (
        <div className="tree-art-selection">
          {items.map((item, index) => (
            <button
              type="button"
              key={item.id}
              className="button button-secondary"
              aria-pressed={selected === item.id}
              onClick={() => setSelected(item.id)}
            >
              {index + 1}. {TREE_ART[item.art].label}
            </button>
          ))}
        </div>
      )}
      {active && (
        <div className="tree-art-controls">
          {(
            [
              { key: 'x', label: 'Vị trí ngang', min: 0, max: 100 },
              { key: 'y', label: 'Vị trí dọc', min: 0, max: 100 },
              { key: 'size', label: 'Kích thước hình', min: 5, max: 60 },
            ] as const
          ).map((control) => (
            <label key={control.key} htmlFor={active.id + control.key}>
              {control.label} <output>{Math.round(active[control.key])}%</output>
              <input
                type="range"
                id={active.id + control.key}
                min={control.min}
                max={control.max}
                value={active[control.key]}
                onChange={(event) =>
                  update(active.id, { [control.key]: Number(event.target.value) })
                }
              />
            </label>
          ))}
          <button
            type="button"
            className="button button-ghost"
            onClick={() => {
              onChange(items.filter((item) => item.id !== active.id));
              setSelected(null);
            }}
          >
            Xóa hình đang chọn
          </button>
        </div>
      )}
    </section>
  );
}
