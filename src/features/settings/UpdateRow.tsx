/**
 * صف التحديث في الإعدادات (طلب المستخدم، 1 يناير 2027): الحالة ظاهرة دايمًا
 * جنب «تحديث الآن» — مش زرار بيظهر بس لما فيه تحديث. الحالة بتتقرا من
 * `update-store` اللي شريط التحديث بيغذّيه.
 */
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import { useUpdateState } from '../update/update-store';

export function UpdateRow() {
  const { available, apply } = useUpdateState();

  return (
    <div className="settings__update">
      <span className={`settings__update-state ${available ? 'is-new' : ''}`.trim()}>
        {available ? t('updateStatusAvailable') : t('updateStatusCurrent')}
      </span>
      <Button variant="secondary" onClick={apply} disabled={!available}>
        {t('updateNowAction')}
      </Button>
    </div>
  );
}
