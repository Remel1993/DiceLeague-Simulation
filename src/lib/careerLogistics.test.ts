import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getClSpots,
  normalizeCareerStats,
  accumulateCareerStats,
  resolveCareerApplicationAndOffers,
  seasonObjectives,
  calculateBoardConfidence,
  evaluateApplication,
  fireChance,
  buildOffers,
  generateLeagueSchedule as careerGenerateLeagueSchedule
} from './career';
import {
  getLeagueMatchdayForWeek,
  getWeekForLeagueMatchday,
  getSemanaCalendario,
  isTransferMarketOpen,
  getTransferMarketWindow,
  getTransferMarketNotice,
  getWeekTransitionMilestone,
  findNextPlayableWeek
} from './seasonCalendar';
import { buildCLPool, buildUELKnockout } from './knockoutEngine';
import { LEAGUE_IDS, generateLeagueSchedule, pruneCompsForStorage } from './leagueEngine';
import { PRESETS } from './presets';

const buildMockLeagues = () => {
  const comps: Record<string, any> = {};
  LEAGUE_IDS.forEach((id, idx) => {
    const baseTeams = Array.isArray(PRESETS[id]) && PRESETS[id].length >= 16
      ? PRESETS[id]
      : Array.from({ length: 20 }, (_, i) => ({
          id: i + 1,
          name: `Club ${id}-${i + 1}`,
          att: 4,
          opp: 4,
          def: 4,
          color1: '#111111',
          color2: '#ffffff'
        }));
    const teams = baseTeams.map((t: any, i: number) => ({
      ...t,
      id: t.id ?? i + 1,
      p: 38,
      w: Math.max(0, 30 - i),
      d: 4,
      l: Math.min(38, 4 + i),
      gf: 75 - i * 2,
      ga: 25 + i * 2,
      pts: 94 - i * 3
    }));
    comps[id] = {
      id,
      name: `Liga ${idx + 1}`,
      type: 'league',
      teams,
      teams2: teams.map((t: any, i: number) => ({ ...t, id: 100 + i, name: `${t.name} B` }))
    };
  });
  return comps;
};

test('calendar maps Weeks 3-40 continuously to Liga matchdays 1-38 including Week 40 (J38)', () => {
  assert.equal(getLeagueMatchdayForWeek(1), null);
  assert.equal(getLeagueMatchdayForWeek(2), null);
  assert.equal(getLeagueMatchdayForWeek(3), 1);
  assert.equal(getLeagueMatchdayForWeek(40), 38);
  assert.equal(getWeekForLeagueMatchday(38), 40);

  for (let wk = 3; wk <= 40; wk++) {
    const md = getLeagueMatchdayForWeek(wk);
    assert.equal(md, wk - 2, `Week ${wk} should map to Jornada ${wk - 2}`);
    const weekObj = getSemanaCalendario(wk);
    assert.ok(weekObj?.fixtures?.some((f) => f.competicion === 'LIGA' && f.esPartido), `Week ${wk} should include LIGA fixture`);
  }
});

test('CL and UEL qualification spots are consistent (4 CL per league = 32 teams, 5th-6th UEL = 16 teams)', () => {
  for (const id of LEAGUE_IDS) {
    assert.equal(getClSpots(id), 4);
  }
  const mockComps = buildMockLeagues();
  const clPool = buildCLPool(mockComps);
  assert.equal(clPool.length, 32);

  const uelPool = buildUELKnockout(mockComps);
  assert.equal(uelPool.teams.length, 24);
  assert.equal(uelPool.bracket.Dieciseisavos.length, 8);
});

