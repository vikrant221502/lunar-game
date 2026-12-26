import { DynamicDrawUsage, InstancedBufferAttribute } from 'three';

/** Two vec4 streams written round and round, uploading only what changed since the last frame. */
export class InstanceRing {
  constructor(capacity) {
    this.capacity = capacity;
    this.a = new Float32Array(capacity * 4);
    this.b = new Float32Array(capacity * 4);
    this.attributes = [this.a, this.b].map((data) => new InstancedBufferAttribute(data, 4).setUsage(DynamicDrawUsage));
    this.head = 0;
    this.used = 0;
    this.dirty = 0;
    // Only a finished upload clears the backlog: a frame that was never drawn must not lose marks.
    this.attributes[1].onUpload(() => { this.dirty = 0; });
    this.originX = 0;
    this.originZ = 0;
  }

  push(a, b, c, d, e, f, g, h) {
    const o = this.head * 4;
    this.a[o] = a - this.originX; this.a[o + 1] = b; this.a[o + 2] = c - this.originZ; this.a[o + 3] = d;
    this.b[o] = e; this.b[o + 1] = f; this.b[o + 2] = g; this.b[o + 3] = h;
    this.head = (this.head + 1) % this.capacity;
    this.used = Math.max(this.used, this.head === 0 ? this.capacity : this.head);
    this.dirty = Math.min(this.capacity, this.dirty + 1);
  }

  /** Carry stored positions over when the floating origin moves. */
  follow(origin) {
    const dx = this.originX - origin.x, dz = this.originZ - origin.z;
    if (dx === 0 && dz === 0) return;
    this.originX = origin.x;
    this.originZ = origin.z;
    for (let i = 0; i < this.used; i++) { this.a[i * 4] += dx; this.a[i * 4 + 2] += dz; }
    this.dirty = this.capacity;
  }

  flush() {
    if (this.dirty === 0) return;
    const start = this.head - this.dirty;
    for (const attribute of this.attributes) {
      attribute.clearUpdateRanges();
      if (this.dirty >= this.capacity) attribute.addUpdateRange(0, this.capacity * 4);
      else if (start >= 0) attribute.addUpdateRange(start * 4, this.dirty * 4);
      else {
        attribute.addUpdateRange(0, this.head * 4);
        attribute.addUpdateRange((start + this.capacity) * 4, -start * 4);
      }
      attribute.needsUpdate = true;
    }
  }
}
