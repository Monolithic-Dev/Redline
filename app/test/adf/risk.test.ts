import { describe, expect, it } from 'vitest';
import { assessRisk } from '../../src/core/adf/risk.js';
import type { Counts, PreserveReport, RiskReasonCode } from '../../src/core/types.js';

describe('assessRisk (T-A06)', () => {
  const baseCounts: Counts = {
    media: 0,
    mentions: 0,
    links: 0,
    tables: 0,
    unknown: 0,
    statuses: 0,
    dates: 0,
    emojis: 0,
  };

  function makeReport(lost: Partial<Counts> = {}, removedPct = 0): PreserveReport {
    return {
      before: { ...baseCounts },
      after: { ...baseCounts },
      lost,
      removedPct,
    };
  }

  it('risk: removedPct at 10 and 30 percent gives medium and high', () => {
    const report10 = makeReport({}, 10.5);
    const risk10 = assessRisk({
      preserve: report10,
      ops: [],
      blocksTouched: 1,
      insertedBlocks: 0,
      summaryChanged: false,
    });
    expect(risk10.tier).toBe('medium');
    expect(risk10.reasons).toContain('REMOVED_10PCT');

    const report30 = makeReport({}, 31.0);
    const risk30 = assessRisk({
      preserve: report30,
      ops: [],
      blocksTouched: 1,
      insertedBlocks: 0,
      summaryChanged: false,
    });
    expect(risk30.tier).toBe('high');
    expect(risk30.reasons).toContain('REMOVED_30PCT');
  });

  it('risk: three blocks touched gives medium', () => {
    const risk = assessRisk({
      preserve: makeReport({}, 0),
      ops: [],
      blocksTouched: 3,
      insertedBlocks: 0,
      summaryChanged: false,
    });
    expect(risk.tier).toBe('medium');
    expect(risk.reasons).toContain('MANY_BLOCKS');
  });

  it('risk: every one of the 11 reason codes is reachable', () => {
    const allReasons: RiskReasonCode[] = [
      'LOST_MEDIA',
      'LOST_MENTIONS',
      'LOST_LINKS',
      'LOST_TABLES',
      'LOST_UNKNOWN',
      'REMOVED_30PCT',
      'DELETE_BLOCK',
      'SUMMARY_CHANGED',
      'MANY_BLOCKS',
      'INSERTED_BLOCK',
      'REMOVED_10PCT',
    ];

    for (const code of allReasons) {
      let risk;
      switch (code) {
        case 'LOST_MEDIA':
          risk = assessRisk({ preserve: makeReport({ media: 1 }), ops: [], blocksTouched: 1, insertedBlocks: 0, summaryChanged: false });
          break;
        case 'LOST_MENTIONS':
          risk = assessRisk({ preserve: makeReport({ mentions: 1 }), ops: [], blocksTouched: 1, insertedBlocks: 0, summaryChanged: false });
          break;
        case 'LOST_LINKS':
          risk = assessRisk({ preserve: makeReport({ links: 1 }), ops: [], blocksTouched: 1, insertedBlocks: 0, summaryChanged: false });
          break;
        case 'LOST_TABLES':
          risk = assessRisk({ preserve: makeReport({ tables: 1 }), ops: [], blocksTouched: 1, insertedBlocks: 0, summaryChanged: false });
          break;
        case 'LOST_UNKNOWN':
          risk = assessRisk({ preserve: makeReport({ unknown: 1 }), ops: [], blocksTouched: 1, insertedBlocks: 0, summaryChanged: false });
          break;
        case 'REMOVED_30PCT':
          risk = assessRisk({ preserve: makeReport({}, 35), ops: [], blocksTouched: 1, insertedBlocks: 0, summaryChanged: false });
          break;
        case 'DELETE_BLOCK':
          risk = assessRisk({ preserve: makeReport({}, 0), ops: [{ field: 'description', op: 'delete_block', blockRef: 'b0-12345678' }], blocksTouched: 1, insertedBlocks: 0, summaryChanged: false });
          break;
        case 'SUMMARY_CHANGED':
          risk = assessRisk({ preserve: makeReport({}, 0), ops: [], blocksTouched: 0, insertedBlocks: 0, summaryChanged: true });
          break;
        case 'MANY_BLOCKS':
          risk = assessRisk({ preserve: makeReport({}, 0), ops: [], blocksTouched: 3, insertedBlocks: 0, summaryChanged: false });
          break;
        case 'INSERTED_BLOCK':
          risk = assessRisk({ preserve: makeReport({}, 0), ops: [], blocksTouched: 1, insertedBlocks: 1, summaryChanged: false });
          break;
        case 'REMOVED_10PCT':
          risk = assessRisk({ preserve: makeReport({}, 12), ops: [], blocksTouched: 1, insertedBlocks: 0, summaryChanged: false });
          break;
      }
      expect(risk.reasons).toContain(code);
    }
  });

  it('E-A11 delete_block on a table, panel or code block', () => {
    const risk = assessRisk({
      preserve: makeReport({ tables: 1 }, 10),
      ops: [{ field: 'description', op: 'delete_block', blockRef: 'b0-12345678' }],
      blocksTouched: 1,
      insertedBlocks: 0,
      summaryChanged: false,
    });
    expect(risk.tier).toBe('high');
    expect(risk.reasons).toContain('DELETE_BLOCK');
    expect(risk.reasons).toContain('LOST_TABLES');
  });
});
