/** LRV-03. Metres in the vehicle frame: right +X, forward -Z, nominal ground y=0. */
export const RADIUS = 0.407;
export const TRACK = 0.91;                     // half track
export const AXLE = 1.14;                       // half wheelbase
export const CLEATS = 39;                       // ~65 mm pitch, as on the tread atlas
export const WHEELS = [
  [-TRACK, -AXLE], [TRACK, -AXLE], [-TRACK, AXLE], [TRACK, AXLE],
];
export const SEAT_X = -0.35;
export const HEAD = [SEAT_X, 1.64, 0.20];
export const LAMP_X = 0.439, LAMP_Y = 0.885, LAMP_Z = -1.535;
export const LAMP_TILT = -0.155;
export const DASH = [-0.176, 1.104, -0.557];
export const TILT = -0.49;
export const METERS = [-0.135, 0.016, 0.029];   // speedometer and compass centres are 0.19 m apart
export const YOKE = [0, 0.91, -0.158];
// Surveyed parking on the southeast rim of the base, with a clear initial drive to the north.
export const PARKING = { x: -12.55, z: 15.55, yaw: 0.43 };
export const BOARD_RANGE = 4.55;
export const TOP_SPEED = 5.0;                  // 18 km/h
export const REVERSE_SPEED = 2.45;
export const DEG = Math.PI / 180;
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
