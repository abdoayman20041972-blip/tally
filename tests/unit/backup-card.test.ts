import { describe, expect, it } from 'vitest';
import { backupCardState, backupStamp } from '../../src/domain/backup-card';

describe('كارت آخر نسخة (المرحلة ٧ب، بند ٥)', () => {
  it('صف ناجح = نجاح بتاريخه', () => {
    expect(
      backupCardState({
        status: 'success',
        ran_at: '2026-12-27T02:00:00Z',
        release_tag: 'tally-20261227T020000Z-abc1234-0123456789ab',
        error: null,
      }),
    ).toEqual({
      kind: 'success',
      at: '2026-12-27T02:00:00Z',
      releaseTag: 'tally-20261227T020000Z-abc1234-0123456789ab',
    });
  });

  it('صف فاشل = فشل بسببه', () => {
    expect(
      backupCardState({
        status: 'failed',
        ran_at: '2026-12-27T02:00:00Z',
        release_tag: null,
        error: 'upload 403',
      }),
    ).toEqual({ kind: 'failed', at: '2026-12-27T02:00:00Z', error: 'upload 403' });
  });

  it('مفيش صف = مش معروفة، مش نجاح', () => {
    expect(backupCardState(null)).toEqual({ kind: 'unknown' });
    expect(backupCardState(undefined)).toEqual({ kind: 'unknown' });
  });

  it('صف حالته غريبة ما بيتحسبش نجاح', () => {
    expect(
      backupCardState({
        status: 'running',
        ran_at: '2026-12-27T02:00:00Z',
        release_tag: null,
        error: null,
      }).kind,
    ).toBe('failed');
  });

  it('التاريخ بيتعرض بتوقيت القاهرة', () => {
    // ٠٢:٠٠ UTC في ديسمبر = ٠٤:٠٠ القاهرة (UTC+2).
    expect(backupStamp('2026-12-27T02:00:00Z')).toContain('04:00');
  });
});
