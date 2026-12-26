import {
  CarId,
  CarUpgrades,
  CarVisualConfig,
  LiveryPattern,
  RimFinishId,
  SpoilerStyle,
  UpgradeKey,
} from './types';

export type { CarId, RimFinishId };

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
  { name: 'Papaya Ember', hex: '#ff6414', color: 0xff6414 },
  { name: 'Ultraviolet', hex: '#9d4edd', color: 0x9d4edd },
  { name: 'Acid Volt', hex: '#aaff00', color: 0xaaff00 },
];

export interface CarSpec {
  id: CarId;
  name: string;
  classLabel: string;
  tagline: string;
  bodyStyle: 'gt' | 'baja' | 'supercar' | 'prototype' | 'openwheel' | 'trophy' | 'hyper-ev';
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
  downforceCoef: number;        // 0..1 high-speed stability & cornering grip gain
  offroadPenaltyResist: number; // 0..1 resistance to sand/water speed drag
  suspensionTravel: number;     // 0.7..1.4 visual/physical chassis compliance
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
  { name: 'Ultraviolet', hex: '#7c3aed', color: 0x7c3aed },
];

export const CAR_CATALOG: CarSpec[] = [
  {
    id: 'apex',
    name: 'APEX GT-R',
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
    classLabel: 'S2 HYPER',
    tagline: 'Mid-Engine Carbon V12 Hypercar',
    bodyStyle: 'supercar',
    drivetrain: 'RWD',
    massKg: 1295,
    unlockCost: 1500,
    unlockLevel: 2,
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
    classLabel: 'X PROTO',
    tagline: 'Endurance Le Mans Aero Prototype',
    bodyStyle: 'prototype',
    drivetrain: 'AWD',
    massKg: 1120,
    unlockCost: 3000,
    unlockLevel: 3,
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
    classLabel: 'S2 RAID',
    tagline: 'Twin-Shock V8 Unlimited Baja Truck',
    bodyStyle: 'trophy',
    drivetrain: 'AWD',
    massKg: 2140,
    unlockCost: 2200,
    unlockLevel: 2,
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
    offroadPenaltyResist: 0.90,
    suspensionTravel: 1.55,
    engineProfile: 'v8',
  },
  {
    id: 'vulcan',
    name: 'VULCAN GT3',
    classLabel: 'S1 TRACK',
    tagline: 'Naturally-Aspirated Flat-Six Club Racer',
    bodyStyle: 'gt',
    drivetrain: 'RWD',
    massKg: 1245,
    unlockCost: 2600,
    unlockLevel: 3,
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
    classLabel: 'S2 HYPER',
    tagline: 'Twin-Turbo Hybrid AWD Hypercar',
    bodyStyle: 'supercar',
    drivetrain: 'AWD',
    massKg: 1465,
    unlockCost: 5200,
    unlockLevel: 4,
    defaultColor: 0x7c3aed,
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
    classLabel: 'X HYPER',
    tagline: 'Tri-Motor Plasma Torque Hypercar',
    bodyStyle: 'hyper-ev',
    drivetrain: 'AWD',
    massKg: 1460,
    unlockCost: 3800,
    unlockLevel: 3,
    defaultColor: 0x7c3aed,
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
];

export function getCarSpec(id: CarId): CarSpec {
  return CAR_CATALOG.find((c) => c.id === id) ?? CAR_CATALOG[0];
}

export interface UpgradeDefinition {
  key: UpgradeKey;
  label: string;
  shortDesc: string;
  costs: [number, number, number]; // Lv1, Lv2, Lv3
}

export const UPGRADE_DEFS: UpgradeDefinition[] = [
  { key: 'engine', label: 'Twin-Turbo Block', shortDesc: '+Top Speed & Torque', costs: [400, 900, 1600] },
  { key: 'nitro', label: 'Cryo N2O System', shortDesc: '+Boost Power & Capacity', costs: [350, 800, 1450] },
  { key: 'tires', label: 'Semi-Slick Compound', shortDesc: '+Grip & Drift Control', costs: [350, 850, 1500] },
  { key: 'suspension', label: 'Active Coilovers', shortDesc: '+Turn-In & Offroad Compliance', costs: [300, 750, 1350] },
  { key: 'aero', label: 'Carbon Aero Kit', shortDesc: '+High-Speed Downforce & Brakes', costs: [350, 820, 1480] },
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
  return {
    paintColor: spec.defaultColor,
    rimFinish: 'silver',
    spoilerStyle: 'gt',
    liveryPattern: 'clean',
    underglowColor: null,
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
    downforceCoef: Math.min(1.25, spec.downforceCoef + aer * 0.09),
    offroadPenaltyResist: Math.min(0.92, spec.offroadPenaltyResist + sus * 0.08),
    suspensionTravel: spec.suspensionTravel * (1 + sus * 0.06),
    speedBonusBar: Math.round(eng * 2.5 + aer * 0.5),
    accelBonusBar: Math.round(eng * 2.0 + tir * 1.2),
    handlingBonusBar: Math.round(tir * 1.8 + sus * 1.6 + aer * 1.2),
    nitroBonusBar: Math.round(nit * 3.2),
  };
}
