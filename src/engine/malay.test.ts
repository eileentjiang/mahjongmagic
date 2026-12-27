import { describe, expect, it } from 'vitest';
import { MALAYSIAN } from './rules';
import { scoreHand, totalPoints } from './score';
import { winPayout } from './payout';
import { ScoreInput } from './score';

const hand = (tiles: string, flowers = '', extra: Partial<ScoreInput> = {}) => scoreHand({
  tiles: tiles.split(' '), flowers: flowers ? flowers.split(' ') : [], seatWind: 'we', prevalentWind: 'we',
  selfDraw: false, concealed: true, ...extra,
}, MALAYSIAN);
const names = (r: ReturnType<typeof hand>) => r.fans.map((f) => f.name);

describe('Malaysian Style', () => {
  it('a 1-fan win pays 2 points with the house point ($0.20), discarder double', () => {
    // Runs in mixed suits, holding a non-matching flower: only Straight (1).
    const r = hand('m1 m2 m3 p4 p5 p6 s7 s8 s9 m4 m5 m6 p9 p9', 'f2');
    expect(names(r)).toEqual(['Straight (ping wu)', 'House point']);
    expect(r.points).toBe(2);
    expect(winPayout(r.points, MALAYSIAN, 0, 1)).toEqual([80, -40, -20, -20]);
    expect(winPayout(r.points, MALAYSIAN, 0, null)).toEqual([120, -40, -40, -40]);
  });

  it('straight with no flower is 4, not 1 + 1', () => {
    const r = hand('m1 m2 m3 p4 p5 p6 s7 s8 s9 m4 m5 m6 p9 p9');
    expect(names(r)).toContain('Straight with no flower');
    expect(names(r)).not.toContain('No flower');
    expect(r.points).toBe(5);
  });

  it('all one suit and straight is 8 and replaces the smaller lines', () => {
    const r = hand('m1 m2 m3 m4 m5 m6 m7 m8 m9 m1 m2 m3 m9 m9', 'f2');
    expect(names(r)).toContain('All one suit and straight');
    expect(names(r)).not.toContain('All one suit');
    expect(r.points).toBe(9);
  });

  it('dragon pung, seat wind and own flower each add 1', () => {
    const r = hand('dr dr dr we we we m1 m2 m3 p4 p5 p6 s9 s9', 'f1 f3');
    expect(names(r)).toEqual(expect.arrayContaining(['Dragon pung', 'East pung (your seat)', 'East pung (table wind)', 'Your own flower', 'House point']));
    expect(r.points).toBe(1 + 1 + 1 + 1 + 1);
  });

  it('animals are unnumbered flowers worth 1 each', () => {
    const r = hand('m1 m2 m3 p4 p5 p6 s7 s8 s9 m4 m5 m6 p9 p9', 'a1 a3');
    expect(names(r).filter((n) => n === 'Unnumbered flower')).toHaveLength(2);
    expect(r.points).toBe(1 + 2 + 1);
  });

  it('a complete set can be flowers, seasons or animals', () => {
    const r = hand('m1 m2 m3 p4 p4 p4 s7 s8 s9 m4 m5 m6 p9 p9', 'a1 a2 a3 a4');
    expect(names(r)).toContain('A complete set of animals');
    expect(r.points).toBe(4 + 3 + 1); // 4 unnumbered flowers + the set + house point
  });

  it('a joker in a set fills it; a joker among the flowers is +1 fan', () => {
    const inSet = hand('m1 jk m3 p4 p5 p6 s7 s8 s9 m4 m5 m6 p9 p9', 'f2');
    expect(inSet.valid).toBe(true);
    expect(names(inSet)).not.toContain('Joker as flower');
    const asFlower = hand('m1 m2 m3 p4 p5 p6 s7 s8 s9 m4 m5 m6 p9 p9', 'jk');
    expect(names(asFlower)).toContain('Joker as flower');
    expect(names(asFlower)).not.toContain('Straight with no flower');
  });

  it('four jokers pay Full, even with an incomplete hand', () => {
    const r = hand('jk jk jk m1 m2', 'jk');
    expect(r.valid).toBe(true);
    expect(r.points).toBe(20);
    expect(winPayout(r.points, MALAYSIAN, 0, 1)).toEqual([800, -400, -200, -200]);
  });

  it('10 or more fans pays Full; a limit hand pays Full', () => {
    const big = hand('dr dr dr dg dg dg dw dw dw m1 m2 m3 m9 m9', 'f2');
    expect(names(big)).toContain('Big 3 dragons');
    expect(big.points).toBe(20);
    const many = hand('m1 m1 m1 m2 m2 m2 m5 m5 m5 m7 m7 m7 m9 m9', '', { selfDraw: true });
    // All pungs 3 + all one suit 6 + no flower 1 + self-draw 1 = 11 fans
    expect(many.points).toBe(20);
  });

  it('a true chicken hand pays nothing', () => {
    // Mixed suits, a pung breaks the straight, a non-matching flower: 0 fans.
    const r = hand('m1 m2 m3 p4 p4 p4 s7 s8 s9 m4 m5 m6 p9 p9', 'f2');
    expect(names(r)).toEqual(['Chicken hand']);
    expect(r.points).toBe(0);
  });

  it('7 pairs is 4 fans, with jokers filling a pair', () => {
    const r = hand('m1 m1 p2 p2 s3 s3 m4 m4 p5 p5 s6 s6 dr jk', 'f2');
    expect(names(r)).toContain('7 pairs');
  });

  it('removing a pattern recomputes the points', () => {
    const r = hand('dr dr dr we we we m1 m2 m3 p4 p5 p6 s9 s9', 'f1 f3');
    expect(totalPoints(r.fans.filter((f) => f.name !== 'Dragon pung'), MALAYSIAN)).toBe(r.points - 1);
  });

  it('a Full pattern stands alone: no other fans listed on top', () => {
    // All pungs + one suit + no flower would also score, but the last tile is Full by itself.
    const r = hand('m1 m1 m1 m2 m2 m2 m5 m5 m5 m7 m7 m7 m9 m9', '', { extras: ['lastTile'] });
    expect(names(r)).toEqual(['Won with the very last tile']);
    expect(r.points).toBe(20);
    const dragons = hand('dr dr dr dg dg dg dw dw dw m1 m2 m3 m9 m9', 'f2');
    expect(names(dragons)).toEqual(['Big 3 dragons']);
  });

  it('win context: robbing a kong 1, last tile Full', () => {
    const rob = hand('m1 m2 m3 p4 p5 p6 s7 s8 s9 m4 m5 m6 p9 p9', 'f2', { extras: ['robbedKong'] });
    expect(rob.points).toBe(3);
    const last = hand('m1 m2 m3 p4 p5 p6 s7 s8 s9 m4 m5 m6 p9 p9', 'f2', { extras: ['lastTile'] });
    expect(last.points).toBe(20);
  });
});
