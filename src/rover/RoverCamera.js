import { Euler, Vector3 } from 'three';
import { HEAD, clamp } from './layout.js';

const angleDelta = (to, from) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** A gimballed helmet on board, or an independently orbitable, obstruction-aware follow rig. */
export class RoverCamera {
  constructor(contacts) {
    this.contacts = contacts;
    this.eye = { x: 0, y: 0, z: 0, roll: 0 };
    this.rotation = new Euler(0, 0, 0, 'YXZ');
    this.offset = new Vector3();
    this.yaw = this.pitch = this.lookX = this.lookY = 0;
    this.idle = this.reach = this.heading = this.height = 0;
    this.external = false;
    this.cockpit = true;
  }

  reset(body, external = false) {
    this.external = external;
    this.cockpit = !external;
    this.idle = 0;
    this.lookX = this.lookY = 0;
    this.heading = body.yaw;
    this.reach = 10;
    this.height = body.y;
  }

  update(body, dt, lookYaw, lookPitch, aspect, looking) {
    const e = this.eye;
    this.lookX += lookYaw;
    this.lookY += lookPitch;
    this.idle = looking || Math.abs(lookYaw) + Math.abs(lookPitch) > 0.001 ? 0 : this.idle + dt;
    if (body.speed > 0.5 && this.idle > 1.65) {
      this.lookX *= Math.exp(-2.7 * dt);
      this.lookY *= Math.exp(-2.7 * dt);
    }
    this.cockpit = !this.external;
    if (this.external) {
      this.lookX = angleDelta(this.lookX, 0);
      this.lookY = clamp(this.lookY, -0.77, 0.455);
      this.heading += angleDelta(body.yaw, this.heading) * (1 - Math.exp(-dt * 5));
      this.height += (body.y - this.height) * (1 - Math.exp(-dt * 9));
      const yaw = this.heading + this.lookX, tilt = 0.355 - this.lookY;
      const dx = Math.sin(yaw) * Math.cos(tilt), dy = Math.sin(tilt), dz = Math.cos(yaw) * Math.cos(tilt);
      const y = Math.max(body.y - 0.17, this.height) + 0.98;
      const goal = 5.55 + Math.max(0, 1.0 - aspect) * 3.2 + Math.min(0.65, body.speed * 0.14);
      const available = this.contacts.cameraReach(body.x, y, body.z, dx, dy, dz, goal);
      this.reach = Math.min(available, this.reach + (available - this.reach) * (1 - Math.exp(-dt * 5.5)));
      if (this.reach > 2.38) {
        e.x = body.x + dx * this.reach;
        e.y = y + dy * this.reach;
        e.z = body.z + dz * this.reach;
        e.roll = 0;
        this.yaw = yaw;
        this.pitch = -tilt + 0.076;
        return;
      }
      // Behind a tall rock there is no room for a chase camera: borrow the driver's view.
      this.cockpit = true;
    }
    if (!this.external) {
      this.lookX = clamp(this.lookX, -1.98, 1.98);
      this.lookY = clamp(this.lookY, -1.11, 1.45);
    }
    this.rotation.set(body.pitch, body.yaw, body.roll);
    // The eyes sit forward of the neck pivot, not at the centre of the collar ring.
    const seat = this.offset.fromArray(HEAD);
    seat.z -= 0.072;
    seat.applyEuler(this.rotation);
    e.x = body.x + seat.x; e.z = body.z + seat.z; e.y = body.y + seat.y;
    const neck = this.external ? 0 : this.lookX;
    this.yaw = body.yaw + neck;
    this.pitch = clamp(-0.226 + (this.external ? 0 : this.lookY) + 0.78 * (body.pitch * Math.cos(neck) - body.roll * Math.sin(neck)), -1.46, 1.43);
    e.roll = 0.46 * (body.roll * Math.cos(neck) + body.pitch * Math.sin(neck));
  }
}
