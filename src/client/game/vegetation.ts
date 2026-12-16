import {
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Trees and plants built the way games build them: a real bark texture for
 * trunks, and painted, see-through cards for needles, leaves and grass.
 */

/** Seeded random numbers, so every tree of a variant looks the same. */
export const seeded = (seed: number) => {
  let value = seed >>> 0 || 1;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
};

const paint = (
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, random: () => number) => void
) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, seeded(width * 31 + height));
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
};

const hsl = (h: number, s: number, l: number) => `hsl(${h} ${s}% ${l}%)`;

/** A branch of needles pointing right, for conifers and ferns. */
const frondTexture = (hue: number, light: number) =>
  paint(256, 128, (ctx, random) => {
    ctx.lineCap = 'round';
    for (let i = 0; i < 640; i++) {
      const t = random();
      const x = 6 + t * 244;
      const y = 64 + Math.sin(t * 3) * 3;
      const side = random() < 0.5 ? -1 : 1;
      const reach = (1 - t * 0.6) * (22 + random() * 30);
      ctx.strokeStyle = hsl(
        hue + random() * 24,
        34 + random() * 22,
        light + random() * 18
      );
      ctx.lineWidth = 1.2 + random() * 1.3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + reach * 0.55, y + side * reach * 0.82);
      ctx.stroke();
    }
    ctx.strokeStyle = hsl(28, 30, 22);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(4, 64);
    ctx.lineTo(250, 64);
    ctx.stroke();
  });

/** A clump of leaves, for broadleaf crowns. */
const leafTexture = () =>
  paint(256, 256, (ctx, random) => {
    for (let i = 0; i < 900; i++) {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * 112;
      const x = 128 + Math.cos(angle) * distance;
      const y = 128 + Math.sin(angle) * distance;
      // Leaves on the outside catch more light.
      const light = 16 + (1 - distance / 112) * -6 + random() * 26;
      ctx.fillStyle = hsl(78 + random() * 34, 38 + random() * 24, light);
      ctx.beginPath();
      ctx.ellipse(
        x,
        y,
        7 + random() * 5,
        3.5 + random() * 2,
        random() * 6,
        0,
        7
      );
      ctx.fill();
    }
  });

/** Blades of grass, optionally with wildflowers. */
const grassTexture = (flowers: boolean) =>
  paint(256, 128, (ctx, random) => {
    for (let i = 0; i < 90; i++) {
      const x = 8 + random() * 240;
      const height = 50 + random() * 74;
      const lean = (random() - 0.5) * 50;
      const width = 2.5 + random() * 3;
      const gradient = ctx.createLinearGradient(0, 128, 0, 128 - height);
      gradient.addColorStop(0, hsl(95, 40, 14));
      gradient.addColorStop(1, hsl(70 + random() * 30, 45, 38 + random() * 18));
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(x - width, 128);
      ctx.quadraticCurveTo(
        x + lean * 0.3,
        128 - height * 0.6,
        x + lean,
        128 - height
      );
      ctx.quadraticCurveTo(
        x + lean * 0.3 + width,
        128 - height * 0.6,
        x + width,
        128
      );
      ctx.fill();
    }
    if (!flowers) return;
    const colors = ['#f4d23c', '#ffffff', '#b78ae8', '#f07a9a'];
    for (let i = 0; i < 14; i++) {
      const x = 14 + random() * 228;
      const y = 18 + random() * 50;
      ctx.fillStyle = colors[i % colors.length] ?? '#fff';
      for (let petal = 0; petal < 5; petal++) {
        const angle = (petal / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(x + Math.cos(angle) * 4, y + Math.sin(angle) * 4, 3.4, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = '#e8a321';
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, 7);
      ctx.fill();
    }
  });

/**
 * Cards lit as if they were one round volume: normals point out from the
 * middle of the crown, which is how games make foliage look soft and full.
 */
const roundNormals = (
  geometry: BufferGeometry,
  center: Vector3,
  squash = 1
) => {
  const position = geometry.getAttribute('position');
  const normals = new Float32Array(position.count * 3);
  const normal = new Vector3();
  for (let i = 0; i < position.count; i++) {
    normal
      .set(
        position.getX(i) - center.x,
        (position.getY(i) - center.y) * squash,
        position.getZ(i) - center.z
      )
      .normalize();
    normal.y += 0.45;
    normal.normalize().toArray(normals, i * 3);
  }
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  return geometry;
};

const trunk = (height: number, bottom: number, top: number) => {
  const geometry = new CylinderGeometry(top, bottom, height, 9, 4);
  geometry.translate(0, height / 2, 0);
  // Repeat the bark instead of stretching it up the trunk.
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * height * 0.5);
  }
  return geometry;
};

const card = (
  width: number,
  height: number,
  place: (geometry: BufferGeometry) => void
) => {
  const geometry = new PlaneGeometry(width, height);
  place(geometry);
  return geometry;
};

export type TreeShape = { wood: BufferGeometry; foliage: BufferGeometry };

