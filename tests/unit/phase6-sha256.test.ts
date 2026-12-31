import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../../src/domain/sha256';

/** بصمة الجرد لازم تطابق `sha256()` بتاعة Postgres — الفيكتورز من المعيار. */
describe('sha256 النقي (بند 2)', () => {
  it('الفيكتورز المعروفة', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });

  it('النص العربي بيتحول UTF-8 زي convert_to', () => {
    // نفس البايتات بتاعة `convert_to('محل', 'UTF8')`، والقيمة مرجعية محسوبة
    // بره (مراجعة موحّدة، متوسطة-9: المقارنة الذاتية كانت بلا قيمة).
    expect(sha256Hex('محل')).toBe(
      '81aaa196bb9139958de71e9602c0776bf89bf495ae428082bfe6b74ba7aa3f2a',
    );
    expect(sha256Hex('محل')).toBe(sha256Hex('\u0645\u062d\u0644'));
  });

  it('الطول الغريب والطويل (أكتر من بلوك)', () => {
    expect(sha256Hex('a'.repeat(64))).toBe(
      'ffe054fe7ae0cb6dc65c3af9b61d5209f439851db43d0ba5997337df154668eb',
    );
  });
});
