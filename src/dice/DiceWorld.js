import * as THREE from 'three';
import { createCamera, visibleWalls } from './camera';
import { createBoxGeometry, createInnerGeometry } from './geometry';
import { DicePhysics, FLOOR_Y } from './physics';

/**
 * Three.js rendering of the dice physics, created once per canvas.
 * Callbacks: onRoll() when a throw starts, onResult(values) once per throw.
 */
export class DiceWorld {
  #callbacks;
  #renderer;
  #scene = new THREE.Scene();
  #camera = createCamera();
  #physics;
  #template;
  #meshes = [];
  #frame = 0;
  #lastTime = null;

  constructor(canvas, callbacks = {}) {
    this.#callbacks = callbacks;
    this.#physics = new DicePhysics({ onResult: (values) => this.#callbacks.onResult?.(values) });

    this.#renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, canvas });
    this.#renderer.shadowMap.enabled = true;
    this.#renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.#addLights();
    this.#addFloor();
    this.#template = this.#createTemplate();

    this.resize();
    window.addEventListener('resize', this.resize);
  }

  setDiceCount(count) {
    this.#physics.setDiceCount(count);
    while (this.#meshes.length > count) this.#scene.remove(this.#meshes.pop());
    while (this.#meshes.length < count) {
      const mesh = this.#template.clone();
      this.#scene.add(mesh);
      this.#meshes.push(mesh);
    }
    this.#requestFrame();
  }

  roll() {
    this.#callbacks.onRoll?.();
    this.#physics.roll();
    this.#requestFrame();
  }

  resize = () => {
    const { innerWidth: width, innerHeight: height } = window;
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    this.#renderer.setSize(width, height);
    this.#physics.setWalls(visibleWalls(this.#camera));
    this.#requestFrame();
  };

  dispose() {
    cancelAnimationFrame(this.#frame);
    window.removeEventListener('resize', this.resize);
    const resources = new Set();
    for (const root of [this.#scene, this.#template]) {
      root.traverse((object) => {
        if (object.geometry) resources.add(object.geometry);
        if (object.material) resources.add(object.material);
        if (object.isLight) resources.add(object);
      });
    }
    resources.forEach((resource) => resource.dispose());
    this.#renderer.dispose();
  }

  // Frames run only while dice move, plus one after any other change.
  #requestFrame() {
    this.#frame ||= requestAnimationFrame(this.#animate);
  }

  #animate = (time) => {
    this.#frame = 0;
    if (this.#lastTime !== null) this.#physics.advance((time - this.#lastTime) / 1000);
    this.#physics.bodies.forEach((body, i) => {
      this.#meshes[i].position.copy(body.position);
      this.#meshes[i].quaternion.copy(body.quaternion);
    });
    this.#renderer.render(this.#scene, this.#camera);

    if (this.#physics.idle) {
      this.#lastTime = null;
    } else {
      this.#lastTime = time;
      this.#requestFrame();
    }
  };

  #addLights() {
    const ambient = new THREE.AmbientLight(0xffffff, 0.5);

    const front = new THREE.DirectionalLight(0xffffff, 1.6);
    front.position.set(0, 5, 10);

    const side = new THREE.DirectionalLight(0xffffff, 1.4);
    side.position.set(10, 5, 0);

    // Casts the floor shadow only. Its map covers the floor where dice can land.
    const caster = new THREE.DirectionalLight(0xffffff, 0);
    caster.position.set(10, 15, 0);
    caster.target.position.set(0, FLOOR_Y, 0);
    caster.castShadow = true;
    caster.shadow.mapSize.set(512, 1024);
    Object.assign(caster.shadow.camera, { left: -8, right: 8, bottom: -20, top: 20, near: 1, far: 60 });
    caster.shadow.camera.updateProjectionMatrix();

    this.#scene.add(ambient, front, side, caster, caster.target);
  }

  #addFloor() {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), new THREE.ShadowMaterial({ opacity: 0.1 }));
    floor.receiveShadow = true;
    floor.position.y = FLOOR_Y;
    floor.rotation.x = -Math.PI / 2;
    this.#scene.add(floor);
  }

  #createTemplate() {
    const outer = new THREE.Mesh(createBoxGeometry(), new THREE.MeshStandardMaterial({ color: 0xeeeeee }));
    outer.castShadow = true;
    const inner = new THREE.Mesh(
      createInnerGeometry(),
      new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0, metalness: 1, side: THREE.DoubleSide }),
    );
    return new THREE.Group().add(inner, outer);
  }
}
