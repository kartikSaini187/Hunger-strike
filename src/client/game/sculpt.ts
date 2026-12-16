import {
  BufferGeometry,
  Color,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Triple = [number, number, number];

type Placement = {
  at?: Triple;
  turn?: Triple;
  scale?: Triple | number;
};

/** A flat color, or one picked per vertex from its position in the part. */
type Paint = number | ((x: number, y: number, z: number) => Color);

/** Shared by every sculpted model: colors are stored in the geometry. */
export const paintedMaterial = new MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.62,
});

/**
 * Collects simple shapes and merges them into one geometry, so a detailed
 * model costs a single draw call. Texture coordinates are projected from the
 * side each face points to, `tile` metres per repeat, so a texture keeps the
 * same size on a long beam and on a small block.
 */
export const sculpt = (tile = 1) => {
  const pieces: BufferGeometry[] = [];

  const add = (
    source: BufferGeometry,
    paint: Paint,
    { at = [0, 0, 0], turn = [0, 0, 0], scale = 1 }: Placement = {}
  ) => {
    const geometry = source.index ? source.toNonIndexed() : source.clone();
    const size: Triple =
      typeof scale === 'number' ? [scale, scale, scale] : scale;
    geometry.applyMatrix4(
      new Matrix4().compose(
        new Vector3(...at),
        new Quaternion().setFromEuler(new Euler(...turn)),
        new Vector3(...size)
      )
    );
    const position = geometry.getAttribute('position');
    const colors = new Float32Array(position.count * 3);
    const flat = typeof paint === 'number' ? new Color(paint) : null;
    for (let i = 0; i < position.count; i++) {
      const color =
        typeof paint === 'number' || flat
          ? (flat ?? new Color())
          : paint(position.getX(i), position.getY(i), position.getZ(i));
      color.toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const normal = geometry.getAttribute('normal');
    const uv = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      const nx = Math.abs(normal.getX(i));
      const ny = Math.abs(normal.getY(i));
      const nz = Math.abs(normal.getZ(i));
      const [u, v] = nx >= ny && nx >= nz ? [z, y] : ny >= nz ? [x, z] : [x, y];
      uv[i * 2] = u / tile;
      uv[i * 2 + 1] = v / tile;
    }
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    pieces.push(geometry);
    return builder;
  };

  const geometry = () => mergeGeometries(pieces);

  const mesh = (material: Material = paintedMaterial) => {
    const result = new Mesh(geometry(), material);
    result.castShadow = true;
    result.receiveShadow = true;
    return result;
  };

  const builder = { add, geometry, mesh };
  return builder;
};

/** Blends two colors by how far `value` is between `from` and `to`. */
export const blend = (
  a: Color,
  b: Color,
  value: number,
  from: number,
  to: number
) => {
  const amount = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return a.clone().lerp(b, amount * amount * (3 - 2 * amount));
};
