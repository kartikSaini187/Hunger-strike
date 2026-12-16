import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Group,
  LatheGeometry,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  BoxGeometry,
  AdditiveBlending,
} from 'three';
import type { Assets } from './assets';
import { sculpt } from './sculpt';

/**
 * The three enemy kinds, built to look like real medieval kit. Every enemy
 * faces +z, toward the dragon, and has a visible wind-up before each shot:
 * archers raise and draw their bows, the catapult winches its arm back and
 * the war balloon's cannon starts to glow.
 */

/** `windup` runs from 0 to 1 while the enemy gets ready to shoot. */
export type EnemyActor = {
  object: Group;
  animate: (age: number, windup: number) => void;
};

// Materials take their photo textures once the assets have loaded.
const timber = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
const cloth = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
const armour = new MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.38,
  metalness: 0.85,
});
const flesh = new MeshStandardMaterial({ vertexColors: true, roughness: 0.65 });
const flame = new MeshStandardMaterial({
  color: 0xff8a2a,
  emissive: 0xff5a10,
  emissiveIntensity: 3,
});

export const dressEnemies = (assets: Assets) => {
  const { planks, canvas } = assets.props;
  timber.map = planks.color;
  timber.normalMap = planks.normal;
  cloth.map = canvas.color;
  cloth.normalMap = canvas.normal;
  cloth.normalScale.set(0.7, 0.7);
  // The canvas photo is greyscale and fairly dark; lift it back to white
  // so the vertex colors show true.
  cloth.color.setScalar(1.9);
  for (const material of [timber, cloth]) material.needsUpdate = true;
};

const sphere = new SphereGeometry(1, 16, 12);
const dome = new SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const box = new BoxGeometry(1, 1, 1);
const rod = new CylinderGeometry(1, 1, 1, 10);
const cone = new ConeGeometry(1, 1, 12);

const SKIN = 0xc8987a;
const LEATHER = 0x4a3222;
const MAIL = 0x8d939b;
const TABARD = 0x8a1f26;
const GOLD = 0xc89b3c;
const ROPE = 0x8a7550;
const TIMBER = 0xc9b8a4;
const DARK_TIMBER = 0x7d6a58;

