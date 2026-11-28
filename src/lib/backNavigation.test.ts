import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveAppBackAction,
  computeDesiredHistoryDepth,
  computeTargetGuardCount,
  getCapacitorAppPlugin,
  registerBackHandler,
  invokeTopBackHandler,
  getBackStackCount,
  clearBackStackForTests,
  type AppBackSnapshot
} from './backNavigation';

const baseHub: AppBackSnapshot = {
  view: 'hub',
  compView: 'main',
  careerTab: 'main',
  isChampionModalOpen: false,
  showChampionsHistory: false,
  showNewsModal: false,
  resetConfirmModal: false,
  hasEliminatedModal: false,
  isSeasonCalendarOpen: false,
  hasSimulationInjuryAlert: false,
  hasCareerReview: false,
  hasSelectedArchiveEntry: false,
  showExitConfirmModal: false,
  activeStackCount: 0
};

test('returns root when on hub with no modals or child handlers', () => {
  assert.equal(resolveAppBackAction(baseHub), 'root');
  assert.equal(computeDesiredHistoryDepth(baseHub), 0);
  assert.equal(computeTargetGuardCount(0), 1);
});

test('closes exit confirmation modal before anything else when open', () => {
  const withExitModal: AppBackSnapshot = {
    ...baseHub,
    showExitConfirmModal: true,
    activeStackCount: 1
  };
  assert.equal(resolveAppBackAction(withExitModal), 'closeExitConfirm');
  assert.equal(computeDesiredHistoryDepth(withExitModal), 2);
});

test('prioritizes child modal stack over app modals and views', () => {
  const state: AppBackSnapshot = {
    ...baseHub,
    view: 'career',
    careerTab: 'market',
    isSeasonCalendarOpen: true,
    activeStackCount: 2
  };
  assert.equal(resolveAppBackAction(state), 'stack');
  assert.equal(computeDesiredHistoryDepth(state), 5);
  assert.equal(computeTargetGuardCount(5), 6);
});

test('steps back from competition subviews -> competition main -> hub', () => {
  const inStats: AppBackSnapshot = { ...baseHub, view: 'competition', compView: 'stats' };
  assert.equal(resolveAppBackAction(inStats), 'compViewMain');
  assert.equal(computeDesiredHistoryDepth(inStats), 2);

  const inCompMain: AppBackSnapshot = { ...baseHub, view: 'competition', compView: 'main' };
  assert.equal(resolveAppBackAction(inCompMain), 'goHubFromComp');
  assert.equal(computeDesiredHistoryDepth(inCompMain), 1);

  const inPlaying: AppBackSnapshot = { ...baseHub, view: 'competition', compView: 'playing' };
  assert.equal(resolveAppBackAction(inPlaying), 'cancelCompMatch');
  assert.equal(computeDesiredHistoryDepth(inPlaying), 2);
});

test('steps back through careerMatch -> career tab -> career main -> hub', () => {
  const inMatch: AppBackSnapshot = { ...baseHub, view: 'careerMatch', careerTab: 'main' };
  assert.equal(resolveAppBackAction(inMatch), 'cancelCareerMatch');
  assert.equal(computeDesiredHistoryDepth(inMatch), 1);

  const inCareerTab: AppBackSnapshot = { ...baseHub, view: 'career', careerTab: 'competitions' };
  assert.equal(resolveAppBackAction(inCareerTab), 'careerTabMain');
  assert.equal(computeDesiredHistoryDepth(inCareerTab), 2);

  const inCareerMain: AppBackSnapshot = { ...baseHub, view: 'career', careerTab: 'main' };
  assert.equal(resolveAppBackAction(inCareerMain), 'goHub');
  assert.equal(computeDesiredHistoryDepth(inCareerMain), 1);
});

test('steps back through archive detail -> archive list -> hub', () => {
  const inDetail: AppBackSnapshot = { ...baseHub, view: 'archive', hasSelectedArchiveEntry: true };
  assert.equal(resolveAppBackAction(inDetail), 'clearArchiveEntry');
  assert.equal(computeDesiredHistoryDepth(inDetail), 2);

  const inList: AppBackSnapshot = { ...baseHub, view: 'archive', hasSelectedArchiveEntry: false };
  assert.equal(resolveAppBackAction(inList), 'goHub');
  assert.equal(computeDesiredHistoryDepth(inList), 1);
});

test('closes stacked app-level modals before stepping back view', () => {
  const withNewsAndChamp: AppBackSnapshot = {
    ...baseHub,
    view: 'competition',
    compView: 'main',
    isChampionModalOpen: true,
    showNewsModal: true,
    showChampionsHistory: true
  };
  assert.equal(resolveAppBackAction(withNewsAndChamp), 'closeChampionsHistory');
  assert.equal(computeDesiredHistoryDepth(withNewsAndChamp), 4);

  const withNewsAndChampOnly: AppBackSnapshot = {
    ...withNewsAndChamp,
    showChampionsHistory: false
  };
  assert.equal(resolveAppBackAction(withNewsAndChampOnly), 'closeNewsModal');

  const withChampOnly: AppBackSnapshot = {
    ...withNewsAndChampOnly,
    showNewsModal: false
  };
  assert.equal(resolveAppBackAction(withChampOnly), 'closeChampionModal');
});

test('LIFO back handler stack invokes most recent handler and cleans up properly', () => {
  clearBackStackForTests();
  const order: string[] = [];

  const unreg1 = registerBackHandler(() => order.push('first'));
  const unreg2 = registerBackHandler(() => order.push('second'));
  assert.equal(getBackStackCount(), 2);

  assert.equal(invokeTopBackHandler(), true);
  assert.deepEqual(order, ['second']);

  unreg2();
  assert.equal(getBackStackCount(), 1);

  assert.equal(invokeTopBackHandler(), true);
  assert.deepEqual(order, ['second', 'first']);

  unreg1();
  assert.equal(getBackStackCount(), 0);
  assert.equal(invokeTopBackHandler(), false);
});

test('getCapacitorAppPlugin returns plugin only on native platform when addListener is a function', () => {
  assert.equal(getCapacitorAppPlugin(undefined), null);
  assert.equal(getCapacitorAppPlugin({}), null);
  assert.equal(getCapacitorAppPlugin({ Capacitor: { isNativePlatform: () => false, Plugins: { App: { addListener: () => {} } } } }), null);
  assert.equal(getCapacitorAppPlugin({ Capacitor: { isNativePlatform: () => true, Plugins: { App: {} } } }), null);
  const fakeApp = { addListener: () => {} };
  assert.equal(getCapacitorAppPlugin({ Capacitor: { isNativePlatform: () => true, Plugins: { App: fakeApp } } }), fakeApp);
});
