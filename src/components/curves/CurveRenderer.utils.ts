import { seededRandom } from '../../lib/random';
import type { PRNG } from '../../lib/random';
import { CURVE_PALETTE_32, GRADIENTS } from '../../lib/palettes';

export interface CurvePoint {
  x: number;
  y: number;
}

export interface BezierCurve {
  points: CurvePoint[]; // 4 control points for cubic bezier
  color: string;
  strokeWidth: number;
  opacity: number;
}

export interface CurveComposition {
  curves: BezierCurve[];
  background: string[];
}

/**
 * Generate a bezier curve from PRNG
 */
function decodeCurve(prng: PRNG, palette: string[]): BezierCurve {
  const points: CurvePoint[] = [];

  // Generate 4 control points
  for (let i = 0; i < 4; i++) {
    points.push({
      x: prng() * 100,
      y: prng() * 100,
    });
  }

  return {
    points,
    color: palette[Math.floor(prng() * palette.length)],
    strokeWidth: 2 + prng() * 6,
    opacity: 0.5 + prng() * 0.5,
  };
}

/**
 * Generate curve composition from address
 */
export function addressToCurves(
  address: string,
  palette: string[] = CURVE_PALETTE_32
): CurveComposition {
  const prng = seededRandom(address);

  // 2-5 curves per composition
  const curveCount = 2 + Math.floor(prng() * 4);

  // Pick a gradient background
  const gradientKeys = Object.keys(GRADIENTS) as (keyof typeof GRADIENTS)[];
  const bgKey = gradientKeys[Math.floor(prng() * gradientKeys.length)];
  const background = GRADIENTS[bgKey];

  // Generate curves
  const curves: BezierCurve[] = [];
  for (let i = 0; i < curveCount; i++) {
    curves.push(decodeCurve(prng, palette));
  }

  return { curves, background };
}

/**
 * Convert curve to SVG path d attribute
 */
export function curveToPath(curve: BezierCurve): string {
  const [p0, p1, p2, p3] = curve.points;
  return `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`;
}
