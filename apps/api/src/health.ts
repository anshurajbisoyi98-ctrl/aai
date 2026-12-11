/** Liveness facts gathered by the process for /health. */
export interface HealthState {
  socketServerAttached: boolean;
  /** Worker heartbeat must be newer than this many seconds. */
  workerMaxAgeSeconds: number;
}

export const WORKER_HEARTBEAT_NAME = 'escalation-worker';
