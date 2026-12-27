import { useRef, useState, useEffect, useCallback, useMemo, type MutableRefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { KeyboardControls, useKeyboardControls, useTexture } from '@react-three/drei';
import { Physics, RigidBody, CuboidCollider, BallCollider, type RapierRigidBody } from '@react-three/rapier';
import { EffectComposer, Bloom, Vignette, SMAA } from '@react-three/postprocessing';
import * as THREE from 'three';
import type { MazeGrid, CharacterType } from '../../lib/mazeUtils';
import {
    generateMaze,
    hasReachedFinish,
    getStartPosition,
    CHARACTERS,
} from '../../lib/mazeUtils';
import {
    loadCalibration,
    saveCalibration,
    needsOrientationPermission,
    requestDeviceOrientationPermission,
    type CalibrationData,
} from '../../lib/tiltCalibration';
import { MazeMinimap } from './MazeMinimap';
import { Joystick } from './Joystick';

// Puzzle texture paths
const PUZZLE_TEXTURES = [
    '/puzzles/puzzle1.jpg',
    '/puzzles/puzzle2.jpg',
    '/puzzles/puzzle3.jpg',
    '/puzzles/puzzle4.jpg',
    '/puzzles/puzzle5.jpg',
    '/puzzles/puzzle6.jpg',
];

interface MazeScene3DProps {
    size: number;
    character: CharacterType;
    controlMode: 'tilt' | 'touch';
    loopFactor?: number;
    onComplete: (time: number) => void;
    onBack: () => void;
}

type CameraMode = 'third' | 'first';

const WALL_HEIGHT = 3;
const CELL_SIZE = 4;
const BALL_RADIUS = 0.45;

// Third-person camera framing. The camera trails behind and above the ball; when a
// wall behind the ball forces it closer, it rises instead so the ball stays small in frame.
const THIRD_TRAIL_DIST = 3.0;
const THIRD_CAM_HEIGHT = 2.2;
const THIRD_CAM_MAX_HEIGHT = 2.65;
const THIRD_LOOK_AHEAD = 3.5;
const FOV_LANDSCAPE = 72;
const FOV_PORTRAIT = 88; // wider vertical FOV on phones so the corridor is not cropped
const MOVE_SPEED = 8;
const TURN_SPEED = 2.5;

// Deterministic PRNG so procedural geometry/textures are pure during render
function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Pick an initial facing angle that looks straight down an open corridor from start
function getInitialFacing(maze: MazeGrid): number {
    const startCell = maze.cells[maze.start.row][maze.start.col];
    // Forward direction is (-sin(rot), 0, -cos(rot))
    if (!startCell.walls.right) return -Math.PI / 2; // +X
    if (!startCell.walls.bottom) return Math.PI;     // +Z
    if (!startCell.walls.left) return Math.PI / 2;   // -X
    return 0;                                        // -Z
}

function detectMobileViewport(): boolean {
    if (typeof window === 'undefined') return false;
    const hasTouchScreen = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    return hasTouchScreen && window.innerWidth <= 1024;
}

// Keyboard control mapping
const keyboardMap = [
    { name: 'forward', keys: ['ArrowUp', 'KeyW'] },
    { name: 'backward', keys: ['ArrowDown', 'KeyS'] },
    { name: 'turnLeft', keys: ['ArrowLeft', 'KeyA', 'KeyQ'] },
    { name: 'turnRight', keys: ['ArrowRight', 'KeyD', 'KeyE'] },
    { name: 'sprint', keys: ['ShiftLeft', 'ShiftRight'] },
];

// Player controller with visible rolling glowing ball & 3rd/1st person camera
function Player({
    maze,
    startPos,
    initialRotation,
    cameraMode,
    showBall,
    onPositionUpdate,
    onRotationUpdate,
    joystickRef,
    cameraJoystickRef,
    tiltInputRef,
}: {
    maze: MazeGrid;
    startPos: { x: number; z: number };
    initialRotation: number;
    cameraMode: CameraMode;
    showBall: boolean;
    onPositionUpdate: (x: number, z: number) => void;
    onRotationUpdate: (rotation: number) => void;
    joystickRef: MutableRefObject<{ x: number; y: number }>;
    cameraJoystickRef: MutableRefObject<{ x: number; y: number }>;
    tiltInputRef: MutableRefObject<{ forward: number; turn: number }>;
}) {
    const rigidBodyRef = useRef<RapierRigidBody>(null);
    const ballMeshRef = useRef<THREE.Mesh>(null);
    const rotationRef = useRef(initialRotation);
    const lastReportRef = useRef(0);
    const camPosRef = useRef(new THREE.Vector3(startPos.x, 1.75, startPos.z));
    const lookTargetRef = useRef(new THREE.Vector3(startPos.x, 0.7, startPos.z));

    const [, getKeys] = useKeyboardControls();

    useFrame((state, delta) => {
        const body = rigidBodyRef.current;
        if (!body) return;

        const dt = Math.min(delta, 0.05);
        const { forward, backward, turnLeft, turnRight, sprint } = getKeys();
        const speed = sprint ? MOVE_SPEED * 1.5 : MOVE_SPEED;
        const joy = joystickRef.current;
        const camJoy = cameraJoystickRef.current;
        const tilt = tiltInputRef.current;

        // Turning: keyboard + right joystick + tilt gamma
        if (turnLeft) rotationRef.current += TURN_SPEED * dt;
        if (turnRight) rotationRef.current -= TURN_SPEED * dt;
        if (camJoy.x !== 0) rotationRef.current -= camJoy.x * TURN_SPEED * dt * 2;
        if (tilt.turn !== 0) rotationRef.current -= tilt.turn * TURN_SPEED * dt * 1.4;

        // Forward vector in XZ plane
        const dirX = -Math.sin(rotationRef.current);
        const dirZ = -Math.cos(rotationRef.current);

        // Combine keyboard + left joystick + tilt beta
        let forwardInput = 0;
        if (forward) forwardInput += 1;
        if (backward) forwardInput -= 1;
        if (joy.y !== 0) forwardInput += -joy.y;
        if (tilt.forward !== 0) forwardInput += tilt.forward;
        forwardInput = Math.max(-1, Math.min(1, forwardInput));

        const moveX = dirX * forwardInput * speed;
        const moveZ = dirZ * forwardInput * speed;

        const currentVel = body.linvel();
        body.setLinvel({ x: moveX, y: currentVel.y, z: moveZ }, true);

        // Visual rolling spin on the ball mesh
        if (ballMeshRef.current && (Math.abs(moveX) > 0.05 || Math.abs(moveZ) > 0.05)) {
            ballMeshRef.current.rotation.x += (moveZ / BALL_RADIUS) * dt;
            ballMeshRef.current.rotation.z -= (moveX / BALL_RADIUS) * dt;
        }

        const pos = body.translation();

        // Portrait screens get a wider field of view
        const cam = state.camera;
        if (cam instanceof THREE.PerspectiveCamera) {
            const wantFov = state.size.width < state.size.height ? FOV_PORTRAIT : FOV_LANDSCAPE;
            if (cam.fov !== wantFov) {
                cam.fov = wantFov;
                cam.updateProjectionMatrix();
            }
        }

        if (cameraMode === 'third') {
            // Pull camera behind the ball, clamping distance if a wall is directly behind us
            let trailDist = THIRD_TRAIL_DIST;
            const col = Math.floor(pos.x / CELL_SIZE);
            const row = Math.floor(pos.z / CELL_SIZE);
            if (row >= 0 && row < maze.rows && col >= 0 && col < maze.cols) {
                const cell = maze.cells[row][col];
                const cellMinX = col * CELL_SIZE + 0.35;
                const cellMaxX = (col + 1) * CELL_SIZE - 0.35;
                const cellMinZ = row * CELL_SIZE + 0.35;
                const cellMaxZ = (row + 1) * CELL_SIZE - 0.35;

                const backX = -dirX;
                const backZ = -dirZ;
                if (cell.walls.left && backX < -0.01) {
                    trailDist = Math.min(trailDist, Math.max(0.4, (cellMinX - pos.x) / backX));
                }
                if (cell.walls.right && backX > 0.01) {
                    trailDist = Math.min(trailDist, Math.max(0.4, (cellMaxX - pos.x) / backX));
                }
                if (cell.walls.top && backZ < -0.01) {
                    trailDist = Math.min(trailDist, Math.max(0.4, (cellMinZ - pos.z) / backZ));
                }
                if (cell.walls.bottom && backZ > 0.01) {
                    trailDist = Math.min(trailDist, Math.max(0.4, (cellMaxZ - pos.z) / backZ));
                }
            }

            const targetCamX = pos.x - dirX * trailDist;
            const targetCamY = Math.min(
                THIRD_CAM_MAX_HEIGHT,
                THIRD_CAM_HEIGHT + (THIRD_TRAIL_DIST - trailDist) * 0.35
            );
            const targetCamZ = pos.z - dirZ * trailDist;
            const lerpAlpha = 1 - Math.exp(-12 * dt);

            camPosRef.current.lerp(
                lookTargetRef.current.set(targetCamX, targetCamY, targetCamZ),
                lerpAlpha
            );
            state.camera.position.copy(camPosRef.current);
            // Look less far ahead when squeezed against a wall so the ball stays fully in frame
            const lookAhead = THIRD_LOOK_AHEAD * Math.max(0.5, trailDist / THIRD_TRAIL_DIST);
            state.camera.lookAt(pos.x + dirX * lookAhead, 0.6, pos.z + dirZ * lookAhead);
        } else {
            state.camera.position.set(pos.x, 1.55, pos.z);
            state.camera.rotation.set(0, rotationRef.current, 0);
        }

        // Throttle React HUD updates to ~20Hz for smooth framerates
        const now = state.clock.elapsedTime;
        if (now - lastReportRef.current > 0.05) {
            lastReportRef.current = now;
            onPositionUpdate(pos.x, pos.z);
            onRotationUpdate(rotationRef.current);
        }
    });

    return (
        <RigidBody
            ref={rigidBodyRef}
            position={[startPos.x, BALL_RADIUS + 0.05, startPos.z]}
            enabledRotations={[false, false, false]}
            linearDamping={4}
            type="dynamic"
            colliders={false}
        >
            <BallCollider args={[BALL_RADIUS]} />
            {showBall && (
                <group>
                    <mesh ref={ballMeshRef} castShadow>
                        <sphereGeometry args={[BALL_RADIUS, 24, 24]} />
                        <meshStandardMaterial
                            color="#22d3ee"
                            emissive="#06b6d4"
                            emissiveIntensity={1.4}
                            roughness={0.2}
                            metalness={0.35}
                        />
                    </mesh>
                    <mesh>
                        <sphereGeometry args={[BALL_RADIUS * 0.55, 16, 16]} />
                        <meshBasicMaterial color="#e0f2fe" />
                    </mesh>
                </group>
            )}
            <pointLight color="#38bdf8" intensity={2.2} distance={9} position={[0, 0.6, 0]} />
        </RigidBody>
    );
}

// Instanced stone walls (single draw call for all untextured walls)
function InstancedStoneWalls({
    walls,
    geometry,
}: {
    walls: { position: [number, number, number]; rotation: number }[];
    geometry: THREE.BoxGeometry;
}) {
    const meshRef = useRef<THREE.InstancedMesh>(null);

    useEffect(() => {
        const mesh = meshRef.current;
        if (!mesh) return;
        const dummy = new THREE.Object3D();
        walls.forEach((wall, i) => {
            dummy.position.set(wall.position[0], wall.position[1], wall.position[2]);
            dummy.rotation.set(0, wall.rotation, 0);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
    }, [walls]);

    if (walls.length === 0) return null;

    return (
        <instancedMesh
            ref={meshRef}
            args={[geometry, undefined, walls.length]}
            castShadow
            receiveShadow
        >
            <meshStandardMaterial
                color="#4a4a5a"
                roughness={0.9}
                metalness={0.05}
                side={THREE.DoubleSide}
            />
        </instancedMesh>
    );
}

// Maze walls with mixed puzzle textures and instanced stone walls
function MazeWalls({ maze }: { maze: MazeGrid }) {
    const textures = useTexture(PUZZLE_TEXTURES);
    const sharedGeometry = useMemo(
        () => new THREE.BoxGeometry(CELL_SIZE, WALL_HEIGHT, 0.4),
        []
    );

    useEffect(() => {
        return () => sharedGeometry.dispose();
    }, [sharedGeometry]);

    useEffect(() => {
        textures.forEach((tex) => {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.repeat.set(1, 0.75);
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.needsUpdate = true;
        });
    }, [textures]);

    const { pictureWalls, stoneWalls } = useMemo(() => {
        const pic: { position: [number, number, number]; rotation: number; textureIndex: number }[] = [];
        const stone: { position: [number, number, number]; rotation: number }[] = [];
        let pictureIndex = 0;

        for (let row = 0; row < maze.rows; row++) {
            for (let col = 0; col < maze.cols; col++) {
                const cell = maze.cells[row][col];
                const x = (col + 0.5) * CELL_SIZE;
                const z = (row + 0.5) * CELL_SIZE;
                const hasPic = (row * 31 + col * 17) % 100 < 30;

                const pushWall = (position: [number, number, number], rotation: number) => {
                    if (hasPic) {
                        pic.push({ position, rotation, textureIndex: pictureIndex++ });
                    } else {
                        stone.push({ position, rotation });
                    }
                };

                if (cell.walls.top) pushWall([x, WALL_HEIGHT / 2, z - CELL_SIZE / 2], 0);
                if (cell.walls.left) pushWall([x - CELL_SIZE / 2, WALL_HEIGHT / 2, z], Math.PI / 2);
                if (col === maze.cols - 1 && cell.walls.right) {
                    pushWall([x + CELL_SIZE / 2, WALL_HEIGHT / 2, z], Math.PI / 2);
                }
                if (row === maze.rows - 1 && cell.walls.bottom) {
                    pushWall([x, WALL_HEIGHT / 2, z + CELL_SIZE / 2], 0);
                }
            }
        }

        return { pictureWalls: pic, stoneWalls: stone };
    }, [maze]);

    return (
        <group>
            <InstancedStoneWalls walls={stoneWalls} geometry={sharedGeometry} />
            {pictureWalls.map((wall, i) => {
                const texture = textures[wall.textureIndex % textures.length];
                return (
                    <mesh
                        key={`pic-${i}`}
                        geometry={sharedGeometry}
                        position={wall.position}
                        rotation={[0, wall.rotation, 0]}
                        castShadow
                        receiveShadow
                    >
                        <meshStandardMaterial
                            map={texture}
                            roughness={0.7}
                            metalness={0.1}
                            side={THREE.DoubleSide}
                            bumpMap={texture}
                            bumpScale={0.02}
                        />
                    </mesh>
                );
            })}
        </group>
    );
}

// Wall colliders for physics
function WallColliders({ maze }: { maze: MazeGrid }) {
    const colliders = useMemo(() => {
        const cols: { position: [number, number, number]; rotation: number; size: [number, number, number] }[] = [];

        for (let row = 0; row < maze.rows; row++) {
            for (let col = 0; col < maze.cols; col++) {
                const cell = maze.cells[row][col];
                const x = (col + 0.5) * CELL_SIZE;
                const z = (row + 0.5) * CELL_SIZE;

                if (cell.walls.top) {
                    cols.push({
                        position: [x, WALL_HEIGHT / 2, z - CELL_SIZE / 2],
                        rotation: 0,
                        size: [CELL_SIZE / 2, WALL_HEIGHT / 2, 0.2],
                    });
                }
                if (cell.walls.left) {
                    cols.push({
                        position: [x - CELL_SIZE / 2, WALL_HEIGHT / 2, z],
                        rotation: Math.PI / 2,
                        size: [CELL_SIZE / 2, WALL_HEIGHT / 2, 0.2],
                    });
                }
                if (col === maze.cols - 1 && cell.walls.right) {
                    cols.push({
                        position: [x + CELL_SIZE / 2, WALL_HEIGHT / 2, z],
                        rotation: Math.PI / 2,
                        size: [CELL_SIZE / 2, WALL_HEIGHT / 2, 0.2],
                    });
                }
                if (row === maze.rows - 1 && cell.walls.bottom) {
                    cols.push({
                        position: [x, WALL_HEIGHT / 2, z + CELL_SIZE / 2],
                        rotation: 0,
                        size: [CELL_SIZE / 2, WALL_HEIGHT / 2, 0.2],
                    });
                }
            }
        }

        return cols;
    }, [maze]);

    return (
        <>
            {colliders.map((col, i) => (
                <RigidBody key={i} type="fixed" position={col.position} rotation={[0, col.rotation, 0]}>
                    <CuboidCollider args={col.size} />
                </RigidBody>
            ))}
        </>
    );
}

// Goal marker - glowing exit portal with arch
function GoalMarker({
    position,
    reducedMotion,
}: {
    position: [number, number, number];
    reducedMotion: boolean;
}) {
    const glowRef = useRef<THREE.Mesh>(null);
    const particlesRef = useRef<THREE.Points>(null);

    const particleGeometry = useMemo(() => {
        const rand = mulberry32(1337);
        const geometry = new THREE.BufferGeometry();
        const count = 50;
        const positions = new Float32Array(count * 3);

        for (let i = 0; i < count; i++) {
            positions[i * 3] = (rand() - 0.5) * 2;
            positions[i * 3 + 1] = rand() * WALL_HEIGHT;
            positions[i * 3 + 2] = (rand() - 0.5) * 0.5;
        }

        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        return geometry;
    }, []);

    useEffect(() => {
        return () => particleGeometry.dispose();
    }, [particleGeometry]);

    useFrame((state) => {
        if (reducedMotion) return;
        if (glowRef.current) {
            const pulse = Math.sin(state.clock.elapsedTime * 3) * 0.2 + 0.8;
            (glowRef.current.material as THREE.MeshStandardMaterial).emissiveIntensity = pulse;
        }

        if (particlesRef.current) {
            const positions = particlesRef.current.geometry.attributes.position.array as Float32Array;
            for (let i = 0; i < positions.length; i += 3) {
                positions[i + 1] += 0.02;
                if (positions[i + 1] > WALL_HEIGHT) {
                    positions[i + 1] = 0;
                }
            }
            particlesRef.current.geometry.attributes.position.needsUpdate = true;
        }
    });

    return (
        <group position={[position[0], 0, position[2]]}>
            <mesh position={[0, WALL_HEIGHT / 2, 0]} castShadow>
                <boxGeometry args={[2.5, WALL_HEIGHT, 0.3]} />
                <meshStandardMaterial color="#8b7355" roughness={0.8} metalness={0.2} />
            </mesh>

            <mesh ref={glowRef} position={[0, WALL_HEIGHT / 2, 0.05]}>
                <planeGeometry args={[2, WALL_HEIGHT - 0.5]} />
                <meshStandardMaterial
                    color="#22c55e"
                    emissive="#22c55e"
                    emissiveIntensity={0.8}
                    transparent
                    opacity={0.7}
                    side={THREE.DoubleSide}
                />
            </mesh>

            <points ref={particlesRef} geometry={particleGeometry}>
                <pointsMaterial color="#4ade80" size={0.1} transparent opacity={0.8} sizeAttenuation />
            </points>

            <pointLight color="#22c55e" intensity={3} distance={12} position={[0, 1.5, 1]} />
            <pointLight color="#4ade80" intensity={1} distance={8} position={[0, 0.5, 0.5]} />
        </group>
    );
}

// Floor component with deterministic procedural stone texture
function Floor({ size }: { size: number }) {
    const floorSize = size * CELL_SIZE;

    const floorMaterial = useMemo(() => {
        const rand = mulberry32(4242 + size);
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext('2d')!;

        ctx.fillStyle = '#2a2a3a';
        ctx.fillRect(0, 0, 512, 512);

        const tileSize = 64;
        for (let x = 0; x < 512; x += tileSize) {
            for (let y = 0; y < 512; y += tileSize) {
                const shade = 35 + rand() * 20;
                ctx.fillStyle = `rgb(${shade + 5}, ${shade + 5}, ${shade + 15})`;
                ctx.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);

                for (let i = 0; i < 40; i++) {
                    const nx = x + rand() * tileSize;
                    const ny = y + rand() * tileSize;
                    const alpha = rand() * 0.1;
                    ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
                    ctx.fillRect(nx, ny, 2, 2);
                }
            }
        }

        ctx.strokeStyle = '#1a1a25';
        ctx.lineWidth = 3;
        for (let x = 0; x <= 512; x += tileSize) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, 512);
            ctx.stroke();
        }
        for (let y = 0; y <= 512; y += tileSize) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(512, y);
            ctx.stroke();
        }

        const texture = new THREE.CanvasTexture(canvas);
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(size * 2, size * 2);

        return new THREE.MeshStandardMaterial({
            map: texture,
            roughness: 0.85,
            metalness: 0.05,
        });
    }, [size]);

    useEffect(() => {
        return () => {
            floorMaterial.map?.dispose();
            floorMaterial.dispose();
        };
    }, [floorMaterial]);

    return (
        <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[floorSize / 2, 0, floorSize / 2]}
            receiveShadow
            material={floorMaterial}
        >
            <planeGeometry args={[floorSize, floorSize]} />
        </mesh>
    );
}

