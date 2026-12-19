import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createCamera, visibleWalls, wallBounds } from './camera';
import { DICE_COLORS } from './colors';
import { CONTACT_LAYER, ContactShadow } from './contactShadow';
import { createDieModel } from './models';
import { DicePhysics, FLOOR_Y } from './physics';
import { DICE } from './shapes';

/**
 * Three.js rendering of the dice physics, created once per canvas. Callbacks: onRoll() when a throw
 * starts, onResult(values, types) once per throw, onImpact(speed, surface, delay) when a die hits something.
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
    this.#renderer.domElement.removeEventListener('webglcontextrestored', this.#restore);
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

  // Walls that keep the resting dice in view, set for the tallest.
  #updateWalls() {
    const { types } = this.#physics;
    if (!types.length) return;
    const walls = visibleWalls(this.#camera, Math.max(...types.map((type) => DICE[type].height)));
    this.#physics.setWalls(walls);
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
