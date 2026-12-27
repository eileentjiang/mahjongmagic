// Malaysian Style scoring, from a family's rule sheet.
// Fans come from the sheet, plus a dragon pung, the seat or table wind pung, and your own flowers.
// The winner always adds 1 house point; 10 or more fans, or a limit hand, pays Full.
import { FanHit } from './fans';
import { ruleApplies } from './customRule';
import { MALAY_FULL_FANS, MALAY_FULL_POINTS, RuleSet } from './rules';
import type { ScoreInput, ScoreResult } from './score';
import {
  ALL_TILES, counts, flowerNumber, isAnimal, isDragon, isFlower, isHonor, isJoker, isSuited, isWind,
  rank, suitOf, TileId, WIND_NAME, Wind, WINDS,
} from './tiles';

/** A set in a Malaysian hand. `jokers` = how many jokers stand in it; a set made only of jokers has no tile. */
interface MSet { kind: 'chow' | 'pung' | 'kong'; tile: TileId | null; jokers: number }
type MShape =
  | { type: 'standard'; sets: MSet[]; pair: TileId | null }
  | { type: 'sevenPairs' };

/** Every way to split tiles (with jokers as wild) into `setsNeeded` sets and a pair. A pair of two jokers has no tile. */
function splits(c: Map<TileId, number>, jokers: number, setsNeeded: number, fixed: MSet[]): MShape[] {
  const out: MShape[] = [];
  const seen = new Set<string>();
  const take = (t: TileId, n: number) => c.set(t, (c.get(t) ?? 0) - n);
  const rec = (sets: MSet[], pair: TileId | null | undefined, j: number) => {
    const first = ALL_TILES.find((t) => (c.get(t) ?? 0) > 0);
    if (!first) {
      // Only jokers left: they finish the pair and the sets.
      let left = j, p = pair;
      if (p === undefined) { if (left < 2) return; left -= 2; p = null; }
      const need = setsNeeded - sets.length;
      if (left !== need * 3) return;
      const all = [...fixed, ...sets, ...Array.from({ length: need }, (): MSet => ({ kind: 'pung', tile: null, jokers: 3 }))];
      const key = all.map((m) => `${m.kind}${m.tile}${m.jokers}`).sort().join(',') + '|' + p;
      if (!seen.has(key)) { seen.add(key); out.push({ type: 'standard', sets: all, pair: p }); }
      return;
    }
    const n = c.get(first)!;
    // The pair.
    if (pair === undefined) {
      if (n >= 2) { take(first, 2); rec(sets, first, j); take(first, -2); }
      if (j >= 1) { take(first, 1); rec(sets, first, j - 1); take(first, -1); }
    }
    if (sets.length >= setsNeeded) return;
    // A pung, with up to two jokers.
    for (const use of [3, 2, 1]) {
      const need = 3 - use;
      if (n >= use && j >= need) {
        take(first, use); sets.push({ kind: 'pung', tile: first, jokers: need }); rec(sets, pair, j - need); sets.pop(); take(first, -use);
      }
    }
    // A chow through this tile. Tiles below it are gone, so jokers stand in for them; tiles above are used if held.
    if (isSuited(first)) {
      const s = suitOf(first), r = rank(first);
      for (const start of [r, r - 1, r - 2]) {
        if (start < 1 || start > 7) continue;
        const run = [start, start + 1, start + 2].map((x) => s + x);
        const held: TileId[] = run.filter((t, i) => start + i >= r && (t === first || (c.get(t) ?? 0) > 0));
        const need = 3 - held.length;
        if (!held.includes(first) || j < need) continue;
        held.forEach((t: TileId) => take(t, 1));
        sets.push({ kind: 'chow', tile: s + start, jokers: need }); rec(sets, pair, j - need); sets.pop();
        held.forEach((t: TileId) => take(t, -1));
      }
    }
  };
  rec([], undefined, jokers);
  return out;
}

function combos<T>(arr: T[], k: number): T[][] {
  if (k === 0) return [[]];
  return arr.flatMap((x, i) => combos(arr.slice(i + 1), k - 1).map((r) => [x, ...r]));
}

/** Every reading of the hand (kongs = four real tiles of a kind, one per tile over 14). */
export function malayShapes(tiles: TileId[]): MShape[] {
  const real = tiles.filter((t) => !isJoker(t));
  const jokers = tiles.length - real.length;
  const kongs = tiles.length - 14;
  if (kongs < 0) return [];
  const c = counts(real);
  const out: MShape[] = [];
  const fours = [...c.entries()].filter(([, n]) => n >= 4).map(([t]) => t);
  for (const pick of combos(fours, kongs)) {
    const cc = new Map(c);
    pick.forEach((t) => cc.set(t, cc.get(t)! - 4));
    out.push(...splits(cc, jokers, 4 - kongs, pick.map((t): MSet => ({ kind: 'kong', tile: t, jokers: 0 }))));
  }
  if (tiles.length === 14) {
    const odd = [...c.values()].filter((n) => n % 2 === 1).length;
    if (jokers >= odd && (jokers - odd) % 2 === 0) out.push({ type: 'sevenPairs' });
  }
  return out;
}

