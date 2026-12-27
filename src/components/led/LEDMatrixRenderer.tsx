import { useMemo, useEffect, useState } from 'react';
import { seededRandom } from '../../lib/random';
import {
  LED_COLORS,
  addressToLEDMatrix,
  textToLEDMatrix,
  type LEDShape,
  type AnimationMode,
  type LEDState,
  type LEDMatrix,
} from './LEDMatrixRenderer.utils';
export type { LEDShape, AnimationMode, LEDState, LEDMatrix } from './LEDMatrixRenderer.utils';

interface LEDMatrixRendererProps {
  matrix: LEDMatrix;
  ledShape?: LEDShape;
  ledSize?: number;
  gap?: number;
  showGlow?: boolean;
  className?: string;
}

export function LEDMatrixRenderer({
  matrix,
  ledShape = 'circle',
  ledSize = 12,
  gap = 2,
  showGlow = true,
  className = '',
}: LEDMatrixRendererProps) {
  const cellSize = ledSize + gap;
  const viewWidth = matrix.width * cellSize;
  const viewHeight = matrix.height * cellSize;

  return (
    <svg
      viewBox={`0 0 ${viewWidth} ${viewHeight}`}
      className={className}
      style={{ backgroundColor: '#0a0a0a' }}
    >
      <defs>
        {showGlow && (
          <filter id="led-glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        )}
      </defs>
      
      {/* Background panel */}
      <rect
        width={viewWidth}
        height={viewHeight}
        fill="#111"
        rx="4"
      />
      
      {/* LEDs */}
      {matrix.leds.map((row, y) =>
        row.map((led, x) => {
          const cx = x * cellSize + cellSize / 2;
          const cy = y * cellSize + cellSize / 2;
          const r = ledSize / 2 - 1;
          
          const style = {
            fill: led.on ? led.color : '#222',
            opacity: led.on ? led.brightness : 0.3,
            filter: led.on && showGlow ? 'url(#led-glow)' : undefined,
          };
          
          if (ledShape === 'circle') {
            return (
              <circle
                key={`${x}-${y}`}
                cx={cx}
                cy={cy}
                r={r}
                {...style}
              />
            );
          } else if (ledShape === 'rounded') {
            return (
              <rect
                key={`${x}-${y}`}
                x={cx - r}
                y={cy - r}
                width={r * 2}
                height={r * 2}
                rx={r * 0.3}
                {...style}
              />
            );
          } else {
            return (
              <rect
                key={`${x}-${y}`}
                x={cx - r}
                y={cy - r}
                width={r * 2}
                height={r * 2}
                {...style}
              />
            );
          }
        })
      )}
    </svg>
  );
}

/**
 * Animated LED Matrix with scrolling/effects
 */
interface AnimatedLEDMatrixProps {
  address: string;
  width?: number;
  height?: number;
  text?: string;
  textColor?: string;
  animation?: AnimationMode;
  speed?: number;
  ledShape?: LEDShape;
  showGlow?: boolean;
  colors?: string[];
  className?: string;
}

export function AnimatedLEDMatrix({
  address,
  width = 32,
  height = 8,
  text,
  textColor = '#00ff00',
  animation = 'static',
  speed = 100,
  ledShape = 'circle',
  showGlow = true,
  colors = LED_COLORS,
  className = '',
}: AnimatedLEDMatrixProps) {
  const [offset, setOffset] = useState(0);
  const [randomState, setRandomState] = useState(0);
  
  // Generate base matrix
  const baseMatrix = useMemo(() => {
    if (text) {
      return textToLEDMatrix(text, height, textColor);
    }
    return addressToLEDMatrix(address, width, height, colors);
  }, [address, width, height, text, textColor, colors]);
  
  // Animation loop
  useEffect(() => {
    if (animation === 'static') return;
    
    const interval = setInterval(() => {
      if (animation === 'scroll-left' || animation === 'scroll-right') {
        setOffset(prev => prev + 1);
      } else if (animation === 'rain' || animation === 'random') {
        setRandomState(prev => prev + 1);
      } else if (animation === 'pulse') {
        setOffset(prev => prev + 1);
      }
    }, speed);
    
    return () => clearInterval(interval);
  }, [animation, speed]);
  
  // Apply animation to matrix
  const displayMatrix = useMemo(() => {
    if (animation === 'static') {
      // For static, pad or clip to fit display width
      const leds: LEDState[][] = [];
      for (let y = 0; y < height; y++) {
        const row: LEDState[] = [];
        for (let x = 0; x < width; x++) {
          if (baseMatrix.leds[y] && baseMatrix.leds[y][x]) {
            row.push(baseMatrix.leds[y][x]);
          } else {
            row.push({ on: false, color: '#111', brightness: 0.1 });
          }
        }
        leds.push(row);
      }
      return { width, height, leds };
    }
    
    if (animation === 'scroll-left' || animation === 'scroll-right') {
      const totalWidth = baseMatrix.width + width;
      const leds: LEDState[][] = [];
      
      for (let y = 0; y < height; y++) {
        const row: LEDState[] = [];
        for (let x = 0; x < width; x++) {
          let srcX: number;
          if (animation === 'scroll-left') {
            srcX = (x + offset) % totalWidth - width;
          } else {
            srcX = baseMatrix.width - 1 - ((x + offset) % totalWidth);
          }
          
          if (srcX >= 0 && srcX < baseMatrix.width && baseMatrix.leds[y]) {
            row.push(baseMatrix.leds[y][srcX]);
          } else {
            row.push({ on: false, color: '#111', brightness: 0.1 });
          }
        }
        leds.push(row);
      }
      return { width, height, leds };
    }
    
    if (animation === 'rain') {
      const leds: LEDState[][] = [];
      
      for (let y = 0; y < height; y++) {
        const row: LEDState[] = [];
        for (let x = 0; x < width; x++) {
          const dropY = ((randomState + x * 3) % (height * 2)) - height;
          const inDrop = y >= dropY && y < dropY + 3;
          const brightness = inDrop ? 1 - (y - dropY) * 0.3 : 0;
          
          row.push({
            on: brightness > 0,
            color: colors[x % colors.length],
            brightness: Math.max(0.1, brightness),
          });
        }
        leds.push(row);
      }
      return { width, height, leds };
    }
    
    if (animation === 'pulse') {
      const pulse = Math.sin(offset * 0.1) * 0.3 + 0.7;
      const leds: LEDState[][] = baseMatrix.leds.map(row =>
        row.map(led => ({
          ...led,
          brightness: led.on ? led.brightness * pulse : led.brightness,
        }))
      );
      return { ...baseMatrix, leds };
    }
    
    if (animation === 'random') {
      const prng = seededRandom(address + randomState);
      const leds: LEDState[][] = [];
      
      for (let y = 0; y < height; y++) {
        const row: LEDState[] = [];
        for (let x = 0; x < width; x++) {
          row.push({
            on: prng() > 0.5,
            color: colors[Math.floor(prng() * colors.length)],
            brightness: 0.5 + prng() * 0.5,
          });
        }
        leds.push(row);
      }
      return { width, height, leds };
    }
    
    return baseMatrix;
  }, [baseMatrix, animation, offset, randomState, width, height, address, colors]);
  
  return (
    <LEDMatrixRenderer
      matrix={displayMatrix}
      ledShape={ledShape}
      showGlow={showGlow}
      className={className}
    />
  );
}

/**
 * Mini preview version
 */
export function LEDMatrixPreview({
  address,
  width = 16,
  height = 8,
}: {
  address: string;
  width?: number;
  height?: number;
}) {
  const matrix = useMemo(
    () => addressToLEDMatrix(address, width, height),
    [address, width, height]
  );
  
  return (
    <LEDMatrixRenderer
      matrix={matrix}
      ledShape="circle"
      ledSize={6}
      gap={1}
      showGlow={false}
      className="w-full h-full rounded"
    />
  );
}