const hash = (x: number, y: number, z: number) => {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

/** A base color with patchy dirt and wear, so nothing looks brand new. */
const worn =
  (base: number, amount = 0.25, scale = 3) =>
  (x: number, y: number, z: number) => {
    const n = hash(
      Math.floor(x * scale),
      Math.floor(y * scale),
      Math.floor(z * scale)
    );
    return new Color(base).multiplyScalar(1 - amount * n);
  };

const UP = new Vector3(0, 1, 0);

/** Placement for a rod of `radius` running from `a` to `b`. */
const between = (
  a: [number, number, number],
  b: [number, number, number],
  radius: number
) => {
  const from = new Vector3(...a);
  const to = new Vector3(...b);
  const direction = to.clone().sub(from);
  const length = direction.length();
  const turn = new Euler().setFromQuaternion(
    new Quaternion().setFromUnitVectors(UP, direction.normalize())
  );
  const middle = from.add(to).multiplyScalar(0.5);
  return {
    at: [middle.x, middle.y, middle.z] as [number, number, number],
    turn: [turn.x, turn.y, turn.z] as [number, number, number],
    scale: [radius, length, radius] as [number, number, number],
  };
};

const once = <T>(build: () => T) => {
  let value: T | undefined;
  return () => (value ??= build());
};

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/* Soldiers ------------------------------------------------------------- */

const ARM_LENGTH = 0.62;

const soldierParts = once(() => {
  const body = sculpt(0.5)
    // Boots and trousers.
    .add(sphere, LEATHER, {
      at: [0.11, 0.07, 0.05],
      scale: [0.075, 0.07, 0.14],
    })
    .add(sphere, LEATHER, {
      at: [-0.11, 0.07, 0.05],
      scale: [0.075, 0.07, 0.14],
    })
    .add(rod, LEATHER, { at: [0.11, 0.2, 0.01], scale: [0.07, 0.22, 0.07] })
    .add(rod, LEATHER, { at: [-0.11, 0.2, 0.01], scale: [0.07, 0.22, 0.07] })
    .add(rod, worn(0x4b4436, 0.2), {
      at: [0.11, 0.58, 0],
      scale: [0.075, 0.58, 0.08],
    })
    .add(rod, worn(0x4b4436, 0.2), {
      at: [-0.11, 0.58, 0],
      scale: [0.075, 0.58, 0.08],
    })
    // Tabard skirt, belt and chest panel over the mail.
    .add(new CylinderGeometry(0.2, 0.28, 0.42, 14), worn(TABARD, 0.3), {
      at: [0, 0.94, 0],
    })
    .add(new TorusGeometry(0.205, 0.03, 6, 18), LEATHER, {
      at: [0, 1.08, 0],
      turn: [Math.PI / 2, 0, 0],
    })
    .add(box, GOLD, { at: [0, 1.08, 0.21], scale: [0.07, 0.06, 0.03] })
    .add(box, worn(TABARD, 0.3), {
      at: [0, 1.32, 0.17],
      scale: [0.3, 0.46, 0.05],
    })
    .add(box, worn(TABARD, 0.3), {
      at: [0, 1.32, -0.17],
      scale: [0.3, 0.46, 0.05],
    })
    .add(box, GOLD, {
      at: [0, 1.36, 0.2],
      turn: [0, 0, Math.PI / 4],
      scale: [0.09, 0.09, 0.02],
    })
    // Quiver on the back.
    .add(rod, worn(LEATHER, 0.3), {
      at: [-0.08, 1.33, -0.22],
      turn: [0.15, 0, 0.35],
      scale: [0.065, 0.55, 0.065],
    })
    .add(box, 0xe9e2d0, {
      at: [-0.2, 1.66, -0.26],
      turn: [0.15, 0, 0.35],
      scale: [0.12, 0.1, 0.03],
    })
    .add(box, 0xb02a2a, {
      at: [-0.15, 1.67, -0.2],
      turn: [0.15, 0, 0.35],
      scale: [0.03, 0.1, 0.12],
    })
    .mesh(cloth);

  const mail = sculpt(0.4)
    .add(new CylinderGeometry(0.21, 0.19, 0.56, 14), worn(MAIL, 0.35, 8), {
      at: [0, 1.3, 0],
    })
    .add(sphere, worn(MAIL, 0.35, 8), {
      at: [0.23, 1.5, 0],
      scale: [0.11, 0.1, 0.11],
    })
    .add(sphere, worn(MAIL, 0.35, 8), {
      at: [-0.23, 1.5, 0],
      scale: [0.11, 0.1, 0.11],
    })
    // Mail hood around the neck, then a kettle helmet with a wide brim.
    .add(new CylinderGeometry(0.1, 0.16, 0.14, 12), worn(MAIL, 0.35, 8), {
      at: [0, 1.62, 0],
    })
    .add(dome, worn(0x9aa1a8, 0.3, 6), {
      at: [0, 1.79, 0],
      scale: [0.135, 0.13, 0.14],
    })
    .add(new CylinderGeometry(1, 1, 0.018, 20), 0x8c939a, {
      at: [0, 1.79, 0.01],
      scale: [0.22, 1, 0.23],
    })
    .add(rod, 0x8c939a, { at: [0, 1.87, 0], scale: [0.012, 0.13, 0.15] })
    .mesh(armour);

  const head = sculpt()
    .add(sphere, SKIN, { at: [0, 1.73, 0.01], scale: [0.105, 0.125, 0.115] })
    .add(cone, SKIN, {
      at: [0, 1.73, 0.13],
      turn: [Math.PI / 2, 0, 0],
      scale: [0.022, 0.05, 0.03],
    })
    .add(box, 0x2a1d16, { at: [0, 1.76, 0.105], scale: [0.13, 0.02, 0.02] })
    .add(sphere, 0x4a3426, {
      at: [0, 1.66, 0.07],
      scale: [0.09, 0.06, 0.07],
    })
    .mesh(flesh);

  const arm = sculpt(0.4)
    .add(rod, worn(MAIL, 0.35, 8), {
      at: [0, -ARM_LENGTH * 0.45, 0],
      scale: [0.055, ARM_LENGTH * 0.9, 0.055],
    })
    .add(sphere, LEATHER, { at: [0, -ARM_LENGTH, 0], scale: 0.055 })
    .mesh(armour);

  // The bow in the bow hand's frame: along z, bending back toward the
  // shoulder (+y), which points the belly at the target when the arm is up.
  const hand = new Vector3(0, -ARM_LENGTH, 0);
  const bowPoints = [
    [0.3, -0.78],
    [0.13, -0.52],
    [0.02, -0.22],
    [0, 0],
    [0.02, 0.22],
    [0.13, 0.52],
    [0.3, 0.78],
  ].map(([y = 0, z = 0]) => new Vector3(0, y, z).add(hand));
  const bow = new Mesh(
    new TubeGeometry(new CatmullRomCurve3(bowPoints), 24, 0.024, 5),
    new MeshStandardMaterial({ color: 0x3b2618, roughness: 0.55 })
  );
  bow.castShadow = true;
  const tips = [bowPoints[0], bowPoints[bowPoints.length - 1]];
  return { body, mail, head, arm, bow, tips };
});

type Soldier = {
  object: Group;
  /** `raise` lifts the bow toward the dragon, `draw` pulls the string. */
  pose: (raise: number, draw: number) => void;
  /** For crew: swings both arms, as if turning a crank. */
  crank: (angle: number) => void;
};

const createSoldier = (withBow: boolean): Soldier => {
  const parts = soldierParts();
  const object = new Group();
  object.add(parts.body.clone(), parts.mail.clone(), parts.head.clone());

  const left = new Group();
  left.position.set(0.25, 1.47, 0.02);
  left.add(parts.arm.clone());
  const right = new Group();
  right.position.set(-0.25, 1.47, 0.02);
  right.add(parts.arm.clone());
  object.add(left, right);

  const tipA = parts.tips[0] ?? new Vector3();
  const tipB = parts.tips[1] ?? new Vector3();
  const nock = new Vector3();
  const string = new Line(
    new BufferGeometry().setFromPoints([tipA, nock, tipB]),
    new LineBasicMaterial({ color: 0xd9d1bd })
  );
  if (withBow) left.add(parts.bow.clone(), string);

  const direction = new Vector3();
  const hand = new Vector3();
  const restHand = new Vector3(-0.27, 1.47 - ARM_LENGTH, 0.1);
  const pointArm = (arm: Group, to: Vector3) => {
    direction.copy(to).sub(arm.position);
    const length = Math.max(0.01, direction.length());
    arm.quaternion.setFromUnitVectors(
      new Vector3(0, -1, 0),
      direction.normalize()
    );
    arm.scale.set(1, length / ARM_LENGTH, 1);
  };

  const pose = (raise: number, draw: number) => {
    // From hanging by the side to aiming a little above level.
    const elevation = -1.4 + raise * 1.75;
    left.quaternion.setFromUnitVectors(
      new Vector3(0, -1, 0),
      direction.set(0, Math.sin(elevation), Math.cos(elevation))
    );
    left.scale.set(1, 1, 1);

    // Pull the string back toward the chin.
    nock.set(0, -ARM_LENGTH + 0.3 + draw * 0.55, 0);
    const position = string.geometry.getAttribute('position');
    position.setXYZ(1, nock.x, nock.y, nock.z);
    position.needsUpdate = true;

    // The drawing hand follows the string once the bow is up.
    hand.copy(nock).applyQuaternion(left.quaternion).add(left.position);
    hand.lerpVectors(restHand, hand, raise);
    pointArm(right, hand);
  };

  const crank = (angle: number) => {
    for (const [arm, shift] of [
      [left, 0],
      [right, Math.PI],
    ] as const) {
      hand.set(
        arm.position.x * 0.6,
        1.05 + Math.sin(angle + shift) * 0.16,
        0.42 + Math.cos(angle + shift) * 0.16
      );
      pointArm(arm, hand);
    }
  };

  pose(0, 0);
  return { object, pose, crank };
};

/* Archer camp ---------------------------------------------------------- */

const campParts = once(() => {
  const tentPaint = (x: number, _y: number, z: number) => {
    const stripe = Math.floor(((Math.atan2(z, x) + Math.PI) / Math.PI) * 6);
    return new Color(stripe % 2 ? 0xd9ccaa : 0x9a2a2c).multiplyScalar(
      0.82 + 0.18 * hash(x * 3, 0, z * 3)
    );
  };
  const tent = sculpt(0.6)
    .add(new CylinderGeometry(1.3, 1.34, 1.1, 24, 1, true), tentPaint, {
      at: [-1.7, 0.55, -0.6],
    })
    .add(new ConeGeometry(1.5, 1.35, 24, 1, true), tentPaint, {
      at: [-1.7, 1.77, -0.6],
    })
    // Scalloped valance under the roof edge.
    .add(new CylinderGeometry(1.5, 1.5, 0.18, 24, 1, true), worn(GOLD, 0.2), {
      at: [-1.7, 1.02, -0.6],
    })
    .add(box, 0x24150f, { at: [-0.43, 0.5, -0.6], scale: [0.04, 0.95, 0.7] })
    // A banner on a tall pole.
    .add(new TorusGeometry(0.1, 0.03, 6, 12), worn(TABARD, 0.25), {
      at: [-1.7, 2.5, -0.6],
    });
  const wood = sculpt(2.4);
  // Palisade of sharpened logs behind the camp.
  for (let i = 0; i < 16; i++) {
    const z = -2.7 + i * 0.36;
    const tall = 1.7 + hash(i, 1, 2) * 0.5;
    const lean = (hash(i, 3, 4) - 0.5) * 0.08;
    wood
      .add(rod, worn(TIMBER, 0.3), {
        at: [-3.3, tall / 2, z],
        turn: [lean, 0, -0.06],
        scale: [0.15, tall, 0.15],
      })
      .add(cone, worn(DARK_TIMBER, 0.2), {
        at: [-3.3 - 0.01, tall + 0.18, z + lean * 2],
        turn: [lean, 0, -0.06],
        scale: [0.15, 0.36, 0.15],
      });
  }
  wood
    .add(box, DARK_TIMBER, {
      at: [-3.15, 1.1, -0.1],
      scale: [0.1, 0.16, 5.8],
    })
    // Barrels.
    .add(
      new LatheGeometry(
        [
          [0.0, 0],
          [0.3, 0],
          [0.36, 0.25],
          [0.38, 0.45],
          [0.36, 0.65],
          [0.3, 0.9],
          [0.0, 0.9],
        ].map(([x = 0, y = 0]) => new Vector2(x, y)),
        14
      ),
      worn(TIMBER, 0.2),
      { at: [-0.9, 0, 1.75] }
    )
    .add(
      new LatheGeometry(
        [
          [0.0, 0],
          [0.3, 0],
          [0.36, 0.25],
          [0.38, 0.45],
          [0.36, 0.65],
          [0.3, 0.9],
          [0.0, 0.9],
        ].map(([x = 0, y = 0]) => new Vector2(x, y)),
        14
      ),
      worn(TIMBER, 0.2),
      { at: [-1.6, 0, 2.05], scale: [0.9, 0.85, 0.9] }
    )
    // Banner pole and campfire logs.
    .add(rod, DARK_TIMBER, {
      at: [-0.2, 1.5, -2.3],
      scale: [0.05, 3, 0.05],
    })
    .add(rod, DARK_TIMBER, {
      at: [0.35, 0.12, -1.6],
      turn: [Math.PI / 2, 0.7, 0],
      scale: [0.08, 0.9, 0.08],
    })
    .add(rod, DARK_TIMBER, {
      at: [0.35, 0.14, -1.6],
      turn: [Math.PI / 2, -0.7, 0],
      scale: [0.08, 0.9, 0.08],
    });
  const metal = sculpt(0.4);
  for (const [x, z, s] of [
    [-0.9, 1.75, 1],
    [-1.6, 2.05, 0.85],
  ] as const) {
    for (const y of [0.18, 0.72]) {
      metal.add(new TorusGeometry(0.36 * s, 0.018, 4, 18), 0x3c3a38, {
        at: [x, y * s, z],
        turn: [Math.PI / 2, 0, 0],
      });
    }
  }
  const stones = sculpt();
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2;
    stones.add(sphere, worn(0x6f6a64, 0.35), {
      at: [0.35 + Math.sin(angle) * 0.5, 0.06, -1.6 + Math.cos(angle) * 0.5],
      turn: [angle, angle * 2, 0],
      scale: [0.15, 0.1, 0.13],
    });
  }
  const flag = sculpt(0.6)
    .add(box, worn(TABARD, 0.25), {
      at: [0, 0, 0.45],
      scale: [0.02, 0.6, 0.9],
    })
    .add(box, GOLD, {
      at: [0.012, 0, 0.45],
      turn: [Math.PI / 4, 0, 0],
      scale: [0.01, 0.22, 0.22],
    });
  return {
    tent: tent.mesh(cloth),
    wood: wood.mesh(timber),
    metal: metal.mesh(armour),
    stones: stones.mesh(flesh),
    flag: flag.mesh(cloth),
  };
});

