import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  RainShadowStore,
  calculateWaterPurification,
  computeProactiveTasks,
  computeRunway,
  fixChirpCsv,
  lintChirpCsv,
  matchRecipesToStock,
} from './index.js';

describe('@rainshadow/core engines', () => {
  it('computes food & water runway across rationing tiers', () => {
    const store = new RainShadowStore(':memory:');
    const supplies = store.listSupplies();
    const members = store.listMembers();

    const normal = computeRunway(supplies, members, 'normal');
    const survival = computeRunway(supplies, members, 'survival');

    assert.ok(normal.waterDays > 0, 'waterDays should be > 0');
    assert.ok(normal.foodDays > 0, 'foodDays should be > 0');
    assert.ok(survival.foodDays > normal.foodDays, 'survival tier should extend food runway');
    store.close();
  });

  it('generates proactive tasks for missing household medical info', () => {
    const store = new RainShadowStore(':memory:');
    const tasks = computeProactiveTasks(
      store.listMembers(),
      store.listSupplies(),
      store.listGardenBeds()
    );
    assert.ok(
      tasks.some((t) => t.source === 'medical' && t.title.includes('Collect medical info')),
      'should flag missing medical profile fields'
    );
    store.close();
  });

  it('calculates CDC bleach drops accurately for clear and cloudy water', () => {
    const clear = calculateWaterPurification(1, 6, false, 200);
    const cloudy = calculateWaterPurification(1, 6, true, 7000);
    assert.equal(clear.bleachDrops, 2);
    assert.equal(clear.boilMinutes, 1);
    assert.equal(cloudy.bleachDrops, 4);
    assert.equal(cloudy.boilMinutes, 3);
  });

  it('lints Baofeng BF-F8HP CHIRP CSV and catches NOAA TSQL and Line A rules', () => {
    const sampleCsv = [
      'Location,Name,Frequency,Duplex,Offset,Tone,rToneFreq,cToneFreq,DtcsCode,DtcsPolarity,Mode,TStep,Skip,Comment',
      '58,NOAA1,162.400000,split,462.612500,TSQL,88.5,88.5,023,NN,FM,5.00,,',
      '41,GMRS 19,462.650000,,5.000000,,88.5,88.5,023,NN,FM,12.50,,',
    ].join('\n');

    const result = lintChirpCsv(sampleCsv, 128);
    assert.equal(result.totalChannels, 2);
    assert.equal(result.freeSlots, 126);
    assert.ok(result.issues.some((i) => i.severity === 'error' && i.message.includes('TSQL')));
    assert.ok(result.issues.some((i) => i.severity === 'warning' && i.message.includes('Duplex=off')));
    assert.ok(result.issues.some((i) => i.message.includes('Line A')));

    const fixed = fixChirpCsv(sampleCsv, { lockLineATx: true });
    assert.ok(fixed.changes.length >= 3);
    assert.equal(
      fixed.lint.issues.filter((i) => i.severity === 'error' || i.severity === 'warning').length,
      0
    );
    assert.ok(fixed.fixedCsv.includes('1,NOAA1,162.400000,off,0.000000,,'));
  });

  it('matches staple recipes against pantry stock and searches FTS5 knowledge', () => {
    const store = new RainShadowStore(':memory:');
    const matches = matchRecipesToStock(
      store.listRecipes(),
      store.listSupplies(),
      store.listGardenBeds()
    );
    assert.ok(matches.length >= 5);
    assert.ok(matches[0].matchPercent >= 50);

    const hits = store.searchKnowledge('tourniquet');
    assert.ok(hits.some((a) => a.id === 'fc-first-aid-march'));

    const huntingHits = store.searchKnowledge('field dressing');
    assert.ok(huntingHits.some((a) => a.id === 'fc-hunting-dressing'));

    // Adversarial FTS5 operators & punctuation must never crash
    assert.doesNotThrow(() => store.searchKnowledge('AND OR NOT () : ^ " * ---'));
    store.close();
  });

  it('sanitizes potential CSV formula injection in CHIRP Name/Comment fields', () => {
    const hostileCsv = [
      'Location,Name,Frequency,Duplex,Offset,Tone,rToneFreq,cToneFreq,DtcsCode,DtcsPolarity,Mode,TStep,Skip,Comment',
      '1,=CMD|calc,146.520000,,0.000000,,88.5,88.5,023,NN,FM,5.00,,@SUM(A1:A2)',
    ].join('\n');

    const fixed = fixChirpCsv(hostileCsv);
    assert.ok(!fixed.fixedCsv.includes(',=CMD'), 'leading = should be stripped');
    assert.ok(!fixed.fixedCsv.includes(',@SUM'), 'leading @ should be stripped');
  });
});
