import {
  Group,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  RGBADepthPacking,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import type { Prop } from './assets';

export type DragonPose = {
  /** Seconds, always advancing. */
  clock: number;
  dt: number;
  grounded: boolean;
  /** Legs only move on the ground while the world is moving. */
  running: boolean;
  climbing: boolean;
  diving: boolean;
  /** Sideways speed, for banking into turns. */
  vx: number;
  mouthOpen: boolean;
  crying: boolean;
};

/** Model units to metres: about 3.4 m from nose to tail tip. */
const MODEL_SCALE = 3.4;
/** Height of the middle of the body above the feet, in metres. */
const BODY_HEIGHT = 0.9;

/**
 * The model has no skeleton, so it is posed in the vertex shader. Each part
 * is picked out by where it sits in the model (which faces +z with its feet
 * at y = 0): wings by distance from the middle, legs by height, the tail by
 * how far back it is. Measurements come from the model's side, top and
 * front views.
 */
const RIG = /* glsl */ `
uniform float uFlap;
uniform float uStride;
uniform float uRun;
uniform float uTuck;
uniform float uTime;
uniform float uTailLift;

mat3 rotateX(float a) {
  float c = cos(a), s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
}
mat3 rotateZ(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
}

void rig(inout vec3 p, inout vec3 n) {
  float side = p.x < 0.0 ? -1.0 : 1.0;
  float across = abs(p.x);

  // Wings hinge at the shoulders; the outer part bends a little further.
  float wing = smoothstep(0.1, 0.16, across) * smoothstep(0.13, 0.22, p.y);
  if (wing > 0.0) {
    vec3 pivot = vec3(side * 0.1, 0.3, p.z);
    float outer = smoothstep(0.18, 0.38, across);
    mat3 r = rotateZ(side * uFlap * (1.0 + 0.4 * outer) * wing);
    p = pivot + r * (p - pivot);
    n = r * n;
  }

  // Four legs swing from the hips and shoulders, in diagonal pairs.
  float leg = (1.0 - smoothstep(0.11, 0.17, across))
    * smoothstep(0.17, 0.08, p.y)
    * smoothstep(-0.03, 0.0, p.z);
  if (leg > 0.0) {
    float front = step(0.175, p.z);
    vec3 hip = vec3(p.x, 0.2, mix(0.07, 0.27, front));
    float phase = uStride + front * 3.14159 + step(0.0, -p.x) * 3.14159;
    float swing = sin(phase) * 0.6 * uRun + uTuck * 0.9;
    mat3 r = rotateX(swing * leg);
    p = hip + r * (p - hip);
    n = r * n;
    p.y += max(0.0, cos(phase)) * 0.03 * uRun * leg;
  }

  // The tail sways, more toward the tip.
  float tail = smoothstep(-0.02, -0.5, p.z);
  tail *= tail;
  p.x += sin(uTime * 3.0 + p.z * 7.0) * 0.05 * tail;
  p.y += uTailLift * tail * 0.12;
}
`;

/**
 * The player character: a red dragon. The model faces +z; `root` sits at
 * its feet.
 */
export const createDragon = (model: Prop) => {
  const uniforms = {
    uFlap: { value: 0 },
    uStride: { value: 0 },
    uRun: { value: 0 },
    uTuck: { value: 0 },
    uTime: { value: 0 },
    uTailLift: { value: 0 },
  };
  const addRig = (
    shader: WebGLProgramParametersWithUniforms,
    withNormals: boolean
  ) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${RIG}`)
      .replace(
        '#include <begin_vertex>',
        withNormals
          ? 'vec3 transformed = riggedPosition;'
          : 'vec3 transformed = position;\nvec3 unusedNormal = vec3(0.0, 1.0, 0.0);\nrig(transformed, unusedNormal);'
      );
    if (withNormals) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        'vec3 objectNormal = normal;\nvec3 riggedPosition = position;\nrig(riggedPosition, objectNormal);'
      );
    }
  };

  const source = model.material;
  const map = source instanceof MeshStandardMaterial ? source.map : null;
  const skin = new MeshStandardMaterial({ map, roughness: 0.55 });
  skin.onBeforeCompile = (shader) => addRig(shader, true);
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  depth.onBeforeCompile = (shader) => addRig(shader, false);

  const geometry = model.geometry;
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, skin);
  mesh.customDepthMaterial = depth;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.scale.setScalar(MODEL_SCALE);
  mesh.position.y = -BODY_HEIGHT;
  // The bounds do not follow the shader, so never cull it.
  mesh.frustumCulled = false;

  const root = new Group();
  const pose = new Group();
  pose.position.y = BODY_HEIGHT;
  pose.add(mesh);
  root.add(pose);

  let lean = 0;
  let bank = 0;
  let flapPhase = 0;
  let stride = 0;
  let run = 0;
  let tuck = 0;
  let flap = 0;

  const animate = (p: DragonPose) => {
    const ease = Math.min(1, p.dt * 8);
    const approach = (from: number, to: number) => from + (to - from) * ease;

    // Nose up to climb, down to dive; level otherwise. A beaten dragon
    // slumps with its head low.
    const targetLean = p.crying
      ? 0.25
      : p.diving
        ? 0.75
        : p.grounded
          ? 0
          : p.climbing
            ? -0.3
            : 0.05;
    lean = approach(lean, targetLean);
    bank = approach(bank, Math.max(-1, Math.min(1, p.vx / 14)));

    run = approach(run, p.grounded && p.running ? 1 : 0);
    tuck = approach(tuck, p.grounded ? 0 : 1);
    stride += p.dt * 11 * run;
    const bob = p.grounded ? Math.abs(Math.sin(stride)) * 0.06 * run : 0;

    flapPhase += p.dt * (p.climbing ? 13 : 7);
    const beat = Math.sin(flapPhase);
    const targetFlap = p.crying
      ? -0.9
      : p.diving
        ? -1.15
        : p.grounded
          ? -0.15 + Math.sin(p.clock * 1.5) * 0.05
          : -0.35 + beat * (p.climbing ? 0.75 : 0.45);
    // Wing beats are fast, so follow them closely.
    flap += (targetFlap - flap) * Math.min(1, p.dt * 20);

    pose.rotation.set(lean, 0, 0);
    pose.position.y = BODY_HEIGHT + bob;
    root.rotation.set(0, bank * 0.3, bank * (p.grounded ? 0.1 : 0.45));

    uniforms.uFlap.value = flap;
    uniforms.uStride.value = stride;
    uniforms.uRun.value = run;
    uniforms.uTuck.value = tuck;
    uniforms.uTime.value = p.clock;
    uniforms.uTailLift.value = p.grounded ? 0.2 : -0.3 * lean;
  };

  return { root, animate };
};