const createCamp = (): EnemyActor => {
  const parts = campParts();
  const object = new Group();
  object.add(
    parts.tent.clone(),
    parts.wood.clone(),
    parts.metal.clone(),
    parts.stones.clone()
  );
  const flag = parts.flag.clone();
  flag.position.set(-0.2, 2.7, -2.3);
  const flames = [0, 1, 2].map((i) => {
    const mesh = new Mesh(cone, flame);
    mesh.position.set(0.35 + (i - 1) * 0.15, 0.3, -1.6 + (i % 2) * 0.1);
    return mesh;
  });
  const archers = [createSoldier(true), createSoldier(true)];
  archers[0]?.object.position.set(0.75, 0, 0.5);
  archers[1]?.object.position.set(0.2, 0, -0.6);
  object.add(flag, ...flames, ...archers.map((archer) => archer.object));
  return {
    object,
    animate: (age, windup) => {
      flag.rotation.y = Math.sin(age * 2.3) * 0.25;
      flames.forEach((mesh, i) => {
        const flicker = Math.sin(age * (13 + i * 4) + i * 2);
        mesh.scale.set(0.12, 0.45 + flicker * 0.12, 0.12);
      });
      archers.forEach((archer, i) => {
        // The second archer is a moment behind the first.
        const late = Math.max(0, windup - i * 0.12);
        archer.pose(smooth(0, 0.35, late), smooth(0.3, 0.95, late));
      });
    },
  };
};

