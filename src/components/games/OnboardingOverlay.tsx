import { useState, useCallback } from 'react';
import type { OnboardingHint } from './OnboardingOverlay.utils';

interface OnboardingOverlayProps {
    gameId: string;
    hints: readonly OnboardingHint[];
    onDismiss?: () => void;
}

/**
 * First-time onboarding overlay that shows how to play.
 * Stores "seen" state in localStorage so it only shows once per game.
 */
export function OnboardingOverlay({ gameId, hints, onDismiss }: OnboardingOverlayProps) {
    const storageKey = `onboarding_seen_${gameId}`;
    const [isVisible, setIsVisible] = useState(() => !localStorage.getItem(storageKey));
    const [currentHint, setCurrentHint] = useState(0);

    const dismiss = useCallback(() => {
        localStorage.setItem(storageKey, 'true');
        setIsVisible(false);
        onDismiss?.();
    }, [storageKey, onDismiss]);

    const nextHint = useCallback(() => {
        if (currentHint < hints.length - 1) {
            setCurrentHint(c => c + 1);
        } else {
            dismiss();
        }
    }, [currentHint, hints.length, dismiss]);

    if (!isVisible || hints.length === 0) return null;

    const hint = hints[currentHint];

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-overlay-fade">
            <div className="w-full max-w-sm bg-elevated rounded-2xl p-6 shadow-2xl border border-muted animate-scale-in">
                {/* Progress dots */}
                {hints.length > 1 && (
                    <div className="flex justify-center gap-2 mb-4">
                        {hints.map((_, i) => (
                            <div
                                key={i}
                                className={`w-2 h-2 rounded-full transition-colors ${i === currentHint ? 'bg-accent' : 'bg-muted'
                                    }`}
                            />
                        ))}
                    </div>
                )}

                {/* Icon */}
                <div className="text-5xl text-center mb-4">{hint.icon}</div>

                {/* Title */}
                <h3 className="text-xl font-bold text-text text-center mb-2">
                    {hint.title}
                </h3>

                {/* Description */}
                <p className="text-subtle text-center mb-6">
                    {hint.description}
                </p>

                {/* Action buttons */}
                <div className="flex gap-3">
                    <button
                        onClick={dismiss}
                        className="flex-1 px-4 py-3 rounded-xl bg-surface text-subtle hover:bg-muted transition-colors text-sm font-medium"
                    >
                        Skip
                    </button>
                    <button
                        onClick={nextHint}
                        className="flex-1 px-4 py-3 rounded-xl bg-accent text-void hover:bg-accent/90 transition-colors text-sm font-medium"
                    >
                        {currentHint < hints.length - 1 ? 'Next' : 'Got it!'}
                    </button>
                </div>
            </div>
        </div>
    );
}
