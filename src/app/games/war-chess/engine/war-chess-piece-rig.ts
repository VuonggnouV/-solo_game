import * as THREE from 'three';
import { PieceColor, PieceType } from './war-chess-models';

export type AttackPhase = 'windup' | 'hold' | 'strike' | 'followthrough' | 'recover';

/**
 * Unified interface implemented by both procedural warriors and GLB-loaded models
 * so WarChessScene animates either layer identically.
 */
export interface PieceRig {
  readonly root: THREE.Group;
  readonly type: PieceType;
  readonly color: PieceColor;
  readonly isRanged: boolean;
  readonly phaseOffset: number;

  updateIdle(totalTime: number, dt: number): void;
  updateMove(progress: number, stridePhase: number): void;
  updateAttack(phase: AttackPhase, phaseT: number): void;
  resetPose(): void;
  setHitFlash(active: boolean): void;
  getStrikeOriginWorld(out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}
