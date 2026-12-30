import {
  CarCategory,
  CarId,
  CarUpgrades,
  CarVisualConfig,
  ExhaustStyle,
  LiveryPattern,
  PaintFinish,
  RimFinishId,
  SpoilerStyle,
  UpgradeKey,
  WheelStyle,
  WindowTint,
} from './types';

export type { CarId, RimFinishId, CarCategory };

export const INFINITE_CREDITS = 999_999_999;

export interface RimFinishOption {
  id: RimFinishId;
  name: string;
  hex: string;
  color: number;
  metalness: number;
  roughness: number;
}

export const RIM_FINISHES: RimFinishOption[] = [
  { id: 'silver', name: 'Brushed Alloy', hex: '#bcc6d4', color: 0xbcc6d4, metalness: 0.94, roughness: 0.22 },
  { id: 'gold', name: 'Satin Bronze Gold', hex: '#d9a441', color: 0xd9a441, metalness: 0.94, roughness: 0.24 },
  { id: 'carbon', name: 'Forged Obsidian', hex: '#282d38', color: 0x282d38, metalness: 0.85, roughness: 0.26 },
];

export function getRimFinish(id: RimFinishId): RimFinishOption {
  return RIM_FINISHES.find((r) => r.id === id) ?? RIM_FINISHES[0];
}

export interface SpoilerOption {
  id: SpoilerStyle;
  name: string;
}

export const SPOILER_STYLES: SpoilerOption[] = [
  { id: 'gt', name: 'GT Swan-Neck' },
  { id: 'twin-blade', name: 'Twin Aero' },
  { id: 'ducktail', name: 'Track Ducktail' },
];

export interface LiveryOption {
  id: LiveryPattern;
  name: string;
}

export const LIVERY_PATTERNS: LiveryOption[] = [
  { id: 'clean', name: 'Factory Solid' },
  { id: 'racing-stripe', name: 'Center GT Stripe' },
  { id: 'rally-slash', name: 'Side Works Slash' },
];

export interface UnderglowOption {
  name: string;
  hex: string;
  color: number | null;
}

export const UNDERGLOW_OPTIONS: UnderglowOption[] = [
  { name: 'Off', hex: '#1e2433', color: null },
  { name: 'Cyan Pulse', hex: '#00f5ff', color: 0x00f5ff },
  { name: 'Amber Ember', hex: '#f59e0b', color: 0xf59e0b },
  { name: 'Ice Blue', hex: '#38bdf8', color: 0x38bdf8 },
  { name: 'Crimson', hex: '#ef4444', color: 0xef4444 },
];

export interface WheelStyleOption {
  id: WheelStyle;
  name: string;
}

export const WHEEL_STYLES: WheelStyleOption[] = [
  { id: 'y-spoke', name: 'Forged Y-Spoke' },
  { id: '5-spoke', name: '5-Spoke Star' },
  { id: 'multi-mesh', name: 'Multi-Mesh' },
  { id: 'deep-dish', name: 'Deep-Dish' },
  { id: 'turbofan', name: 'Turbofan' },
  { id: 'aero-disc', name: 'Aero Disc' },
];

export interface PaintFinishOption {
  id: PaintFinish;
  name: string;
  metalness: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
}

export const PAINT_FINISHES: PaintFinishOption[] = [
  { id: 'metallic', name: 'Metallic', metalness: 0.64, roughness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.07 },
  { id: 'gloss', name: 'Deep Gloss', metalness: 0.28, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.04 },
  { id: 'matte', name: 'Stealth Matte', metalness: 0.22, roughness: 0.58, clearcoat: 0.14, clearcoatRoughness: 0.45 },
  { id: 'satin', name: 'Frozen Satin', metalness: 0.48, roughness: 0.38, clearcoat: 0.42, clearcoatRoughness: 0.26 },
];

export function getPaintFinishSpec(id: PaintFinish): PaintFinishOption {
  return PAINT_FINISHES.find((p) => p.id === id) ?? PAINT_FINISHES[0];
}

export interface WindowTintOption {
  id: WindowTint;
  name: string;
  color: number;
  opacity: number;
}

export const WINDOW_TINTS: WindowTintOption[] = [
  { id: 'clear', name: 'Clear', color: 0x1e3044, opacity: 0.52 },
  { id: 'smoke', name: 'Smoke', color: 0x0b121c, opacity: 0.76 },
  { id: 'dark', name: 'Limo Dark', color: 0x04070d, opacity: 0.92 },
  { id: 'blue-tint', name: 'Solar Blue', color: 0x08233d, opacity: 0.78 },
];

export function getWindowTintSpec(id: WindowTint): WindowTintOption {
  return WINDOW_TINTS.find((w) => w.id === id) ?? WINDOW_TINTS[1];
}

export interface ExhaustStyleOption {
  id: ExhaustStyle;
  name: string;
}

export const EXHAUST_STYLES: ExhaustStyleOption[] = [
  { id: 'dual-ti', name: 'Dual Titanium' },
  { id: 'quad-sport', name: 'Quad Sport' },
  { id: 'center-f1', name: 'Center F1' },
  { id: 'side-dump', name: 'Side Dump' },
];

