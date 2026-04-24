type ScheduledHandle = {
  id: string;
  kind: "timeout" | "interval";
  namespace: string;
  createdAt: number;
  dispose: () => void;
};

const namespaceTasks = new Map<string, Set<ScheduledHandle>>();
const schedulerListeners = new Set<() => void>();
let nextTaskId = 1;
let currentSchedulerSnapshot: SchedulerTaskSnapshot[] = [];

function rebuildSchedulerSnapshot(): void {
  currentSchedulerSnapshot = Array.from(namespaceTasks.values())
    .flatMap((tasks) => Array.from(tasks))
    .map((task) => ({
      id: task.id,
      kind: task.kind,
      namespace: task.namespace,
      createdAt: task.createdAt,
    }))
    .sort((a, b) => a.namespace.localeCompare(b.namespace) || a.createdAt - b.createdAt);
}

function emitSchedulerStatus(): void {
  rebuildSchedulerSnapshot();
  for (const listener of schedulerListeners) {
    listener();
  }
}

function registerHandle(namespace: string, handle: ScheduledHandle): ScheduledHandle {
  const bucket = namespaceTasks.get(namespace) || new Set<ScheduledHandle>();
  bucket.add(handle);
  namespaceTasks.set(namespace, bucket);
  emitSchedulerStatus();
  return {
    ...handle,
    dispose: () => {
      handle.dispose();
      bucket.delete(handle);
      if (bucket.size === 0) {
        namespaceTasks.delete(namespace);
      }
      emitSchedulerStatus();
    },
  };
}

export function scheduleTimeout(namespace: string, task: () => void, delayMs: number): () => void {
  let registeredHandle: ScheduledHandle | null = null;
  const timer = window.setTimeout(() => {
    try {
      task();
    } finally {
      registeredHandle?.dispose();
    }
  }, delayMs);
  const handle = registerHandle(namespace, {
    id: `task-${nextTaskId++}`,
    kind: "timeout",
    namespace,
    createdAt: Date.now(),
    dispose: () => window.clearTimeout(timer),
  });
  registeredHandle = handle;
  return handle.dispose;
}

export function scheduleInterval(namespace: string, task: () => void, intervalMs: number): () => void {
  const timer = window.setInterval(task, intervalMs);
  const handle = registerHandle(namespace, {
    id: `task-${nextTaskId++}`,
    kind: "interval",
    namespace,
    createdAt: Date.now(),
    dispose: () => window.clearInterval(timer),
  });
  return handle.dispose;
}

export function clearScheduledNamespace(namespace: string): void {
  const bucket = namespaceTasks.get(namespace);
  if (!bucket) return;
  const tasks = Array.from(bucket);
  bucket.clear();
  namespaceTasks.delete(namespace);
  tasks.forEach((handle) => handle.dispose());
  emitSchedulerStatus();
}

export interface SchedulerTaskSnapshot {
  id: string;
  kind: "timeout" | "interval";
  namespace: string;
  createdAt: number;
}

export function getSchedulerSnapshot(): SchedulerTaskSnapshot[] {
  return currentSchedulerSnapshot;
}

export function subscribeSchedulerStatus(listener: () => void): () => void {
  schedulerListeners.add(listener);
  return () => {
    schedulerListeners.delete(listener);
  };
}
