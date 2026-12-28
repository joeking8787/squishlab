// Pointer events -> sim actions. Works in fixed steps so feel never depends on frame rate.
const TAP_TIME = 260, TAP_MOVE = 14;    // ms and CSS pixels that still count as a tap
const FAST_TAPS = 3, FAST_WINDOW = 500; // this many taps in this many ms makes bubbles

export class Input {
  // act: { poke, drag, squish, bubble, hold } callbacks. getBox: the bowl in CSS pixels.
  constructor(canvas, getBox, act) {
    this.getBox = getBox;
    this.act = act;
    this.fingers = new Map();
    this.taps = [];
    canvas.addEventListener('pointerdown', (e) => this.down(e, canvas));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.up(e, true));
    canvas.addEventListener('pointercancel', (e) => this.up(e, false));
    canvas.addEventListener('lostpointercapture', (e) => this.up(e, false));
  }

  toBowl(e) {
    const b = this.getBox();
    const x = (e.clientX - b.x) / b.radius / 2, y = (e.clientY - b.y) / b.radius / 2;
    return { x: x + 0.5, y: y + 0.5, inside: Math.hypot(x, y) <= 0.5 };
  }

  down(e, canvas) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = this.toBowl(e);
    if (!p.inside) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* finger already lifted */ }
    const alone = this.fingers.size === 0;
    this.fingers.set(e.pointerId, {
      x: p.x, y: p.y, lastX: p.x, lastY: p.y, startX: e.clientX, startY: e.clientY,
      time: e.timeStamp, moved: false, alone,
    });
    if (alone) {
      this.act.poke(p.x, p.y, 1);
    } else {
      for (const f of this.fingers.values()) f.alone = false;
      this.taps.length = 0;
      this.act.squish(this.points(), 1);
    }
  }

  move(e) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    const p = this.toBowl(e);
    f.x = p.x; f.y = p.y;
    if (Math.hypot(e.clientX - f.startX, e.clientY - f.startY) > TAP_MOVE) f.moved = true;
  }

  up(e, lifted) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.fingers.delete(e.pointerId);
    if (!lifted || f.moved || !f.alone || e.timeStamp - f.time > TAP_TIME) return;
    this.taps = this.taps.filter((t) => e.timeStamp - t <= FAST_WINDOW);
    this.taps.push(e.timeStamp);
    if (this.taps.length >= FAST_TAPS) this.act.bubble(f.x, f.y);
  }

  points() { return [...this.fingers.values()].map(({ x, y }) => ({ x, y })); }

  releaseAll() { this.fingers.clear(); this.taps.length = 0; }

  // Once per sim step: turn finger travel into drags and held fingers into pressure.
  // Returns finger speed in bowl widths per second, for the drag sound.
  step() {
    let speed = 0, still = 0;
    for (const f of this.fingers.values()) {
      const dx = f.x - f.lastX, dy = f.y - f.lastY;
      f.lastX = f.x; f.lastY = f.y;
      if (f.moved && (dx || dy)) {
        this.act.drag(f.x, f.y, dx, dy);
        speed = Math.max(speed, Math.hypot(dx, dy) * 60);
      } else still++;
    }
    if (still && this.fingers.size > 1) this.act.hold(this.points(), true);
    else if (still) this.act.hold(this.points(), false);
    return speed;
  }
}
