import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PointLight,
  Points,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Scene,
} from 'three';
import { beamLine, type GameState, type Shot, type Vec3 } from './sim';

const MAX_PARTICLES = 700;
const FORWARD = new Vector3(0, 0, 1);

/** Simulation z points ahead; three.js looks down -z. */
export const toScene = (point: Vec3, out = new Vector3()) =>
  out.set(point.x, point.y, -point.z);

type Particle = {
  position: Vector3;
  velocity: Vector3;
  color: Color;
  size: number;
  life: number;
  maxLife: number;
  rise: number;
};

/** One flame layer: a cylinder along +z with burning noise rushing along. */
const flameLayer = (
  radius: number,
  inner: number,
  outer: number,
  opacity: number,
  speed: number
) => {
  const geometry = new CylinderGeometry(1.5, 0.3, 1, 26, 26, true);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, 0.5);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    premultipliedAlpha: true,
    uniforms: {
      time: { value: 0 },
      beamLength: { value: 1 },
      inner: { value: new Color(inner) },
      outer: { value: new Color(outer) },
      opacity: { value: opacity },
      speed: { value: speed },
    },
    vertexShader: `
      uniform float time;
      uniform float beamLength;
      varying vec2 vUv;
      varying float vAlong;
      void main() {
        vAlong = position.z;
        vUv = vec2(uv.x, position.z * beamLength);
        vec3 p = position;
        float wobble = sin(p.z * beamLength * 1.1 - time * 34.0 + uv.x * 12.56) * 0.16
                     + sin(p.z * beamLength * 2.7 - time * 52.0 - uv.x * 18.84) * 0.1;
        p.xy *= 1.0 + wobble;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      uniform float opacity;
      uniform float speed;
      uniform vec3 inner;
      uniform vec3 outer;
      varying vec2 vUv;
      varying float vAlong;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        // Mirrored around the cylinder so there is no visible seam.
        vec2 p = vec2(abs(vUv.x - 0.5) * 9.0, vUv.y * 0.55 - time * speed);
        float n = noise(p) * 0.6 + noise(p * 2.3) * 0.4;
        float alpha = smoothstep(0.18, 0.72, n) * opacity;
        alpha *= 1.0 - smoothstep(0.82, 1.0, vAlong);
        gl_FragColor = vec4(mix(outer, inner, n), alpha);
        #include <colorspace_fragment>
        // Premultiplied with reduced coverage: glows, yet keeps its color
        // in front of a bright sky, where pure additive fire washes out.
        gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha * 0.8);
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, radius, uniforms: material.uniforms };
};

export const createFire = (scene: Scene) => {
  const beam = new Group();
  const layers = [
    flameLayer(1.15, 0xff6a1a, 0xc41c05, 0.65, 13),
    flameLayer(0.72, 0xffb030, 0xff5a10, 0.85, 17),
    flameLayer(0.36, 0xfffbe0, 0xffd050, 1, 22),
  ];
  for (const layer of layers) beam.add(layer.mesh);
  beam.visible = false;
  scene.add(beam);

  const light = new PointLight(0xff8030, 0, 30, 1.4);
  scene.add(light);

  const ballGeometry = new SphereGeometry(1, 14, 10);
  const ballCore = new MeshBasicMaterial({ color: 0xfff2b0 });
  const ballGlow = new MeshBasicMaterial({
    color: 0xff7a1c,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const balls = new Map<Shot, Group>();

  let particles: Particle[] = [];
  const positions = new Float32BufferAttribute(MAX_PARTICLES * 3, 3);
  const colors = new Float32BufferAttribute(MAX_PARTICLES * 4, 4);
  const sizes = new Float32BufferAttribute(MAX_PARTICLES, 1);
  const cloud = new BufferGeometry();
  cloud.setAttribute('position', positions);
  cloud.setAttribute('tint', colors);
  cloud.setAttribute('size', sizes);
  const points = new Points(
    cloud,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      uniforms: { pixels: { value: 1 } },
      vertexShader: `
        uniform float pixels;
        attribute vec4 tint;
        attribute float size;
        varying vec4 vTint;
        void main() {
          vTint = tint;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(size * pixels / max(0.5, -view.z), pixels * 0.3);
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `
        varying vec4 vTint;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float alpha = vTint.a * smoothstep(1.0, 0.1, d);
          gl_FragColor = vec4(vTint.rgb, alpha);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha * 0.7);
        }`,
    })
  );
  points.frustumCulled = false;
  scene.add(points);
  const { uniforms: pointUniforms } = points.material;

  const spawn = (
    position: Vector3,
    velocity: Vector3,
    color: number,
    size: number,
    life: number,
    rise = 2
  ) => {
    if (particles.length >= MAX_PARTICLES) return;
    particles.push({
      position: position.clone(),
      velocity,
      color: new Color(color),
      size,
      life,
      maxLife: life,
      rise,
    });
  };

  const randomDirection = (force: number) =>
    new Vector3(Math.random() - 0.5, Math.random() - 0.35, Math.random() - 0.5)
      .normalize()
      .multiplyScalar(force * (0.3 + Math.random() * 0.7));

  const burst = (at: Vec3, count: number, force: number, hues: number[]) => {
    const position = toScene(at);
    for (let i = 0; i < count; i++) {
      spawn(
        position,
        randomDirection(force),
        hues[i % hues.length] ?? 0xffffff,
        0.4 + Math.random() * (force / 9),
        0.35 + Math.random() * 0.5
      );
    }
  };

  let power = 0;
  let clock = 0;

  const updateBeam = (state: GameState, dt: number) => {
    const { breathing } = state.dragon;
    power += ((breathing ? 1 : 0) - power) * Math.min(1, dt * 16);
    beam.visible = power > 0.04;
    light.intensity = power * 30;
    if (!beam.visible) return;

    const line = beamLine(state);
    const direction = toScene(line.direction).normalize();
    const start = toScene(line.from);
    beam.position.copy(start);
    beam.quaternion.setFromUnitVectors(FORWARD, direction);
    const length = Math.max(1, line.length * power);
    for (const layer of layers) {
      const radius = layer.radius * line.radius * (0.35 + 0.65 * power);
      layer.mesh.scale.set(radius, radius, length);
      const { time, beamLength } = layer.uniforms;
      if (time) time.value = clock;
      if (beamLength) beamLength.value = length;
    }
    light.position.copy(start).addScaledVector(direction, 5);

    if (!breathing) return;
    const sideways = () =>
      new Vector3(
        Math.random() - 0.5,
        Math.random() - 0.5,
        Math.random() - 0.5
      );
    for (let i = 0; i < 4; i++) {
      const along = Math.random() ** 1.4 * length;
      spawn(
        start
          .clone()
          .addScaledVector(direction, along)
          .addScaledVector(sideways(), line.radius * 1.6),
        direction.clone().multiplyScalar(24).add(sideways().multiplyScalar(7)),
        [0xffc040, 0xff7a1c, 0xff4510][i % 3] ?? 0xff7a1c,
        0.35 + Math.random() * 0.8,
        0.25 + Math.random() * 0.3,
        7
      );
    }
    // Where the beam lands it splashes.
    const tip = start.clone().addScaledVector(direction, length * 0.96);
    for (let i = 0; i < 2; i++) {
      spawn(tip, randomDirection(9), 0xff7a1c, 1.6, 0.35, 5);
    }
  };

  const updateBalls = (state: GameState) => {
    for (const [shot, ball] of balls) {
      if (state.shots.includes(shot)) continue;
      scene.remove(ball);
      balls.delete(shot);
    }
    for (const shot of state.shots) {
      let ball = balls.get(shot);
      if (!ball) {
        ball = new Group();
        const core = new Mesh(ballGeometry, ballCore);
        core.scale.setScalar(0.38);
        const glow = new Mesh(ballGeometry, ballGlow);
        glow.scale.setScalar(0.75);
        ball.add(core, glow);
        scene.add(ball);
        balls.set(shot, ball);
      }
      toScene(shot, ball.position);
      ball.scale.setScalar(1 + Math.sin(shot.age * 60) * 0.15);
      for (let i = 0; i < 3; i++) {
        spawn(
          ball.position,
          randomDirection(2.5),
          i === 0 ? 0xffd060 : 0xff6a18,
          0.9 + Math.random() * 0.7,
          0.22 + Math.random() * 0.18
        );
      }
    }
  };

  const updateParticles = (dt: number, scroll: number) => {
    particles = particles.filter((p) => {
      p.life -= dt;
      p.velocity.y += p.rise * dt;
      p.position.addScaledVector(p.velocity, dt);
      // Sparks partly keep up, or they would streak over the dragon.
      p.position.z += scroll * 0.35 * dt;
      return p.life > 0;
    });
    particles.forEach((p, i) => {
      const fade = p.life / p.maxLife;
      positions.setXYZ(i, p.position.x, p.position.y, p.position.z);
      colors.setXYZW(i, p.color.r, p.color.g, p.color.b, fade);
      sizes.setX(i, p.size * (0.5 + 0.5 * fade));
    });
    cloud.setDrawRange(0, particles.length);
    positions.needsUpdate = true;
    colors.needsUpdate = true;
    sizes.needsUpdate = true;
  };

  return {
    burst,
    /** `pixels` is how tall a 1 unit object looks from 1 unit away. */
    setPixelScale: (pixels: number) => {
      if (pointUniforms.pixels) pointUniforms.pixels.value = pixels;
    },
    update: (state: GameState, dt: number, scroll: number) => {
      clock += dt;
      updateBeam(state, dt);
      updateBalls(state);
      updateParticles(dt, scroll);
    },
    clear: () => {
      particles = [];
      power = 0;
    },
  };
};
