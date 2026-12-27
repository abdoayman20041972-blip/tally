/**
 * شاشة «سجل العمليات» (قرار عبده، 23 ديسمبر): متاحة من الإعدادات لكل دور.
 *
 * اللي بيوصل للجهاز هو اللي بيتعرض: الكاشير صفوفه هو، والمالك (أو الكاشير
 * الممنوح) كل صفوف المحل. الفلتر على السيرفر في 0028 (السياسة والاستريم)،
 * وبنفس الشرط في القراءة المحلية كمان عشان جهاز فضل فيه صفوف حساب سابق.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { t } from '../../i18n/ar';
import { currentLogViewer, listOperations } from '../../data/repos/op-log';
import { groupOperations, type OperationSection } from '../../domain/op-log-group';
import { OperationsSections } from './OperationsSections';

export function OperationsPage() {
  const navigate = useNavigate();
  const [sections, setSections] = useState<OperationSection[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const viewer = await currentLogViewer();
        if (!alive) return;
        if (!viewer) {
          setSections([]);
          return;
        }
        const rows = await listOperations(viewer);
        if (!alive) return;
        setSections(groupOperations(rows));
      } catch {
        if (!alive) return;
        setError(t('operationsLoadFailed'));
        setSections([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('operationsTitle')}</h1>
        <p className="muted">{t('operationsIntro')}</p>
        {error ? (
          <p className="tag tag--warning" role="alert">
            {error}
          </p>
        ) : null}
      </section>
      {sections === null ? (
        <p className="muted">{t('operationsLoading')}</p>
      ) : (
        <OperationsSections
          sections={sections}
          onOpenProduct={(productId) => navigate('/prices', { state: { highlight: productId } })}
        />
      )}
    </div>
  );
}
