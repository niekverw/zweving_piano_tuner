import { describe, expect, it } from 'vitest';
import { AGAINST, differences, gain, LINE, MEASURE, mixture, SOURCES_OF, VALUES, weightsAt } from './data';
import { ELSEWHERE, IN_THE_CODE, STEPS } from './settingsRows';

it('explains every setting, or leaves it to the code on purpose', () => {
  const shown = STEPS.flatMap(({ settings }) => settings.flatMap((r) => r.of));
  expect([...shown, ...ELSEWHERE, ...IN_THE_CODE].sort()).toEqual([LINE, VALUES, MEASURE].flatMap((group) => Object.keys(group)).sort());
});

it('names the source of every setting of the method that isn’t only our own choice', () => {
  const named = ['huber_k', 'pair_anchors', 'double_octave_anchors']; // the last: only the balance, which is ours, is a setting
  expect(Object.entries(SOURCES_OF).filter(([, source]) => !source.startsWith('our choice')).map(([name]) => name)).toEqual(named);
});

it('has recorded tunings that still fit what the page says about Normal and Wide', () => {
  for (const { normal, wide } of AGAINST) {
    expect(normal[0]!.mean).toBeLessThan(0); // tuned lower than Normal at the bottom ...
    expect(Math.abs(wide[0]!.mean)).toBeLessThan(Math.abs(normal[0]!.mean)); // ... and closer to Wide there,
    expect(gain(normal[1]!, wide[1]!)).toBeLessThan(gain(normal[0]!, wide[0]!)); // more so than in the octave above
  }
  for (const part of [2, 3]) { // above the bass the two are practically equal
    for (const { normal: { [part]: n }, wide: { [part]: w } } of AGAINST) {
      if (n && w) expect(Math.max(Math.abs(n.typical - w.typical), Math.abs(n.mean - w.mean))).toBeLessThan(0.5);
    }
  }
  expect(AGAINST.filter(({ normal }) => !normal[3]).map(({ name }) => name)).toEqual(['Kawai K18 upright']);
  const iowa = AGAINST.find(({ name }) => name === 'Steinway grand (Iowa)')!;
  expect(gain(iowa.normal[1]!, iowa.wide[1]!)).toBeLessThan(0);
});

describe('octaves per key', () => {
  const anchors = [[36, 0, 1], [60, 1, 0]];
  it('change in a straight line between the anchors and stay the same beyond them', () => {
    expect([20, 36, 42, 60, 90].map((midi) => weightsAt(anchors, midi))).toEqual([[0, 1], [0, 1], [0.25, 0.75], [1, 0], [1, 0]]);
  });
  it('are named by their partials', () => {
    expect([mixture([0, 0, 1, 0]), mixture([0.7, 0.3, 0, 0])]).toEqual(['6:3', '0.7 × 2:1 + 0.3 × 4:2']);
  });
});

it('compares a piano with a curve apart from how high it is as a whole, by the middle of the keyboard', () => {
  const curve: [number, number][] = [[30, -10], [50, -2], [60, 0], [70, 2]];
  const recorded: [number, number][] = [[30, 0], [50, 18], [60, 20], [70, 23], [80, 99]]; // no curve at 80
  expect(differences(recorded, curve)).toEqual([[30, -10], [50, 0], [60, 0], [70, 1]]);
});
