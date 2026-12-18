import * as THREE from 'three';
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
  #camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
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

    this.#camera.position.set(0, 2, 3).multiplyScalar(7);
    this.#camera.lookAt(0, 0, 0);

    this.#addLights();
    this.#addFloor();
    this.#template = this.#createTemplate();

    this.resize();
    window.addEventListener('resize', this.resize);
    this.#frame = requestAnimationFrame(this.#animate);
  }

  setDiceCount(count) {
    this.#physics.setDiceCount(count);
    while (this.#meshes.length > count) this.#scene.remove(this.#meshes.pop());
    while (this.#meshes.length < count) {
      const mesh = this.#template.clone();
      this.#scene.add(mesh);
      this.#meshes.push(mesh);
    }
  }

  roll() {
    this.#callbacks.onRoll?.();
    this.#physics.roll();
  }

  resize = () => {
    const { innerWidth: width, innerHeight: height } = window;
    this.#camera.aspect = width / height;
    this.#camera.updateProjectionMatrix();
    this.#renderer.setSize(width, height);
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

  #animate = (time) => {
    if (this.#lastTime !== null) this.#physics.advance((time - this.#lastTime) / 1000);
    this.#lastTime = time;
    this.#physics.bodies.forEach((body, i) => {
      this.#meshes[i].position.copy(body.position);
      this.#meshes[i].quaternion.copy(body.quaternion);
    });
    this.#renderer.render(this.#scene, this.#camera);
    this.#frame = requestAnimationFrame(this.#animate);
  };

  #addLights() {
    this.#scene.add(new THREE.AmbientLight(0xffffff, 0.5));

    const top = new THREE.PointLight(0xffffff, 0.5);
    top.position.set(10, 15, 0);
    top.castShadow = true;
    top.shadow.mapSize.set(2048, 2048);
    top.shadow.camera.near = 5;
    top.shadow.camera.far = 400;

    const front = new THREE.DirectionalLight(0xffffff, 1.6);
    front.position.set(0, 5, 10);

    const side = new THREE.DirectionalLight(0xffffff, 1.4);
    side.position.set(10, 5, 0);

    this.#scene.add(top, front, side);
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