// Ceiling component
function Ceiling({ size }: { size: number }) {
    const floorSize = size * CELL_SIZE;

    return (
        <mesh
            rotation={[Math.PI / 2, 0, 0]}
            position={[floorSize / 2, WALL_HEIGHT + 0.1, floorSize / 2]}
        >
            <planeGeometry args={[floorSize, floorSize]} />
            <meshStandardMaterial color="#1a1a25" roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
    );
}

// Ceiling lights scattered throughout
function CeilingLights({ maze }: { maze: MazeGrid }) {
    const lights = useMemo(() => {
        const result: [number, number, number][] = [];
        for (let row = 1; row < maze.rows; row += 3) {
            for (let col = 1; col < maze.cols; col += 3) {
                result.push([
                    (col + 0.5) * CELL_SIZE,
                    WALL_HEIGHT - 0.2,
                    (row + 0.5) * CELL_SIZE,
                ]);
            }
        }
        return result;
    }, [maze]);

    return (
        <>
            {lights.map((pos, i) => (
                <group key={i} position={pos}>
                    <mesh>
                        <cylinderGeometry args={[0.3, 0.3, 0.1, 16]} />
                        <meshStandardMaterial color="#fffbe6" emissive="#ffedd5" emissiveIntensity={2} />
                    </mesh>
                    <pointLight color="#fff5e6" intensity={0.8} distance={12} />
                </group>
            ))}
        </>
    );
}