/** A fir: tiers of drooping needle branches around a tapering trunk. */
export const conifer = (seed: number): TreeShape => {
  const random = seeded(seed);
  const height = 11 + random() * 5;
  const cards: BufferGeometry[] = [];
  const start = height * 0.16;
  const tiers = 13;
  for (let tier = 0; tier < tiers; tier++) {
    const level = tier / (tiers - 1);
    const y = start + (height - start) * level * 0.97;
    const length = 0.5 + height * 0.3 * (1 - level) ** 1.05;
    const branches = 7 + Math.floor(random() * 3);
    const turn = random() * Math.PI * 2;
    for (let i = 0; i < branches; i++) {
      const yaw = turn + (i / branches) * Math.PI * 2 + random() * 0.4;
      const droop = 0.22 + random() * 0.3 + level * 0.1;
      for (const roll of [random() * 0.5, Math.PI / 2 + random() * 0.4]) {
        cards.push(
          card(length, length * 0.5, (g) => {
            g.translate(length / 2, 0, 0);
            g.rotateX(roll);
            g.rotateZ(-droop);
            g.rotateY(yaw);
            g.translate(0, y, 0);
          })
        );
      }
    }
  }
  for (let i = 0; i < 3; i++) {
    cards.push(
      card(0.9, 1.6, (g) => {
        g.rotateY((i / 3) * Math.PI);
        g.translate(0, height + 0.4, 0);
      })
    );
  }
  const foliage = mergeGeometries(cards);
  roundNormals(foliage, new Vector3(0, height * 0.45, 0), 0.5);
  return { wood: trunk(height, 0.38, 0.06), foliage };
};

/** A broadleaf tree: a short trunk with a few limbs and a crown of leaves. */
export const broadleaf = (seed: number): TreeShape => {
  const random = seeded(seed);
  const height = 3.6 + random() * 1.6;
  const limbs = [trunk(height + 0.6, 0.36, 0.16)];
  for (let i = 0; i < 4; i++) {
    const limb = trunk(2.6, 0.14, 0.05);
    limb.rotateZ(0.7 + random() * 0.3);
    limb.rotateY((i / 4) * Math.PI * 2 + random());
    limb.translate(0, height - 0.6 + random() * 0.8, 0);
    limbs.push(limb);
  }
  const crown = new Vector3(0, height + 1.9, 0);
  const cards: BufferGeometry[] = [];
  for (let i = 0; i < 58; i++) {
    const direction = new Vector3(
      random() - 0.5,
      (random() - 0.4) * 0.8,
      random() - 0.5
    ).normalize();
    const reach = 0.55 + 0.45 * Math.sqrt(random());
    const size = 1.6 + random() * 1.2;
    cards.push(
      card(size, size, (g) => {
        g.rotateX(random() * Math.PI);
        g.rotateY(random() * Math.PI);
        g.rotateZ(random() * Math.PI);
        g.translate(
          crown.x + direction.x * 3.1 * reach,
          crown.y + direction.y * 2.4 * reach,
          crown.z + direction.z * 3.1 * reach
        );
      })
    );
  }
  const foliage = mergeGeometries(cards);
  roundNormals(foliage, crown);
  return { wood: mergeGeometries(limbs), foliage };
};

/** A burnt, leafless tree for the volcano. */
export const charredTree = (seed: number) => {
  const random = seeded(seed);
  const height = 5 + random() * 4;
  const parts = [trunk(height, 0.42, 0.08)];
  for (let i = 0; i < 5; i++) {
    const length = 1.2 + random() * 2.2;
    const limb = trunk(length, 0.12, 0.02);
    limb.rotateZ(0.5 + random() * 0.6);
    limb.rotateY(random() * Math.PI * 2);
    limb.translate(0, height * (0.45 + random() * 0.45), 0);
    parts.push(limb);
  }
  return mergeGeometries(parts);
};

/** Crossed cards of grass, or fern fronds splayed out from the middle. */
export const tuft = (fern: boolean) => {
  const cards: BufferGeometry[] = [];
  const count = fern ? 8 : 3;
  for (let i = 0; i < count; i++) {
    const yaw = (i / count) * Math.PI * (fern ? 2 : 1);
    cards.push(
      fern
        ? card(1.3, 0.65, (g) => {
            g.translate(0.65, 0, 0);
            g.rotateX(0.3);
            g.rotateZ(0.55);
            g.rotateY(yaw);
          })
        : card(1.3, 0.65, (g) => {
            g.translate(0, 0.325, 0);
            g.rotateY(yaw);
          })
    );
  }
  const geometry = mergeGeometries(cards);
  return roundNormals(geometry, new Vector3(0, -1.5, 0));
};

const cardMaterial = (map: Texture) =>
  new MeshStandardMaterial({
    map,
    alphaTest: 0.42,
    side: DoubleSide,
    roughness: 0.85,
  });

export const createPlantMaterials = (bark: {
  color: Texture;
  normal: Texture;
}) => {
  const wood = new MeshStandardMaterial({
    map: bark.color,
    normalMap: bark.normal,
    roughness: 0.95,
  });
  const charred = new MeshStandardMaterial({
    map: bark.color,
    normalMap: bark.normal,
    color: 0x3a2e2a,
    roughness: 1,
  });
  return {
    wood,
    charred,
    needles: cardMaterial(frondTexture(105, 12)),
    leaves: cardMaterial(leafTexture()),
    grass: cardMaterial(grassTexture(false)),
    flowers: cardMaterial(grassTexture(true)),
    fern: cardMaterial(frondTexture(85, 22)),
  };
};
