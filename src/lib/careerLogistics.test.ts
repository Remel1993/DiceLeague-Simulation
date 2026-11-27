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
  generateLeagueSchedule as careerGenerateLeagueSchedule,
  resolveCupSummaryForTeam,
  computeCareerSeasonEndSummary,
  resolveSignedForSeasonOnOffer,
  getTierDisplayName,
  getEuropaLeagueScheduledWeeks,
  shouldInterceptNewSeasonForCareerBalance
} from './career';
import {
  getLeagueMatchdayForWeek,
  getWeekForLeagueMatchday,
  getSemanaCalendario,
  isTransferMarketOpen,
  getTransferMarketWindow,
  getTransferMarketNotice,
  getWeekTransitionMilestone,
  findNextPlayableWeek,
  EUROPA_LEAGUE_MATCH_WEEKS
} from './seasonCalendar';
import { buildCLPool, buildUELKnockout, getAutoFillData } from './knockoutEngine';
import { sanitizeEuropaLeagueTeams } from './championsSanitizer';
import { LEAGUE_IDS, generateLeagueSchedule, pruneCompsForStorage, sortStandings, computeLeagueNewSeason } from './leagueEngine';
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

test('sanitizeEuropaLeagueTeams and buildUELKnockout do not leak Season N UCL repescados into Season N+1 when club fails to qualify', () => {
  const mockComps = buildMockLeagues();
  // User club is 8th in L1 (outside Top 4 UCL and 5th-6th UEL)
  const eighthPlaceClub = mockComps.L1.teams[7];
  assert.ok(eighthPlaceClub?.name);

  // Simulate fresh Season N+1 C1 (top 4 from each league, phase: 'groups', matchday: 0)
  const clData: any = getAutoFillData('C1', mockComps);
  const freshC1 = {
    id: 'C1',
    name: 'Champions League',
    type: 'cup',
    phase: 'groups',
    matchday: 0,
    teams: clData.teams,
    groups: clData.groups
  };

  // Club finished 8th -> NOT in freshC1
  assert.equal(freshC1.teams.some((t: any) => t.name === eighthPlaceClub.name), false);

  // Building Season N+1 UEL with freshC1 must use 3.º Grupo X (UCL) placeholders, NOT prior-season clubs
  const freshUel = buildUELKnockout({ ...mockComps, C1: freshC1 });
  assert.equal(freshUel.teams.length, 24);
  assert.equal(freshUel.teams.some((t: any) => t.name === eighthPlaceClub.name), false);
  assert.ok(freshUel.teams.slice(16, 24).every((t: any) => t.isRepesca && t.isPlaceholder));

  // Even if stale Season N repescados remained in localStorage, sanitizeEuropaLeagueTeams purges them while freshC1 is in groups
  const pollutedUel = {
    ...freshUel,
    teams: [
      ...freshUel.teams.slice(0, 16),
      { ...eighthPlaceClub, id: 17, isRepesca: true, isPlaceholder: false },
      ...freshUel.teams.slice(17, 24)
    ]
  };
  const sanitized = sanitizeEuropaLeagueTeams(pollutedUel, freshC1);
  assert.equal(sanitized.teams.some((t: any) => t.name === eighthPlaceClub.name), false);
  assert.ok(sanitized.teams.slice(16, 24).every((t: any) => t.isPlaceholder === true));
});