export const isMalayWinning = (tiles: TileId[]) => malayShapes(tiles).length > 0;

const full = (id: string, name: string, why: string): FanHit => ({ id, name, points: MALAY_FULL_FANS, why, full: true });
const fan = (id: string, name: string, points: number, why: string): FanHit => ({ id, name, points, why });
const seatNumber = (w: Wind) => WINDS.indexOf(w) + 1;

/** Fans that depend on how the hand splits into sets. */
function shapeFans(shape: MShape, real: TileId[], ctx: ScoreInput, noFlower: boolean): { hits: FanHit[]; usedNoFlower: boolean } {
  const hits: FanHit[] = [];
  const suits = new Set(real.filter(isSuited).map(suitOf));
  const honors = real.filter(isHonor).length;
  const fullFlush = suits.size === 1 && honors === 0;
  const halfFlush = suits.size === 1 && honors > 0;
  let usedNoFlower = false;

  if (shape.type === 'sevenPairs') {
    hits.push(fan('sevenPairs', '7 pairs', 4, 'Seven pairs.'));
    if (fullFlush) hits.push(fan('fullFlush', 'All one suit', 6, 'Every tile is from one suit, with no dragons or winds.'));
    if (halfFlush) hits.push(fan('halfFlush', 'One suit with dragons or winds', 3, 'One suit, mixed with dragons or winds.'));
    return { hits, usedNoFlower };
  }

  const { sets, pair } = shape;
  const pungs = sets.filter((m) => m.kind !== 'chow');
  const allPungs = sets.every((m) => m.kind !== 'chow' || m.tile === null);
  const allChows = sets.every((m) => m.kind === 'chow' || m.tile === null);
  if (allPungs) hits.push(fan('allPungs', 'All 3 of a kind (pong pong)', 3, 'Every set is three or four of a kind.'));

  if (fullFlush && allChows) hits.push(fan('suitStraight', 'All one suit and straight', 8, 'One suit, no dragons or winds, and every set is a run.'));
  else {
    if (fullFlush) hits.push(fan('fullFlush', 'All one suit', 6, 'Every tile is from one suit, with no dragons or winds.'));
    if (halfFlush) hits.push(fan('halfFlush', 'One suit with dragons or winds', 3, 'One suit, mixed with dragons or winds.'));
    if (allChows && noFlower) { hits.push(fan('straightNoFlower', 'Straight with no flower', 4, 'Every set is a run, and you hold no flowers.')); usedNoFlower = true; }
    else if (allChows) hits.push(fan('straight', 'Straight (ping wu)', 1, 'Every set is a run, with no three of a kind.'));
  }

  const dragonPungs = pungs.filter((m) => m.tile && isDragon(m.tile));
  const windPungs = pungs.filter((m) => m.tile && isWind(m.tile));
  if (dragonPungs.length === 3) hits.push(full('bigDragons', 'Big 3 dragons', 'Three of a kind of all three dragons.'));
  else if (dragonPungs.length === 2 && pair && isDragon(pair)) hits.push(fan('smallDragons', 'Small 3 dragons', 4, 'Two dragon sets, and a pair of the third dragon.'));
  else dragonPungs.forEach(() => hits.push(fan('dragonPung', 'Dragon pung', 1, 'Three of a kind of a dragon.')));

  if (windPungs.length === 4) hits.push(full('bigWinds', 'Big 4 winds', 'Three of a kind of all four winds.'));
  else if (windPungs.length === 3 && pair && isWind(pair)) hits.push(fan('smallWinds', 'Small 4 winds', 4, 'Three wind sets, and a pair of the fourth wind.'));
  else for (const m of windPungs) {
    if (m.tile === ctx.seatWind) hits.push(fan('seatWind', `${WIND_NAME[ctx.seatWind]} pung (your seat)`, 1, 'Three of a kind of your seat wind.'));
    if (m.tile === ctx.prevalentWind) hits.push(fan('tableWind', `${WIND_NAME[ctx.prevalentWind]} pung (table wind)`, 1, 'Three of a kind of the table wind.'));
  }
  return { hits, usedNoFlower };
}

