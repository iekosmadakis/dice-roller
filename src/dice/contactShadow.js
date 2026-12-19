import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

export const CONTACT_LAYER = 1; // objects that shade the table under them

const OPACITY = 0.6; // where a die touches the table
const REACH = 1.2; // height above the table at which a die no longer shades it
const SPREAD = 0.3; // how far the shading reaches past a die's edge
const MARGIN = 1; // floor drawn around the play area, so shading at the walls isn't cut off
const TEXELS = 16; // per unit of floor
const MAX_TEXELS = 1024;

const blurPass = (shader) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ ...shader, uniforms: THREE.UniformsUtils.clone(shader.uniforms), depthTest: false }));

/**
 * The soft shading of a table under the dice: room light reaches the table less where a die covers it,
 * least where they touch, and more the higher the die is. Drawn looking down at the undersides of the
 * objects on CONTACT_LAYER, darker the nearer they are to the table, then blurred.
 */
export class ContactShadow {
  #target = new THREE.WebGLRenderTarget(1, 1);
  #blurred = new THREE.WebGLRenderTarget(1, 1);
  #camera = new THREE.OrthographicCamera();
  #blurX = blurPass(HorizontalBlurShader);
  #blurY = blurPass(VerticalBlurShader);
  #shade;

  constructor(floorY) {
    this.#shade = new THREE.ShaderMaterial({
      uniforms: { floorY: { value: floorY }, reach: { value: REACH } },
      vertexShader: /* glsl */ `
        varying float height;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          height = world.y;
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: /* glsl */ `
        uniform float floorY;
        uniform float reach;
        varying float height;
        void main() {
          float shade = clamp(1.0 - (height - floorY) / reach, 0.0, 1.0);
          gl_FragColor = vec4(0.0, 0.0, 0.0, shade * shade);
        }`,
      side: THREE.BackSide, // seen from above, the undersides
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });

    // Looks straight down from above where dice fly, with the far side of the table at the top.
    this.#camera.layers.set(CONTACT_LAYER);
    this.#camera.rotation.x = -Math.PI / 2;
    this.#camera.position.y = floorY + 30;
    this.#camera.near = 1;
    this.#camera.far = 31;

    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: this.#target.texture, transparent: true, depthWrite: false, opacity: OPACITY }));
    this.mesh.position.y = floorY + 0.002; // just above the lamp's shadow on the floor
  }

  /** Covers the floor from (minX, minZ) to (maxX, maxZ). */
  setArea({ minX, maxX, minZ, maxZ }) {
    [minX, minZ, maxX, maxZ] = [minX - MARGIN, minZ - MARGIN, maxX + MARGIN, maxZ + MARGIN];
    const [width, depth] = [maxX - minX, maxZ - minZ];
    Object.assign(this.#camera, { left: -width / 2, right: width / 2, top: depth / 2, bottom: -depth / 2 });
    this.#camera.position.x = this.mesh.position.x = (minX + maxX) / 2;
    this.#camera.position.z = this.mesh.position.z = (minZ + maxZ) / 2;
    this.#camera.updateProjectionMatrix();
    this.mesh.scale.set(width, 1, depth);

    const texels = (units) => Math.min(MAX_TEXELS, Math.ceil(units * TEXELS));
    this.#target.setSize(texels(width), texels(depth));
    this.#blurred.setSize(texels(width), texels(depth));
    // The blur takes 4 steps either way.
    this.#blurX.material.uniforms.h.value = SPREAD / 4 / width;
    this.#blurY.material.uniforms.v.value = SPREAD / 4 / depth;
  }

  /** Draws the shading for where the dice are now. */
  update(renderer, scene) {
    const { overrideMaterial } = scene;
    scene.overrideMaterial = this.#shade;
    renderer.setRenderTarget(this.#target);
    renderer.render(scene, this.#camera);
    scene.overrideMaterial = overrideMaterial;

    this.#blurX.material.uniforms.tDiffuse.value = this.#target.texture;
    renderer.setRenderTarget(this.#blurred);
    this.#blurX.render(renderer);
    this.#blurY.material.uniforms.tDiffuse.value = this.#blurred.texture;
    renderer.setRenderTarget(this.#target);
    this.#blurY.render(renderer);
    renderer.setRenderTarget(null);
  }

  dispose() {
    [this.#target, this.#blurred, this.#shade, this.#blurX.material, this.#blurY.material, this.#blurX, this.#blurY].forEach((it) => it.dispose());
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