export interface CaliperOption {
  name: string;
  hex: string;
  color: number;
}

export const CALIPER_COLORS: CaliperOption[] = [
  { name: 'Race Red', hex: '#ef4444', color: 0xef4444 },
  { name: 'Brembo Gold', hex: '#f59e0b', color: 0xf59e0b },
  { name: 'Acid Lime', hex: '#a3e635', color: 0xa3e635 },
  { name: 'Hyper Cyan', hex: '#00f5ff', color: 0x00f5ff },
  { name: 'Graphite', hex: '#64748b', color: 0x64748b },
];

export interface CarSpec {
  id: CarId;
  name: string;
  category: CarCategory;
  classLabel: string;
  tagline: string;
  bodyStyle: 'gt' | 'baja' | 'supercar' | 'prototype' | 'openwheel' | 'trophy' | 'hyper-ev' | 'muscle' | 'rally-sedan';
  drivetrain: 'RWD' | 'AWD';
  massKg: number;
  unlockCost: number;
  unlockLevel: number;
  defaultColor: number;
  accentColor: number;
  caliperColor: number;
  flameCoreColor: number;
  flameOuterColor: number;
  // Display bars 0..100
  speedStat: number;
  accelStat: number;
  handlingStat: number;
  nitroStat: number;
  // Simulation base physics parameters
  maxSpeed: number;
  boostMaxSpeed: number;
  accel: number;
  boostAccel: number;
  brakingPower: number;
  turnRate: number;
  driftGrip: number;
  boostDrain: number;
  downforceCoef: number;        // 0..1.25 high-speed stability & cornering grip gain
  offroadPenaltyResist: number; // 0..1 resistance to sand/water speed drag
  suspensionTravel: number;     // 0.6..1.6 visual/physical chassis compliance
  engineProfile: 'v8' | 'rally' | 'v12' | 'proto' | 'ev';
}

export interface PaintOption {
  name: string;
  hex: string;
  color: number;
}

export const PAINT_SWATCHES: PaintOption[] = [
  { name: 'Papaya Spark', hex: '#ff6414', color: 0xff6414 },
  { name: 'Monaco Cobalt', hex: '#1e6bff', color: 0x1e6bff },
  { name: 'Rosso Corsa', hex: '#e62238', color: 0xe62238 },
  { name: 'Viper Emerald', hex: '#00c48c', color: 0x00c48c },
  { name: 'Solar Gold', hex: '#f5b700', color: 0xf5b700 },
  { name: 'Obsidian Pearl', hex: '#262b38', color: 0x262b38 },
  { name: 'Arctic White', hex: '#cfd5df', color: 0xcfd5df },
  { name: 'Titanium Slate', hex: '#64748b', color: 0x64748b },
];

export const CAR_CATEGORIES: Array<{ id: CarCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All (26)' },
  { id: 'hypercar', label: 'Hypercars' },
  { id: 'supercar', label: 'Supercars' },
  { id: 'muscle', label: 'Muscle' },
  { id: 'rally', label: 'Rally' },
  { id: 'track', label: 'Track' },
  { id: 'raid', label: 'Raid' },
  { id: 'proto', label: 'Proto & F1' },
];