test('sortStandings and computeLeagueNewSeason enforce canonical Pts -> DG -> GF -> Name tiebreakers', () => {
  const teams = [
    { id: 1, name: 'Beta FC', pts: 40, gf: 28, ga: 18, p: 20, w: 12, d: 4, l: 4, att: 3, opp: 3, def: 3 }, // DG +10, GF 28
    { id: 2, name: 'Alpha FC', pts: 40, gf: 32, ga: 22, p: 20, w: 12, d: 4, l: 4, att: 3, opp: 3, def: 3 }, // DG +10, GF 32 -> higher GF
    { id: 3, name: 'Gamma FC', pts: 40, gf: 32, ga: 22, p: 20, w: 12, d: 4, l: 4, att: 3, opp: 3, def: 3 }, // DG +10, GF 32 -> alphabetical after Alpha
    { id: 4, name: 'Delta FC', pts: 40, gf: 35, ga: 20, p: 20, w: 12, d: 4, l: 4, att: 3, opp: 3, def: 3 }  // DG +15 -> first
  ];
  const sorted = sortStandings(teams);
  assert.deepEqual(sorted.map((t) => t.name), ['Delta FC', 'Alpha FC', 'Gamma FC', 'Beta FC']);

  const div1 = Array.from({ length: 8 }, (_, i) => ({
    id: i + 1, name: `D1-${i + 1}`, pts: 30 - i * 3, gf: 20 - i, ga: 10 + i, p: 14, w: 9 - i, d: 3, l: 2 + i, att: 3, opp: 3, def: 3
  }));
  const div2 = Array.from({ length: 8 }, (_, i) => ({
    id: 100 + i, name: `D2-${i + 1}`, pts: 28 - i * 3, gf: 19 - i, ga: 9 + i, p: 14, w: 8 - i, d: 4, l: 2 + i, att: 2, opp: 2, def: 2
  }));
  const ns = computeLeagueNewSeason({ type: 'league', teams: div1, teams2: div2 });
  assert.ok(ns);
  assert.equal(ns!.teams.length, 8);
  assert.equal(ns!.teams2.length, 8);
  assert.ok(ns!.teams.some((t: any) => t.name === 'D2-1'));
  assert.ok(ns!.teams2.some((t: any) => t.name === 'D1-8'));
  assert.ok(ns!.teams.every((t: any) => t.pts === 0 && t.p === 0));
});

test('computeCareerSeasonEndSummary and resolveSignedForSeasonOnOffer keep UEL qualification, trophies, and winter transfers consistent', () => {
  const mockComps = buildMockLeagues();
  // Club 5th in L1 qualifies for UEL (not CL)
  const fifthClub = mockComps.L1.teams[4];
  const career5th = {
    active: true,
    compId: 'L1',
    div: 1,
    teamId: fifthClub.id,
    tier: 3,
    pe: 20,
    reputation: 55,
    seasonStartReputation: 50,
    startedSeason: 1,
    contractStart: 1,
    contractSeasons: 3,
    badStreak: 0,
    offers: []
  };

  const summary = computeCareerSeasonEndSummary({
    career: career5th,
    careerTeam: fifthClub,
    comps: mockComps,
    season: 1,
    clInfo: null,
    uelInfo: null,
    fireRoll: 0.99
  });
  assert.ok(summary);
  assert.equal(summary!.review.position, 5);
  assert.equal(summary!.review.clQualified, false);
  assert.equal(summary!.review.uelQualified, true);
  assert.equal(summary!.review.fired, false);
  assert.equal(summary!.seasonHistoryEntry.season, 1);
  assert.equal(summary!.trophyDeltas.leagues, 0);

  // League champion gets league trophy delta + CL qualification
  const champClub = mockComps.L1.teams[0];
  const champSummary = computeCareerSeasonEndSummary({
    career: { ...career5th, teamId: champClub.id, tier: 4 },
    careerTeam: champClub,
    comps: mockComps,
    season: 1,
    clInfo: { champion: true, phase: 'Terminado', phaseLabel: 'Final', alive: true, eliminated: false },
    uelInfo: null,
    fireRoll: 0.99
  });
  assert.ok(champSummary);
  assert.equal(champSummary!.review.clQualified, true);
  assert.equal(champSummary!.review.uelQualified, false);
  assert.equal(champSummary!.trophyDeltas.leagues, 1);
  assert.equal(champSummary!.trophyDeltas.champions, 1);

  const cupSummary = resolveCupSummaryForTeam({
    phase: 'Terminado',
    showWinner: true,
    teams: [{ id: 1, name: champClub.name }, { id: 2, name: 'Rival FC' }],
    bracket: { Final: [{ hId: 1, aId: 2, sh: 2, sa: 1 }] }
  }, champClub.name, 'C1');
  assert.equal(cupSummary?.champion, true);

  // Winter transfer (week 22, mid-season) must NOT set signedForSeason = season
  const winter = resolveSignedForSeasonOnOffer({
    currentSeason: 2,
    currentWeek: 22,
    divisionFinished: false,
    allLeaguesFinished: false,
    isEndOfSeasonOffer: false,
    prevSignedForSeason: 0
  });
  assert.equal(winter.signedForSeason, 0);
  assert.equal(winter.contractStart, 3);
  assert.equal(winter.transferredInSeason, 2);

  // End-of-season transfer DOES lock signedForSeason = season
  const endSeason = resolveSignedForSeasonOnOffer({
    currentSeason: 2,
    currentWeek: 42,
    divisionFinished: true,
    allLeaguesFinished: true,
    isEndOfSeasonOffer: true,
    prevSignedForSeason: 0
  });
  assert.equal(endSeason.signedForSeason, 2);
  assert.equal(endSeason.contractStart, 3);

  // Division 2 promotion records promotion trophy delta and seasonHistory entry
  const div2Leader = mockComps.L1.teams2[0];
  const div2Summary = computeCareerSeasonEndSummary({
    career: { ...career5th, div: 2, teamId: div2Leader.id, tier: 1, signedForSeason: 0 },
    careerTeam: div2Leader,
    comps: mockComps,
    season: 1,
    clInfo: null,
    uelInfo: null,
    fireRoll: 0.99
  });
  assert.ok(div2Summary);
  assert.equal(div2Summary!.review.promote, true);
  assert.equal(div2Summary!.trophyDeltas.promotions, 1);
  assert.equal(div2Summary!.seasonHistoryEntry.promoted, true);
});

