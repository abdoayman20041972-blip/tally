import { Link } from 'react-router-dom';
import { t } from '../../i18n/ar';

/** صفحة المسار الغلط: بتقول للمستخدم إن الصفحة مش موجودة بدل ما ترجّعه للرئيسية بصمت. */
export function NotFoundPage() {
  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('notFoundTitle')}</h1>
        <p className="muted">{t('notFoundHint')}</p>
        <Link className="link" to="/">
          {t('notFoundHome')}
        </Link>
      </section>
    </div>
  );
}
