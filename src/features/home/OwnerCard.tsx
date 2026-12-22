/** مدخل إدارة الكاشيرين في الرئيسية — للمالك بس (المرحلة 1، بند 6). */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { t } from '../../i18n/ar';
import { getMyMembership, isOwner } from '../../data/repos/membership';

export function OwnerCard() {
  const [owner, setOwner] = useState(false);

  useEffect(() => {
    let alive = true;
    void getMyMembership().then((membership) => {
      if (alive) setOwner(isOwner(membership));
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!owner) return null;

  return (
    <section className="card">
      <h2 className="card__title">{t('homeCashiers')}</h2>
      <p className="muted">{t('homeCashiersHint')}</p>
      <Link className="btn btn--secondary btn--md" to="/cashiers">
        <span>{t('homeCashiers')}</span>
      </Link>
    </section>
  );
}
