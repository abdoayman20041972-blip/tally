import { beforeEach, describe, expect, it } from 'vitest';
import {
  markTransientUploadFailure,
  markUploadOk,
  markUploadProblem,
  readUploadLevel,
  resetUploadLevel,
  watchUploadLevel,
} from '../../src/data/sync-signal';

describe('إشارة فشل الرفع', () => {
  beforeEach(() => resetUploadLevel());

  it('فشل مؤقت بيرجع «clear» أول ما رفع ينجح', () => {
    expect(readUploadLevel()).toBe('clear');
    markTransientUploadFailure();
    expect(readUploadLevel()).toBe('transient');
    markUploadOk();
    expect(readUploadLevel()).toBe('clear');
  });

  it('المشكلة الحقيقية بتفضل لحد ما رفع ينجح', () => {
    markUploadProblem();
    expect(readUploadLevel()).toBe('problem');
    markTransientUploadFailure();
    expect(readUploadLevel()).toBe('transient');
    markUploadOk();
    expect(readUploadLevel()).toBe('clear');
  });

  it('المستمعين بيتنادى عليهم عند التغيير بس', () => {
    let calls = 0;
    const dispose = watchUploadLevel(() => {
      calls += 1;
    });
    markTransientUploadFailure();
    markTransientUploadFailure();
    expect(calls).toBe(1);
    markUploadOk();
    expect(calls).toBe(2);
    dispose();
    markUploadProblem();
    expect(calls).toBe(2);
  });
});
