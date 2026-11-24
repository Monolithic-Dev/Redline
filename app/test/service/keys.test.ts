import { describe, it, expect } from 'vitest';
import { keys, KEY_FAMILIES } from '../../src/core/keys';

describe('keys', () => {
  const EXPECTED_12_FAMILIES = [
    'cs',
    'q',
    'snap',
    'ver',
    'vlast',
    'prot',
    'cfg',
    'req',
    'metrics',
    'lastwrite',
    'dmg',
    'lock',
  ];

  it('keys: one builder exists for each of the 12 key families', () => {
    expect(KEY_FAMILIES.length).toBe(12);
    expect([...KEY_FAMILIES].sort()).toEqual([...EXPECTED_12_FAMILIES].sort());

    for (const fam of EXPECTED_12_FAMILIES) {
      expect(typeof (keys as Record<string, unknown>)[fam]).toBe('function');
    }
  });

  it('keys: every key a family builds starts with that family prefix', () => {
    expect(keys.cs('10001', 'cs_1')).toBe('cs:10001:cs_1');
    expect(keys.q('SW', 'proposed', 'cs_1')).toBe('q:SW:proposed:cs_1');
    expect(keys.snap('a1b2c3d4')).toBe('snap:a1b2c3d4');
    expect(keys.ver('10001', '01HXYZ')).toBe('ver:10001:01HXYZ');
    expect(keys.vlast('10001')).toBe('vlast:10001');
    expect(keys.prot('10001')).toBe('prot:10001');
    expect(keys.cfg('SW')).toBe('cfg:SW');
    expect(keys.req('req-123')).toBe('req:req-123');
    expect(keys.metrics('20261124')).toBe('metrics:20261124');
    expect(keys.lastwrite('10001')).toBe('lastwrite:10001');
    expect(keys.dmg('10001')).toBe('dmg:10001');
    expect(keys.lock('10001')).toBe('lock:10001');
    expect(keys.prefix('cs', '10001')).toBe('cs:10001:');
    expect(keys.prefix('snap')).toBe('snap:');
  });
});
