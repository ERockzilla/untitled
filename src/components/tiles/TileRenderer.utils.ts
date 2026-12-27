import { seededRandom } from '../../lib/random';
import type { PRNG } from '../../lib/random';
import { TILE_PALETTE_16 } from '../../lib/palettes';

export type TileType =
  | 'solid'
  | 'diagonal-split'
  | 'diagonal-split-reverse'
  | 'quarter-circle'
  | 'quarter-circle-reverse'
  | 'stripes-h'
  | 'stripes-v'
  | 'checkerboard';

export type SymmetryMode = 'none' | 'horizontal' | 'vertical' | 'quad';

export interface Tile {
  type: TileType;
  rotation: number; // 0, 90, 180, 270
  primaryColor: string;
  secondaryColor: string;
}

export interface TilePattern {
  tiles: Tile[][];
  size: number;
}

const TILE_TYPES: TileType[] = [
  'solid',
  'diagonal-split',
  'diagonal-split-reverse',
  'quarter-circle',
  'quarter-circle-reverse',
  'stripes-h',
  'stripes-v',
  'checkerboard',
];

/**
 * Generate a single tile from PRNG
 */
function decodeTile(prng: PRNG, palette: string[]): Tile {
  return {
    type: TILE_TYPES[Math.floor(prng() * TILE_TYPES.length)],
    rotation: Math.floor(prng() * 4) * 90,
    primaryColor: palette[Math.floor(prng() * palette.length)],
    secondaryColor: palette[Math.floor(prng() * palette.length)],
  };
}

/**
 * Apply symmetry to a grid
 */
function applySymmetry(tiles: Tile[][], symmetry: SymmetryMode): Tile[][] {
  const size = tiles.length;
  const result: Tile[][] = tiles.map(row => [...row]);

  if (symmetry === 'none') {
    return result;
  }

  if (symmetry === 'horizontal' || symmetry === 'quad') {
    // Mirror horizontally
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < Math.floor(size / 2); x++) {
        result[y][size - 1 - x] = { ...result[y][x] };
      }
    }
  }

  if (symmetry === 'vertical' || symmetry === 'quad') {
    // Mirror vertically
    for (let y = 0; y < Math.floor(size / 2); y++) {
      for (let x = 0; x < size; x++) {
        result[size - 1 - y][x] = { ...result[y][x] };
      }
    }
  }

  return result;
}

/**
 * Generate tile pattern from address
 */
export function addressToTiles(
  address: string,
  size: number = 8,
  symmetry: SymmetryMode = 'quad',
  palette: string[] = TILE_PALETTE_16
): TilePattern {
  const prng = seededRandom(address);

  const tiles: Tile[][] = [];
  for (let y = 0; y < size; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < size; x++) {
      row.push(decodeTile(prng, palette));
    }
    tiles.push(row);
  }

  return {
    tiles: applySymmetry(tiles, symmetry),
    size,
  };
}
