import { GeoCoordinate } from './GeoCoordinate';

export class TerritoryPolygon {
  public readonly coordinates: readonly GeoCoordinate[];

  constructor(coordinates: Array<GeoCoordinate | [number, number] | { lat: number; lng: number }>) {
    if (!coordinates || !Array.isArray(coordinates) || coordinates.length < 3) {
      throw new Error(`Territory polygon must contain at least 3 coordinates. Received: ${coordinates?.length ?? 0}`);
    }

    this.coordinates = Object.freeze(
      coordinates.map(coord => {
        if (coord instanceof GeoCoordinate) {
          return coord;
        } else if (Array.isArray(coord) && coord.length >= 2) {
          return new GeoCoordinate(coord[0], coord[1]);
        } else if (typeof coord === 'object' && coord !== null && 'lat' in coord && 'lng' in coord) {
          return new GeoCoordinate(Number(coord.lat), Number(coord.lng));
        } else {
          throw new Error(`Malformed coordinate in polygon: ${JSON.stringify(coord)}`);
        }
      })
    );
  }

  public containsPoint(point: GeoCoordinate): boolean {
    // Ray-casting algorithm to determine point-in-polygon
    let inside = false;
    const n = this.coordinates.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = this.coordinates[i].lng;
      const yi = this.coordinates[i].lat;
      const xj = this.coordinates[j].lng;
      const yj = this.coordinates[j].lat;

      const intersect = ((yi > point.lat) !== (yj > point.lat)) &&
        (point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  public toJSON(): Array<{ lat: number; lng: number }> {
    return this.coordinates.map(c => c.toJSON());
  }
}