test('normalizeCareerStats and accumulateCareerStats preserve stats across Liga, UCL, UEL and transfers', () => {
  const fromLegacyPlayed = normalizeCareerStats({ played: 12, wins: 7, draws: 3, losses: 2, gf: 21, ga: 11 });
  assert.deepEqual(fromLegacyPlayed, { matches: 12, played: 12, wins: 7, draws: 3, losses: 2, gf: 21, ga: 11 });

  const fromLegacySim = normalizeCareerStats({ p: 5, w: 3, d: 1, l: 1, gf: 9, ga: 4 });
  assert.deepEqual(fromLegacySim, { matches: 5, played: 5, wins: 3, draws: 1, losses: 1, gf: 9, ga: 4 });

  const afterLiga = accumulateCareerStats(fromLegacyPlayed, { matches: 1, wins: 1, gf: 2, ga: 0 });
  const afterUcl = accumulateCareerStats(afterLiga, { matches: 1, draws: 1, gf: 1, ga: 1 });
  const afterUel = accumulateCareerStats(afterUcl, { matches: 1, losses: 1, gf: 0, ga: 2 });
  assert.deepEqual(afterUel, { matches: 15, played: 15, wins: 8, draws: 4, losses: 3, gf: 24, ga: 14 });
});

test('resolveCareerApplicationAndOffers runs 3-week blind evaluation and decays existing offers 2 -> 1 -> 0 -> pruned', () => {
  const teams = Array.from({ length: 20 }, (_, i) => ({
    id: i + 1,
    name: `Team ${i + 1}`,
    att: 4,
    opp: 4,
    def: 4,
    pts: 40 - i
  }));

  const baseCareer = {
    teamId: 10,
    reputation: 65,
    trophies: { leagues: 1, champions: 0, uel: 0, promotions: 1 },
    activeApplication: {
      status: 'review',
      weeksRemaining: 3,
      compId: 'L1',
      compName: 'LaLiga',
      div: 1,
      teamId: 99,
      teamName: 'Sevilla FC',
      tier: 3,
      color1: '#ffffff',
      color2: '#dc2626',
      isFlag: false
    },
    offers: [
      { id: 'offer-fresh', teamName: 'Club A', weeksRemaining: 2 },
      { id: 'offer-last-week', teamName: 'Club B', weeksRemaining: 1 },
      { id: 'offer-already-expired', teamName: 'Club C', weeksRemaining: 0, expired: true }
    ],
    applicationHistory: []
  };

  // Week 1 tick: application goes 3 -> 2, offers decay 2 -> 1, 1 -> 0 (expired), 0 -> removed
  const wk1 = resolveCareerApplicationAndOffers(baseCareer, {
    currentTeams: teams,
    currentPosition: 3,
    matchdayLabel: 15,
    season: 2
  });
  assert.equal(wk1.activeApplication?.weeksRemaining, 2);
  assert.equal(wk1.appResolutionModal, null);
  assert.equal(wk1.offers.length, 2);
  assert.deepEqual(
    wk1.offers.map((o: any) => ({ id: o.id, weeks: o.weeksRemaining, expired: !!o.expired })),
    [
      { id: 'offer-fresh', weeks: 1, expired: false },
      { id: 'offer-last-week', weeks: 0, expired: true }
    ]
  );

  // Week 2 tick: application goes 2 -> 1, offer-last-week (0) removed, offer-fresh 1 -> 0 (expired)
  const wk2 = resolveCareerApplicationAndOffers(
    { ...baseCareer, activeApplication: wk1.activeApplication, offers: wk1.offers, applicationHistory: wk1.applicationHistory },
    { currentTeams: teams, currentPosition: 3, matchdayLabel: 16, season: 2 }
  );
  assert.equal(wk2.activeApplication?.weeksRemaining, 1);
  assert.equal(wk2.appResolutionModal, null);
  assert.equal(wk2.offers.length, 1);
  assert.equal(wk2.offers[0].id, 'offer-fresh');
  assert.equal(wk2.offers[0].expired, true);

  // Week 3 tick: application resolves (weeksRemaining 1 -> 0), offer-fresh removed, new accepted offer added
  const wk3 = resolveCareerApplicationAndOffers(
    { ...baseCareer, activeApplication: wk2.activeApplication, offers: wk2.offers, applicationHistory: wk2.applicationHistory },
    { currentTeams: teams, currentPosition: 3, matchdayLabel: 17, season: 2 }
  );
  assert.equal(wk3.activeApplication, null);
  assert.equal(wk3.appResolutionModal?.accepted, true);
  assert.equal(wk3.applicationHistory.length, 1);
  assert.equal(wk3.applicationHistory[0].accepted, true);
  assert.equal(wk3.offers.length, 1);
  assert.equal(wk3.offers[0].teamName, 'Sevilla FC');
  assert.equal(wk3.offers[0].weeksRemaining, 2);
});

