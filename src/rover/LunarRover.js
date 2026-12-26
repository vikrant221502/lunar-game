import { RoverCamera } from './RoverCamera.js';
import { RoverModel } from './RoverModel.js';
import { RoverPhysics } from './RoverPhysics.js';
import { RoverTrail } from './RoverTrail.js';
import { VehicleContacts } from './VehicleContacts.js';
import { BOARD_RANGE, PARKING } from './layout.js';

/** Owns one LRV, including the switch between the suit controller and the vehicle. */
export class LunarRover {
  constructor(options) {
    const { terrain, boulders, fixed, prints, dust } = options;
    this.contacts = new VehicleContacts(terrain, boulders, fixed);
    this.body = new RoverPhysics(terrain, this.contacts);
    this.camera = new RoverCamera(this.contacts);
    this.trail = new RoverTrail(terrain, prints, dust);
    this.model = new RoverModel(options);
    this.occupied = this.lights = false;
  }

  place() {
    this.body.place(PARKING.x, PARKING.z, PARKING.yaw);
    this.contacts.setParked(this.body);
  }

  range(p) { return Math.hypot(this.body.x - p.x, this.body.z - p.z); }
  canBoard(p) {
    return !this.occupied && p.grounded && Math.abs(p.y - this.body.y) < 1.35 && this.range(p) <= BOARD_RANGE;
  }

  /** Returns a brief status only if a transfer was refused. */
  transfer(player) {
    if (!this.occupied) {
      if (!player.grounded) return 'Land on both boots before boarding.';
      if (!this.canBoard(player)) return `Move closer to the rover · ${Math.ceil(this.range(player))} m`;
      this.occupied = true;
      this.camera.reset(this.body);
    } else {
      const { speed, contacts, wheels, vy, rollRate, pitchRate } = this.body;
      if (speed > 0.32) return 'Brake to a stop before exiting.';
      // Two diagonally supported tyres can straddle a hollow. Two on one axle cannot.
      const supported = contacts >= 3 || (wheels[0].contact && wheels[3].contact) || (wheels[1].contact && wheels[2].contact);
      if (!supported || Math.abs(vy) > 0.27 || Math.abs(rollRate) > 0.21 || Math.abs(pitchRate) > 0.21) {
        return 'Wait for the suspension to settle.';
      }
      if (!this.contacts.dismount(this.body, player)) return 'No safe footing. Park on open ground.';
      this.body.park();
      this.contacts.setParked(this.body);
      this.occupied = false;
    }
    return '';
  }

  update(dt, input, aspect) {
    if (input.camera) this.camera.reset(this.body, !this.camera.external);
    this.body.update(dt, input.throttle, input.steer, input.brake, this.trail);
    this.camera.update(this.body, dt, input.lookYaw, input.lookPitch, aspect, input.looking);
  }

  dispose() { this.model.dispose(); }
}