// Main scene content
function SceneContent({
    maze,
    startPos,
    initialRotation,
    goalPos,
    cameraMode,
    showBall,
    reducedMotion,
    onPositionUpdate,
    onRotationUpdate,
    joystickRef,
    cameraJoystickRef,
    tiltInputRef,
}: {
    maze: MazeGrid;
    startPos: { x: number; z: number };
    initialRotation: number;
    goalPos: [number, number, number];
    cameraMode: CameraMode;
    showBall: boolean;
    reducedMotion: boolean;
    onPositionUpdate: (x: number, z: number) => void;
    onRotationUpdate: (rotation: number) => void;
    joystickRef: MutableRefObject<{ x: number; y: number }>;
    cameraJoystickRef: MutableRefObject<{ x: number; y: number }>;
    tiltInputRef: MutableRefObject<{ forward: number; turn: number }>;
}) {
    return (
        <>
            <ambientLight intensity={0.22} color="#e0e8ff" />

            <directionalLight
                position={[20, 40, 20]}
                intensity={0.35}
                castShadow
                shadow-mapSize={[1024, 1024]}
                shadow-camera-far={100}
                shadow-camera-left={-50}
                shadow-camera-right={50}
                shadow-camera-top={50}
                shadow-camera-bottom={-50}
            />

            <fog attach="fog" args={['#0f0f18', 6, 38]} />

            <Floor size={maze.rows} />
            <Ceiling size={maze.rows} />
            <CeilingLights maze={maze} />

            <Physics gravity={[0, -9.81, 0]}>
                <Player
                    maze={maze}
                    startPos={startPos}
                    initialRotation={initialRotation}
                    cameraMode={cameraMode}
                    showBall={showBall}
                    onPositionUpdate={onPositionUpdate}
                    onRotationUpdate={onRotationUpdate}
                    joystickRef={joystickRef}
                    cameraJoystickRef={cameraJoystickRef}
                    tiltInputRef={tiltInputRef}
                />
                <WallColliders maze={maze} />

                <RigidBody type="fixed">
                    <CuboidCollider
                        args={[(maze.cols * CELL_SIZE) / 2, 0.1, (maze.rows * CELL_SIZE) / 2]}
                        position={[(maze.cols * CELL_SIZE) / 2, -0.1, (maze.rows * CELL_SIZE) / 2]}
                    />
                </RigidBody>
            </Physics>

            <MazeWalls maze={maze} />
            <GoalMarker position={goalPos} reducedMotion={reducedMotion} />

            {!reducedMotion && (
                <EffectComposer>
                    <Bloom luminanceThreshold={0.6} luminanceSmoothing={0.9} intensity={0.5} />
                    <Vignette offset={0.3} darkness={0.45} />
                    <SMAA />
                </EffectComposer>
            )}
        </>
    );
}

