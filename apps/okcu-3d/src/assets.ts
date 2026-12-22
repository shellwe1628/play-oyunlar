/**
 * Loads the archers' parts (public/assets/archer.glb, modelled by art/archer.py): one named part
 * per piece of body, face, costume and armour, in the reference pose of view/rig.ts. A part's
 * faces come grouped by colour slot; looks.ts paints the slots and joins parts into an archer.
 */
import type * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface PartPiece {
  /** the colour slot (a material name in the model file) */
  slot: string;
  /** position, normal, `_seg` (segment a, segment b, weight of b) and `_ao` */
  geometry: THREE.BufferGeometry;
}

export interface Assets {
  parts: ReadonlyMap<string, readonly PartPiece[]>;
}

export async function loadAssets(): Promise<Assets> {
  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}assets/archer.glb`);
  const parts = new Map<string, PartPiece[]>();
  for (const top of gltf.scene.children) {
    const pieces: PartPiece[] = [];
    top.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
      pieces.push({ slot: material.name, geometry: mesh.geometry });
    });
    parts.set(top.name, pieces);
  }
  return { parts };
}
