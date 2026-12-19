import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createCamera, pointAt, visibleWalls, wallBounds } from './camera';
import { DICE_COLORS } from './colors';
import { CONTACT_LAYER, ContactShadow } from './contactShadow';
import { createDieModel } from './models';
import { DicePhysics, FLOOR_Y, HAND_HEIGHT, SPEED } from './physics';
import { DICE } from './shapes';

const DRAG_START = 8; // CSS pixels a pointer moves before it picks the dice up, so a tap doesn't
const FLICK_TIME = 100; // milliseconds of a pointer's latest moves that make the flick it lets go with

// Drops the moves from before the flick time up to a given time, all but the last, where the flick starts.
function trim(moves, time) {
  while (moves.length > 1 && moves[1].time <= time - FLICK_TIME) moves.shift();
}

/**
 * Three.js rendering of the dice physics, created once per canvas. Dragging on it picks the dice up
 * in a hand, and letting go flicks them. Callbacks: onRoll() when a throw starts, onHold() when the
 * dice are picked up, onResult(values, types) once per throw, onImpact(speed, surface, delay) when a
 * die hits something.
 */
export class DiceWorld {
  #callbacks;
  #renderer;
  #scene = new THREE.Scene();
  #camera = createCamera();
  #physics;
  #reflections = null;
  #contact = new ContactShadow(FLOOR_Y);
  #models = new Map(); // by type of die
  #color = DICE_COLORS.white;
  #meshes = [];
  #held = false; // the dice are in the hand, out of sight, until thrown
  #drag = null; // the pointer down: { id, x, y } where it went down, and once it holds the dice, its latest moves
  #frame = 0;
  #lastTime = null;

