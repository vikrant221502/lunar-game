import { DEG } from '../rover/layout.js';

/** Course east of local north (-Z); both the terrain and the star catalogue use this basis. */
export const heading = yaw => ((-yaw / DEG) % 360 + 360) % 360;
export const bearing = (dx, dz) => heading(Math.atan2(-dx, -dz));
export const angleError = (azimuth, target) => (target - azimuth + 540) % 360 - 180;

/** Instrument simulation, not a life-support model for real-world use. No time passes on pause. */
export class SuitTelemetry {
  constructor(camp) {
    this.camp = camp;
    this.seconds = 0;
    this.oxygen = 100;
    this.temperature = 20.6;
    this.effort = 0.15;
    this.heading = this.bearing = this.elevation = this.range = 0;
    this.roverBearing = this.roverRange = 0;
    this.speed = this.trip = 0;
  }

  update(dt, player, rover, view, lamp) {
    const { occupied, body } = rover, here = occupied ? body : player;
    this.seconds += dt;
    const exertion = occupied ? 0.17 : Math.min(1, 0.10 + player.speed * 0.275 + (player.grounded ? 0 : 0.18));
    this.effort += (exertion - this.effort) * (1 - Math.exp(-dt * 0.45));
    // Nominal 6.5-hour reserve at moderate effort. Activity raises consumption and suit heat.
    this.oxygen = Math.max(0, this.oxygen - dt * (0.7 + this.effort * 0.94) * 100 / (6.5 * 3600));
    const setpoint = 20.25 + this.effort * 3.6 + (lamp && !occupied ? 0.13 : 0);
    this.temperature += (setpoint - this.temperature) * (1 - Math.exp(-dt / 11.5));
    this.heading = heading(view.yaw);
    this.bearing = bearing(this.camp.x - here.x, this.camp.z - here.z);
    this.elevation = here.y - this.camp.y;
    this.range = Math.hypot(this.camp.x - here.x, this.camp.z - here.z);
    this.roverBearing = bearing(body.x - here.x, body.z - here.z);
    this.roverRange = rover.range(here);
    this.speed = body.speed * 3.6;
    this.trip = body.distance;
  }
}
