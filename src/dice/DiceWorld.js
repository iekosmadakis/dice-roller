import * as CANNON from 'cannon-es';
import * as THREE from 'three';
import { createBoxGeometry, createInnerGeometry } from './geometry';

const EPS = 0.1;
const isZero = (a) => Math.abs(a) < EPS;
const isHalfPi = (a) => Math.abs(a - Math.PI / 2) < EPS;
const isMinusHalfPi = (a) => Math.abs(a + Math.PI / 2) < EPS;
const isPi = (a) => Math.abs(Math.abs(a) - Math.PI) < EPS;

// Value of the face pointing up, or 0 when the die is not lying flat.
function readValue(quaternion) {
  const euler = new CANNON.Vec3();
  quaternion.toEuler(euler);
  if (isZero(euler.z)) {
    if (isZero(euler.x)) return 1;
    if (isHalfPi(euler.x)) return 4;
    if (isMinusHalfPi(euler.x)) return 3;
    if (isPi(euler.x)) return 6;
    return 0;
  }
  if (isHalfPi(euler.z)) return 2;
  if (isMinusHalfPi(euler.z)) return 5;
  return 0;
}

/**
 * Three.js scene and cannon-es physics for the dice, created once per canvas.
 * Callbacks: onRoll() when a throw starts, onResult(values) when every die shows a value.
 */
export class DiceWorld {
  #callbacks;
  #renderer;
  #scene = new THREE.Scene();
  #camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
  #world = new CANNON.World({ allowSleep: true, gravity: new CANNON.Vec3(0, -50, 0) });
  #template;
  #dice = [];
  #frame = 0;

  constructor(canvas, callbacks = {}) {
    this.#callbacks = callbacks;
    this.#world.defaultContactMaterial.restitution = 0.3;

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
    while (this.#dice.length > count) {
      const { mesh, body } = this.#dice.pop();
      this.#scene.remove(mesh);
      this.#world.removeBody(body);
    }
    while (this.#dice.length < count) this.#dice.push(this.#createDie());
  }

  roll() {
    this.#callbacks.onRoll?.();
    this.#dice.forEach((die, i) => {
      const { mesh, body } = die;
      die.value = 0;
      body.velocity.setZero();
      body.angularVelocity.setZero();
      body.position.set(3, i * 1.5 + 2, 0);
      mesh.rotation.set(2 * Math.PI * Math.random(), 0, 2 * Math.PI * Math.random());
      body.quaternion.copy(mesh.quaternion);
      const force = 3 + 5 * Math.random();
      body.applyImpulse(new CANNON.Vec3(-force, force, 0), new CANNON.Vec3(0, 0, 0.2));
    });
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

  #animate = () => {
    this.#world.fixedStep();
    for (const { mesh, body } of this.#dice) {
      mesh.position.copy(body.position);
      mesh.quaternion.copy(body.quaternion);
    }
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
    floor.position.y = -7;
    floor.quaternion.setFromAxisAngle(new THREE.Vector3(-1, 0, 0), Math.PI / 2);
    this.#scene.add(floor);

    const body = new CANNON.Body({ type: CANNON.Body.STATIC, shape: new CANNON.Plane() });
    body.position.copy(floor.position);
    body.quaternion.copy(floor.quaternion);
    this.#world.addBody(body);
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

  #createDie() {
    const mesh = this.#template.clone();
    this.#scene.add(mesh);
    const body = new CANNON.Body({ mass: 1, shape: new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.5)), sleepTimeLimit: 0.1 });
    this.#world.addBody(body);

    const die = { mesh, body, value: 0 };
    body.addEventListener('sleep', () => {
      const value = readValue(body.quaternion);
      if (!value) return;
      die.value = value;
      if (this.#dice.every((d) => d.value > 0)) this.#callbacks.onResult?.(this.#dice.map((d) => d.value));
    });
    return die;
  }
}