test('seasonObjectives, calculateBoardConfidence, evaluateApplication and fireChance enforce coherent career logistics', () => {
  const objectives = seasonObjectives({
    tier: 2,
    div: 1,
    position: 6,
    expected: 9,
    wins: 18,
    draws: 8,
    played: 38,
    totalRounds: 38,
    reputation: 38,
    pe: 14,
    career: { seasonStartReputation: 25, pe: 14 },
    total: 20
  });
  const repObj = objectives.find((o) => o.key === 'reputation');
  assert.ok(repObj?.done, 'Reputation gain from 25 to 38 should complete the reputation objective');

  const boardHigh = calculateBoardConfidence({
    objectives,
    performanceScore: 2,
    reputation: 38,
    tier: 2,
    badStreak: 0
  });
  assert.ok(boardHigh.score >= 70);

  const rejected = evaluateApplication({
    clubTier: 4,
    reputation: 30,
    performanceScore: 0,
    position: 10,
    expected: 10
  });
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.rejectionType, 'reputation');

  assert.equal(fireChance({ objective: { fire: true }, score: -3, objectivesMet: 0, badStreak: 2, tier: 4 }), 1);
  assert.equal(fireChance({ objective: { riskFire: false }, score: -2, objectivesMet: 0, badStreak: 2, tier: 2 }), 0.35);
  assert.equal(fireChance({ objective: { score: 2 }, score: 2, objectivesMet: 3, badStreak: 0, tier: 2 }), 0);
});

test('buildOffers always generates EA Sports FIFA-style offers at season end across tiers, champions, low-rep & fired', () => {
  const mockComps = buildMockLeagues();
  const leagueNames = Object.fromEntries(LEAGUE_IDS.map((id) => [id, mockComps[id].name]));

  // 1. Tier 4 league champion whose expected position was 1 (score = 0) must still get prestigious offers
  const champOffers = buildOffers({
    comps: mockComps,
    career: { compId: 'L1', div: 1, teamId: mockComps.L1.teams[0].id, tier: 4 },
    performance: { score: 0, label: 'Campeón esperado' },
    reputation: 88,
    season: 1,
    leagueNames,
    kind: 'performance',
    objectivesMet: 3,
    isSeasonEnd: true,
    isChampion: true
  });
  assert.ok(champOffers.length >= 3, 'Tier 4 league champion must receive at least 3 offers');
  const uniqueChampLeagues = new Set(champOffers.map((o: any) => o.compId));
  assert.ok(uniqueChampLeagues.size >= 2, 'Offers should span multiple leagues like FIFA');

  // 2. Low-reputation Tier 2 manager in Class A league finishing on expectation (score 0, 1 objective met)
  const lowRepOffers = buildOffers({
    comps: mockComps,
    career: { compId: 'L1', div: 1, teamId: mockComps.L1.teams[10].id, tier: 2 },
    performance: { score: 0, label: 'En lo esperado' },
    reputation: 22,
    season: 1,
    leagueNames,
    kind: 'performance',
    objectivesMet: 1,
    isSeasonEnd: true
  });
  assert.ok(lowRepOffers.length >= 2, 'Low-reputation manager finishing season must receive offers');

  // 3. Contract renewal end-of-season offers
  const renewalOffers = buildOffers({
    comps: mockComps,
    career: { compId: 'L2', div: 1, teamId: mockComps.L2.teams[5].id, tier: 3 },
    performance: { score: 1, label: 'Por encima de lo esperado' },
    reputation: 58,
    season: 3,
    leagueNames,
    kind: 'renewal',
    objectivesMet: 2,
    isSeasonEnd: true
  });
  assert.ok(renewalOffers.length >= 3, 'End-of-contract renewal must receive at least 3 offers');

  // 4. Fired manager always gets rescue offers
  const firedOffers = buildOffers({
    comps: mockComps,
    career: { compId: 'L1', div: 1, teamId: mockComps.L1.teams[15].id, tier: 2 },
    performance: { score: -3, label: 'Despedido' },
    reputation: 12,
    season: 1,
    leagueNames,
    kind: 'fired',
    objectivesMet: 0,
    isSeasonEnd: true
  });
  assert.ok(firedOffers.length >= 2, 'Fired manager must receive guaranteed rescue offers');
  assert.ok(firedOffers.every((o: any) => o.isRescue === true));
});

