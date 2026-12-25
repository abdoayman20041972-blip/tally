import { t } from '../../i18n/ar';

const items = [
  t('checklistOpenLink'),
  t('checklistInstall'),
  t('checklistOffline'),
  t('checklistTheme'),
  t('checklistSync'),
  t('checklistGate'),
  t('checklistCounter'),
];

/** قايمة قبول المرحلة 0 (خطة 14) — ظاهرة في التطبيق نفسه. */
export function Checklist() {
  return (
    <section className="card">
      <h2 className="card__title">{t('checklistTitle')}</h2>
      <ol className="checklist">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
    </section>
  );
}
