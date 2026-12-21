import { describe, expect, it } from 'vitest';
import { contrastRatio, measureTheme, relativeLuminance } from '../../src/theme/contrast';
import { palette } from '../../src/theme/palette';

describe('الباليت والتباين (خطة 10.1)', () => {
  it('كل ثنائيات النص/الخلفية >= 4.5:1 في الثيمين', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const row of measureTheme(theme)) {
        expect(row.ratio, `${theme}:${row.id}`).toBeGreaterThanOrEqual(row.min);
      }
    }
  });

  it('التباين متماثل في الاتجاهين', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
    expect(contrastRatio(palette.light.text, palette.light.bg)).toBeCloseTo(
      contrastRatio(palette.light.bg, palette.light.text),
      6,
    );
  });

  it('الأسود أغمق من الأبيض', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 6);
  });
});
