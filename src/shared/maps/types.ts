import type { ObstacleKind, Rect, SubStageId, WorldNumber } from '../types';

export interface ObstacleBlueprint {
  id: string;
  kind: ObstacleKind;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  patrolMinX?: number;
  patrolMaxX?: number;
  patrolMinY?: number;
  patrolMaxY?: number;
  label?: string;
}

export interface WindPattern {
  vx: number;
  vy: number;
  cycleMs: number;
  activeMs: number;
}

export interface StageMapDefinition {
  id: SubStageId;
  world: WorldNumber;
  name: string;
  spawn: { x: number; y: number };
  exitRect: Rect | null;
  walls: Rect[];
  obstacles: ObstacleBlueprint[];
  carobPods: { id: string; x: number; y: number }[];
  sandTiles: { col: number; row: number }[];
  windPattern: WindPattern | null;
  visionRadius: number | null;
  goldPenalty: number;
  redCarpetTriggerY: number | null;
  throneRect: Rect | null;
  fatherRescueTriggerProgress: number | null;
  monologues: {
    hungry: string[];
    carob: string[];
    chase: string[];
  };
}