test('getTierDisplayName adapts cleanly between 1st and 2nd division and UEL schedule matches calendar weeks', () => {
  assert.equal(getTierDisplayName(1, 2), 'Fondo de Segunda');
  assert.equal(getTierDisplayName(2, 2), 'Cima de Segunda');
  assert.equal(getTierDisplayName(2, 1), 'Base de Primera');
  assert.equal(getTierDisplayName(1, 1), 'Recién Ascendido');
  assert.equal(getTierDisplayName(4, 1), 'Gigante de Primera');

  const uelWeeks = getEuropaLeagueScheduledWeeks();
  assert.equal(uelWeeks.length, EUROPA_LEAGUE_MATCH_WEEKS.length);
  assert.deepEqual(uelWeeks.map(w => w.defaultWeek), EUROPA_LEAGUE_MATCH_WEEKS);
});

test('resolveCupSummaryForTeam and computeCareerSeasonEndSummary report exact eliminated phase and never false Gran Final', () => {
  const mkLeagueComps = (club: any) => {
    const rivals = Array.from({ length: 19 }, (_, idx) => ({
      id: idx + 2,
      name: `Rival ${idx + 2}`,
      att: 3,
      opp: 3,
      def: 3,
      p: 38,
      w: 15,
      d: 10,
      l: 13,
      gf: 50,
      ga: 48,
      pts: 55 - idx
    }));
    const teams = [{ ...club, id: 1, p: 38, w: 20, d: 8, l: 10, gf: 60, ga: 40, pts: 68 }, ...rivals];
    return {
      L1: { id: 'L1', name: 'España', type: 'league', teams, teams2: [], matchday: 38, matchday2: 0 }
    } as Record<string, any>;
  };

  const myClub = { id: 1, name: 'Club Prueba FC', att: 4, opp: 4, def: 4 };
  const baseComps = mkLeagueComps(myClub);
  const careerBase = {
    active: true,
    manager: 'Tester',
    compId: 'L1',
    div: 1,
    teamId: 1,
    tier: 2,
    reputation: 45,
    pe: 5,
    contractStart: 1,
    contractSeasons: 2,
    lastProcessedSeason: 0,
    signedForSeason: 0,
    seasonHistory: []
  };

  const teams = [
    { id: 1, name: myClub.name },
    { id: 2, name: 'Bayern' },
    { id: 3, name: 'Real Madrid' },
    { id: 4, name: 'Inter' },
    { id: 5, name: 'Arsenal' },
    { id: 6, name: 'PSG' }
  ];

  // Eliminated in Groups while tournament already finished (global phase = 'Terminado')
  const clGroupsOut = {
    phase: 'Terminado',
    showWinner: true,
    teams,
    bracket: {
      Octavos: [{ hId: 2, aId: 3, sh: 2, sa: 1 }],
      Cuartos: [{ hId: 2, aId: 4, sh: 1, sa: 0 }],
      Semis: [{ hId: 2, aId: 5, sh: 2, sa: 0 }],
      Final: [{ hId: 2, aId: 6, sh: 3, sa: 1 }]
    }
  };
  const grpSummary = resolveCupSummaryForTeam(clGroupsOut, myClub.name, 'C1');
  assert.equal(grpSummary?.phase, 'groups');
  assert.equal(grpSummary?.eliminated, true);
  assert.equal(grpSummary?.runnerUp, false);

  const seasonOutGroups = computeCareerSeasonEndSummary({
    career: careerBase,
    careerTeam: myClub,
    comps: { ...baseComps, C1: clGroupsOut },
    season: 1,
    clInfo: grpSummary,
    uelInfo: null,
    fireRoll: 0.99
  });
  assert.equal(seasonOutGroups?.review.clResult, 'Champions: eliminado en Fase de grupos');
  assert.equal(seasonOutGroups?.seasonHistoryEntry.clResult, 'Champions: eliminado en Fase de grupos');

  // Eliminated in Octavos while tournament in Final
  const clOctavosOut = {
    phase: 'Final',
    showWinner: false,
    teams,
    bracket: {
      Octavos: [{ hId: 1, aId: 2, sh: 1, sa: 2 }],
      Cuartos: [{ hId: 2, aId: 4, sh: 1, sa: 0 }],
      Semis: [{ hId: 2, aId: 5, sh: 2, sa: 0 }],
      Final: [{ hId: 2, aId: 6, sh: null, sa: null }]
    }
  };
  const octSummary = resolveCupSummaryForTeam(clOctavosOut, myClub.name, 'C1');
  assert.equal(octSummary?.phase, 'Octavos');
  assert.equal(octSummary?.eliminated, true);

  const seasonOutOctavos = computeCareerSeasonEndSummary({
    career: careerBase,
    careerTeam: myClub,
    comps: { ...baseComps, C1: clOctavosOut },
    season: 1,
    clInfo: octSummary,
    uelInfo: null,
    fireRoll: 0.99
  });
  assert.equal(seasonOutOctavos?.review.clResult, 'Champions: eliminado en Octavos de final');

  // Lost in the Final -> Subcampeón (Gran Final)
  const clRunnerUp = {
    phase: 'Terminado',
    showWinner: true,
    teams,
    bracket: {
      Octavos: [{ hId: 1, aId: 3, sh: 2, sa: 0 }],
      Cuartos: [{ hId: 1, aId: 4, sh: 2, sa: 1 }],
      Semis: [{ hId: 1, aId: 5, sh: 1, sa: 0 }],
      Final: [{ hId: 2, aId: 1, sh: 2, sa: 1 }]
    }
  };
  const runnerSummary = resolveCupSummaryForTeam(clRunnerUp, myClub.name, 'C1');
  assert.equal(runnerSummary?.phase, 'Final');
  assert.equal(runnerSummary?.runnerUp, true);
  assert.equal(runnerSummary?.eliminated, true);

  const seasonRunnerUp = computeCareerSeasonEndSummary({
    career: careerBase,
    careerTeam: myClub,
    comps: { ...baseComps, C1: clRunnerUp },
    season: 1,
    clInfo: runnerSummary,
    uelInfo: null,
    fireRoll: 0.99
  });
  assert.equal(seasonRunnerUp?.review.clResult, '🥈 Champions: Subcampeón (Gran Final)');

  // UCL repescado waiting during UEL Dieciseisavos is neither alive nor eliminated yet
  const uelWaiting = {
    phase: 'Dieciseisavos',
    showWinner: false,
    teams: [{ id: 1, name: myClub.name, isRepesca: true, clOrigin: true }, { id: 2, name: 'Roma' }, { id: 3, name: 'Sevilla' }],
    bracket: { Dieciseisavos: [{ hId: 2, aId: 3, sh: 1, sa: 1 }] }
  };
  const uelWaitSummary = resolveCupSummaryForTeam(uelWaiting, myClub.name, 'C3');
  assert.equal(uelWaitSummary?.alive, false);
  assert.equal(uelWaitSummary?.eliminated, false);
  assert.equal(uelWaitSummary?.phase, 'Octavos');
});

