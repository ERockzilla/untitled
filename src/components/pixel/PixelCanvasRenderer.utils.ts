import { seededRandom } from '../../lib/random';

/**
 * Generate pixel grid from address
 */
export function addressToPixels(
  address: string,
  size: number,
  colors: number
): number[][] {
  const prng = seededRandom(address);
  const grid: number[][] = [];

  for (let y = 0; y < size; y++) {
    const row: number[] = [];
    for (let x = 0; x < size; x++) {
      row.push(Math.floor(prng() * colors));
    }
    grid.push(row);
  }

  return grid;
}

/**
 * Convert pixel grid back to an address (for reverse lookup)
 * This creates a deterministic mapping from grid state to address
 */
export function pixelsToAddress(
  pixels: number[][],
  colors: number,
  addressLength: number = 64
): string {
  // Create a simple hash of the pixel data
  let hash = BigInt(0);
  const size = pixels.length;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Each pixel contributes to the hash
      hash = (hash * BigInt(colors) + BigInt(pixels[y][x])) % (BigInt(1) << BigInt(addressLength * 4));
    }
  }

  return hash.toString(16).padStart(addressLength, '0');
}
