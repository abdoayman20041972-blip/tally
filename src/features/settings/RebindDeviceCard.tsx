/**
 * إعادة ربط جهاز بعضو (0075، قرار عبده 27 ديسمبر): المالك بس.
 *
 * الحالة اللي بتحتاجها: جهاز مربوط بعضو ساب المحل أو اتشال، فالفحص
 * `device_member_ok` بيمنع الجهاز إنه يشتغل لأي حد — يعني جهاز ميت من غير أي
 * إجراء. الوردية المشتركة (كاشيرين على نفس الجهاز) مش مدعومة بقصد: جهاز لكل
 * كاشير، وإعادة الربط هي اللي بتنقل الجهاز بينهم.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import { currentShopId } from '../../data/repos/op-log';
import { listDevices, rebindDevice, type DeviceRow } from '../../data/repos/devices';
import { listMembersForLogAccess, type MemberLogAccessRow } from '../../data/repos/op-log';
import { errorCodeKey } from '../sale/sale-errors';

export function RebindDeviceCard() {
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [members, setMembers] = useState<MemberLogAccessRow[]>([]);
  const [code, setCode] = useState('');
  const [memberId, setMemberId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const shopId = await currentShopId();
      if (!shopId) return;
      const [deviceRows, memberRows] = await Promise.all([
        listDevices(shopId),
        listMembersForLogAccess(shopId),
      ]);
      if (!alive) return;
      setDevices(deviceRows);
      setMembers(memberRows);
      setCode(deviceRows[0]?.code ?? '');
      setMemberId(memberRows[0]?.id ?? '');
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function save() {
    if (!code || !memberId) return;
    setBusy(true);
    setMessage(null);
    try {
      await rebindDevice(code, memberId);
      setMessage(t('deviceRebindSaved'));
    } catch (error) {
      setMessage(t(errorCodeKey(error)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2 className="card__title">{t('deviceRebindTitle')}</h2>
      <p className="muted">{t('deviceRebindHint')}</p>
      {devices.length === 0 || members.length === 0 ? (
        <p className="muted">{t('deviceRebindEmpty')}</p>
      ) : (
        <div className="row">
          <label className="field">
            <span className="field__label">{t('deviceRebindDevice')}</span>
            <select
              className="field__input"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            >
              {devices.map((device) => (
                <option key={device.id} value={device.code}>
                  {device.code} — {device.name ?? ''}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">{t('deviceRebindMember')}</span>
            <select
              className="field__input"
              value={memberId}
              onChange={(event) => setMemberId(event.target.value)}
            >
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.displayName}
                </option>
              ))}
            </select>
          </label>
          <Button variant="secondary" loading={busy} onClick={() => void save()}>
            {t('deviceRebindSave')}
          </Button>
        </div>
      )}
      {message ? (
        <p className="tag tag--warning" role="status">
          {message}
        </p>
      ) : null}
    </section>
  );
}
