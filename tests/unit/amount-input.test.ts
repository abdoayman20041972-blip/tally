import { describe, expect, it } from 'vitest';
import { moneyInputText, parseMoneyInput } from '../../src/domain/amount-input';

/** جنيه ← قروش من نص الشاشة: أرقام عربية، فاصل آلاف، وفاصلة غامضة بترفض. */
describe('قراءة المبلغ', () => {
  it.each([
    ['1250', 125000],
    ['1,250', 125000],
    ['95.5', 9550],
    ['95.50', 9550],
    ['0', 0],
    [' 12 ', 1200],
  ])('%s ← %i قرش', (text, expected) => {
    const parsed = parseMoneyInput(text);
    expect(parsed).toEqual({ ok: true, piastres: expected });
  });

  it('الأرقام العربية والفارسية بتتحول', () => {
    expect(parseMoneyInput('١٢٥٠')).toEqual({ ok: true, piastres: 125000 });
    expect(parseMoneyInput('۹۵')).toEqual({ ok: true, piastres: 9500 });
  });

  it('الفاصلة الغامضة بترفض مش بتتخمّن', () => {
    expect(parseMoneyInput('1,5')).toEqual({ ok: false, problem: 'ambiguous' });
    expect(parseMoneyInput('12,50')).toEqual({ ok: false, problem: 'ambiguous' });
    expect(parseMoneyInput('1,500,000')).toEqual({ ok: false, problem: 'ambiguous' });
  });

  it('النص الفاضي والحروف والنقطة المكررة', () => {
    expect(parseMoneyInput('  ')).toEqual({ ok: false, problem: 'empty' });
    expect(parseMoneyInput('مية')).toEqual({ ok: false, problem: 'bad' });
    expect(parseMoneyInput('1.5.5')).toEqual({ ok: false, problem: 'bad' });
    expect(parseMoneyInput('10.555')).toEqual({ ok: false, problem: 'bad' });
  });

  it('فوق السقف بيترفض', () => {
    expect(parseMoneyInput('2000000')).toEqual({ ok: false, problem: 'too-big' });
  });

  it('الرجوع للنص من القروش من غير toFixed', () => {
    expect(moneyInputText(125000)).toBe('1250');
    expect(moneyInputText(9550)).toBe('95.50');
    expect(moneyInputText(0)).toBe('0');
  });
});
