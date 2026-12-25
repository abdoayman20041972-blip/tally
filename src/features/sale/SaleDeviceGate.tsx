/** شاشة الانتظار لما الجهاز مش جاهز للبيع (مراجعة GLM، عالي-2). */
import { Link } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Loading } from '../../ui/Loading';
import { t } from '../../i18n/ar';
import type { DeviceGate } from './use-device-gate';

export function SaleDeviceGate({ gate }: { gate: DeviceGate }) {
  if (gate === 'loading') return <Loading />;
  if (gate === 'ready') return null;
  return (
    <EmptyState
      title={t(gate === 'missing' ? 'saleDeviceMissingTitle' : 'saleDevicePendingTitle')}
      hint={t(gate === 'missing' ? 'saleDeviceMissingHint' : 'saleDevicePendingHint')}
      action={
        <Link to="/device">
          <Button>{t('saleDeviceGoSetup')}</Button>
        </Link>
      }
    />
  );
}
