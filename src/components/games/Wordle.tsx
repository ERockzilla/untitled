import { useState, useEffect, useCallback, useRef } from 'react';
import { getDailyWord, getRandomWord } from '../../lib/wordleWords';
import { launchConfetti, showAchievement, screenShake } from '../../lib/useEasterEggs';
import { hapticFeedback } from '../../lib/useTouchControls';

interface WordleProps {
    mode?: 'daily' | 'random';
    onComplete?: (won: boolean, attempts: number) => void;
}

type LetterState = 'correct' | 'present' | 'absent' | 'empty' | 'tbd';

interface GuessLetter {
    letter: string;
    state: LetterState;
}

const WORD_LENGTH = 5;
const MAX_GUESSES = 6;

const KEYBOARD_ROWS = [
    ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
    ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
    ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', '⌫'],
];

function evaluateGuess(guess: string, target: string): LetterState[] {
    const result: LetterState[] = Array(WORD_LENGTH).fill('absent');
    const targetLetters = target.split('');
    const guessLetters = guess.split('');

    // First pass: mark correct letters
    for (let i = 0; i < WORD_LENGTH; i++) {
        if (guessLetters[i] === targetLetters[i]) {
            result[i] = 'correct';
            targetLetters[i] = ''; // Mark as used
            guessLetters[i] = ''; // Mark as matched
        }
    }

    // Second pass: mark present letters
    for (let i = 0; i < WORD_LENGTH; i++) {
        if (guessLetters[i] !== '') {
            const targetIndex = targetLetters.indexOf(guessLetters[i]);
            if (targetIndex !== -1) {
                result[i] = 'present';
                targetLetters[targetIndex] = ''; // Mark as used
            }
        }
    }

    return result;
}