export function MazeScene3D({
    size,
    character,
    controlMode,
    loopFactor = 0.1,
    onComplete,
    onBack,
}: MazeScene3DProps) {
    const [maze, setMaze] = useState<MazeGrid>(() => generateMaze(size, size, loopFactor));
    const [resetCount, setResetCount] = useState(0);
    const initialRotation = useMemo(() => getInitialFacing(maze), [maze]);
    const startPos = useMemo(() => getStartPosition(maze, CELL_SIZE), [maze]);

    const [playerPos, setPlayerPos] = useState(() => ({ x: startPos.x, z: startPos.y }));
    const [playerRotation, setPlayerRotation] = useState(initialRotation);
    const [cameraMode, setCameraMode] = useState<CameraMode>(() => (character === 'ball' ? 'third' : 'first'));
    const [isPlaying, setIsPlaying] = useState(true);
    const [startTime, setStartTime] = useState<number>(() => Date.now());
    const [elapsedTime, setElapsedTime] = useState(0);
    const [reducedMotion] = useState<boolean>(() =>
        typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );

    // Input refs (no 60Hz React re-renders during gameplay)
    const joystickRef = useRef({ x: 0, y: 0 });
    const cameraJoystickRef = useRef({ x: 0, y: 0 });
    const tiltInputRef = useRef({ forward: 0, turn: 0 });
    const lastOrientationRef = useRef<{ beta: number; gamma: number }>({ beta: 45, gamma: 0 });

    // Calibration + tilt permission
    const [calibration, setCalibration] = useState<CalibrationData | null>(() => loadCalibration());
    const [tiltPermission, setTiltPermission] = useState<'granted' | 'denied' | 'prompt'>(() => {
        if (controlMode !== 'tilt') return 'denied';
        return needsOrientationPermission() ? 'prompt' : 'granted';
    });
    const [tiltActive, setTiltActive] = useState(false);

    // Mobile detection
    const [isMobile, setIsMobile] = useState<boolean>(() => detectMobileViewport());
    useEffect(() => {
        const checkMobile = () => setIsMobile(detectMobileViewport());
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    // Keyboard shortcut: V toggles 3rd-person / 1st-person view
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'v' || e.key === 'V') {
                setCameraMode((m) => (m === 'third' ? 'first' : 'third'));
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    // Tilt controls (DeviceOrientationEvent)
    useEffect(() => {
        if (controlMode !== 'tilt' || tiltPermission !== 'granted') return;

        const handleOrientation = (e: DeviceOrientationEvent) => {
            if (!isPlaying) return;
            if (e.beta === null && e.gamma === null) return;

            const beta = e.beta ?? 45;
            const gamma = e.gamma ?? 0;
            lastOrientationRef.current = { beta, gamma };
            setTiltActive(true);

            const neutralBeta = calibration?.neutralBeta ?? 45;
            const neutralGamma = calibration?.neutralGamma ?? 0;
            const sens = calibration?.sensitivity ?? 1.0;
            const deadzone = calibration?.deadzone ?? 5;

            const adjBeta = beta - neutralBeta;
            const adjGamma = gamma - neutralGamma;

            const effBeta = Math.abs(adjBeta) > deadzone ? adjBeta - Math.sign(adjBeta) * deadzone : 0;
            const effGamma = Math.abs(adjGamma) > deadzone ? adjGamma - Math.sign(adjGamma) * deadzone : 0;

            // Tilt forward (negative beta delta) moves forward; tilt left/right (gamma) turns
            tiltInputRef.current = {
                forward: Math.max(-1, Math.min(1, (-effBeta / 25) * sens)),
                turn: Math.max(-1, Math.min(1, (effGamma / 25) * sens)),
            };
        };

        window.addEventListener('deviceorientation', handleOrientation);
        return () => {
            window.removeEventListener('deviceorientation', handleOrientation);
            tiltInputRef.current = { forward: 0, turn: 0 };
        };
    }, [controlMode, tiltPermission, isPlaying, calibration]);

    const handleEnableTilt = useCallback(async () => {
        const result = await requestDeviceOrientationPermission();
        setTiltPermission(result);
    }, []);

    const handleZeroTilt = useCallback(() => {
        const { beta, gamma } = lastOrientationRef.current;
        const next: CalibrationData = {
            neutralBeta: beta,
            neutralGamma: gamma,
            sensitivity: calibration?.sensitivity ?? 1.0,
            deadzone: calibration?.deadzone ?? 5,
            timestamp: Date.now(),
        };
        saveCalibration(next);
        setCalibration(next);
    }, [calibration]);

    // Timer
    useEffect(() => {
        if (!isPlaying || !startTime) return;
        const interval = setInterval(() => {
            setElapsedTime(Date.now() - startTime);
        }, 50);
        return () => clearInterval(interval);
    }, [isPlaying, startTime]);

    // Position update callback
    const handlePositionUpdate = useCallback(
        (x: number, z: number) => {
            setPlayerPos({ x, z });
            if (isPlaying && hasReachedFinish(maze, x, z, CELL_SIZE)) {
                setIsPlaying(false);
                onComplete(Date.now() - startTime);
            }
        },
        [maze, isPlaying, startTime, onComplete]
    );

    const handleJoystickMove = useCallback((x: number, y: number) => {
        joystickRef.current = { x, y };
    }, []);

    const handleCameraJoystickMove = useCallback((x: number, y: number) => {
        cameraJoystickRef.current = { x, y };
    }, []);

    const handleRotationUpdate = useCallback((rotation: number) => {
        setPlayerRotation(rotation);
    }, []);

    const formatTime = (ms: number) => {
        const seconds = Math.floor(ms / 1000);
        const minutes = Math.floor(seconds / 60);
        const remainingSeconds = seconds % 60;
        const hundredths = Math.floor((ms % 1000) / 10);
        return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}.${hundredths.toString().padStart(2, '0')}`;
    };

    const handleReset = () => {
        const newMaze = generateMaze(size, size, loopFactor);
        const newStart = getStartPosition(newMaze, CELL_SIZE);
        const newRot = getInitialFacing(newMaze);
        setMaze(newMaze);
        setResetCount((c) => c + 1);
        setPlayerPos({ x: newStart.x, z: newStart.y });
        setPlayerRotation(newRot);
        joystickRef.current = { x: 0, y: 0 };
        cameraJoystickRef.current = { x: 0, y: 0 };
        tiltInputRef.current = { forward: 0, turn: 0 };
        setIsPlaying(true);
        setStartTime(Date.now());
        setElapsedTime(0);
    };

    const goalPos: [number, number, number] = [
        (maze.finish.col + 0.5) * CELL_SIZE,
        WALL_HEIGHT / 2,
        (maze.finish.row + 0.5) * CELL_SIZE,
    ];

    return (
        <div className="relative w-full h-dvh flex flex-col overflow-hidden" style={{ backgroundColor: '#0a0a12' }}>
            {/* Header */}
            <div className="flex-shrink-0 z-10 flex items-center justify-between gap-2 px-3 sm:px-4 py-2 bg-black/60 backdrop-blur-sm">
                <button
                    onClick={onBack}
                    className="flex items-center gap-1.5 px-2.5 sm:px-3 min-h-9 py-1.5 sm:py-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-white text-sm"
                >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                    <span>Back</span>
                </button>

                <div className="text-base sm:text-lg font-mono font-bold text-cyan-400">
                    {formatTime(elapsedTime)}
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2">
                    <button
                        onClick={() => setCameraMode((m) => (m === 'third' ? 'first' : 'third'))}
                        className="px-2.5 min-h-9 py-1.5 sm:py-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-xs sm:text-sm text-white"
                        title="Toggle camera view (V)"
                    >
                        {cameraMode === 'third' ? '3rd' : '1st'}
                    </button>
                    {controlMode === 'tilt' && tiltPermission === 'prompt' && (
                        <button
                            onClick={handleEnableTilt}
                            className="px-2.5 min-h-9 py-1.5 sm:py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 transition-colors text-xs sm:text-sm font-semibold text-black"
                        >
                            Enable Tilt
                        </button>
                    )}
                    {controlMode === 'tilt' && tiltActive && (
                        <button
                            onClick={handleZeroTilt}
                            className="px-2.5 min-h-9 py-1.5 sm:py-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-xs sm:text-sm text-cyan-300"
                            title="Re-center tilt neutral angle"
                        >
                            Zero
                        </button>
                    )}
                    <button
                        onClick={handleReset}
                        className="px-2.5 sm:px-3 min-h-9 py-1.5 sm:py-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-xs sm:text-sm text-white"
                    >
                        ↻ Reset
                    </button>
                </div>
            </div>

            {/* 3D Canvas - fills remaining space and resizes cleanly */}
            <div className="flex-1 min-h-0 relative">
                <KeyboardControls map={keyboardMap}>
                    <Canvas
                        key={resetCount}
                        shadows
                        camera={{ fov: FOV_LANDSCAPE, near: 0.1, far: 100 }}
                        dpr={[1, isMobile ? 1.5 : 2]}
                        gl={{ antialias: !isMobile }}
                        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                    >
                        <SceneContent
                            maze={maze}
                            startPos={{ x: startPos.x, z: startPos.y }}
                            initialRotation={initialRotation}
                            goalPos={goalPos}
                            cameraMode={cameraMode}
                            showBall={cameraMode === 'third'}
                            reducedMotion={reducedMotion}
                            onPositionUpdate={handlePositionUpdate}
                            onRotationUpdate={handleRotationUpdate}
                            joystickRef={joystickRef}
                            cameraJoystickRef={cameraJoystickRef}
                            tiltInputRef={tiltInputRef}
                        />
                    </Canvas>
                </KeyboardControls>

                {/* Minimap (top-left) */}
                <MazeMinimap
                    maze={maze}
                    playerX={playerPos.x}
                    playerZ={playerPos.z}
                    playerRotation={playerRotation}
                    cellSize={CELL_SIZE}
                    size={100}
                />

                {/* Character badge (top-right, never overlaps bottom controls on 390px mobile) */}
                <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5 text-xs sm:text-sm text-white/80 bg-black/55 px-2.5 py-1.5 rounded-lg backdrop-blur-sm">
                    <span>{CHARACTERS[character].emoji}</span>
                    <span className="hidden xs:inline sm:inline">{CHARACTERS[character].name}</span>
                </div>

                {/* Mobile joysticks */}
                {isMobile && (
                    <>
                        <div className="absolute bottom-6 left-6 z-10">
                            <Joystick onMove={handleJoystickMove} size={96} />
                        </div>
                        <div className="absolute bottom-6 right-6 z-10">
                            <Joystick onMove={handleCameraJoystickMove} size={96} />
                        </div>
                    </>
                )}

                {/* Desktop / tablet instructions (hidden on narrow mobile to prevent HUD clutter) */}
                <div className="hidden sm:block absolute bottom-4 left-1/2 -translate-x-1/2 z-10 text-xs text-white/60 bg-black/55 px-3 py-1.5 rounded-lg backdrop-blur-sm whitespace-nowrap">
                    {isMobile
                        ? controlMode === 'tilt'
                            ? 'Tilt or use sticks • Tap 3rd/1st to switch view'
                            : 'Left stick: move • Right stick: look'
                        : 'W/S or ↑/↓ move • A/D or ←/→ turn • Shift sprint • V camera'}
                </div>
            </div>
        </div>
    );
}