export const CAR_CATALOG: CarSpec[] = [
  // --- Original 9 Cars (all preserved, infinite currency unlocked) ---
  {
    id: 'apex',
    name: 'APEX GT-R',
    category: 'track',
    classLabel: 'S1 TRACK',
    tagline: 'Twin-Turbo V8 Widebody Coupe',
    bodyStyle: 'gt',
    drivetrain: 'RWD',
    massKg: 1380,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0xff6414,
    accentColor: 0xffd60a,
    caliperColor: 0xffd60a,
    flameCoreColor: 0x6beeff,
    flameOuterColor: 0xff5a00,
    speedStat: 88,
    accelStat: 86,
    handlingStat: 90,
    nitroStat: 88,
    maxSpeed: 37,
    boostMaxSpeed: 56,
    accel: 30,
    boostAccel: 52,
    brakingPower: 43,
    turnRate: 2.35,
    driftGrip: 4.3,
    boostDrain: 30,
    downforceCoef: 0.62,
    offroadPenaltyResist: 0.28,
    suspensionTravel: 0.92,
    engineProfile: 'v8',
  },
  {
    id: 'valkyrie',
    name: 'DUNE VALKYRIE',
    category: 'raid',
    classLabel: 'S1 RALLY',
    tagline: 'Long-Travel 4x4 Desert Raid GT',
    bodyStyle: 'baja',
    drivetrain: 'AWD',
    massKg: 1590,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x1e6bff,
    accentColor: 0x00f5d4,
    caliperColor: 0xff4d2e,
    flameCoreColor: 0x9ef0ff,
    flameOuterColor: 0xff7b00,
    speedStat: 82,
    accelStat: 92,
    handlingStat: 84,
    nitroStat: 96,
    maxSpeed: 35.5,
    boostMaxSpeed: 58,
    accel: 34,
    boostAccel: 58,
    brakingPower: 40,
    turnRate: 2.25,
    driftGrip: 3.8,
    boostDrain: 23,
    downforceCoef: 0.42,
    offroadPenaltyResist: 0.78,
    suspensionTravel: 1.38,
    engineProfile: 'rally',
  },
  {
    id: 'strada',
    name: 'SOLAR STRADA',
    category: 'hypercar',
    classLabel: 'S2 HYPER',
    tagline: 'Mid-Engine Carbon V12 Hypercar',
    bodyStyle: 'supercar',
    drivetrain: 'RWD',
    massKg: 1295,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0xe62238,
    accentColor: 0xffd166,
    caliperColor: 0xffe042,
    flameCoreColor: 0x80d8ff,
    flameOuterColor: 0xff3b00,
    speedStat: 96,
    accelStat: 88,
    handlingStat: 86,
    nitroStat: 84,
    maxSpeed: 40.5,
    boostMaxSpeed: 60,
    accel: 31,
    boostAccel: 56,
    brakingPower: 45,
    turnRate: 2.28,
    driftGrip: 4.1,
    boostDrain: 34,
    downforceCoef: 0.8,
    offroadPenaltyResist: 0.16,
    suspensionTravel: 0.78,
    engineProfile: 'v12',
  },
  {
    id: 'phantom',
    name: 'PHANTOM RS',
    category: 'proto',
    classLabel: 'X PROTO',
    tagline: 'Endurance Le Mans Aero Prototype',
    bodyStyle: 'prototype',
    drivetrain: 'AWD',
    massKg: 1120,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x00c48c,
    accentColor: 0xd9ff00,
    caliperColor: 0x00f5ff,
    flameCoreColor: 0x3ef8ff,
    flameOuterColor: 0xff6200,
    speedStat: 90,
    accelStat: 94,
    handlingStat: 95,
    nitroStat: 92,
    maxSpeed: 38.5,
    boostMaxSpeed: 59,
    accel: 35,
    boostAccel: 57,
    brakingPower: 49,
    turnRate: 2.55,
    driftGrip: 4.9,
    boostDrain: 27,
    downforceCoef: 0.96,
    offroadPenaltyResist: 0.34,
    suspensionTravel: 0.74,
    engineProfile: 'proto',
  },
  {
    id: 'vipera',
    name: 'VIPERA F1',
    category: 'proto',
    classLabel: 'X OPEN',
    tagline: 'Ground-Effect Carbon Formula Racer',
    bodyStyle: 'openwheel',
    drivetrain: 'RWD',
    massKg: 798,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x0ea5e9,
    accentColor: 0xffd166,
    caliperColor: 0xff3b00,
    flameCoreColor: 0x7ef3ff,
    flameOuterColor: 0xff5200,
    speedStat: 94,
    accelStat: 97,
    handlingStat: 99,
    nitroStat: 86,
    maxSpeed: 39.8,
    boostMaxSpeed: 61,
    accel: 37,
    boostAccel: 59,
    brakingPower: 54,
    turnRate: 2.75,
    driftGrip: 5.3,
    boostDrain: 31,
    downforceCoef: 1.08,
    offroadPenaltyResist: 0.14,
    suspensionTravel: 0.62,
    engineProfile: 'v12',
  },
  {
    id: 'goliath',
    name: 'GOLIATH TROPHY',
    category: 'raid',
    classLabel: 'S2 RAID',
    tagline: 'Twin-Shock V8 Unlimited Baja Truck',
    bodyStyle: 'trophy',
    drivetrain: 'AWD',
    massKg: 2140,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0xf5b700,
    accentColor: 0xff4500,
    caliperColor: 0xff4500,
    flameCoreColor: 0xffd97d,
    flameOuterColor: 0xff4d00,
    speedStat: 84,
    accelStat: 90,
    handlingStat: 80,
    nitroStat: 98,
    maxSpeed: 36.2,
    boostMaxSpeed: 59,
    accel: 33.5,
    boostAccel: 59,
    brakingPower: 38,
    turnRate: 2.15,
    driftGrip: 3.6,
    boostDrain: 21,
    downforceCoef: 0.35,
    offroadPenaltyResist: 0.9,
    suspensionTravel: 1.55,
    engineProfile: 'v8',
  },
  {
    id: 'vulcan',
    name: 'VULCAN GT3',
    category: 'track',
    classLabel: 'S1 TRACK',
    tagline: 'Naturally-Aspirated Flat-Six Club Racer',
    bodyStyle: 'gt',
    drivetrain: 'RWD',
    massKg: 1245,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x00d2a8,
    accentColor: 0xffffff,
    caliperColor: 0xff3b30,
    flameCoreColor: 0x8ef7ff,
    flameOuterColor: 0xff7a18,
    speedStat: 84,
    accelStat: 90,
    handlingStat: 96,
    nitroStat: 80,
    maxSpeed: 35,
    boostMaxSpeed: 52,
    accel: 32,
    boostAccel: 50,
    brakingPower: 47,
    turnRate: 2.62,
    driftGrip: 4.7,
    boostDrain: 27,
    downforceCoef: 0.7,
    offroadPenaltyResist: 0.2,
    suspensionTravel: 0.86,
    engineProfile: 'v12',
  },
  {
    id: 'tempest',
    name: 'TEMPEST RS',
    category: 'hypercar',
    classLabel: 'S2 HYPER',
    tagline: 'Twin-Turbo Hybrid AWD Hypercar',
    bodyStyle: 'supercar',
    drivetrain: 'AWD',
    massKg: 1465,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x6366f1,
    accentColor: 0x38e8ff,
    caliperColor: 0x38e8ff,
    flameCoreColor: 0x9ff4ff,
    flameOuterColor: 0x2f7bff,
    speedStat: 97,
    accelStat: 95,
    handlingStat: 88,
    nitroStat: 94,
    maxSpeed: 40,
    boostMaxSpeed: 60,
    accel: 34,
    boostAccel: 56,
    brakingPower: 45,
    turnRate: 2.42,
    driftGrip: 4.4,
    boostDrain: 33,
    downforceCoef: 0.78,
    offroadPenaltyResist: 0.24,
    suspensionTravel: 0.9,
    engineProfile: 'ev',
  },
  {
    id: 'eclipse',
    name: 'ECLIPSE EV-X',
    category: 'hypercar',
    classLabel: 'X HYPER',
    tagline: 'Tri-Motor Plasma Torque Hypercar',
    bodyStyle: 'hyper-ev',
    drivetrain: 'AWD',
    massKg: 1460,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x3b82f6,
    accentColor: 0x3ef8ff,
    caliperColor: 0x3ef8ff,
    flameCoreColor: 0xc2f9ff,
    flameOuterColor: 0x00d9ff,
    speedStat: 97,
    accelStat: 99,
    handlingStat: 93,
    nitroStat: 95,
    maxSpeed: 41.2,
    boostMaxSpeed: 62.5,
    accel: 39,
    boostAccel: 62,
    brakingPower: 48,
    turnRate: 2.52,
    driftGrip: 4.75,
    boostDrain: 26,
    downforceCoef: 0.88,
    offroadPenaltyResist: 0.32,
    suspensionTravel: 0.78,
    engineProfile: 'ev',
  },

  // --- 4 New Muscle Cars ---
  {
    id: 'mustang',
    name: 'IRONCLAD V8',
    category: 'muscle',
    classLabel: 'A MUSCLE',
    tagline: 'Supercharged 5.2L Fastback Drift Brawler',
    bodyStyle: 'muscle',
    drivetrain: 'RWD',
    massKg: 1710,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0xb91c1c,
    accentColor: 0xf8fafc,
    caliperColor: 0xf59e0b,
    flameCoreColor: 0xffefc2,
    flameOuterColor: 0xff5a00,
    speedStat: 86,
    accelStat: 85,
    handlingStat: 76,
    nitroStat: 90,
    maxSpeed: 37.6,
    boostMaxSpeed: 57.5,
    accel: 31.8,
    boostAccel: 55.5,
    brakingPower: 38.5,
    turnRate: 2.12,
    driftGrip: 3.35, // long sweeping smoky power slides!
    boostDrain: 27,
    downforceCoef: 0.44,
    offroadPenaltyResist: 0.3,
    suspensionTravel: 1.08,
    engineProfile: 'v8',
  },
  {
    id: 'challenger',
    name: 'HELLHOUND 6.4',
    category: 'muscle',
    classLabel: 'A MUSCLE',
    tagline: 'Heavyweight Drag-Strip HEMI Brute',
    bodyStyle: 'muscle',
    drivetrain: 'RWD',
    massKg: 1920,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x334155,
    accentColor: 0xf97316,
    caliperColor: 0xef4444,
    flameCoreColor: 0xffe4b5,
    flameOuterColor: 0xff3b00,
    speedStat: 91,
    accelStat: 89,
    handlingStat: 69,
    nitroStat: 96,
    maxSpeed: 39.2,
    boostMaxSpeed: 60.8,
    accel: 34.8,
    boostAccel: 61,
    brakingPower: 35.5,
    turnRate: 1.98,
    driftGrip: 3.1,
    boostDrain: 24,
    downforceCoef: 0.34,
    offroadPenaltyResist: 0.32,
    suspensionTravel: 1.15,
    engineProfile: 'v8',
  },
  {
    id: 'camaro',
    name: 'STRIKER ZL1',
    category: 'muscle',
    classLabel: 'S1 MUSCLE',
    tagline: 'Track-Pack Widebody American Coupe',
    bodyStyle: 'muscle',
    drivetrain: 'RWD',
    massKg: 1640,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0xf59e0b,
    accentColor: 0x0f172a,
    caliperColor: 0xf59e0b,
    flameCoreColor: 0x7dd3fc,
    flameOuterColor: 0xff6200,
    speedStat: 88,
    accelStat: 87,
    handlingStat: 85,
    nitroStat: 86,
    maxSpeed: 37.8,
    boostMaxSpeed: 56.8,
    accel: 32.2,
    boostAccel: 54,
    brakingPower: 43,
    turnRate: 2.32,
    driftGrip: 4.0,
    boostDrain: 29,
    downforceCoef: 0.62,
    offroadPenaltyResist: 0.25,
    suspensionTravel: 0.94,
    engineProfile: 'v8',
  },
  {
    id: 'corvette',
    name: 'STINGRAY Z06',
    category: 'muscle',
    classLabel: 'S1 SUPER-MUSCLE',
    tagline: 'Flat-Plane V8 Mid-Engine American Icon',
    bodyStyle: 'supercar',
    drivetrain: 'RWD',
    massKg: 1560,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x0284c7,
    accentColor: 0xe2e8f0,
    caliperColor: 0x38bdf8,
    flameCoreColor: 0x93c5fd,
    flameOuterColor: 0xff6414,
    speedStat: 92,
    accelStat: 91,
    handlingStat: 90,
    nitroStat: 85,
    maxSpeed: 39.0,
    boostMaxSpeed: 58.2,
    accel: 33.4,
    boostAccel: 55.2,
    brakingPower: 46,
    turnRate: 2.48,
    driftGrip: 4.45,
    boostDrain: 30,
    downforceCoef: 0.72,
    offroadPenaltyResist: 0.2,
    suspensionTravel: 0.84,
    engineProfile: 'v8',
  },

  // --- 4 New Rally Cars ---
  {
    id: 'lancerevo',
    name: 'TARMAC ZERO',
    category: 'rally',
    classLabel: 'A RALLY',
    tagline: 'Active-Yaw AWD Turbo Rally Sedan',
    bodyStyle: 'rally-sedan',
    drivetrain: 'AWD',
    massKg: 1410,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0xe2e8f0,
    accentColor: 0xef4444,
    caliperColor: 0xef4444,
    flameCoreColor: 0xa5f3fc,
    flameOuterColor: 0xff6b00,
    speedStat: 80,
    accelStat: 91,
    handlingStat: 92,
    nitroStat: 90,
    maxSpeed: 34.8,
    boostMaxSpeed: 54.0,
    accel: 34.2,
    boostAccel: 56.5,
    brakingPower: 44.5,
    turnRate: 2.58,
    driftGrip: 4.25,
    boostDrain: 24,
    downforceCoef: 0.56,
    offroadPenaltyResist: 0.82,
    suspensionTravel: 1.24,
    engineProfile: 'rally',
  },
  {
    id: 'subaru',
    name: 'BOXER WRC',
    category: 'rally',
    classLabel: 'A RALLY',
    tagline: 'Symmetrical AWD Gravel Slide Legend',
    bodyStyle: 'rally-sedan',
    drivetrain: 'AWD',
    massKg: 1375,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x1d4ed8,
    accentColor: 0xfacc15,
    caliperColor: 0xfacc15,
    flameCoreColor: 0xbae6fd,
    flameOuterColor: 0xf59e0b,
    speedStat: 79,
    accelStat: 90,
    handlingStat: 93,
    nitroStat: 91,
    maxSpeed: 34.4,
    boostMaxSpeed: 53.6,
    accel: 33.8,
    boostAccel: 55.8,
    brakingPower: 43.8,
    turnRate: 2.62,
    driftGrip: 3.95,
    boostDrain: 24,
    downforceCoef: 0.54,
    offroadPenaltyResist: 0.86,
    suspensionTravel: 1.28,
    engineProfile: 'rally',
  },
  {
    id: 'stratos',
    name: 'LANZA 75',
    category: 'rally',
    classLabel: 'A CLASSIC RALLY',
    tagline: 'Featherweight V6 Wedge Tarmac Dancer',
    bodyStyle: 'gt',
    drivetrain: 'RWD',
    massKg: 980,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x16a34a,
    accentColor: 0xffffff,
    caliperColor: 0xf59e0b,
    flameCoreColor: 0xfef08a,
    flameOuterColor: 0xf97316,
    speedStat: 78,
    accelStat: 92,
    handlingStat: 95,
    nitroStat: 87,
    maxSpeed: 34.0,
    boostMaxSpeed: 52.8,
    accel: 35.0,
    boostAccel: 54.0,
    brakingPower: 46.5,
    turnRate: 2.74,
    driftGrip: 3.7,
    boostDrain: 25,
    downforceCoef: 0.48,
    offroadPenaltyResist: 0.72,
    suspensionTravel: 1.18,
    engineProfile: 'rally',
  },
  {
    id: 'rs200',
    name: 'GROUP-B FURY',
    category: 'rally',
    classLabel: 'S1 GROUP B',
    tagline: 'Mid-Engine Boosted Monster Homologation',
    bodyStyle: 'rally-sedan',
    drivetrain: 'AWD',
    massKg: 1050,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0xf8fafc,
    accentColor: 0x2563eb,
    caliperColor: 0x38bdf8,
    flameCoreColor: 0x7ef3ff,
    flameOuterColor: 0xff4500,
    speedStat: 85,
    accelStat: 98,
    handlingStat: 90,
    nitroStat: 94,
    maxSpeed: 36.6,
    boostMaxSpeed: 57.6,
    accel: 38.2,
    boostAccel: 62.5,
    brakingPower: 45,
    turnRate: 2.54,
    driftGrip: 3.85,
    boostDrain: 22,
    downforceCoef: 0.58,
    offroadPenaltyResist: 0.88,
    suspensionTravel: 1.32,
    engineProfile: 'rally',
  },

  // --- 4 New Supercars ---
  {
    id: 'huracan',
    name: 'TEMPESTA V10',
    category: 'supercar',
    classLabel: 'S2 SUPER',
    tagline: 'Naturally-Aspirated 8,500 RPM V10 Wedge',
    bodyStyle: 'supercar',
    drivetrain: 'AWD',
    massKg: 1422,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x22c55e,
    accentColor: 0x0f172a,
    caliperColor: 0x22c55e,
    flameCoreColor: 0x86efac,
    flameOuterColor: 0xff6200,
    speedStat: 93,
    accelStat: 93,
    handlingStat: 91,
    nitroStat: 86,
    maxSpeed: 39.4,
    boostMaxSpeed: 58.6,
    accel: 34.4,
    boostAccel: 55.8,
    brakingPower: 47.5,
    turnRate: 2.5,
    driftGrip: 4.55,
    boostDrain: 29,
    downforceCoef: 0.78,
    offroadPenaltyResist: 0.2,
    suspensionTravel: 0.8,
    engineProfile: 'v12',
  },
  {
    id: 'ferrari',
    name: 'SCUDERIA 488',
    category: 'supercar',
    classLabel: 'S2 SUPER',
    tagline: 'Twin-Turbo V8 Italian Apex Precision',
    bodyStyle: 'supercar',
    drivetrain: 'RWD',
    massKg: 1370,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0xdc2626,
    accentColor: 0xfacc15,
    caliperColor: 0xfacc15,
    flameCoreColor: 0x93c5fd,
    flameOuterColor: 0xff3b00,
    speedStat: 92,
    accelStat: 92,
    handlingStat: 94,
    nitroStat: 85,
    maxSpeed: 38.9,
    boostMaxSpeed: 57.8,
    accel: 33.8,
    boostAccel: 54.6,
    brakingPower: 49,
    turnRate: 2.58,
    driftGrip: 4.65,
    boostDrain: 29,
    downforceCoef: 0.84,
    offroadPenaltyResist: 0.16,
    suspensionTravel: 0.76,
    engineProfile: 'v8',
  },
  {
    id: 'mclaren',
    name: 'WRAITH 765LT',
    category: 'supercar',
    classLabel: 'S2 SUPER',
    tagline: 'Carbon Monocage Longtail Aero Scalpel',
    bodyStyle: 'supercar',
    drivetrain: 'RWD',
    massKg: 1229,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0xf97316,
    accentColor: 0x0f172a,
    caliperColor: 0xf97316,
    flameCoreColor: 0x7dd3fc,
    flameOuterColor: 0xff5a00,
    speedStat: 94,
    accelStat: 95,
    handlingStat: 93,
    nitroStat: 87,
    maxSpeed: 39.8,
    boostMaxSpeed: 59.5,
    accel: 35.4,
    boostAccel: 57.4,
    brakingPower: 49.5,
    turnRate: 2.6,
    driftGrip: 4.5,
    boostDrain: 28,
    downforceCoef: 0.88,
    offroadPenaltyResist: 0.15,
    suspensionTravel: 0.72,
    engineProfile: 'v8',
  },
  {
    id: 'porsche',
    name: 'WEISSACH RS',
    category: 'supercar',
    classLabel: 'S2 TRACK',
    tagline: 'Rear-Engined Trail-Braking Weapon',
    bodyStyle: 'gt',
    drivetrain: 'RWD',
    massKg: 1415,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0xe2e8f0,
    accentColor: 0xef4444,
    caliperColor: 0xfacc15,
    flameCoreColor: 0xa5f3fc,
    flameOuterColor: 0xf97316,
    speedStat: 89,
    accelStat: 92,
    handlingStat: 97,
    nitroStat: 84,
    maxSpeed: 37.9,
    boostMaxSpeed: 56.2,
    accel: 34.0,
    boostAccel: 53.5,
    brakingPower: 51.5,
    turnRate: 2.68,
    driftGrip: 5.05,
    boostDrain: 28,
    downforceCoef: 0.94,
    offroadPenaltyResist: 0.18,
    suspensionTravel: 0.78,
    engineProfile: 'v12',
  },

  // --- 4 New Hypercars ---
  {
    id: 'bugatti',
    name: 'VITESSE W16',
    category: 'hypercar',
    classLabel: 'X HYPER',
    tagline: 'Quad-Turbo 16-Cylinder Velocity King',
    bodyStyle: 'supercar',
    drivetrain: 'AWD',
    massKg: 1945,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x0f172a,
    accentColor: 0x38bdf8,
    caliperColor: 0x38bdf8,
    flameCoreColor: 0x7dd3fc,
    flameOuterColor: 0x0284c7,
    speedStat: 100,
    accelStat: 96,
    handlingStat: 83,
    nitroStat: 98,
    maxSpeed: 43.2,
    boostMaxSpeed: 65.0,
    accel: 37.5,
    boostAccel: 63.0,
    brakingPower: 46,
    turnRate: 2.24,
    driftGrip: 4.35,
    boostDrain: 24,
    downforceCoef: 0.85,
    offroadPenaltyResist: 0.28,
    suspensionTravel: 0.84,
    engineProfile: 'v12',
  },
  {
    id: 'koenigsegg',
    name: 'AETHER RS',
    category: 'hypercar',
    classLabel: 'X HYPER',
    tagline: 'Twin-Turbo V8 Mega-Torque Drift Missile',
    bodyStyle: 'hyper-ev',
    drivetrain: 'RWD',
    massKg: 1290,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0xf8fafc,
    accentColor: 0xf59e0b,
    caliperColor: 0xf59e0b,
    flameCoreColor: 0xfffbeb,
    flameOuterColor: 0xf59e0b,
    speedStat: 99,
    accelStat: 95,
    handlingStat: 90,
    nitroStat: 96,
    maxSpeed: 42.6,
    boostMaxSpeed: 64.5,
    accel: 36.8,
    boostAccel: 64.0,
    brakingPower: 48.5,
    turnRate: 2.48,
    driftGrip: 3.95, // intentionally playful mega-power slides
    boostDrain: 25,
    downforceCoef: 0.9,
    offroadPenaltyResist: 0.2,
    suspensionTravel: 0.74,
    engineProfile: 'proto',
  },
  {
    id: 'pagani',
    name: 'ZONDA ARIA',
    category: 'hypercar',
    classLabel: 'X HYPER',
    tagline: 'Handcrafted V12 Featherweight Sculpture',
    bodyStyle: 'supercar',
    drivetrain: 'RWD',
    massKg: 1070,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x64748b,
    accentColor: 0xeab308,
    caliperColor: 0xeab308,
    flameCoreColor: 0xfef08a,
    flameOuterColor: 0xff5200,
    speedStat: 95,
    accelStat: 94,
    handlingStat: 96,
    nitroStat: 89,
    maxSpeed: 40.4,
    boostMaxSpeed: 60.6,
    accel: 35.6,
    boostAccel: 57.5,
    brakingPower: 50.5,
    turnRate: 2.66,
    driftGrip: 4.8,
    boostDrain: 27,
    downforceCoef: 0.94,
    offroadPenaltyResist: 0.16,
    suspensionTravel: 0.7,
    engineProfile: 'v12',
  },
  {
    id: 'valkyrie_amr',
    name: 'VALKYRIE AMR',
    category: 'hypercar',
    classLabel: 'X TRACK HYPER',
    tagline: 'Venturi-Tunnel Track-Only V12 Hypercar',
    bodyStyle: 'prototype',
    drivetrain: 'RWD',
    massKg: 1030,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x0f766e,
    accentColor: 0xa3e635,
    caliperColor: 0xa3e635,
    flameCoreColor: 0xa5f3fc,
    flameOuterColor: 0x0ea5e9,
    speedStat: 98,
    accelStat: 97,
    handlingStat: 99,
    nitroStat: 91,
    maxSpeed: 41.8,
    boostMaxSpeed: 63.2,
    accel: 37.8,
    boostAccel: 60.5,
    brakingPower: 55.0,
    turnRate: 2.78,
    driftGrip: 5.4,
    boostDrain: 27,
    downforceCoef: 1.22,
    offroadPenaltyResist: 0.12,
    suspensionTravel: 0.62,
    engineProfile: 'proto',
  },
  {
    id: 'ultra',
    name: 'HYPERION ULTRA-X',
    category: 'hypercar',
    classLabel: 'Ω ULTRA',
    tagline: 'Carbon-Graphene Active-Aero Fusion Hypercar',
    bodyStyle: 'prototype',
    drivetrain: 'AWD',
    massKg: 980,
    unlockCost: 0,
    unlockLevel: 1,
    defaultColor: 0x112a52,
    accentColor: 0x00f5ff,
    caliperColor: 0xfacc15,
    flameCoreColor: 0xe0f2fe,
    flameOuterColor: 0x00e5ff,
    speedStat: 100,
    accelStat: 100,
    handlingStat: 100,
    nitroStat: 100,
    maxSpeed: 46.5,
    boostMaxSpeed: 72.0,
    accel: 44.0,
    boostAccel: 72.0,
    brakingPower: 64.0,
    turnRate: 2.95,
    driftGrip: 5.85,
    boostDrain: 18,
    downforceCoef: 1.3,
    offroadPenaltyResist: 0.55,
    suspensionTravel: 0.68,
    engineProfile: 'proto',
  },
];

