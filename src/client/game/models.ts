import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { blend, sculpt } from './sculpt';
import { stoneMaterial } from './enemies';
import type { FoodKind, ProjectileKind } from './sim';

/** A model plus an optional animation, driven by the thing's age. */
export type Actor = {
  object: Group;
  animate?: (age: number, y: number) => void;
};

const sphere = new SphereGeometry(1, 18, 12);
const box = new BoxGeometry(1, 1, 1);
const cone = new ConeGeometry(1, 1, 14);
const rod = new CylinderGeometry(1, 1, 1, 10);

const DARK_WOOD = 0x5e3b22;

const metal = new MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.35,
  metalness: 0.65,
});
const water = new MeshStandardMaterial({ color: 0x2f8fc4, roughness: 0.08 });
const flame = new MeshStandardMaterial({
  color: 0xff8a2a,
  emissive: 0xff5a10,
  emissiveIntensity: 2.5,
});

/** Geometry is built once per kind and shared by every copy. */
const once = <T>(build: () => T) => {
  let value: T | undefined;
  return () => (value ??= build());
};

const sheepParts = once(() => {
  const wool = sculpt();
  const puffs: [number, number, number, number][] = [
    [0, 0.15, 0, 0.5],
    [0.26, 0.2, 0.25, 0.34],
    [-0.26, 0.2, 0.25, 0.34],
    [0.28, 0.2, -0.25, 0.36],
    [-0.28, 0.2, -0.25, 0.36],
    [0, 0.42, 0.22, 0.33],
    [0, 0.42, -0.22, 0.35],
    [0, 0.2, -0.5, 0.28],
    [0, 0.5, 0.45, 0.22],
  ];
  for (const [x, y, z, size] of puffs) {
    wool.add(sphere, 0xf6f1e6, { at: [x, y, z], scale: size });
  }
  wool
    .add(sphere, 0x2e2a2c, { at: [0, 0.34, 0.68], scale: [0.18, 0.22, 0.25] })
    .add(sphere, 0x2e2a2c, {
      at: [0.23, 0.42, 0.58],
      turn: [0, 0, -0.4],
      scale: [0.13, 0.05, 0.07],
    })
    .add(sphere, 0x2e2a2c, {
      at: [-0.23, 0.42, 0.58],
      turn: [0, 0, 0.4],
      scale: [0.13, 0.05, 0.07],
    })
    .add(sphere, 0xffffff, { at: [0.09, 0.42, 0.86], scale: 0.055 })
    .add(sphere, 0xffffff, { at: [-0.09, 0.42, 0.86], scale: 0.055 })
    .add(sphere, 0x0c0c10, { at: [0.09, 0.42, 0.9], scale: 0.03 })
    .add(sphere, 0x0c0c10, { at: [-0.09, 0.42, 0.9], scale: 0.03 });
  const leg = sculpt().add(new CapsuleGeometry(0.06, 0.3, 4, 8), 0x2e2a2c, {
    at: [0, -0.2, 0],
  });
  return { body: wool.mesh(), leg: leg.mesh() };
});

const createSheep = (): Actor => {
  const { body, leg } = sheepParts();
  const object = new Group();
  object.add(body.clone());
  const legs = [
    [0.2, 0.28],
    [-0.2, 0.28],
    [0.2, -0.28],
    [-0.2, -0.28],
  ].map(([x = 0, z = 0]) => {
    const copy = leg.clone();
    copy.position.set(x, -0.18, z);
    object.add(copy);
    return copy;
  });
  return {
    object,
    animate: (age) => {
      legs.forEach((item, i) => {
        item.rotation.x = Math.sin(age * 9 + (i % 3 ? Math.PI : 0)) * 0.5;
      });
      object.rotation.y = Math.sin(age * 0.8) * 0.6;
    },
  };
};

const fishParts = once(() => {
  const body = sculpt()
    .add(
      sphere,
      (_x, y) =>
        blend(new Color(0xe9f7ff), new Color(0x2a9fd6), y, -0.15, 0.15),
      { scale: [0.24, 0.32, 0.65] }
    )
    .add(cone, 0x1f7fb8, {
      at: [0, 0, -0.75],
      turn: [Math.PI / 2, 0, 0],
      scale: [0.08, 0.5, 0.4],
    })
    .add(cone, 0x1f7fb8, { at: [0, 0.36, 0], scale: [0.05, 0.3, 0.25] })
    .add(sphere, 0x101820, { at: [0.18, 0.08, 0.42], scale: 0.06 })
    .add(sphere, 0x101820, { at: [-0.18, 0.08, 0.42], scale: 0.06 })
    .mesh();
  const pond = new Mesh(new CylinderGeometry(1.7, 1.7, 0.06, 28), water);
  pond.receiveShadow = true;
  const bank = sculpt()
    .add(new TorusGeometry(1.75, 0.16, 8, 28), 0xb59a6a, {
      turn: [Math.PI / 2, 0, 0],
      scale: [1, 1, 0.5],
    })
    .mesh();
  return { body, pond, bank };
});