/* Catapult (a mangonel) ------------------------------------------------ */

const ARM_REST = 0.62;
const ARM_COCKED = -1.3;
const PIVOT = new Vector3(0, 0.8, -0.45);

const catapultParts = once(() => {
  const frame = sculpt(2.4);
  for (const side of [-1, 1]) {
    const x = side * 0.75;
    frame
      .add(box, worn(TIMBER, 0.25), {
        at: [x, 0.6, 0],
        scale: [0.22, 0.24, 3.3],
      })
      .add(box, worn(TIMBER, 0.25), {
        at: [x, 1.0, 0.1],
        scale: [0.16, 0.16, 1.2],
      });
  }
  // A-frames that hold the stop bar the arm slams into.
  const beams = sculpt(2.4);
  for (const side of [-1, 1]) {
    const x = side * 0.75;
    for (const [a, b] of [
      [
        [x, 0.6, -0.2],
        [x, 2.05, 0.6],
      ],
      [
        [x, 0.6, 1.35],
        [x, 2.05, 0.6],
      ],
    ] as const) {
      beams.add(rod, worn(TIMBER, 0.25), between([...a], [...b], 0.1));
    }
  }
  frame
    .add(box, worn(DARK_TIMBER, 0.2), {
      at: [0, 2.05, 0.6],
      scale: [1.75, 0.22, 0.24],
    })
    .add(box, worn(TIMBER, 0.25), {
      at: [0, 0.6, 1.5],
      scale: [1.72, 0.2, 0.22],
    })
    .add(box, worn(TIMBER, 0.25), {
      at: [0, 0.6, -1.5],
      scale: [1.72, 0.2, 0.22],
    })
    // Winch at the back.
    .add(rod, DARK_TIMBER, {
      at: [0, 0.85, -1.45],
      turn: [0, 0, Math.PI / 2],
      scale: [0.12, 1.6, 0.12],
    });
  const wheels = sculpt(1.2);
  for (const side of [-1, 1]) {
    for (const z of [-1.15, 1.15]) {
      const x = side * 0.97;
      wheels.add(new CylinderGeometry(0.5, 0.5, 0.12, 18), worn(TIMBER, 0.3), {
        at: [x, 0.5, z],
        turn: [0, 0, Math.PI / 2],
      });
      for (let i = 0; i < 3; i++) {
        wheels.add(box, DARK_TIMBER, {
          at: [x + side * 0.07, 0.5, z],
          turn: [(i * Math.PI) / 3, 0, 0],
          scale: [0.04, 0.85, 0.07],
        });
      }
    }
  }
  const iron = sculpt(0.4);
  for (const side of [-1, 1]) {
    for (const z of [-1.15, 1.15]) {
      iron
        .add(new TorusGeometry(0.5, 0.035, 5, 24), 0x34312e, {
          at: [side * 0.97, 0.5, z],
          turn: [0, Math.PI / 2, 0],
        })
        .add(rod, 0x34312e, {
          at: [side * 1.05, 0.5, z],
          turn: [0, 0, Math.PI / 2],
          scale: [0.08, 0.12, 0.08],
        });
    }
  }
  const torsion = sculpt(0.5).add(rod, worn(ROPE, 0.3), {
    at: [PIVOT.x, PIVOT.y, PIVOT.z],
    turn: [0, 0, Math.PI / 2],
    scale: [0.2, 1.3, 0.2],
  });
  const arm = sculpt(2.4)
    .add(box, worn(DARK_TIMBER, 0.2), {
      at: [0, 1.2, 0],
      scale: [0.17, 2.5, 0.19],
    })
    .add(
      new SphereGeometry(1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      worn(TIMBER, 0.25),
      { at: [0, 2.52, 0.02], scale: [0.36, 0.28, 0.36] }
    );
  const stone = sculpt().add(
    new SphereGeometry(0.33, 8, 6),
    worn(0x7d776f, 0.4, 5),
    { at: [0, 2.6, 0.02] }
  );
  return {
    frame: frame.mesh(timber),
    beams: beams.mesh(timber),
    wheels: wheels.mesh(timber),
    iron: iron.mesh(armour),
    torsion: torsion.mesh(cloth),
    arm: arm.mesh(timber),
    stone: stone.mesh(flesh),
  };
});

const createCatapult = (): EnemyActor => {
  const parts = catapultParts();
  const object = new Group();
  object.add(
    parts.frame.clone(),
    parts.beams.clone(),
    parts.wheels.clone(),
    parts.iron.clone(),
    parts.torsion.clone()
  );
  const arm = new Group();
  arm.position.copy(PIVOT);
  const stone = parts.stone.clone();
  arm.add(parts.arm.clone(), stone);
  const crew = createSoldier(false);
  crew.object.position.set(0.25, 0, -1.95);
  object.add(arm, crew.object);

  let angle = ARM_REST;
  let lastAge = 0;
  let lastWindup = 0;
  let reloadTimer = 0;
  return {
    object,
    animate: (age, windup) => {
      const dt = Math.max(0, Math.min(0.1, age - lastAge));
      lastAge = age;
      // A drop in wind-up means the shot has just been thrown.
      if (windup < lastWindup - 0.3) reloadTimer = 0.5;
      lastWindup = windup;
      reloadTimer = Math.max(0, reloadTimer - dt);

      const target = ARM_REST + (ARM_COCKED - ARM_REST) * smooth(0, 1, windup);
      // Winching back is slow; the release is a snap.
      const rate = target > angle ? 28 : 9;
      angle += (target - angle) * Math.min(1, rate * dt);
      arm.rotation.x = angle;
      stone.visible = reloadTimer <= 0;
      crew.crank(windup > 0 ? age * 7 : 0);
    },
  };
};

/* War balloon ---------------------------------------------------------- */

const ENVELOPE_RADIUS = 1.75;
const ENVELOPE_LENGTH = 3.3;

const airshipParts = once(() => {
  const panels = (x: number, y: number, z: number) => {
    const around = (Math.atan2(y, x) + Math.PI) / (Math.PI * 2);
    const panel = Math.floor(around * 12);
    const base = new Color(panel % 2 ? 0xcbb68c : 0x7c2b26);
    // Darker seams where the panels are stitched.
    const seam = Math.abs(around * 12 - Math.round(around * 12)) < 0.06;
    const patch = hash(Math.floor(z * 1.2), panel, 7) > 0.88;
    if (patch) base.lerp(new Color(0x9b8a68), 0.6);
    return base.multiplyScalar(
      (seam ? 0.6 : 1) * (0.82 + 0.18 * hash(x * 4, y * 4, z * 4))
    );
  };
  const envelope = sculpt(0.7).add(new SphereGeometry(1, 96, 24), panels, {
    turn: [Math.PI / 2, 0, 0],
    scale: [ENVELOPE_RADIUS, ENVELOPE_LENGTH, ENVELOPE_RADIUS],
  });
  // Tail fins.
  for (let i = 0; i < 4; i++) {
    const turn = (i * Math.PI) / 2;
    envelope.add(box, worn(0x6d2723, 0.25), {
      at: [Math.sin(turn) * 0.9, Math.cos(turn) * 0.9, -2.95],
      turn: [0, 0, -turn],
      scale: [0.06, 1.3, 1.0],
    });
  }

  // Rope net: rings around the envelope and lines down to the gondola.
  const ropes = sculpt(0.5);
  for (const z of [-2.2, -1.1, 0, 1.1, 2.2]) {
    const r =
      ENVELOPE_RADIUS * Math.sqrt(1 - (z / ENVELOPE_LENGTH) ** 2) + 0.015;
    ropes.add(new TorusGeometry(r, 0.022, 4, 40), ROPE, { at: [0, 0, z] });
  }
  for (const x of [-0.5, 0.5]) {
    for (const z of [-1.05, 1.05]) {
      ropes.add(
        rod,
        ROPE,
        between([x, -2.0, z], [x * 2.2, -1.35, z * 1.5], 0.018)
      );
    }
  }

  const gondola = sculpt(2.4)
    .add(box, worn(TIMBER, 0.25), {
      at: [0, -2.35, 0],
      scale: [1.1, 0.62, 2.3],
    })
    .add(box, worn(TIMBER, 0.25), {
      at: [0, -2.35, 1.15],
      turn: [0, Math.PI / 4, 0],
      scale: [0.78, 0.62, 0.78],
    })
    .add(box, worn(DARK_TIMBER, 0.2), {
      at: [0, -2.02, 0.1],
      scale: [1.18, 0.08, 2.5],
    })
    // Propeller mount at the back.
    .add(box, DARK_TIMBER, { at: [0, -2.35, -1.35], scale: [0.14, 0.14, 0.5] });

  const iron = sculpt(0.4)
    .add(rod, 0x2c2e31, {
      at: [0, -1.9, 1.45],
      turn: [Math.PI / 2 + 0.12, 0, 0],
      scale: [0.13, 1.1, 0.13],
    })
    .add(new TorusGeometry(0.15, 0.04, 6, 14), 0x2c2e31, {
      at: [0, -1.96, 1.99],
      turn: [0.12, 0, 0],
    })
    .add(sphere, 0x2c2e31, { at: [0, -1.83, 0.9], scale: 0.17 });

  const propeller = sculpt(1.2)
    .add(box, worn(TIMBER, 0.2), { scale: [1.8, 0.2, 0.05] })
    .add(box, worn(TIMBER, 0.2), { scale: [0.2, 1.8, 0.05] })
    .add(sphere, DARK_TIMBER, { scale: 0.12 });
  return {
    envelope: envelope.mesh(cloth),
    ropes: ropes.mesh(cloth),
    gondola: gondola.mesh(timber),
    iron: iron.mesh(armour),
    propeller: propeller.mesh(timber),
  };
});

const createAirship = (): EnemyActor => {
  const parts = airshipParts();
  const object = new Group();
  object.add(
    parts.envelope.clone(),
    parts.ropes.clone(),
    parts.gondola.clone(),
    parts.iron.clone()
  );
  const blades = parts.propeller.clone();
  blades.position.set(0, -2.35, -1.62);
  const gunner = createSoldier(false);
  gunner.object.position.set(0, -2.66 - 0.35, 0.55);
  // A glow in the cannon's mouth warns that it is about to fire.
  const glow = new Mesh(
    sphere,
    new MeshBasicMaterial({
      color: 0xff7a20,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    })
  );
  glow.position.set(0, -1.96, 2.05);
  object.add(blades, gunner.object, glow);
  return {
    object,
    animate: (age, windup) => {
      blades.rotation.z = age * 16;
      object.rotation.z = Math.sin(age * 1.1) * 0.05;
      object.rotation.x = Math.sin(age * 0.8) * 0.03;
      const heat = smooth(0, 1, windup);
      glow.visible = heat > 0.02;
      glow.scale.setScalar(0.08 + heat * 0.32 + Math.sin(age * 30) * 0.03);
      if (glow.material instanceof MeshBasicMaterial) {
        glow.material.opacity = 0.35 + heat * 0.65;
      }
      gunner.crank(windup > 0 ? Math.PI * 0.5 : Math.PI * 1.5);
    },
  };
};

export const createEnemyActor = (
  kind: 'camp' | 'catapult' | 'airship'
): EnemyActor => {
  switch (kind) {
    case 'camp':
      return createCamp();
    case 'catapult':
      return createCatapult();
    case 'airship':
      return createAirship();
  }
};

/** Stone for thrown boulders, so they match the catapult's ammunition. */
export const stoneMaterial = flesh;
