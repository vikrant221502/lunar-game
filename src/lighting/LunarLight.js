import { Vector3 } from 'three';

const DEG = Math.PI / 180;
/** Morning Sun, low like every Apollo surface EVA. Due +X: the terrain shadow sweep relies on it. */
const SUN_ELEVATION = 17 * DEG;
const EARTH_ELEVATION = 12.8 * DEG;
const EARTH_AZIMUTH = 118 * DEG;               // measured from +X towards -Z (north)

/** Every light in the scene. In a vacuum there are three: Sun, sunlit ground, Earth. */
export class LunarLight {
  constructor() {
    this.sunTan = Math.tan(SUN_ELEVATION);
    this.sunDirection = new Vector3(Math.cos(SUN_ELEVATION), Math.sin(SUN_ELEVATION), 0);
    this.earthDirection = new Vector3(
      Math.cos(EARTH_ELEVATION) * Math.cos(EARTH_AZIMUTH),
      Math.sin(EARTH_ELEVATION),
      -Math.cos(EARTH_ELEVATION) * Math.sin(EARTH_AZIMUTH),
    );
    this.uniforms = {
      uSunDir: { value: this.sunDirection },
      uSunTan: { value: this.sunTan },
      uSunRadiance: { value: new Vector3(10, 9.75, 9.35) },
      /** Warm-grey light returned by the surrounding sunlit dust. */
      uBounceRadiance: { value: new Vector3(0.235, 0.221, 0.201) },
      uEarthDir: { value: this.earthDirection },
      /** Far below bounce light, as it should be; it only shows where nothing else reaches. */
      uEarthRadiance: { value: new Vector3(0.0075, 0.0115, 0.0195) },
    };
  }
}
