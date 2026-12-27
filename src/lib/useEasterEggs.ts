import { useState, useEffect, useCallback, useRef } from 'react';

// Konami Code: ↑↑↓↓←→←→BA
const KONAMI_CODE = [
    'ArrowUp', 'ArrowUp',
    'ArrowDown', 'ArrowDown',
    'ArrowLeft', 'ArrowRight',
    'ArrowLeft', 'ArrowRight',
    'b', 'a'
];

interface EasterEggState {
    konamiActivated: boolean;
    rainbowMode: boolean;
    partyMode: boolean;
    secretsUnlocked: number;
}

export function useKonamiCode(onActivate: () => void) {
    const inputSequence = useRef<string[]>([]);
    const timeoutRef = useRef<number | null>(null);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Reset timeout - code must be entered within 5 seconds
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }
            timeoutRef.current = window.setTimeout(() => {
                inputSequence.current = [];
            }, 5000);

            inputSequence.current.push(e.key.toLowerCase());

            // Keep only the last N keys (length of Konami code)
            if (inputSequence.current.length > KONAMI_CODE.length) {
                inputSequence.current.shift();
            }

            // Check if sequence matches
            const normalizedInput = inputSequence.current.map(k => k.toLowerCase());
            const normalizedCode = KONAMI_CODE.map(k => k.toLowerCase());

            if (normalizedInput.length === normalizedCode.length &&
                normalizedInput.every((key, i) => key === normalizedCode[i])) {
                onActivate();
                inputSequence.current = [];
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            if (timeoutRef.current) clearTimeout(timeoutRef.current);
        };
    }, [onActivate]);
}

