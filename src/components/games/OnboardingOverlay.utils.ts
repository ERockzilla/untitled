export interface OnboardingHint {
    icon: string;
    title: string;
    description: string;
}

/**
 * Predefined onboarding hints for each game
 */
export const GAME_HINTS = {
    tetris: [
        {
            icon: '👆',
            title: 'Tap to Rotate',
            description: 'Tap anywhere on the screen to rotate the falling piece.',
        },
        {
            icon: '👈👉',
            title: 'Swipe to Move',
            description: 'Swipe left or right to move the piece horizontally.',
        },
        {
            icon: '👇',
            title: 'Swipe Down to Drop',
            description: 'Swipe down quickly to hard drop the piece instantly.',
        },
        {
            icon: '👆',
            title: 'Swipe Up to Hold',
            description: 'Swipe up to save the current piece for later.',
        },
    ],
    sudoku: [
        {
            icon: '👆',
            title: 'Tap to Select',
            description: 'Tap any empty cell to select it, then tap a number to fill it in.',
        },
        {
            icon: '📝',
            title: 'Notes Mode',
            description: 'Toggle Notes mode to add pencil marks for possible numbers.',
        },
    ],
    wordsearch: [
        {
            icon: '👆',
            title: 'Drag to Find Words',
            description: 'Touch and drag your finger across letters to highlight words.',
        },
        {
            icon: '📋',
            title: 'Find All Words',
            description: 'Find all the hidden words to complete the puzzle!',
        },
    ],
    wordle: [
        {
            icon: '⌨️',
            title: 'Type Your Guess',
            description: 'Use the keyboard to type a 5-letter word guess.',
        },
        {
            icon: '🟩',
            title: 'Green = Correct',
            description: 'Green means the letter is in the correct position.',
        },
        {
            icon: '🟨',
            title: 'Yellow = Wrong Spot',
            description: 'Yellow means the letter is in the word but wrong position.',
        },
    ],
    puzzle: [
        {
            icon: '👆',
            title: 'Drag Pieces',
            description: 'Touch and drag puzzle pieces to the board.',
        },
        {
            icon: '🔄',
            title: 'Two-Finger Rotate',
            description: 'Use two fingers to rotate the selected piece.',
        },
    ],
    maze: [
        {
            icon: '📱',
            title: 'Tilt to Move',
            description: 'Calibrate and tilt your device to guide the ball.',
        },
        {
            icon: '🎮',
            title: 'Or Use D-Pad',
            description: 'Use the on-screen controls for precise movement.',
        },
    ],
} as const;