test('buildOffers blocks higher-tier, higher-class, and top-standing clubs when manager has a bad verdict', () => {
  const mkStandingsLeague = (compId: string, name: string, teams1Cfg: any[], teams2Cfg: any[]) => ({
    id: compId,
    name,
    type: 'league',
    teams: teams1Cfg.map((cfg, idx) => ({
      id: idx + 1,
      name: cfg.name,
      att: cfg.att,
      opp: cfg.opp,
      def: cfg.def,
      p: 38,
      w: 20 - idx,
      d: 8,
      l: 10 + idx,
      gf: 60 - idx * 2,
      ga: 35 + idx * 2,
      pts: (20 - idx) * 3 + 8
    })),
    teams2: teams2Cfg.map((cfg, idx) => ({
      id: 100 + idx + 1,
      name: cfg.name,
      att: cfg.att,
      opp: cfg.opp,
      def: cfg.def,
      p: 38,
      w: 18 - idx,
      d: 8,
      l: 12 + idx,
      gf: 52 - idx * 2,
      ga: 38 + idx * 2,
      pts: (18 - idx) * 3 + 8
    }))
  });

  // L6 is class C (current league), L1 is class A (higher class)
  const myClub = { id: 5, name: 'Modesto FC', att: 2, opp: 2, def: 2 };
  const l6Teams = Array.from({ length: 12 }, (_, i) =>
    i === 4
      ? myClub
      : { name: `L6 Club ${i + 1}`, att: 2, opp: 2, def: 2 } // str = 6 -> Tier 1
  );
  const l6Div2 = Array.from({ length: 10 }, (_, i) => ({
    name: `L6 D2 Club ${i + 1}`,
    att: 1,
    opp: 2,
    def: 1
  }));
  // L1 has elite Tier 4 clubs at top and mid/bottom Tier 2-3 clubs
  const l1Teams = Array.from({ length: 12 }, (_, i) => ({
    name: `LaLiga Club ${i + 1}`,
    att: i < 4 ? 5 : 3,
    opp: i < 4 ? 5 : 3,
    def: i < 4 ? 5 : 3
  }));
  const l1Div2 = Array.from({ length: 10 }, (_, i) => ({
    name: `LaLiga2 Club ${i + 1}`,
    att: 2,
    opp: 2,
    def: 2
  }));

  const comps = {
    L6: mkStandingsLeague('L6', 'Liga C', l6Teams, l6Div2),
    L1: mkStandingsLeague('L1', 'España', l1Teams, l1Div2)
  };

  const badOffers = buildOffers({
    comps,
    career: { compId: 'L6', div: 1, teamId: 5, tier: 1 },
    performance: { score: -2, label: 'Por debajo de lo esperado' },
    reputation: 50,
    season: 2,
    leagueNames: { L6: 'Liga C', L1: 'España' },
    kind: 'renewal',
    objectivesMet: 0,
    isSeasonEnd: true,
    isChampion: false,
    isPromoted: false,
    objective: { rep: -5, riskFire: true },
    currentTeamStrength: 6
  });

  assert.ok(badOffers.length > 0, 'Should still offer realistic bottom/mid-table peers');
  for (const offer of badOffers) {
    assert.ok(offer.tier <= 1, `Expected offer tier <= 1 on bad verdict, got ${offer.tier} (${offer.teamName})`);
    assert.notEqual(offer.compId, 'L1', `Expected no higher-class L1 offer on bad verdict, got ${offer.teamName}`);
    const comp = comps[offer.compId as 'L6' | 'L1'];
    const list = offer.div === 2 ? comp.teams2 : comp.teams;
    const pos = list.findIndex((t: any) => t.name === offer.teamName) + 1;
    if (offer.div === 1) {
      assert.ok(pos > 6, `Expected no top-6 Div 1 club on bad verdict, got ${offer.teamName} at pos ${pos}`);
    } else {
      assert.ok(pos > 3, `Expected no top-3 Div 2 club on bad verdict, got ${offer.teamName} at pos ${pos}`);
    }
  }
});

