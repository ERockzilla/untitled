import { useMemo } from 'react';
import { TILE_PALETTE_16 } from '../../lib/palettes';
import { addressToTiles, type SymmetryMode, type Tile } from './TileRenderer.utils';
export type { TileType, SymmetryMode, Tile, TilePattern } from './TileRenderer.utils';

interface TileShapeProps {
  tile: Tile;
  x: number;
  y: number;
  cellSize: number;
}

function TileShape({ tile, x, y, cellSize }: TileShapeProps) {
  const { type, rotation, primaryColor, secondaryColor } = tile;
  const cx = x + cellSize / 2;
  const cy = y + cellSize / 2;
  const transform = `rotate(${rotation} ${cx} ${cy})`;
  
  switch (type) {
    case 'solid':
      return (
        <rect
          x={x}
          y={y}
          width={cellSize}
          height={cellSize}
          fill={primaryColor}
        />
      );
    
    case 'diagonal-split':
      return (
        <g transform={transform}>
          <polygon
            points={`${x},${y} ${x + cellSize},${y} ${x},${y + cellSize}`}
            fill={primaryColor}
          />
          <polygon
            points={`${x + cellSize},${y} ${x + cellSize},${y + cellSize} ${x},${y + cellSize}`}
            fill={secondaryColor}
          />
        </g>
      );
    
    case 'diagonal-split-reverse':
      return (
        <g transform={transform}>
          <polygon
            points={`${x},${y} ${x + cellSize},${y} ${x + cellSize},${y + cellSize}`}
            fill={primaryColor}
          />
          <polygon
            points={`${x},${y} ${x + cellSize},${y + cellSize} ${x},${y + cellSize}`}
            fill={secondaryColor}
          />
        </g>
      );
    
    case 'quarter-circle':
      return (
        <g transform={transform}>
          <rect x={x} y={y} width={cellSize} height={cellSize} fill={secondaryColor} />
          <path
            d={`M ${x} ${y} A ${cellSize} ${cellSize} 0 0 1 ${x + cellSize} ${y + cellSize} L ${x} ${y + cellSize} Z`}
            fill={primaryColor}
          />
        </g>
      );
    
    case 'quarter-circle-reverse':
      return (
        <g transform={transform}>
          <rect x={x} y={y} width={cellSize} height={cellSize} fill={secondaryColor} />
          <path
            d={`M ${x + cellSize} ${y} A ${cellSize} ${cellSize} 0 0 0 ${x} ${y + cellSize} L ${x} ${y} Z`}
            fill={primaryColor}
          />
        </g>
      );
    
    case 'stripes-h':
      return (
        <g transform={transform}>
          <rect x={x} y={y} width={cellSize} height={cellSize} fill={secondaryColor} />
          <rect x={x} y={y} width={cellSize} height={cellSize / 4} fill={primaryColor} />
          <rect x={x} y={y + cellSize / 2} width={cellSize} height={cellSize / 4} fill={primaryColor} />
        </g>
      );
    
    case 'stripes-v':
      return (
        <g transform={transform}>
          <rect x={x} y={y} width={cellSize} height={cellSize} fill={secondaryColor} />
          <rect x={x} y={y} width={cellSize / 4} height={cellSize} fill={primaryColor} />
          <rect x={x + cellSize / 2} y={y} width={cellSize / 4} height={cellSize} fill={primaryColor} />
        </g>
      );
    
    case 'checkerboard': {
      const half = cellSize / 2;
      return (
        <g transform={transform}>
          <rect x={x} y={y} width={half} height={half} fill={primaryColor} />
          <rect x={x + half} y={y} width={half} height={half} fill={secondaryColor} />
          <rect x={x} y={y + half} width={half} height={half} fill={secondaryColor} />
          <rect x={x + half} y={y + half} width={half} height={half} fill={primaryColor} />
        </g>
      );
    }
    
    default:
      return (
        <rect x={x} y={y} width={cellSize} height={cellSize} fill={primaryColor} />
      );
  }
}

interface TileRendererProps {
  address: string;
  size?: number;
  symmetry?: SymmetryMode;
  palette?: string[];
  className?: string;
}

export function TileRenderer({
  address,
  size = 8,
  symmetry = 'quad',
  palette = TILE_PALETTE_16,
  className = '',
}: TileRendererProps) {
  const pattern = useMemo(
    () => addressToTiles(address, size, symmetry, palette),
    [address, size, symmetry, palette]
  );

  const viewSize = 100;
  const cellSize = viewSize / size;

  return (
    <svg viewBox={`0 0 ${viewSize} ${viewSize}`} className={className}>
      {pattern.tiles.map((row, y) =>
        row.map((tile, x) => (
          <TileShape
            key={`${x}-${y}`}
            tile={tile}
            x={x * cellSize}
            y={y * cellSize}
            cellSize={cellSize}
          />
        ))
      )}
    </svg>
  );
}

/**
 * Mini preview version
 */
export function TilePreview({
  address,
  size = 8,
  symmetry = 'quad',
  palette = TILE_PALETTE_16,
}: {
  address: string;
  size?: number;
  symmetry?: SymmetryMode;
  palette?: string[];
}) {
  const pattern = useMemo(
    () => addressToTiles(address, size, symmetry, palette),
    [address, size, symmetry, palette]
  );

  const viewSize = 100;
  const cellSize = viewSize / size;

  return (
    <svg viewBox={`0 0 ${viewSize} ${viewSize}`} className="w-full h-full rounded">
      {pattern.tiles.map((row, y) =>
        row.map((tile, x) => (
          <TileShape
            key={`${x}-${y}`}
            tile={tile}
            x={x * cellSize}
            y={y * cellSize}
            cellSize={cellSize}
          />
        ))
      )}
    </svg>
  );
}