/** Fans from flowers, jokers set aside as flowers, and how the hand was won. */
function otherFans(flowers: TileId[], ctx: ScoreInput, rules: RuleSet): FanHit[] {
  const hits: FanHit[] = [];
  const seat = seatNumber(ctx.seatWind);
  for (const f of flowers) {
    if (isJoker(f)) hits.push(fan('jokerFlower', 'Joker as flower', 1, 'A joker set aside as a flower.'));
    else if (isAnimal(f)) hits.push(fan('animal', 'Unnumbered flower', 1, 'A flower with no number counts as yours.'));
    else if (flowerNumber(f) === seat) hits.push(fan('ownFlower', 'Your own flower', 1, `A flower that matches your seat number (${seat}).`));
  }
  if (rules.fullFlowerSetBonus > 0) {
    // A complete set is all four flowers, all four seasons, or all four animals.
    for (const [prefix, label] of [['f', 'flowers'], ['x', 'seasons'], ['a', 'animals']] as const) {
      if ([1, 2, 3, 4].every((n) => flowers.includes(prefix + n)))
        hits.push(fan('fullSet', `A complete set of ${label}`, rules.fullFlowerSetBonus, `All four ${label}.`));
    }
  }
  if (ctx.selfDraw) hits.push(fan('selfDraw', 'Drew your own winning tile', 1, 'Self-drawn, from either the flower end or the regular end.'));
  const extras = ctx.extras ?? [];
  if (extras.includes('robbedKong')) hits.push(fan('robbedKong', 'Won on a tile another player added to a pung', 1, 'Robbing a kong.'));
  if (extras.includes('lastTile')) hits.push(full('lastTile', 'Won with the very last tile', 'The last tile drawn from the wall.'));
  if (extras.includes('kongOnKong')) hits.push(full('kongOnKong', 'Won after two kongs in a row', 'A kong, then another kong, then won on the tile drawn after the second.'));
  return hits;
}

const fanSum = (hits: FanHit[]) => hits.filter((f) => f.id !== 'house').reduce((a, f) => a + f.points, 0);

/** Points paid for a Malaysian hand: Full (20) for a limit hand or 10+ fans; otherwise fans + 1 house point; a true chicken hand pays nothing. */
export function malayPoints(fans: FanHit[]): number {
  const sum = fanSum(fans);
  if (fans.some((f) => f.full) || sum >= MALAY_FULL_FANS) return MALAY_FULL_POINTS;
  if (sum <= 0) return 0;
  return sum + (fans.some((f) => f.id === 'house') ? 1 : 0);
}

export function scoreMalaysian(input: ScoreInput, rules: RuleSet): ScoreResult {
  // Jokers in the hand play in sets; jokers among the flowers were set aside as flowers.
  const tiles = input.tiles.filter((t) => !isFlower(t));
  const flowers = [...input.flowers, ...input.tiles.filter(isFlower)];
  const real = tiles.filter((t) => !isJoker(t));
  const jokers = tiles.length - real.length + flowers.filter(isJoker).length;
  const noFlower = flowers.length === 0;
  const empty = { fans: [], points: 0, belowMinimum: false, capped: false };

  const shapes = malayShapes(tiles);
  // Four jokers pay Full even without a complete hand.
  if (jokers >= 4) {
    const fans = [full('fourJokers', 'Four jokers', 'All four jokers, at the deal or collected during the game.')];
    return { valid: true, fans, points: MALAY_FULL_POINTS, belowMinimum: false, capped: true };
  }
  if (tiles.length < 14) return { ...empty, valid: false, problem: `Add ${14 - tiles.length} more tile${14 - tiles.length === 1 ? '' : 's'}.` };
  if (!shapes.length) return { ...empty, valid: false, problem: tiles.length > 14 ? 'This isn’t a winning hand. Check that each kong has all four tiles.' : 'This isn’t a winning hand: the tiles don’t make four sets and a pair.' };

  // Pick the reading that scores the most.
  let best: FanHit[] = [];
  let bestScore = -1;
  for (const shape of shapes) {
    const { hits, usedNoFlower } = shapeFans(shape, real, input, noFlower);
    const all = [...hits, ...(noFlower && !usedNoFlower ? [fan('noFlower', 'No flower', 1, 'You hold no flowers.')] : []), ...otherFans(flowers, input, rules)];
    const score = malayPoints(all);
    if (score > bestScore) { best = all; bestScore = score; }
  }
  const houseHits: FanHit[] = (rules.customRules ?? []).filter((r) => r.on && ruleApplies(r, {
    tiles: real, flowers, shape: null, selfDraw: input.selfDraw, concealed: input.concealed,
    winnerIsDealer: !!input.winnerIsDealer, patterns: best.map((f) => f.name),
  })).map((r) => ({
    id: 'custom:' + r.id, name: r.name, points: r.points, house: true, discarderOnly: r.payer === 'discarder' || undefined,
    why: `Your rule: “${r.text}”`,
  }));
  // A Full pattern maxes the hand out: it pays Full on its own, with nothing listed on top.
  const fulls = best.filter((f) => f.full);
  if (fulls.length) return { valid: true, fans: fulls, points: MALAY_FULL_POINTS, belowMinimum: false, capped: true };
  let fans = [...best, ...houseHits];
  if (fanSum(fans) > 0) fans.push({ id: 'house', name: 'House point', points: 1, why: 'Every win adds 1 house point.' });
  else fans = [{ id: 'chicken', name: 'Chicken hand', points: 0, why: 'No fans, so nothing is paid.' }];
  const points = malayPoints(fans);
  return { valid: true, fans, points, belowMinimum: false, capped: points === MALAY_FULL_POINTS };
}