export function Wordle({ mode = 'random', onComplete }: WordleProps) {
    // The parent remounts this component (via key) when the mode changes.
    const [targetWord, setTargetWord] = useState(() =>
        mode === 'daily' ? getDailyWord() : getRandomWord()
    );
    const [guesses, setGuesses] = useState<GuessLetter[][]>([]);
    const [currentGuess, setCurrentGuess] = useState('');
    const [gameState, setGameState] = useState<'playing' | 'won' | 'lost'>('playing');
    const [keyboardState, setKeyboardState] = useState<Record<string, LetterState>>({});
    const [shake, setShake] = useState(false);
    const [message, setMessage] = useState('');
    const [revealRow, setRevealRow] = useState(-1);

    // Input bookkeeping lives in refs so key handlers always see the latest values,
    // even when several key events arrive before React re-renders. Without this a
    // fast typist could queue hidden extra letters and get a bogus "Not enough letters".
    const targetRef = useRef(targetWord);
    const guessRef = useRef('');
    const guessCountRef = useRef(0);
    const revealingRef = useRef(false);
    const finishedRef = useRef(false);
    const gameIdRef = useRef(0);

    // Color-blind mode for accessibility (stores in localStorage)
    const [colorBlindMode, setColorBlindMode] = useState(() => {
        if (typeof window !== 'undefined') {
            return localStorage.getItem('wordle_colorblind') === 'true';
        }
        return false;
    });

    // Save color-blind preference
    const toggleColorBlind = useCallback(() => {
        setColorBlindMode(prev => {
            const newValue = !prev;
            localStorage.setItem('wordle_colorblind', String(newValue));
            return newValue;
        });
    }, []);

    // Initialize game
    const newGame = useCallback((gameMode: 'daily' | 'random') => {
        const word = gameMode === 'daily' ? getDailyWord() : getRandomWord();
        targetRef.current = word;
        guessRef.current = '';
        guessCountRef.current = 0;
        revealingRef.current = false;
        finishedRef.current = false;
        gameIdRef.current += 1;
        setTargetWord(word);
        setGuesses([]);
        setCurrentGuess('');
        setGameState('playing');
        setKeyboardState({});
        setMessage('');
        setRevealRow(-1);
    }, []);

    // Update keyboard state after guess
    const updateKeyboard = useCallback((guess: string, states: LetterState[]) => {
        setKeyboardState(prev => {
            const newState = { ...prev };
            for (let i = 0; i < guess.length; i++) {
                const letter = guess[i];
                const state = states[i];
                // Only upgrade state (absent -> present -> correct)
                if (!newState[letter] ||
                    (newState[letter] === 'absent' && state !== 'absent') ||
                    (newState[letter] === 'present' && state === 'correct')) {
                    newState[letter] = state;
                }
            }
            return newState;
        });
    }, []);

    // Submit guess
    const submitGuess = useCallback(() => {
        // Ignore Enter while the previous row is still flipping
        if (revealingRef.current) return;

        const guess = guessRef.current;
        if (guess.length !== WORD_LENGTH) {
            setMessage('Not enough letters');
            setShake(true);
            setTimeout(() => setShake(false), 300);
            return;
        }

        const target = targetRef.current;
        const gameId = gameIdRef.current;
        const attempts = guessCountRef.current + 1;
        const won = guess === target;
        const lost = !won && attempts >= MAX_GUESSES;
        const states = evaluateGuess(guess, target);
        const newGuess: GuessLetter[] = guess.split('').map((letter, i) => ({
            letter,
            state: states[i],
        }));

        guessCountRef.current = attempts;
        guessRef.current = '';
        revealingRef.current = true;
        if (won || lost) finishedRef.current = true;

        setGuesses(prev => [...prev, newGuess]);
        setRevealRow(attempts - 1);
        setCurrentGuess('');
        setMessage('');

        // Update keyboard after animation
        setTimeout(() => {
            // A new game was started while this row was revealing
            if (gameIdRef.current !== gameId) return;

            revealingRef.current = false;
            updateKeyboard(guess, states);
            setRevealRow(-1);

            // Check win/lose with celebrations!
            if (won) {
                setGameState('won');
                hapticFeedback('heavy');
                launchConfetti({ particleCount: 200, spread: 100 });

                // Different achievements based on attempts
                if (attempts === 1) {
                    showAchievement('GENIUS!', 'First try!', '🧠');
                } else if (attempts === 2) {
                    showAchievement('Magnificent!', 'Got it in 2!', '🌟');
                } else if (attempts <= 4) {
                    showAchievement('Great!', `Solved in ${attempts} tries!`, '✨');
                } else {
                    showAchievement('Phew!', 'Close one!', '😅');
                }

                onComplete?.(true, attempts);
            } else if (lost) {
                setGameState('lost');
                screenShake('medium');
                setMessage(`The word was ${target}`);
                onComplete?.(false, MAX_GUESSES);
            }
        }, WORD_LENGTH * 300 + 200);
    }, [updateKeyboard, onComplete]);

    // Handle keyboard input (on-screen and physical)
    const handleKey = useCallback((key: string) => {
        if (finishedRef.current) return;

        if (key === 'ENTER') {
            submitGuess();
        } else if (key === '⌫' || key === 'BACKSPACE') {
            guessRef.current = guessRef.current.slice(0, -1);
            setCurrentGuess(guessRef.current);
            setMessage('');
        } else if (/^[A-Z]$/i.test(key) && guessRef.current.length < WORD_LENGTH) {
            guessRef.current += key.toUpperCase();
            setCurrentGuess(guessRef.current);
            setMessage('');
        }
    }, [submitGuess]);

    // Physical keyboard
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Security: Ignore keyboard events when focus is in input fields
            // This prevents password/form input from leaking to the game board
            if (e.target instanceof HTMLInputElement ||
                e.target instanceof HTMLTextAreaElement ||
                (e.target instanceof HTMLElement && e.target.isContentEditable)) {
                return;
            }
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            // Let Enter activate a focused button or link instead of also submitting a guess
            if (e.key === 'Enter' && (e.repeat || e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)) {
                return;
            }
            handleKey(e.key.toUpperCase());
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleKey]);

    // Get background color for letter state
    const getStateColor = (state: LetterState): string => {
        switch (state) {
            case 'correct': return 'bg-green-500';
            case 'present': return 'bg-yellow-500';
            case 'absent': return 'bg-gray-600';
            default: return 'bg-transparent';
        }
    };

    // Render board rows
    const renderBoard = () => {
        const rows = [];

        for (let i = 0; i < MAX_GUESSES; i++) {
            const guess = guesses[i];
            const isCurrentRow = i === guesses.length;
            const isRevealing = i === revealRow;

            const cells = [];
            for (let j = 0; j < WORD_LENGTH; j++) {
                let letter = '';
                let state: LetterState = 'empty';

                if (guess) {
                    letter = guess[j].letter;
                    state = guess[j].state;
                } else if (isCurrentRow && j < currentGuess.length) {
                    letter = currentGuess[j];
                    state = 'tbd';
                }

                cells.push(
                    <div
                        key={j}
                        className={`
              w-[min(3.5rem,15vw,7.4dvh)] h-[min(3.5rem,15vw,7.4dvh)] sm:w-16 sm:h-16 flex items-center justify-center relative
              text-xl sm:text-2xl font-bold uppercase rounded-lg
              transition-all duration-300
              ${state === 'empty' ? 'border-2 border-muted' : ''}
              ${state === 'tbd' ? 'border-2 border-subtle bg-elevated' : ''}
              ${state !== 'empty' && state !== 'tbd' ? `${getStateColor(state)} text-white` : 'text-text'}
              ${isCurrentRow && shake ? 'animate-shake' : ''}
            `}
                        style={{
                            animationDelay: isRevealing ? `${j * 300}ms` : '0ms',
                            transform: isRevealing ? 'rotateX(0deg)' : undefined,
                        }}
                    >
                        {letter}
                        {/* Color-blind accessibility symbols */}
                        {colorBlindMode && state !== 'empty' && state !== 'tbd' && (
                            <span className="absolute bottom-0.5 right-1 text-[10px] opacity-70">
                                {state === 'correct' ? '✓' : state === 'present' ? '○' : '✗'}
                            </span>
                        )}
                    </div>
                );
            }

            rows.push(
                <div key={i} className="flex gap-1.5 justify-center">
                    {cells}
                </div>
            );
        }

        return rows;
    };

    // Render keyboard
    const renderKeyboard = () => {
        return KEYBOARD_ROWS.map((row, rowIndex) => (
            <div key={rowIndex} className="flex gap-1 justify-center w-full">
                {row.map(key => {
                    const state = keyboardState[key];
                    const isWide = key === 'ENTER' || key === '⌫';

                    return (
                        <button
                            key={key}
                            type="button"
                            aria-label={key === '⌫' ? 'Backspace' : key === 'ENTER' ? 'Enter' : key}
                            onClick={(e) => {
                                handleKey(key);
                                // Drop focus so a physical Enter press does not re-trigger this key
                                e.currentTarget.blur();
                            }}
                            className={`
                ${isWide ? 'flex-[1.6] max-w-16 text-xs sm:text-sm' : 'flex-1 max-w-10 text-sm sm:text-base'}
                min-w-0 h-[min(3rem,6.8dvh)] sm:h-14 rounded-lg font-bold
                transition-colors touch-manipulation select-none
                ${state ? `${getStateColor(state)} text-white` : 'bg-elevated text-text hover:bg-muted'}
              `}
                        >
                            {key}
                        </button>
                    );
                })}
            </div>
        ));
    };

    return (
        <div className="flex flex-col items-center gap-2 sm:gap-4 w-full">
            {/* Message */}
            <div className="h-8 flex items-center justify-center">
                {message && (
                    <div className="px-4 py-2 bg-elevated rounded-lg text-text text-sm font-medium">
                        {message}
                    </div>
                )}
            </div>

            {/* Board */}
            <div className="flex flex-col gap-1.5">
                {renderBoard()}
            </div>

            {/* Win/Lose overlay buttons */}
            {gameState !== 'playing' && (
                <div className="flex gap-3 mt-4">
                    <button
                        onClick={() => newGame(mode)}
                        className="px-6 py-3 bg-gradient-to-r from-green-500 to-cyan-500 rounded-lg text-white font-bold hover:scale-105 transition-transform"
                    >
                        Play Again
                    </button>
                    {mode === 'random' && (
                        <button
                            onClick={() => newGame('daily')}
                            className="px-6 py-3 bg-elevated rounded-lg text-text font-bold hover:bg-muted transition-colors"
                        >
                            Try Daily
                        </button>
                    )}
                </div>
            )}

            {/* Keyboard */}
            <div className="flex flex-col gap-1.5 mt-2 sm:mt-4 w-full max-w-[30rem]">
                {renderKeyboard()}
            </div>

            {/* Color-blind mode toggle */}
            <button
                onClick={toggleColorBlind}
                className={`mt-4 px-4 py-2 rounded-lg text-sm flex items-center gap-2 transition-colors ${colorBlindMode
                    ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/50'
                    : 'bg-elevated text-subtle hover:bg-muted'
                    }`}
            >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
                Color-blind mode {colorBlindMode ? 'ON' : 'OFF'}
            </button>
        </div>
    );
}
