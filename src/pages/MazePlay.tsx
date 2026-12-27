import { useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MazeRunner } from '../components/maze/MazeRunner';
import { MazeScene3D } from '../components/maze/MazeScene3D';
import type { CharacterType, Difficulty } from '../lib/mazeUtils';
import { saveScore, formatTime, MAZE_CONFIGS, CHARACTERS } from '../lib/mazeUtils';

function parseDifficulty(raw: string | null): Difficulty {
    if (raw && raw in MAZE_CONFIGS) return raw as Difficulty;
    return 'medium';
}

function parseCharacter(raw: string | null): CharacterType {
    if (raw && raw in CHARACTERS) return raw as CharacterType;
    return 'ball';
}

function parseSize(raw: string | null, fallback: number): number {
    const parsed = Number.parseInt(raw || '', 10);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(5, Math.min(50, parsed));
}

export function MazePlay() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();

    // Sanitize URL query params so malformed links never crash the renderer
    const difficulty = parseDifficulty(searchParams.get('difficulty'));
    const size = parseSize(searchParams.get('size'), MAZE_CONFIGS[difficulty].size);
    const character = parseCharacter(searchParams.get('character'));
    const controlMode: 'tilt' | 'touch' = searchParams.get('controls') === 'touch' ? 'touch' : 'tilt';
    const viewMode: '2d' | '3d' = searchParams.get('view') === '3d' ? '3d' : '2d';

    const [runKey, setRunKey] = useState(0);
    const [showVictory, setShowVictory] = useState(false);
    const [completionTime, setCompletionTime] = useState(0);

    const handleComplete = useCallback((time: number) => {
        setCompletionTime(time);
        setShowVictory(true);
        saveScore(difficulty, time);
    }, [difficulty]);

    const handleBack = useCallback(() => {
        navigate('/maze');
    }, [navigate]);

    const handlePlayAgain = () => {
        setShowVictory(false);
        setRunKey((k) => k + 1);
    };

    const instanceKey = `${viewMode}-${size}-${difficulty}-${runKey}`;

    return (
        <div className="min-h-dvh flex flex-col" style={{ backgroundColor: 'var(--color-void)' }}>
            {viewMode === '3d' ? (
                <MazeScene3D
                    key={instanceKey}
                    size={size}
                    character={character}
                    controlMode={controlMode}
                    loopFactor={MAZE_CONFIGS[difficulty].loopFactor}
                    onComplete={handleComplete}
                    onBack={handleBack}
                />
            ) : (
                <MazeRunner
                    key={instanceKey}
                    size={size}
                    character={character}
                    controlMode={controlMode}
                    loopFactor={MAZE_CONFIGS[difficulty].loopFactor}
                    onComplete={handleComplete}
                    onBack={handleBack}
                />
            )}

            {/* Victory Modal */}
            {showVictory && (
                <div
                    className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4"
                    onClick={() => setShowVictory(false)}
                >
                    <div
                        className="bg-surface border border-elevated rounded-2xl p-6 sm:p-8 max-w-sm w-full text-center transition-transform duration-300"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="text-6xl mb-4">🎉</div>
                        <h2 className="text-2xl font-bold text-text mb-2">Maze Complete!</h2>
                        <div className="text-4xl font-mono font-bold text-cyan-400 mb-2">
                            {formatTime(completionTime)}
                        </div>
                        <p className="text-subtle mb-6">
                            {MAZE_CONFIGS[difficulty].description} maze with {CHARACTERS[character].emoji}
                        </p>
                        <div className="flex flex-col gap-3">
                            <button
                                onClick={handlePlayAgain}
                                className="w-full px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-cyan-400 text-void font-bold transition-all hover:shadow-lg"
                            >
                                🔄 New Maze
                            </button>
                            <button
                                onClick={handleBack}
                                className="w-full px-6 py-3 rounded-xl bg-elevated hover:bg-muted text-text font-medium transition-colors"
                            >
                                📋 Change Settings
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
