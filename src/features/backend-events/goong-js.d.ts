declare module '@goongmaps/goong-js' {
  type Coordinate = [longitude: number, latitude: number];

  class NavigationControl {
    constructor(options: { showCompass: boolean });
  }

  class Map {
    constructor(options: {
      accessToken: string;
      container: HTMLElement;
      style: string;
      center: Coordinate;
      zoom: number;
      scrollZoom: boolean;
      locale: Record<string, string>;
    });
    addControl(control: NavigationControl, position: 'top-right'): this;
    once(event: 'load', listener: () => void): this;
    on(event: 'error', listener: (event: { error?: { status?: number } }) => void): this;
    remove(): void;
  }

  interface Marker {
    setLngLat(coordinate: Coordinate): this;
    addTo(map: Map): this;
  }

  const goong: {
    Map: typeof Map;
    Marker: new (options: { color: string }) => Marker;
    NavigationControl: typeof NavigationControl;
  };
  export default goong;
}
