import { useMemo } from 'react';
import { CURVE_PALETTE_32 } from '../../lib/palettes';
import { addressToCurves, curveToPath } from './CurveRenderer.utils';
export type { CurvePoint, BezierCurve, CurveComposition } from './CurveRenderer.utils';

interface CurveRendererProps {
  address: string;
  palette?: string[];
  className?: string;
  animate?: boolean;
  showControlPoints?: boolean;
}

export function CurveRenderer({
  address,
  palette = CURVE_PALETTE_32,
  className = '',
  animate = false,
  showControlPoints = false,
}: CurveRendererProps) {
  const composition = useMemo(
    () => addressToCurves(address, palette),
    [address, palette]
  );

  const gradientId = `bg-gradient-${address.slice(0, 8)}`;

  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      style={{ overflow: 'visible' }}
    >
      <defs>
        {/* Background gradient */}
        <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
          {composition.background.map((color, i) => (
            <stop
              key={i}
              offset={`${(i / (composition.background.length - 1)) * 100}%`}
              stopColor={color}
            />
          ))}
        </linearGradient>
        
        {/* Glow filter */}
        <filter id="curve-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      
      {/* Background */}
      <rect width="100" height="100" fill={`url(#${gradientId})`} />
      
      {/* Curves */}
      {composition.curves.map((curve, index) => (
        <g key={index}>
          {/* Main curve */}
          <path
            d={curveToPath(curve)}
            stroke={curve.color}
            strokeWidth={curve.strokeWidth}
            strokeLinecap="round"
            fill="none"
            opacity={curve.opacity}
            filter="url(#curve-glow)"
            className={animate ? 'transition-all duration-700 ease-out' : ''}
            style={animate ? {
              strokeDasharray: 200,
              strokeDashoffset: 0,
              animation: `draw-curve 1s ease-out ${index * 0.2}s both`,
            } : undefined}
          />
          
          {/* Control points visualization */}
          {showControlPoints && (
            <>
              {/* Control lines */}
              <line
                x1={curve.points[0].x}
                y1={curve.points[0].y}
                x2={curve.points[1].x}
                y2={curve.points[1].y}
                stroke={curve.color}
                strokeWidth={0.5}
                opacity={0.3}
                strokeDasharray="2,2"
              />
              <line
                x1={curve.points[2].x}
                y1={curve.points[2].y}
                x2={curve.points[3].x}
                y2={curve.points[3].y}
                stroke={curve.color}
                strokeWidth={0.5}
                opacity={0.3}
                strokeDasharray="2,2"
              />
              
              {/* Control point dots */}
              {curve.points.map((point, i) => (
                <circle
                  key={i}
                  cx={point.x}
                  cy={point.y}
                  r={i === 0 || i === 3 ? 2 : 1.5}
                  fill={i === 0 || i === 3 ? curve.color : 'white'}
                  opacity={0.8}
                />
              ))}
            </>
          )}
        </g>
      ))}

    </svg>
  );
}

/**
 * Mini preview version
 */
export function CurvePreview({
  address,
  palette = CURVE_PALETTE_32,
}: {
  address: string;
  palette?: string[];
}) {
  const composition = useMemo(
    () => addressToCurves(address, palette),
    [address, palette]
  );

  const gradientId = `preview-bg-${address.slice(0, 8)}`;

  return (
    <svg viewBox="0 0 100 100" className="w-full h-full rounded">
      <defs>
        <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
          {composition.background.map((color, i) => (
            <stop
              key={i}
              offset={`${(i / (composition.background.length - 1)) * 100}%`}
              stopColor={color}
            />
          ))}
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill={`url(#${gradientId})`} />
      {composition.curves.map((curve, index) => (
        <path
          key={index}
          d={curveToPath(curve)}
          stroke={curve.color}
          strokeWidth={curve.strokeWidth}
          strokeLinecap="round"
          fill="none"
          opacity={curve.opacity}
        />
      ))}
    </svg>
  );
}

