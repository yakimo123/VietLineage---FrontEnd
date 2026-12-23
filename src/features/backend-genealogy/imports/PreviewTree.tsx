import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/shared/ui';
import { CARD_HEIGHT, CARD_WIDTH } from '@/features/backend-genealogy/family-layout';
import { formatGenealogyDate } from '@/features/backend-workspace/model';
import { ImportConnectionDiagram } from './ImportConnectionDiagram';
import { buildImportGraph } from './preview-graph';
import type { ImportPreview, ImportRequest } from './repository';
import '@/features/genealogy/genealogy.css';

export function ImportSteps({ step }: { step: number }) {
  return (
    <ol className="import-steps" aria-label="Tiến trình nhập gia phả">
      {['Gửi đề nghị', 'Kiểm tra cây dự kiến'].map((label, i) => (
        <li key={label} aria-current={i + 1 === (step <= 2 ? 1 : 2) ? 'step' : undefined}>
          {i + 1} {label}
        </li>
      ))}
    </ol>
  );
}

type Viewport = { left: number; top: number; width: number; height: number };
const OVERSCAN = 300;

export function PreviewTree({
  preview,
  item,
  onSelect,
}: {
  preview: ImportPreview;
  item: ImportRequest;
  onSelect?: (sourceId: number) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [before, setBefore] = useState(false);
  const [connection, setConnection] = useState(false);
  const [viewport, setViewport] = useState<Viewport>({ left: 0, top: 0, width: 1200, height: 700 });
  const scrollRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  // The preview hash describes the actual tree. Confirmation and status polling must not
  // rebuild its layout; the server changes the hash when a match or relationship changes.
  const sceneRef = useRef<ReturnType<typeof buildImportGraph> | null>(null);
  const sceneHashRef = useRef<string | null>(null);
  if (sceneHashRef.current !== preview.hash) {
    sceneRef.current = buildImportGraph(preview, item);
    sceneHashRef.current = preview.hash;
  }
  const scene = sceneRef.current!;
  const { layout, projectedByTarget, targetById } = scene;
  const pendingSources = new Set(
    item.plan?.review?.decisions
      .filter((decision) => !decision.reviewed)
      .map((decision) => decision.sourceId),
  );
  const root = preview.projection?.members?.find(
    (person) => person.sourceId === item.plan?.branch.rootSourceMemberId,
  )?.targetId;

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || before || connection) return;
    const focus = layout.people.find((person) => person.node.id === root) ?? layout.people[0];
    if (focus) {
      element.scrollLeft = Math.max(0, focus.x * zoom - element.clientWidth / 2);
      element.scrollTop = Math.max(0, focus.y * zoom - element.clientHeight / 3);
    }
    setViewport({
      left: element.scrollLeft,
      top: element.scrollTop,
      width: element.clientWidth,
      height: element.clientHeight,
    });
  }, [preview.hash, before, connection, layout, root, zoom]);

  useEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  if (!preview.projection?.members?.length)
    return <p role="status">Chưa có sơ đồ dự kiến để xác nhận.</p>;
  const visible = (x: number, y: number, width = CARD_WIDTH, height = CARD_HEIGHT) =>
    x + width >= viewport.left / zoom - OVERSCAN &&
    x <= (viewport.left + viewport.width) / zoom + OVERSCAN &&
    y + height >= viewport.top / zoom - OVERSCAN &&
    y <= (viewport.top + viewport.height) / zoom + OVERSCAN;
  const positions = new Map(layout.people.map((person) => [person.node.id, person]));
  const visiblePeople = layout.people.filter((person) => visible(person.x, person.y));
  const visibleReferences = layout.references.filter((reference) =>
    visible(reference.x, reference.y),
  );
  const visibleIds = new Set([
    ...visiblePeople.map((person) => person.node.id),
    ...visibleReferences.map((reference) => reference.node.id),
  ]);
  const visibleFamilies = layout.families.filter((family) =>
    [...family.parentIds, ...family.childIds].some((id) => visibleIds.has(id)),
  );
  const updateViewport = () => {
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const element = scrollRef.current;
      if (element)
        setViewport({
          left: element.scrollLeft,
          top: element.scrollTop,
          width: element.clientWidth,
          height: element.clientHeight,
        });
    });
  };
  const personCard = (id: number, fullName: string, x: number, y: number, key: string) => {
    const projected = projectedByTarget.get(id);
    const birth = projected?.profile.birthDate ?? targetById.get(id)?.birthDate;
    const sourceId = projected?.sourceId;
    const pending = sourceId !== undefined && pendingSources.has(sourceId);
    return (
      <foreignObject key={key} x={x} y={y} width={CARD_WIDTH} height={CARD_HEIGHT}>
        <button
          type="button"
          disabled={!onSelect || !sourceId}
          onClick={() => sourceId && onSelect?.(sourceId)}
          className={
            'tree-person import-tree-person' +
            (id < 0 ? ' import-person-new' : sourceId ? ' import-person-reused' : '') +
            (id === root ? ' tree-person--focus' : '') +
            (pending ? ' import-person-review' : '')
          }
          aria-label={`${fullName}, ${birth ? formatGenealogyDate(birth) : 'chưa rõ ngày sinh'}, ${id < 0 ? 'hồ sơ mới' : sourceId ? 'hai hồ sơ dự kiến gộp' : 'hồ sơ ở cây nhận'}${pending ? ', cần kiểm tra' : ''}`}
        >
          <Avatar name={fullName} />
          <span className="tree-person-copy">
            <strong>{fullName}</strong>
            {birth && <span>Sinh {formatGenealogyDate(birth)}</span>}
            <small>
              {id < 0 ? 'Hồ sơ mới' : sourceId ? 'Hai hồ sơ dự kiến gộp' : 'Hồ sơ ở cây nhận'}
              {pending ? ' · Cần kiểm tra' : ''}
              {id === root ? ' · Gốc chi' : ''}
            </small>
          </span>
        </button>
      </foreignObject>
    );
  };

  return (
    <figure className="import-figure">
      <div className="inline-actions" role="group" aria-label="So sánh trước và sau">
        {item.plan?.connection.type !== 'FOREST' && (
          <button
            type="button"
            className="button button-secondary"
            aria-pressed={connection}
            onClick={() => setConnection(true)}
          >
            Vị trí ghép hai cây
          </button>
        )}
        <button
          type="button"
          className="button button-secondary"
          aria-pressed={!connection && before}
          onClick={() => {
            setBefore(true);
            setConnection(false);
          }}
        >
          Hồ sơ trước khi ghép
        </button>
        <button
          type="button"
          className="button button-secondary"
          aria-pressed={!connection && !before}
          onClick={() => {
            setBefore(false);
            setConnection(false);
          }}
        >
          Cây sau khi ghép
        </button>
      </div>
      {connection ? (
        <ImportConnectionDiagram item={item} preview={preview} />
      ) : before ? (
        <div className="import-before">
          <p>Chỉ hiển thị hồ sơ hai bên đã cho phép đối chiếu.</p>
          {(
            [
              ['Bên gửi', item.manifest?.sourcePeople],
              ['Bên nhận', item.manifest?.targetPeople],
            ] as const
          ).map(([label, people]) => (
            <section key={label}>
              <h4>{label}</h4>
              <ul>
                {people?.map((person) => (
                  <li key={person.id}>
                    {person.fullName || 'Chưa rõ tên'}
                    {person.birthDate ? ' · ' + formatGenealogyDate(person.birthDate) : ''}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <>
          <p className="import-legend">
            <span>● Hồ sơ mới</span>
            <span>◐ Hai hồ sơ dự kiến gộp</span>
            <span>○ Hồ sơ đã có</span>
          </p>
          <figcaption>
            <strong>Cây gia phả sau khi nhập</strong>
            <p>
              Hồ sơ và quan hệ dự kiến trong phạm vi hai bên chia sẻ. Kéo thanh cuộn để xem thêm
              người.
            </p>
            <div className="inline-actions">
              <button
                className="button button-secondary"
                type="button"
                disabled={zoom <= 0.5}
                onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}
              >
                Thu nhỏ
              </button>
              <button className="button button-ghost" type="button" onClick={() => setZoom(1)}>
                {zoom * 100}%
              </button>
              <button
                className="button button-secondary"
                type="button"
                disabled={zoom >= 2}
                onClick={() => setZoom(Math.min(2, zoom + 0.25))}
              >
                Phóng to
              </button>
            </div>
          </figcaption>
          <div
            ref={scrollRef}
            tabIndex={0}
            className="import-graph-scroll"
            onScroll={updateViewport}
            aria-label="Cuộn sơ đồ cây gia phả sau khi nhập"
          >
            <svg
              width={layout.width * zoom}
              height={layout.height * zoom}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              role="img"
              aria-label="Sơ đồ cây gia phả sau khi nhập"
            >
              <g fill="none" stroke="#214f3e" strokeWidth="2">
                {visibleFamilies.map((family) => (
                  <g key={family.id}>
                    <path d={family.trunk} />
                    {family.drops.map((drop) => (
                      <path
                        key={`${drop.childId}:${drop.reference}`}
                        d={drop.path}
                        strokeDasharray={drop.adoptive ? '6 4' : undefined}
                      />
                    ))}
                  </g>
                ))}
                {layout.partners
                  .filter((partner) => {
                    const a = positions.get(partner.fromId),
                      b = positions.get(partner.toId);
                    return (a && visible(a.x, a.y)) || (b && visible(b.x, b.y));
                  })
                  .map((partner) => (
                    <path key={partner.id} d={partner.path} />
                  ))}
                {layout.coParents
                  .filter((link) =>
                    link.ids.some((id) => {
                      const person = positions.get(id);
                      return person && visible(person.x, person.y);
                    }),
                  )
                  .map((link) => (
                    <path key={link.ids.join(':')} d={link.path} strokeDasharray="4 4" />
                  ))}
              </g>
              {visiblePeople.map((person) =>
                personCard(
                  person.node.id,
                  person.node.fullName,
                  person.x,
                  person.y,
                  String(person.node.id),
                ),
              )}
              {visibleReferences.map((reference) =>
                personCard(
                  reference.node.id,
                  reference.node.fullName,
                  reference.x,
                  reference.y,
                  reference.key,
                ),
              )}
            </svg>
          </div>
        </>
      )}
    </figure>
  );
}