  constructor(canvas, callbacks = {}) {
    this.#callbacks = callbacks;
    this.#physics = new DicePhysics({
      onResult: (values, types) => this.#callbacks.onResult?.(values, types),
      onImpact: (speed, surface, delay) => this.#callbacks.onImpact?.(speed, surface, delay),
    });

    this.#renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, canvas });
    this.#renderer.shadowMap.enabled = true;
    this.#renderer.shadowMap.autoUpdate = false; // drawn once a frame, not again for the contact shadow
    this.#renderer.toneMapping = THREE.NeutralToneMapping; // highlights roll off without shifting the dice's colours
    this.#renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.#addReflections();
    this.#addLights();
    this.#addFloor();
    this.#scene.add(this.#contact.mesh);

    this.resize();
    window.addEventListener('resize', this.resize);
    // Phones can take the GPU from a page in the background; draw again when it's back.
    canvas.addEventListener('webglcontextrestored', this.#restore);
    canvas.addEventListener('pointerdown', this.#pointerDown);
    canvas.addEventListener('pointermove', this.#pointerMove);
    canvas.addEventListener('pointerup', this.#pointerUp);
    canvas.addEventListener('pointercancel', this.#pointerUp);
  }

  /** Sets the dice on the table, or in the hand while it holds them, by type: see DicePhysics.setDice. */
  setDice(types) {
    this.#physics.setDice(types);
    if (this.#held) this.#physics.pickUp();
    while (this.#meshes.length) this.#scene.remove(this.#meshes.pop());
    for (const [type, model] of this.#models) {
      if (!types.includes(type)) {
        model.dispose();
        this.#models.delete(type);
      }
    }
    for (const type of this.#physics.types) {
      if (!this.#models.has(type)) {
        this.#models.set(type, createDieModel(type, this.#color, this.#renderer.capabilities.getMaxAnisotropy()));
      }
      const mesh = this.#models.get(type).object.clone();
      mesh.traverse((part) => part.layers.enable(CONTACT_LAYER));
      mesh.visible = !this.#held;
      this.#scene.add(mesh);
      this.#meshes.push(mesh);
    }
    this.#updateWalls();
    this.#requestFrame();
  }

  /** Recolours the dice: { body, ink }. */
  setColor(color) {
    this.#color = color;
    this.#models.forEach((model) => model.setColor(color));
    this.#requestFrame();
  }

  /** Throws the dice: strength from 0 (gentle) to 1 (hard), 0.5 being the usual throw. */
  roll(strength) {
    this.#show(true);
    this.#callbacks.onRoll?.();
    this.#physics.roll(strength);
    this.#requestFrame();
  }

  /** Picks the dice up off the table into the hand, out of sight, as they're shaken; roll() throws them. */
  pickUp() {
    this.#physics.pickUp();
    this.#show(false);
    this.#requestFrame();
  }

  #show(visible) {
    this.#held = !visible;
    this.#meshes.forEach((mesh) => (mesh.visible = visible));
  }

  #pointerDown = (event) => {
    if (this.#drag || !event.isPrimary || event.button !== 0) return;
    this.#drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moves: null };
    this.#renderer.domElement.setPointerCapture(event.pointerId);
  };

  #pointerMove = (event) => {
    const drag = this.#drag;
    if (event.pointerId !== drag?.id) return;
    const [x, z] = this.#handAt(event);
    if (!drag.moves) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_START) return;
      drag.moves = [];
      this.#show(true);
      this.#callbacks.onHold?.();
      this.#physics.hold(x, z);
    }
    this.#physics.moveHand(x, z);
    drag.moves.push({ time: event.timeStamp, x, z });
    trim(drag.moves, event.timeStamp);
    this.#requestFrame();
  };

  // Lifted, the pointer lets go of the dice with its speed over the flick time: none if it stopped
  // before. Lost, it drops them.
  #pointerUp = (event) => {
    const drag = this.#drag;
    if (event.pointerId !== drag?.id) return;
    this.#drag = null;
    if (!drag.moves || !this.#physics.holding) return;
    trim(drag.moves, event.timeStamp);
    const [first, last] = [drag.moves[0], drag.moves.at(-1)];
    const elapsed = (event.timeStamp - first.time) / 1000; // real seconds
    const flicked = event.type === 'pointerup' && elapsed > 0;
    this.#physics.release(flicked ? (last.x - first.x) / elapsed / SPEED : 0, flicked ? (last.z - first.z) / elapsed / SPEED : 0);
    this.#requestFrame();
  };

  // The point on the table, at the height the dice are held, under a pointer: [x, z].
  #handAt({ clientX, clientY }) {
    const { left, top, width, height } = this.#renderer.domElement.getBoundingClientRect();
    const point = pointAt(this.#camera, ((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2, FLOOR_Y + HAND_HEIGHT);
    return [point.x, point.z];
  }

  resize = () => {
    const { innerWidth: width, innerHeight: height } = window;
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    this.#renderer.setSize(width, height);
    this.#updateWalls();
    this.#requestFrame();
  };

  dispose() {
    cancelAnimationFrame(this.#frame);
    window.removeEventListener('resize', this.resize);
    const canvas = this.#renderer.domElement;
    canvas.removeEventListener('webglcontextrestored', this.#restore);
    canvas.removeEventListener('pointerdown', this.#pointerDown);
    canvas.removeEventListener('pointermove', this.#pointerMove);
    canvas.removeEventListener('pointerup', this.#pointerUp);
    canvas.removeEventListener('pointercancel', this.#pointerUp);
    this.#models.forEach((model) => model.dispose());
    this.#reflections.dispose();
    this.#contact.dispose();
    this.#scene.traverse((object) => {
      object.geometry?.dispose();
      object.material?.dispose();
      if (object.isLight) object.dispose();
    });
    this.#renderer.dispose();
  }

  // Walls that keep the dice in view, set for the tallest resting and the biggest held.
  #updateWalls() {
    const { types } = this.#physics;
    if (!types.length) return;
    const walls = visibleWalls(this.#camera, Math.max(...types.map((type) => DICE[type].height)));
    const handWalls = visibleWalls(this.#camera, HAND_HEIGHT + Math.max(...types.map((type) => DICE[type].radius)));
    this.#physics.setWalls(walls, handWalls);
    this.#contact.setArea(wallBounds(walls));
  }

  // Frames run only while dice move, plus one after any other change.
  #requestFrame() {
    this.#frame ||= requestAnimationFrame(this.#animate);
  }

  // The reflections were drawn on the GPU, so they are lost with it.
  #restore = () => {
    this.#addReflections();
    this.#requestFrame();
  };

  #animate = (time) => {
    this.#frame = 0;
    if (this.#lastTime !== null) this.#physics.advance((time - this.#lastTime) / 1000);
    this.#meshes.forEach((mesh, i) => this.#physics.drawPose(i, mesh.position, mesh.quaternion));
    this.#contact.update(this.#renderer, this.#scene);
    this.#renderer.shadowMap.needsUpdate = true;
    this.#renderer.render(this.#scene, this.#camera);

    if (this.#physics.idle) {
      this.#lastTime = null;
    } else {
      this.#lastTime = time;
      this.#requestFrame();
    }
  };

  // What the dice reflect, and soft light from all around: a lit room.
  #addReflections() {
    const generator = new THREE.PMREMGenerator(this.#renderer);
    const room = new RoomEnvironment();
    this.#reflections?.dispose();
    this.#reflections = generator.fromScene(room, 0.04);
    this.#scene.environment = this.#reflections.texture;
    this.#scene.environmentIntensity = 0.25;
    room.dispose();
    generator.dispose();
  }

  #addLights() {
    // A lamp above and to the right: it lights the tops of the dice and casts their shadows.
    const lamp = new THREE.DirectionalLight(0xffffff, 2.5);
    lamp.position.set(10, 15, 0);
    lamp.target.position.set(0, FLOOR_Y, 0);
    lamp.castShadow = true;
    lamp.shadow.radius = 3; // soft-edged, as from a lamp rather than a point
    // The shadow map covers the floor where dice can land.
    lamp.shadow.mapSize.set(512, 1024);
    Object.assign(lamp.shadow.camera, { left: -8, right: 8, bottom: -20, top: 20, near: 1, far: 60 });
    lamp.shadow.camera.updateProjectionMatrix();

    // Fainter light from the viewer's side, so the faces towards the screen aren't dark.
    const front = new THREE.DirectionalLight(0xffffff, 0.6);
    front.position.set(0, 5, 10);

    this.#scene.add(lamp, lamp.target, front);
  }

  #addFloor() {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), new THREE.ShadowMaterial({ opacity: 0.35 }));
    floor.receiveShadow = true;
    floor.position.y = FLOOR_Y;
    floor.rotation.x = -Math.PI / 2;
    this.#scene.add(floor);
  }
}
