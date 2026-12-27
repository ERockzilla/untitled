export interface CalibrationData {
    neutralBeta: number;
    neutralGamma: number;
    sensitivity: number;
    deadzone: number;
    timestamp: number;
}

const CALIBRATION_KEY = 'maze_tilt_calibration';
const MAX_CALIBRATION_AGE_MS = 24 * 60 * 60 * 1000;

interface DeviceOrientationEventWithPermission {
    requestPermission?: () => Promise<'granted' | 'denied'>;
}

function getOrientationEventCtor(): DeviceOrientationEventWithPermission | undefined {
    if (typeof DeviceOrientationEvent === 'undefined') return undefined;
    return DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission;
}

export function supportsDeviceOrientation(): boolean {
    return typeof window !== 'undefined' && typeof DeviceOrientationEvent !== 'undefined';
}

export function needsOrientationPermission(): boolean {
    return typeof getOrientationEventCtor()?.requestPermission === 'function';
}

export async function requestDeviceOrientationPermission(): Promise<'granted' | 'denied'> {
    if (!supportsDeviceOrientation()) return 'denied';
    const ctor = getOrientationEventCtor();
    if (typeof ctor?.requestPermission === 'function') {
        try {
            const result = await ctor.requestPermission();
            return result === 'granted' ? 'granted' : 'denied';
        } catch {
            return 'denied';
        }
    }
    return 'granted';
}

function isFiniteNumber(value: unknown, min: number, max: number): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

/** Save calibration to localStorage */
export function saveCalibration(data: CalibrationData): void {
    try {
        localStorage.setItem(CALIBRATION_KEY, JSON.stringify(data));
    } catch {
        // Ignore storage errors (private mode / quota)
    }
}

/** Load and validate calibration from localStorage */
export function loadCalibration(): CalibrationData | null {
    try {
        const saved = localStorage.getItem(CALIBRATION_KEY);
        if (!saved) return null;
        const parsed: unknown = JSON.parse(saved);
        if (!parsed || typeof parsed !== 'object') return null;

        const record = parsed as Record<string, unknown>;
        if (
            !isFiniteNumber(record.neutralBeta, -180, 180) ||
            !isFiniteNumber(record.neutralGamma, -90, 90) ||
            !isFiniteNumber(record.sensitivity, 0.2, 5) ||
            !isFiniteNumber(record.deadzone, 0, 45) ||
            !isFiniteNumber(record.timestamp, 0, Date.now() + 60_000)
        ) {
            return null;
        }

        if (Date.now() - record.timestamp >= MAX_CALIBRATION_AGE_MS) {
            return null;
        }

        return {
            neutralBeta: record.neutralBeta,
            neutralGamma: record.neutralGamma,
            sensitivity: record.sensitivity,
            deadzone: record.deadzone,
            timestamp: record.timestamp,
        };
    } catch {
        return null;
    }
}
