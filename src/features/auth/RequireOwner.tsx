/** حارس المالك: الكاشير ما يشوفش أدوات المالك، ولو فتح الرابط يترجع للرئيسية. */
import { Navigate } from 'react-router-dom';
import { Banner } from '../../ui/Banner';
import { t } from '../../i18n/ar';
import { useOwnerGate } from './useOwnerGate';

export function RequireOwner({ children }: { children: React.ReactNode }) {
  const { gate, recheck } = useOwnerGate();

  if (gate === 'checking') return <p className="muted">{t('ownerChecking')}</p>;
  if (gate === 'error') {
    // فشل الفحص ما يتحوّلش لطرد: من غير نت المالك يفضل على شاشته مع إعادة محاولة.
    return (
      <div className="page">
        <Banner tone="danger" actionLabel={t('cashiersRetry')} onAction={recheck}>
          {t('cashiersNetwork')}
        </Banner>
      </div>
    );
  }
  if (gate === 'denied') return <Navigate to="/" replace />;
  return <>{children}</>;
}
