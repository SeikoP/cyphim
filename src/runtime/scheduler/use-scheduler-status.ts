import { useSyncExternalStore } from "react";
import { getSchedulerSnapshot, subscribeSchedulerStatus } from "./task-scheduler";

export function useSchedulerStatus() {
  return useSyncExternalStore(subscribeSchedulerStatus, getSchedulerSnapshot, getSchedulerSnapshot);
}
