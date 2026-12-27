import { seededRandom } from '../../lib/random';
import type { PRNG } from '../../lib/random';
import { GEO_PALETTE_64 } from '../../lib/palettes';

export type ShapeType = 'circle' | 'rect' | 'triangle' | 'ellipse' | 'line';

export interface Shape {
  type: ShapeType;
  x: number;
  y: number;
  size: number;
  rotation: number;
  color: string;
  opacity: number;
}

export interface Composition {
  shapes: Shape[];
  background: string;
}

const SHAPE_TYPES: ShapeType[] = ['circle', 'rect', 'triangle', 'ellipse', 'line'];

/**
 * Decode a shape from PRNG
 */
function decodeShape(prng: PRNG, palette: string[]): Shape {
  return {
    type: SHAPE_TYPES[Math.floor(prng() * SHAPE_TYPES.length)],
    x: prng() * 100,
    y: prng() * 100,
    size: 5 + prng() * 40,
    rotation: prng() * 360,
    color: palette[Math.floor(prng() * palette.length)],
    opacity: 0.3 + prng() * 0.7,
  };
}

/**
 * Generate composition from address
 */
export function addressToComposition(
  address: string,
  palette: string[] = GEO_PALETTE_64
): Composition {
  const prng = seededRandom(address);

  // 3-7 shapes per composition
  const shapeCount = 3 + Math.floor(prng() * 5);

  // Background color
  const bgIndex = Math.floor(prng() * 8); // First 8 colors are dark
  const background = palette[bgIndex];

  // Generate shapes
  const shapes: Shape[] = [];
  for (let i = 0; i < shapeCount; i++) {
    shapes.push(decodeShape(prng, palette));
  }

  return { shapes, background };
}
