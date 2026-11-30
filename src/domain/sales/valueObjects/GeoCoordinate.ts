export class GeoCoordinate {
  public readonly lat: number;
  public readonly lng: number;

  constructor(lat: number, lng: number) {
    if (typeof lat !== 'number' || isNaN(lat) || lat < -90 || lat > 90) {
      throw new Error(`Invalid latitude '${lat}': must be between -90 and 90.`);
    }
    if (typeof lng !== 'number' || isNaN(lng) || lng < -180 || lng > 180) {
      throw new Error(`Invalid longitude '${lng}': must be between -180 and 180.`);
    }

    this.lat = lat;
    this.lng = lng;
  }

  public equals(other: GeoCoordinate): boolean {
    if (!other || !(other instanceof GeoCoordinate)) return false;
    return Math.abs(this.lat - other.lat) < 1e-7 && Math.abs(this.lng - other.lng) < 1e-7;
  }

  public toJSON(): { lat: number; lng: number } {
    return { lat: this.lat, lng: this.lng };
  }

  public toString(): string {
    return `(${this.lat}, ${this.lng})`;
  }
}
