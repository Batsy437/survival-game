// Emberfall Vale — keyboard and mouse input.
// One clear job: track keys and pointer state, and edge-triggered presses.
'use strict';

const Input = {
  keys: new Set(),
  pressed: new Set(),
  mouse: { x: 0, y: 0, down: false, clicked: false, rightDown: false },
  attached: false,

  attach(canvas) {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', (event) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (!this.keys.has(key)) this.pressed.add(key);
      this.keys.add(key);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) {
        event.preventDefault();
      }
    });
    window.addEventListener('keyup', (event) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      this.keys.delete(key);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = false;
    });
    canvas.addEventListener('mousemove', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = ((event.clientX - rect.left) / rect.width) * VIEW_W;
      this.mouse.y = ((event.clientY - rect.top) / rect.height) * VIEW_H;
    });
    canvas.addEventListener('mousedown', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = ((event.clientX - rect.left) / rect.width) * VIEW_W;
      this.mouse.y = ((event.clientY - rect.top) / rect.height) * VIEW_H;
      if (event.button === 0) {
        this.mouse.down = true;
        this.mouse.clicked = true;
      } else if (event.button === 2) {
        this.mouse.rightDown = true;
      }
    });
    window.addEventListener('mouseup', (event) => {
      if (event.button === 0) this.mouse.down = false;
      if (event.button === 2) this.mouse.rightDown = false;
    });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  },

  down(key) {
    return this.keys.has(key);
  },

  // True once, on the frame the key went down.
  wasPressed(key) {
    return this.pressed.has(key);
  },

  wasClicked() {
    return this.mouse.clicked;
  },

  // Movement vector from WASD / arrow keys, normalized.
  moveVector() {
    let x = 0;
    let y = 0;
    if (this.down('a') || this.down('ArrowLeft')) x -= 1;
    if (this.down('d') || this.down('ArrowRight')) x += 1;
    if (this.down('w') || this.down('ArrowUp')) y -= 1;
    if (this.down('s') || this.down('ArrowDown')) y += 1;
    if (x !== 0 && y !== 0) {
      const len = Math.sqrt(2);
      x /= len;
      y /= len;
    }
    return { x, y };
  },

  // Clear edge-triggered state at the end of each frame.
  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
  },

  // Forget everything (used when the game restarts).
  clear() {
    this.keys.clear();
    this.pressed.clear();
    this.mouse.down = false;
    this.mouse.clicked = false;
    this.mouse.rightDown = false;
  },
};
