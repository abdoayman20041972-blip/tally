import { useUiPrefs } from '../../app/ui-prefs';
import { t } from '../../i18n/ar';
import { measureTheme } from '../../theme/contrast';

/** جدول التباين الفعلي لكل ثنائيات النص/الخلفية (خطة 10.1). */
/** تقريب لنزلتين من غير toFixed (ممنوع في الكود — خطة 4.3). */
function formatRatio(value: number): string {
  return String(Math.round(value * 100) / 100);
}

export function ContrastPanel() {
  const theme = useUiPrefs((state) => state.theme);
  const effective = theme === 'system' ? 'light' : theme;
  const results = measureTheme(effective);

  return (
    <section className="card">
      <h2 className="card__title">{t('paletteTitle')}</h2>
      <p className="muted">{t('paletteHint')}</p>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">{t('contrastPair')}</th>
            <th scope="col">{t('contrastRatio')}</th>
            <th scope="col" />
          </tr>
        </thead>
        <tbody>
          {results.map((row) => (
            <tr key={row.id}>
              <td>{t(row.labelKey)}</td>
              <td className="numeric">{formatRatio(row.ratio)}:1</td>
              <td>
                <span className={`tag ${row.passes ? 'tag--success' : 'tag--danger'}`}>
                  {row.passes ? t('contrastPass') : t('contrastFail')}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
