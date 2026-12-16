import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type Material,
  type Texture,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Photo textures and scanned models from Poly Haven (CC0). */
export type SkyName = 'valley' | 'forest' | 'volcano';
export type GroundName = 'meadow' | 'path' | 'forest' | 'ash' | 'rock' | 'bark';
export type PropSurfaceName = 'planks' | 'canvas';

export type Surface = { color: Texture; normal: Texture };

/** A scanned model flattened to plain geometry, resting on y = 0. */
export type Prop = { geometry: BufferGeometry; material: Material };

export type Assets = {
  skies: Record<SkyName, Texture>;
  grounds: Record<GroundName, Surface>;
  /** Weathered planks, and greyscale canvas to tint with vertex colors. */
  props: Record<PropSurfaceName, Surface>;
  rocks: Prop[];
  log: Prop;
  /** The player's dragon: textured, no skeleton. */
  dragon: Prop;
};

/**
 * Quantized model data cannot be moved or scaled safely, so it is copied
 * into plain floats with its node transform applied.
 */
const toProp = (mesh: Mesh): Prop => {
  const geometry = new BufferGeometry();
  for (const name of ['position', 'normal', 'uv'] as const) {
    const source = mesh.geometry.getAttribute(name);
    if (!source) continue;
    const values = new Float32Array(source.count * source.itemSize);
    for (let i = 0; i < source.count; i++) {
      for (let c = 0; c < source.itemSize; c++) {
        values[i * source.itemSize + c] = source.getComponent(i, c);
      }
    }
    geometry.setAttribute(
      name,
      new Float32BufferAttribute(values, source.itemSize)
    );
  }
  geometry.setIndex(mesh.geometry.getIndex());
  mesh.updateWorldMatrix(true, false);
  geometry.applyMatrix4(mesh.matrixWorld);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (box) {
    const center = box.getCenter(new Vector3());
    geometry.translate(-center.x, -box.min.y, -center.z);
  }
  const material = Array.isArray(mesh.material)
    ? mesh.material[0]
    : mesh.material;
  if (!material) throw new Error('Model has no material');
  return { geometry, material };
};

const meshesIn = async (loader: GLTFLoader, url: string) => {
  const gltf = await loader.loadAsync(url);
  const meshes: Mesh[] = [];
  gltf.scene.traverse((node) => {
    if (node instanceof Mesh) meshes.push(node);
  });
  return meshes.map(toProp);
};

export const loadAssets = async (maxAnisotropy: number): Promise<Assets> => {
  const textures = new TextureLoader();
  const models = new GLTFLoader();

  const texture = async (url: string, color: boolean) => {
    const result = await textures.loadAsync(url);
    result.wrapS = result.wrapT = RepeatWrapping;
    result.anisotropy = Math.min(8, maxAnisotropy);
    if (color) result.colorSpace = SRGBColorSpace;
    return result;
  };

  const sky = async (name: SkyName) => {
    const result = await textures.loadAsync(`/assets/sky/${name}.jpg`);
    result.colorSpace = SRGBColorSpace;
    // Mipmaps would draw a seam where the panorama wraps around.
    result.generateMipmaps = false;
    return result;
  };

  const surface = async (folder: string, name: string): Promise<Surface> => {
    const [color, normal] = await Promise.all([
      texture(`/assets/${folder}/${name}_color.jpg`, true),
      texture(`/assets/${folder}/${name}_normal.jpg`, false),
    ]);
    return { color, normal };
  };
  const ground = (name: GroundName) => surface('ground', name);

  const [valley, forest, volcano, meadow, path, forestFloor, ash, rock, bark] =
    await Promise.all([
      sky('valley'),
      sky('forest'),
      sky('volcano'),
      ground('meadow'),
      ground('path'),
      ground('forest'),
      ground('ash'),
      ground('rock'),
      ground('bark'),
    ]);
  const [rocks, logs, dragons, planks, canvas] = await Promise.all([
    meshesIn(models, '/assets/models/mossrocks.glb'),
    meshesIn(models, '/assets/models/deadtree.glb'),
    meshesIn(models, '/assets/models/dragon.glb'),
    surface('props', 'planks'),
    surface('props', 'canvas'),
  ]);
  const log = logs[0];
  const dragon = dragons[0];
  if (!log || !dragon || rocks.length === 0) {
    throw new Error('Models are empty');
  }

  return {
    skies: { valley, forest, volcano },
    grounds: { meadow, path, forest: forestFloor, ash, rock, bark },
    props: { planks, canvas },
    rocks,
    log,
    dragon,
  };
};