export function getCarSpec(id: CarId): CarSpec {
  return CAR_CATALOG.find((c) => c.id === id) ?? CAR_CATALOG[0];
}

export interface UpgradeDefinition {
  key: UpgradeKey;
  label: string;
  shortDesc: string;
  costs: [number, number, number]; // Free with infinite currency
}

export const UPGRADE_DEFS: UpgradeDefinition[] = [
  { key: 'engine', label: 'Twin-Turbo Block', shortDesc: '+Top Speed & Torque', costs: [0, 0, 0] },
  { key: 'nitro', label: 'Cryo N2O System', shortDesc: '+Boost Power & Capacity', costs: [0, 0, 0] },
  { key: 'tires', label: 'Semi-Slick Compound', shortDesc: '+Grip & Drift Control', costs: [0, 0, 0] },
  { key: 'suspension', label: 'Active Coilovers', shortDesc: '+Turn-In & Offroad Compliance', costs: [0, 0, 0] },
  { key: 'aero', label: 'Carbon Aero Kit', shortDesc: '+High-Speed Downforce & Brakes', costs: [0, 0, 0] },
];

export const DEFAULT_UPGRADES: CarUpgrades = {
  engine: 0,
  nitro: 0,
  tires: 0,
  suspension: 0,
  aero: 0,
};