test('transfer market is strictly open twice a year (Summer Weeks 1-2 and Winter Weeks 21-24)', () => {
  for (let wk = 1; wk <= 42; wk++) {
    const expectedOpen = (wk >= 1 && wk <= 2) || (wk >= 21 && wk <= 24);
    assert.equal(isTransferMarketOpen(wk), expectedOpen, `Week ${wk} market open state should be ${expectedOpen}`);
    const info = getTransferMarketWindow(wk);
    assert.equal(info.isOpen, expectedOpen);
    if (wk <= 2) assert.equal(info.windowId, 'SUMMER');
    else if (wk >= 21 && wk <= 24) assert.equal(info.windowId, 'WINTER');
    else assert.equal(info.windowId, 'CLOSED');
  }
  assert.equal(getTransferMarketWindow(10).nextWindowWeek, 21);
  assert.equal(getTransferMarketWindow(30).nextWindowWeek, 1);
  assert.ok(getSemanaCalendario(21)?.fixtures?.some(f => f.id === 'w21-market-open'));

  const wk1Notice = getTransferMarketNotice(1);
  assert.equal(wk1Notice?.type, 'OPENING');
  assert.equal(wk1Notice?.windowId, 'SUMMER');
  assert.equal(getTransferMarketNotice(2)?.type, 'CLOSING');
  assert.equal(getTransferMarketNotice(3), null);

  const wk21Notice = getTransferMarketNotice(21);
  assert.equal(wk21Notice?.type, 'OPENING');
  assert.equal(wk21Notice?.windowId, 'WINTER');
  assert.equal(getTransferMarketNotice(24)?.type, 'CLOSING');

  const m21 = getWeekTransitionMilestone(21);
  assert.equal(m21?.isMarket, true);
  assert.equal(m21?.week, 21);
  const m20 = getWeekTransitionMilestone(20);
  assert.equal(m20?.isMarket, false);
  assert.equal(m20?.week, 20);
  assert.equal(getWeekTransitionMilestone(43), null);
});

test('deduplicated generateLeagueSchedule, pruneCompsForStorage and findNextPlayableWeek behave deterministically', () => {
  assert.equal(careerGenerateLeagueSchedule, generateLeagueSchedule);
  const sampleTeams = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: `Club ${i + 1}` }));
  const schedule = generateLeagueSchedule(sampleTeams, true);
  assert.equal(schedule.length, 10);
  assert.ok(schedule.every(r => r.length === 3));

  const bloatedComps = {
    L1: {
      id: 'L1',
      teams: sampleTeams,
      history: Array.from({ length: 65 }, (_, i) => ({ day: i + 1 })),
      history2: Array.from({ length: 50 }, (_, i) => ({ day: i + 1 }))
    }
  };
  const pruned = pruneCompsForStorage(bloatedComps, 38);
  assert.equal(pruned.L1.history.length, 38);
  assert.equal(pruned.L1.history2.length, 38);
  assert.equal(pruned.L1.teams.length, 6);

  assert.equal(findNextPlayableWeek(1, { careerActive: true }), 3);
  assert.equal(findNextPlayableWeek(2, { careerActive: true, careerPlaysCl: false }), 3);
  assert.equal(findNextPlayableWeek(41, { careerActive: true, careerDivisionFinished: true, careerPlaysCl: true }), 41);
  assert.equal(findNextPlayableWeek(41, { careerActive: true, careerDivisionFinished: true, careerPlaysCl: false, careerPlaysUel: false }), null);
});

