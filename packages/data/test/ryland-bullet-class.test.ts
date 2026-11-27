import { describe, expect, it } from 'vitest';
import { bulletClass } from '../../../tools/ryland/bullet-class.ts';

/* Fork (Ryland): bullets' construction class from the catalogue's names (tools/ryland/bullet-class.ts). */
describe('the bullet construction class', () => {
  it('knows the solid copper families', () => {
    for (const [maker, product] of [
      ['Barnes', 'TSX BT 30264'], ['Barnes', 'TTSX BT 30303'], ['Barnes', 'LRX BT 30318'], ['Barnes', 'X S 24300'], ['Barnes', 'XLC BT 30345'],
      ['Hornady', 'GMX 24370'], ['Hornady', 'CX 30370'], ['Nosler', 'E-Tip 59180'], ['Lehigh', 'Match 30-150'],
    ] as const) {
      expect(bulletClass({ maker, product }), `${maker} ${product}`).toBe('monolithic');
    }
  });

  it('leaves cup-and-core, bonded and partitioned bullets jacketed', () => {
    for (const [maker, product] of [
      ['Hornady', 'ELD-X 2635'], ['Hornady', 'SP 2450'], ['Sierra', 'HPBT MK 1742'], ['Berger', 'VLD 24430'], ['Nosler', 'Partition SP 16321'],
      ['Nosler', 'AccuBond 56902'], ['Swift', 'A-Frame SS'], ['Swift', 'Scirocco'], ['Barnes', 'RNSP .458 300'], ['Barnes', 'MatchB 30385'],
    ] as const) {
      expect(bulletClass({ maker, product }), `${maker} ${product}`).toBe('jacketed');
    }
  });
});