export function createDefaultUpgrades(): CarUpgrades {
  return { ...DEFAULT_UPGRADES };
}

export function createDefaultVisualConfig(carId: CarId): CarVisualConfig {
  const spec = getCarSpec(carId);
  if (carId === 'ultra') {
    return {
      paintColor: spec.defaultColor,
      paintFinish: 'gloss',
      rimFinish: 'gold',
      wheelStyle: 'aero-disc',
      spoilerStyle: 'twin-blade',
      liveryPattern: 'racing-stripe',
      underglowColor: 0x00f5ff,
      windowTint: 'blue-tint',
      caliperColor: spec.caliperColor,
      exhaustStyle: 'quad-sport',
    };
  }
  const wheelStyle: WheelStyle =
    spec.bodyStyle === 'hyper-ev' || spec.bodyStyle === 'openwheel'
      ? 'aero-disc'
      : spec.bodyStyle === 'muscle'
      ? 'deep-dish'
      : spec.bodyStyle === 'rally-sedan' || spec.bodyStyle === 'baja'
      ? 'turbofan'
      : spec.bodyStyle === 'supercar'
      ? 'multi-mesh'
      : spec.bodyStyle === 'prototype'
      ? '5-spoke'
      : 'y-spoke';
  const paintFinish: PaintFinish =
    spec.bodyStyle === 'trophy' ? 'matte' : spec.bodyStyle === 'baja' ? 'satin' : 'metallic';
  const exhaustStyle: ExhaustStyle =
    spec.bodyStyle === 'openwheel'
      ? 'center-f1'
      : spec.bodyStyle === 'supercar' || spec.id === 'phantom' || spec.bodyStyle === 'hyper-ev'
      ? 'quad-sport'
      : 'dual-ti';
  return {
    paintColor: spec.defaultColor,
    paintFinish,
    rimFinish: 'silver',
    wheelStyle,
    spoilerStyle: 'gt',
    liveryPattern: 'clean',
    underglowColor: null,
    windowTint: 'smoke',
    caliperColor: spec.caliperColor,
    exhaustStyle,
  };
}

