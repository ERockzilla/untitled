import { seededRandom } from '../../lib/random';

// Voxel materials/colors (including empty = 0)
export const VOXEL_COLORS = [
  null, // empty
  '#ff3366', // red/pink
  '#00d4aa', // teal
  '#7c5cff', // purple
  '#ffcc00', // yellow
  '#00aaff', // blue
  '#ff6b35', // orange
];

export interface VoxelGrid {
  size: number;
  voxels: number[][][]; // 3D array of color indices
}

/**
 * Generate voxel grid from address
 */
export function addressToVoxels(address: string, size: number = 6): VoxelGrid {
  const prng = seededRandom(address);
  const voxels: number[][][] = [];

  for (let x = 0; x < size; x++) {
    const plane: number[][] = [];
    for (let y = 0; y < size; y++) {
      const row: number[] = [];
      for (let z = 0; z < size; z++) {
        // ~40% chance of being filled
        const filled = prng() < 0.4;
        const colorIndex = filled ? 1 + Math.floor(prng() * (VOXEL_COLORS.length - 1)) : 0;
        row.push(colorIndex);
      }
      plane.push(row);
    }
    voxels.push(plane);
  }

  return { size, voxels };
}