// Confetti cannon effect
export function launchConfetti(options?: {
    particleCount?: number;
    spread?: number;
    origin?: { x: number; y: number };
}) {
    const count = options?.particleCount || 100;
    const spread = options?.spread || 70;
    const originX = options?.origin?.x ?? 0.5;
    const originY = options?.origin?.y ?? 0.5;

    // Create confetti container if it doesn't exist
    let container = document.getElementById('confetti-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'confetti-container';
        container.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 9999;
      overflow: hidden;
    `;
        document.body.appendChild(container);
    }

    const colors = ['#f43f5e', '#06b6d4', '#8b5cf6', '#22c55e', '#eab308', '#f97316'];

    for (let i = 0; i < count; i++) {
        const confetti = document.createElement('div');
        const color = colors[Math.floor(Math.random() * colors.length)];
        const size = Math.random() * 10 + 5;
        const startX = window.innerWidth * originX;
        const startY = window.innerHeight * originY;

        confetti.style.cssText = `
      position: absolute;
      width: ${size}px;
      height: ${size}px;
      background: ${color};
      left: ${startX}px;
      top: ${startY}px;
      border-radius: ${Math.random() > 0.5 ? '50%' : '0'};
      opacity: 1;
      transform: rotate(${Math.random() * 360}deg);
    `;

        container.appendChild(confetti);

        // Animate the confetti
        const angle = (Math.random() * spread - spread / 2) * (Math.PI / 180) - Math.PI / 2;
        const velocity = Math.random() * 500 + 200;
        const vx = Math.cos(angle) * velocity;
        const vy = Math.sin(angle) * velocity;
        const gravity = 800;
        const rotationSpeed = (Math.random() - 0.5) * 720;

        let x = 0;
        let y = 0;
        let rotation = 0;
        let opacity = 1;
        let startTime: number | null = null;

        function animate(timestamp: number) {
            if (!startTime) startTime = timestamp;
            const elapsed = (timestamp - startTime) / 1000;

            x = vx * elapsed;
            y = vy * elapsed + 0.5 * gravity * elapsed * elapsed;
            rotation = rotationSpeed * elapsed;
            opacity = Math.max(0, 1 - elapsed / 2);

            confetti.style.transform = `translate(${x}px, ${y}px) rotate(${rotation}deg)`;
            confetti.style.opacity = String(opacity);

            if (opacity > 0 && elapsed < 3) {
                requestAnimationFrame(animate);
            } else {
                confetti.remove();
            }
        }

        requestAnimationFrame(animate);
    }

    // Clean up container after animation
    setTimeout(() => {
        if (container && container.children.length === 0) {
            container.remove();
        }
    }, 4000);
}

// Screen shake effect
export function screenShake(intensity: 'light' | 'medium' | 'heavy' = 'medium') {
    const root = document.documentElement;
    const duration = intensity === 'heavy' ? 500 : 300;

    root.style.animation = `shake-${intensity} ${duration}ms ease-in-out`;

    setTimeout(() => {
        root.style.animation = '';
    }, duration);
}

// Achievement toast notification
export function showAchievement(title: string, description: string, emoji: string = '🏆') {
    // Create toast container if it doesn't exist
    let container = document.getElementById('achievement-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'achievement-container';
        container.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      z-index: 10000;
      display: flex;
      flex-direction: column;
      gap: 10px;
      pointer-events: none;
    `;
        document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    const card = document.createElement('div');
    card.style.cssText = `
      background: linear-gradient(135deg, rgba(139, 92, 246, 0.95), rgba(6, 182, 212, 0.95));
      backdrop-filter: blur(10px);
      padding: 16px 20px;
      border-radius: 12px;
      box-shadow: 0 10px 40px rgba(0, 0, 0, 0.3);
      display: flex;
      align-items: center;
      gap: 12px;
      color: white;
      font-family: system-ui, sans-serif;
      transform: translateX(120%);
      animation: slideIn 0.5s ease-out forwards;
      max-width: 300px;
    `;

    const emojiSpan = document.createElement('span');
    emojiSpan.style.fontSize = '28px';
    emojiSpan.textContent = emoji;

    const textWrapper = document.createElement('div');

    const titleEl = document.createElement('div');
    titleEl.style.fontWeight = 'bold';
    titleEl.style.fontSize = '14px';
    titleEl.textContent = title;

    const descEl = document.createElement('div');
    descEl.style.fontSize = '12px';
    descEl.style.opacity = '0.9';
    descEl.textContent = description;

    textWrapper.appendChild(titleEl);
    textWrapper.appendChild(descEl);
    card.appendChild(emojiSpan);
    card.appendChild(textWrapper);
    toast.appendChild(card);

    container.appendChild(toast);

    // Haptic feedback
    if ('vibrate' in navigator) {
        navigator.vibrate([50, 30, 50]);
    }

    // Remove after delay
    setTimeout(() => {
        const inner = toast.firstElementChild as HTMLElement;
        if (inner) {
            inner.style.animation = 'slideOut 0.5s ease-in forwards';
        }
        setTimeout(() => toast.remove(), 500);
    }, 4000);
}

// Streak fire effect for UI elements
export function useStreakEffect(streak: number) {
    const flames = streak >= 3;

    const flameStyle = flames ? {
        animation: 'flame-glow 0.5s ease-in-out infinite alternate',
        filter: `drop-shadow(0 0 ${Math.min(streak * 2, 20)}px #f97316)`,
    } : {};

    return { flames, flameStyle };
}

// Combined easter egg hook
export function useEasterEggs() {
    const [state, setState] = useState<EasterEggState>({
        konamiActivated: false,
        rainbowMode: false,
        partyMode: false,
        secretsUnlocked: 0,
    });

    const activateKonami = useCallback(() => {
        setState(prev => ({
            ...prev,
            konamiActivated: true,
            secretsUnlocked: prev.secretsUnlocked + 1,
        }));

        launchConfetti({ particleCount: 200, spread: 100 });
        screenShake('heavy');
        showAchievement('🎮 KONAMI CODE!', 'You unlocked retro mode!', '👾');

        // Add retro theme class
        document.body.classList.add('retro-mode');
    }, []);

    const toggleRainbowMode = useCallback(() => {
        setState(prev => ({ ...prev, rainbowMode: !prev.rainbowMode }));
        if (!state.rainbowMode) {
            showAchievement('🌈 Rainbow Mode', 'Everything is colorful now!', '✨');
        }
        document.body.classList.toggle('rainbow-mode');
    }, [state.rainbowMode]);

    const triggerPartyMode = useCallback(() => {
        setState(prev => ({ ...prev, partyMode: true }));
        launchConfetti({ particleCount: 50 });

        // Party for 5 seconds
        const interval = setInterval(() => {
            launchConfetti({
                particleCount: 20,
                origin: { x: Math.random(), y: Math.random() * 0.5 }
            });
        }, 300);

        setTimeout(() => {
            clearInterval(interval);
            setState(prev => ({ ...prev, partyMode: false }));
        }, 5000);
    }, []);

    // Set up Konami code listener
    useKonamiCode(activateKonami);

    return {
        ...state,
        activateKonami,
        toggleRainbowMode,
        triggerPartyMode,
        launchConfetti,
        screenShake,
        showAchievement,
    };
}