export interface EffectiveCarStats {
  maxSpeed: number;
  boostMaxSpeed: number;
  accel: number;
  boostAccel: number;
  brakingPower: number;
  turnRate: number;
  driftGrip: number;
  boostDrain: number;
  downforceCoef: number;
  offroadPenaltyResist: number;
  suspensionTravel: number;
  speedBonusBar: number;
  accelBonusBar: number;
  handlingBonusBar: number;
  nitroBonusBar: number;
}

export function computeEffectiveCarStats(
  spec: CarSpec,
  upgrades: Partial<CarUpgrades> = DEFAULT_UPGRADES,
): EffectiveCarStats {
  const eng = Math.max(0, Math.min(3, upgrades.engine ?? 0));
  const nit = Math.max(0, Math.min(3, upgrades.nitro ?? 0));
  const tir = Math.max(0, Math.min(3, upgrades.tires ?? 0));
  const sus = Math.max(0, Math.min(3, upgrades.suspension ?? 0));
  const aer = Math.max(0, Math.min(3, upgrades.aero ?? 0));

  return {
    maxSpeed: spec.maxSpeed * (1 + eng * 0.042),
    boostMaxSpeed: spec.boostMaxSpeed * (1 + eng * 0.032 + nit * 0.035),
    accel: spec.accel * (1 + eng * 0.065 + tir * 0.025),
    boostAccel: spec.boostAccel * (1 + nit * 0.07 + eng * 0.035),
    brakingPower: spec.brakingPower * (1 + tir * 0.05 + aer * 0.04),
    turnRate: spec.turnRate * (1 + sus * 0.045 + tir * 0.03),
    driftGrip: spec.driftGrip * (1 + tir * 0.075 + aer * 0.035),
    boostDrain: spec.boostDrain * Math.pow(0.91, nit),
    downforceCoef: Math.min(1.3, spec.downforceCoef + aer * 0.09),
    offroadPenaltyResist: Math.min(0.94, spec.offroadPenaltyResist + sus * 0.08),
    suspensionTravel: spec.suspensionTravel * (1 + sus * 0.06),
    speedBonusBar: Math.round(eng * 2.5 + aer * 0.5),
    accelBonusBar: Math.round(eng * 2.0 + tir * 1.2),
    handlingBonusBar: Math.round(tir * 1.8 + sus * 1.6 + aer * 1.2),
    nitroBonusBar: Math.round(nit * 3.2),
  };
}
