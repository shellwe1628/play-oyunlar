/**
 * What an archer carries or is ringed by, apart from its clothes (looks.ts) and its weapon
 * (gear.ts): the shield-bearer's planted pavise, the healer's and the wizard's staffs, the lantern
 * knight's ward and the ring on a boss's weak spot. All of it lives in world space.
 */
import * as THREE from 'three';
import { PT } from '@sim/ragdoll';
import type { Archer } from '@sim/world';
import { PALETTE } from '@okcu/textures';
import { PX_PER_M, sx, sy } from '../../coords';
import { studio } from './looks';

interface Kit {
  steel: THREE.Material;
  gold: THREE.Material;
  dark: THREE.Material;
  wood: THREE.Material;
  glow: THREE.MeshBasicMaterial;
  geo: Map<string, THREE.BufferGeometry>;
}
let kit: Kit | null = null;

function getKit(renderer: THREE.WebGLRenderer): Kit {
  if (kit) return kit;
  const env = studio(renderer);
  const metal = (color: number, rough: number): THREE.Material => new THREE.MeshStandardMaterial({ color, metalness: 0.9, roughness: rough, envMap: env, envMapIntensity: 0.85 });
  kit = {
    steel: metal(0xb4bfd2, 0.34),
    gold: metal(0xffc24a, 0.32),
    dark: metal(0x59606e, 0.45),
    wood: new THREE.MeshLambertMaterial({ color: PALETTE.shieldWood, emissive: 0x24140a }),
    glow: new THREE.MeshBasicMaterial({ color: PALETTE.bossEye, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    geo: new Map(),
  };
  return kit;
}

function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const k = kit!;
  let g = k.geo.get(key);
  if (!g) {
    g = make();
    k.geo.set(key, g);
  }
  return g;
}

const mesh = (g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh => {
  const o = new THREE.Mesh(g, m);
  o.castShadow = true;
  return o;
};

export class Outfit {
  readonly group = new THREE.Group();
  private readonly k: Kit;
  private shield: THREE.Group | null = null;
  private ring: THREE.Mesh | null = null;
  private staff: THREE.Group | null = null;
  private ward: THREE.Mesh | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.k = getKit(renderer);
  }

  /** Equip for this archer (called when a puppet is assigned). `boss`: its head is ringed as the weak spot. */
  dress(a: Archer, boss: boolean): void {
    const k = this.k;
    this.group.clear();
    this.shield = this.ring = this.staff = this.ward = null;
    if (boss) {
      this.ring = new THREE.Mesh(
        geo('weakRing', () => new THREE.RingGeometry(0.93, 1, 48)),
        k.glow.clone(),
      );
      this.ring.renderOrder = 5;
      this.group.add(this.ring);
    }
    if (a.shield) {
      // a planted pavise: its length runs along local x (the two shield points); it is turned
      // about that axis so the camera sees some of its face, not only the edge
      const g = new THREE.Group();
      const face = new THREE.Group();
      face.rotation.x = -0.75;
      face.add(mesh(geo('pavise', () => new THREE.BoxGeometry(1, 12, 78).translate(0.5, 0, 0)), k.wood));
      for (const z of [-40, 40]) face.add(mesh(geo(`paviseRim${z}`, () => new THREE.BoxGeometry(1.04, 14, 5).translate(0.5, 0, z)), k.steel));
      for (const x of [0.02, 0.98]) face.add(mesh(geo(`paviseEnd${x}`, () => new THREE.BoxGeometry(0.05, 14, 85).translate(x, 0, 0)), k.steel));
      face.add(mesh(geo('paviseBoss', () => new THREE.SphereGeometry(13, 12, 8).scale(0.012, 0.9, 1).translate(0.5, 0, 0)), k.steel));
      g.add(face);
      this.shield = g;
      this.group.add(g);
    }
    if (a.type === 'healer' || a.type === 'mage') {
      // the sim casts from the staff's tip (world.ts staffTip)
      const mage = a.type === 'mage';
      const g = new THREE.Group();
      g.add(mesh(geo('staff', () => new THREE.CylinderGeometry(3.2, 3.8, 96, 7).translate(0, 4, 0)), mage ? k.dark : k.wood));
      const orb = mage ? (hexMat ??= new THREE.MeshBasicMaterial({ color: PALETTE.hex })) : (healMat ??= new THREE.MeshBasicMaterial({ color: PALETTE.heal }));
      g.add(mesh(geo('staffOrb', () => new THREE.SphereGeometry(10, 12, 9).translate(0, 56, 0)), orb));
      if (mage) {
        // a gold crescent cradling the hex
        g.add(mesh(geo('staffMoon', () => new THREE.TorusGeometry(13, 1.8, 6, 16, Math.PI * 1.2).rotateZ(Math.PI * 0.9).translate(0, 56, 0)), k.gold));
      }
      this.staff = g;
      this.group.add(g);
    }
    if (a.type === 'ward') {
      this.ward = new THREE.Mesh(
        geo('ward', () => new THREE.SphereGeometry(1, 20, 14)),
        wardMat ?? (wardMat = new THREE.MeshBasicMaterial({ color: PALETTE.wardGlow, transparent: true, opacity: 0.28, depthWrite: false })),
      );
      this.ward.renderOrder = 4;
      this.group.add(this.ward);
    }
  }

  update(a: Archer, vx: Float64Array, vy: Float64Array, t: number): void {
    const s = a.scale / PX_PER_M;
    if (this.shield && a.shield) {
      const b = a.shield;
      const dx = b.x[1]! - b.x[0]!;
      const dy = b.y[1]! - b.y[0]!;
      this.shield.position.set(sx(b.x[0]!), sy(b.y[0]!), 0);
      this.shield.rotation.z = Math.atan2(-dy, dx);
      this.shield.scale.set(Math.hypot(dx, dy) / PX_PER_M, 1 / PX_PER_M, 1 / PX_PER_M);
    }
    if (this.ring) {
      const k = (t * 1.3) % 1;
      this.ring.visible = a.alive;
      this.ring.position.set(sx(vx[PT.head]!), sy(vy[PT.head]!), 0.9 * a.scale);
      this.ring.scale.setScalar((30 + k * 26) * s);
      (this.ring.material as THREE.MeshBasicMaterial).opacity = 1 - k;
    }
    if (this.staff) {
      this.staff.position.set(sx(vx[PT.handF]!), sy(vy[PT.handF]!), 0);
      this.staff.rotation.z = a.alive ? -a.facing * 0.08 : Math.atan2(-(vy[PT.handF]! - vy[PT.elbowF]!), vx[PT.handF]! - vx[PT.elbowF]!) - Math.PI / 2;
      this.staff.scale.setScalar(s);
    }
    if (this.ward) {
      this.ward.visible = a.alive && a.wardUp;
      this.ward.position.set(sx((vx[PT.neck]! + vx[PT.pelvis]!) / 2), sy((vy[PT.neck]! + vy[PT.pelvis]!) / 2 - 22 * a.scale), 0);
      this.ward.scale.setScalar(70 * s * (1 + Math.sin(t * 3 + a.id) * 0.04));
    }
  }
}
let healMat: THREE.Material | null = null;
let hexMat: THREE.Material | null = null;
let wardMat: THREE.Material | null = null;