test('shouldInterceptNewSeasonForCareerBalance only triggers inside Career Mode when season balance is pending', () => {
  const activeCareerPending = {
    active: true,
    lastProcessedSeason: 0,
    signedForSeason: 0
  };

  // Must NOT intercept outside Career Mode (Hub / general new season)
  assert.equal(
    shouldInterceptNewSeasonForCareerBalance({
      targetView: undefined,
      career: activeCareerPending,
      hasCareerTeam: true,
      currentSeason: 1
    }),
    false
  );
  assert.equal(
    shouldInterceptNewSeasonForCareerBalance({
      targetView: 'hub',
      career: activeCareerPending,
      hasCareerTeam: true,
      currentSeason: 1
    }),
    false
  );

  // Must intercept inside Career Mode when season balance hasn't been processed/signed
  assert.equal(
    shouldInterceptNewSeasonForCareerBalance({
      targetView: 'career',
      career: activeCareerPending,
      hasCareerTeam: true,
      currentSeason: 1
    }),
    true
  );

  // Must NOT intercept once Balance was processed or contract signed for that season
  assert.equal(
    shouldInterceptNewSeasonForCareerBalance({
      targetView: 'career',
      career: { ...activeCareerPending, lastProcessedSeason: 1 },
      hasCareerTeam: true,
      currentSeason: 1
    }),
    false
  );
  assert.equal(
    shouldInterceptNewSeasonForCareerBalance({
      targetView: 'career',
      career: { ...activeCareerPending, signedForSeason: 1 },
      hasCareerTeam: true,
      currentSeason: 1
    }),
    false
  );

  // Must intercept again on Season 2 if Season 2 hasn't been processed yet
  assert.equal(
    shouldInterceptNewSeasonForCareerBalance({
      targetView: 'career',
      career: { ...activeCareerPending, lastProcessedSeason: 1, signedForSeason: 1 },
      hasCareerTeam: true,
      currentSeason: 2
    }),
    true
  );

  // Must NOT intercept without active career / club
  assert.equal(
    shouldInterceptNewSeasonForCareerBalance({
      targetView: 'career',
      career: { active: false, lastProcessedSeason: 0 },
      hasCareerTeam: true,
      currentSeason: 1
    }),
    false
  );
  assert.equal(
    shouldInterceptNewSeasonForCareerBalance({
      targetView: 'career',
      career: activeCareerPending,
      hasCareerTeam: false,
      currentSeason: 1
    }),
    false
  );
});



