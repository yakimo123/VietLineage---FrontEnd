import { useEffect, useRef, useState } from 'react';
import type Goong from '@goongmaps/goong-js';

const maptilesKey = import.meta.env.VITE_GOONG_MAPTILES_KEY?.trim();
const styleUrl = 'https://tiles.goong.io/assets/goong_map_web.json';

type MapPosition = { latitude: number | null; longitude: number | null; name: string };

export function EventLocationMap({ latitude, longitude, name }: MapPosition) {
  const [attempt, setAttempt] = useState(0);

  // Without a key there is no map to show; the directions link and the address still are.
  if (!maptilesKey) return null;

  return (
    <MapView
      key={`${latitude}:${longitude}:${attempt}`}
      latitude={latitude}
      longitude={longitude}
      name={name}
      accessToken={maptilesKey}
      retry={() => setAttempt((current) => current + 1)}
    />
  );
}

function MapView({
  latitude,
  longitude,
  name,
  accessToken,
  retry,
}: MapPosition & { accessToken: string; retry: () => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const element = container.current;
    if (!element) return;

    let disposed = false;
    let ready = false;
    let failed = false;
    let map: InstanceType<typeof Goong.Map> | undefined;
    const fail = () => {
      if (disposed) return;
      failed = true;
      window.clearTimeout(timeout);
      setStatus('error');
    };
    const timeout = window.setTimeout(fail, 15_000);

    void Promise.all([
      import('@goongmaps/goong-js'),
      import('@goongmaps/goong-js/dist/goong-js.css'),
    ])
      .then(([{ default: goong }]) => {
        if (disposed || failed) return;
        const pinned = longitude !== null && latitude !== null;
        const center: [number, number] = pinned ? [longitude, latitude] : [107.8, 16];
        map = new goong.Map({
          accessToken,
          container: element,
          style: styleUrl,
          center,
          zoom: pinned ? 15 : 5,
          scrollZoom: false,
          locale: {
            'LogoControl.Title': 'Bản đồ Goong',
            'NavigationControl.ZoomIn': 'Phóng to',
            'NavigationControl.ZoomOut': 'Thu nhỏ',
          },
        });
        map.on('error', ({ error }) => {
          if (!ready || error?.status === 401 || error?.status === 403) fail();
        });
        map.once('load', () => {
          if (disposed || failed) return;
          ready = true;
          window.clearTimeout(timeout);
          setStatus('ready');
        });
        map.addControl(new goong.NavigationControl({ showCompass: false }), 'top-right');
        if (pinned) new goong.Marker({ color: '#014232' }).setLngLat(center).addTo(map);
      })
      .catch(fail);

    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      map?.remove();
    };
  }, [accessToken, latitude, longitude]);

  return (
    <section
      className="event-goong-map"
      aria-label={name ? `Bản đồ Goong: ${name}` : 'Bản đồ Goong'}
    >
      <div
        className="event-goong-map-canvas"
        ref={container}
        aria-hidden={status !== 'ready'}
        inert={status !== 'ready'}
      />
      {status === 'loading' && (
        <div className="event-goong-map-message" role="status">
          Đang tải bản đồ…
        </div>
      )}
      {status === 'error' && (
        <div className="event-goong-map-message">
          <p role="status">Chưa tải được bản đồ Goong.</p>
          <button className="button button-secondary" type="button" onClick={retry}>
            Tải lại bản đồ
          </button>
        </div>
      )}
    </section>
  );
}