const createFish = (): Actor => {
  const parts = fishParts();
  const object = new Group();
  const body = parts.body.clone();
  const ground = new Group();
  ground.add(parts.pond.clone(), parts.bank.clone());
  object.add(body, ground);
  return {
    object,
    animate: (age, y) => {
      // The fish moves but its pond stays on the ground.
      ground.position.y = 0.03 - y;
      body.visible = y > -0.35;
      body.rotation.x = -Math.cos(age * 2.6) * 1.1;
      body.rotation.y = Math.sin(age * 14) * 0.15;
    },
  };
};

const fruitParts = once(() =>
  sculpt()
    .add(
      sphere,
      (_x, y) => blend(new Color(0xb3122a), new Color(0xff4b3a), y, -0.3, 0.35),
      { scale: [0.46, 0.43, 0.46] }
    )
    .add(rod, DARK_WOOD, {
      at: [0.03, 0.5, 0],
      turn: [0, 0, -0.2],
      scale: [0.035, 0.24, 0.035],
    })
    .add(sphere, 0x58b443, {
      at: [0.2, 0.55, 0],
      turn: [0, 0, 0.4],
      scale: [0.22, 0.04, 0.11],
    })
    .mesh()
);

const roastParts = once(() =>
  sculpt()
    .add(
      sphere,
      (_x, y) =>
        blend(new Color(0x8a3f14), new Color(0xd9822f), y, -0.25, 0.25),
      { at: [0, 0.1, 0], scale: [0.34, 0.38, 0.32] }
    )
    .add(rod, 0xfff3dc, { at: [0, -0.4, 0], scale: [0.06, 0.45, 0.06] })
    .add(sphere, 0xfff3dc, { at: [0.06, -0.62, 0], scale: 0.1 })
    .add(sphere, 0xfff3dc, { at: [-0.06, -0.62, 0], scale: 0.1 })
    .mesh()
);

const spinning = (mesh: Mesh): Actor => {
  const object = new Group();
  object.add(mesh.clone());
  return {
    object,
    animate: (age) => {
      object.rotation.set(0, age * 2.5, 0.2);
    },
  };
};

const projectileParts = {
  // A fire arrow: easy to see coming, and it fits a war on dragons.
  arrow: once(() => ({
    shaft: sculpt()
      .add(rod, 0x6b4a2c, {
        turn: [Math.PI / 2, 0, 0],
        scale: [0.035, 1.5, 0.035],
      })
      .add(cone, 0x9aa1a8, {
        at: [0, 0, 0.82],
        turn: [Math.PI / 2, 0, 0],
        scale: [0.07, 0.2, 0.07],
      })
      .add(box, 0xd9d2c0, { at: [0, 0, -0.62], scale: [0.2, 0.015, 0.26] })
      .add(box, 0xd9d2c0, { at: [0, 0, -0.62], scale: [0.015, 0.2, 0.26] })
      .mesh(),
    flame: new Mesh(new SphereGeometry(0.16, 10, 8), flame),
  })),
  boulder: once(() =>
    sculpt()
      .add(new SphereGeometry(0.6, 9, 7), 0x8c857b)
      .mesh(stoneMaterial)
  ),
  cannonball: once(() =>
    sculpt().add(sphere, 0x23272e, { scale: 0.5 }).mesh(metal)
  ),
};

export const createFood = (kind: FoodKind): Actor => {
  switch (kind) {
    case 'sheep':
      return createSheep();
    case 'fish':
      return createFish();
    case 'fruit':
      return spinning(fruitParts());
    case 'roast':
      return spinning(roastParts());
  }
};

export const createProjectile = (kind: ProjectileKind): Actor => {
  const object = new Group();
  if (kind === 'arrow') {
    const { shaft, flame: fire } = projectileParts.arrow();
    const flicker = fire.clone();
    flicker.position.z = 0.62;
    object.add(shaft.clone(), flicker);
    return {
      object,
      animate: (age) => {
        flicker.scale.set(1, 1, 1.6 + Math.sin(age * 40) * 0.4);
      },
    };
  }
  object.add(projectileParts[kind]().clone());
  return {
    object,
    animate: (age) => {
      object.rotation.x = age * 7;
    },
  };
};
