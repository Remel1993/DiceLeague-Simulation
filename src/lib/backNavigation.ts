import { useEffect, useRef } from 'react';

export interface AppBackSnapshot {
  view: string;
  compView: string;
  careerTab: string;
  isChampionModalOpen: boolean;
  showChampionsHistory: boolean;
  showNewsModal: boolean;
  resetConfirmModal: boolean;
  hasEliminatedModal: boolean;
  isSeasonCalendarOpen: boolean;
  hasSimulationInjuryAlert: boolean;
  hasCareerReview: boolean;
  hasSelectedArchiveEntry: boolean;
  showExitConfirmModal?: boolean;
  activeStackCount: number;
}

export type AppBackAction =
  | 'closeExitConfirm'
  | 'stack'
  | 'closeChampionsHistory'
  | 'closeNewsModal'
  | 'closeResetConfirm'
  | 'closeEliminatedModal'
  | 'closeSeasonCalendar'
  | 'closeSimulationInjuryAlert'
  | 'closeCareerReview'
  | 'closeChampionModal'
  | 'clearArchiveEntry'
  | 'cancelCareerMatch'
  | 'careerTabMain'
  | 'cancelCompMatch'
  | 'compViewMain'
  | 'goHubFromComp'
  | 'goHub'
  | 'root';

export function resolveAppBackAction(state: AppBackSnapshot): AppBackAction {
  if (state.showExitConfirmModal) return 'closeExitConfirm';
  if (state.activeStackCount > 0) return 'stack';
  if (state.showChampionsHistory) return 'closeChampionsHistory';
  if (state.showNewsModal) return 'closeNewsModal';
  if (state.resetConfirmModal) return 'closeResetConfirm';
  if (state.hasEliminatedModal) return 'closeEliminatedModal';
  if (state.isSeasonCalendarOpen) return 'closeSeasonCalendar';
  if (state.hasSimulationInjuryAlert) return 'closeSimulationInjuryAlert';
  if (state.hasCareerReview) return 'closeCareerReview';
  if (state.isChampionModalOpen) return 'closeChampionModal';

  if (state.view === 'archive' && state.hasSelectedArchiveEntry) return 'clearArchiveEntry';
  if (state.view === 'careerMatch') return 'cancelCareerMatch';
  if (state.view === 'career' && state.careerTab && state.careerTab !== 'main') return 'careerTabMain';
  if (state.view === 'competition' && state.compView === 'playing') return 'cancelCompMatch';
  if (state.view === 'competition' && state.compView && state.compView !== 'main') return 'compViewMain';
  if (state.view === 'competition') return 'goHubFromComp';
  if (state.view && state.view !== 'hub') return 'goHub';

  return 'root';
}

export function computeDesiredHistoryDepth(state: AppBackSnapshot): number {
  let depth = 0;

  if (state.view && state.view !== 'hub') depth += 1;
  if (state.view === 'competition' && state.compView && state.compView !== 'main') depth += 1;
  if (state.view === 'career' && state.careerTab && state.careerTab !== 'main') depth += 1;
  if (state.view === 'archive' && state.hasSelectedArchiveEntry) depth += 1;

  if (state.showChampionsHistory) depth += 1;
  if (state.showNewsModal) depth += 1;
  if (state.resetConfirmModal) depth += 1;
  if (state.hasEliminatedModal) depth += 1;
  if (state.isSeasonCalendarOpen) depth += 1;
  if (state.hasSimulationInjuryAlert) depth += 1;
  if (state.hasCareerReview) depth += 1;
  if (state.isChampionModalOpen) depth += 1;
  if (state.showExitConfirmModal) depth += 1;

  depth += Math.max(0, state.activeStackCount || 0);
  return depth;
}

export function computeTargetGuardCount(desiredDepth: number): number {
  return Math.max(1, desiredDepth + 1);
}

export function getCapacitorAppPlugin(win: any = typeof window !== 'undefined' ? window : undefined): any | null {
  const isNative = typeof win?.Capacitor?.isNativePlatform === 'function'
    ? Boolean(win.Capacitor.isNativePlatform())
    : false;
  if (!isNative) return null;
  const app = win?.Capacitor?.Plugins?.App;
  if (app && typeof app.addListener === 'function') return app;
  return null;
}

type BackEntry = {
  id: number;
  handler: () => void;
};

let nextEntryId = 1;
const backStack: BackEntry[] = [];
const stackListeners = new Set<(count: number) => void>();

function notifyStackListeners() {
  const count = backStack.length;
  stackListeners.forEach((listener) => {
    try {
      listener(count);
    } catch {}
  });
}

export function getBackStackCount(): number {
  return backStack.length;
}

export function subscribeBackStack(listener: (count: number) => void): () => void {
  stackListeners.add(listener);
  return () => {
    stackListeners.delete(listener);
  };
}

export function registerBackHandler(handler: () => void): () => void {
  const id = nextEntryId++;
  backStack.push({ id, handler });
  notifyStackListeners();

  return () => {
    const idx = backStack.findIndex((entry) => entry.id === id);
    if (idx !== -1) {
      backStack.splice(idx, 1);
      notifyStackListeners();
    }
  };
}

export function invokeTopBackHandler(): boolean {
  if (backStack.length === 0) return false;
  const top = backStack[backStack.length - 1];
  top.handler();
  return true;
}

export function clearBackStackForTests(): void {
  backStack.length = 0;
  notifyStackListeners();
}

export function useBackHandler(isActive: boolean, onBack: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!isActive) return;
    return registerBackHandler(() => onBackRef.current());
  }, [isActive]);
}
