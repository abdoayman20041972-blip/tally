/** شاشة الإعدادات (المرحلة 1، بند 7): الـPIN والقفل، ومدخل إدارة الكاشيرين للمالك. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { RebindDeviceCard } from './RebindDeviceCard';
import { Chip } from '../../ui/Chip';
import { Field } from '../../ui/Field';
import { t } from '../../i18n/ar';
import { currentUserId } from '../../app/auth-operations';
import { signOutGuarded } from '../../app/sign-out';
import { isOwner, lookupMyMembership } from '../../data/repos/membership';
import {
  clearPin,
  readPin,
  readIdleOverride,
  savePin,
  writeIdleOverride,
} from '../../data/repos/pin';
import {
  DEFAULT_IDLE_MINUTES,
  IDLE_OPTIONS,
  pinsMatch,
  validatePin,
  type IdleMinutes,
  type PinRole,
} from '../../domain/pin';
import { usePinGate } from '../pin/usePinGate';
import { UndoWindowCard } from './UndoWindowCard';
import { LastBackupCard } from './LastBackupCard';
import { DeviceDataCard } from './DeviceDataCard';
import { AppearanceCard } from './AppearanceCard';
import { pinProblemKey } from '../pin/pin-text';

export function SettingsPage() {
  const gate = usePinGate();
  const [owner, setOwner] = useState(false);
  const [role, setRole] = useState<PinRole>('cashier');
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [idle, setIdle] = useState<IdleMinutes>(
    () => readIdleOverride() ?? readPin()?.idleMinutes ?? DEFAULT_IDLE_MINUTES,
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [roleKnown, setRoleKnown] = useState(false);
  const [resetAt, setResetAt] = useState<string | null>(null);
  const [signOutBusy, setSignOutBusy] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  useEffect(() => {
    void lookupMyMembership().then((lookup) => {
      // فشل الجلب أو غياب الصف = الدور لسه مش معروف، والحفظ محجوب (مراجعة 9، 2.6).
      if (lookup.status !== 'ok') return;
      setOwner(isOwner(lookup.membership));
      setRole(lookup.membership.role === 'owner' ? 'owner' : 'cashier');
      setResetAt(lookup.membership.pin_reset_at);
      setRoleKnown(true);
    });
  }, []);

  async function leave() {
    setSignOutError(null);
    setSignOutBusy(true);
    try {
      const outcome = await signOutGuarded();
      if (outcome.status === 'blocked') setSignOutError(outcome.message);
      if (outcome.status === 'failed') setSignOutError(t('pocSignOutFailed'));
    } finally {
      setSignOutBusy(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);
    const check = validatePin(pin, role);
    if (!check.ok) {
      setError(t(pinProblemKey(check.reason)));
      return;
    }
    if (!pinsMatch(pin, confirm)) {
      setError(t('pinMismatch'));
      return;
    }
    const userId = await currentUserId();
    if (!userId) {
      setError(t('pinNoSession'));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const written = await savePin(check.pin, idle, userId, resetAt);
      gate.refresh();
      // ما نقولش «اتحفظ» غير لما السجل يبقى موجود فعلًا (مراجعة 8، 2.6).
      if (!written || !readPin()) {
        setError(t('pinSaveFailed'));
        return;
      }
      gate.markUnlocked();
      setPin('');
      setConfirm('');
      setNotice(t('pinSaved'));
    } finally {
      setBusy(false);
    }
  }

  function removePin() {
    clearPin();
    gate.refresh();
    if (readPin()) {
      setError(t('pinSaveFailed'));
      return;
    }
    setPin('');
    setConfirm('');
    setError(null);
    setNotice(t('pinRemoved'));
  }

  return (
    <div className="page">
      <header className="page__head">
        <h1 className="page__title">{t('settingsTitle')}</h1>
      </header>

      {/* الإعدادات بتجمع كل حاجة (قرار المستخدم، 30 ديسمبر): أقسامها هنا،
          ومعاها إعدادات الجهاز وسجل الأخطاء وعن النسخة كمداخل. */}
      <nav className="settings__links" aria-label={t('settingsTitle')}>
        <Link className="settings__link" to="/device">
          {t('deviceTitle')}
        </Link>
        {owner ? (
          <Link className="settings__link" to="/client-errors">
            {t('navClientErrors')}
          </Link>
        ) : null}
        {owner ? (
          <Link className="settings__link" to="/permissions">
            {t('settingsPermissions')}
          </Link>
        ) : null}
        <Link className="settings__link" to="/about">
          {t('navAbout')}
        </Link>
      </nav>

      {/* المظهر وحجم الخط (29 ديسمبر): اتنقلوا من الرئيسية لكارت في الإعدادات،
          نفس التفضيل المحفوظ على الجهاز. */}
      <AppearanceCard />

      <section className="card">
        <h2 className="card__title">{t('settingsPin')}</h2>
        {owner ? <p className="muted">{t('pinOwnerHint')}</p> : null}

        <h3 className="card__title card__title--spaced">{t('settingsIdle')}</h3>
        <div className="row">
          {IDLE_OPTIONS.map((option) => (
            <Chip
              key={option}
              active={idle === option}
              onClick={() => {
                setIdle(option);
                // المدة بتتحفظ فورًا حتى لو الـPIN موجود بالفعل.
                writeIdleOverride(option);
                if (gate.hasPin) gate.refresh();
              }}
            >
              {t('settingsIdleOption', { minutes: option })}
            </Chip>
          ))}
        </div>

        <form onSubmit={(event) => void save(event)} noValidate>
          <Field
            label={t('pinLabel')}
            type="password"
            inputMode="numeric"
            numeric
            value={pin}
            onChange={setPin}
            autoComplete="off"
          />
          <Field
            label={t('pinConfirm')}
            type="password"
            inputMode="numeric"
            numeric
            value={confirm}
            onChange={setConfirm}
            autoComplete="off"
          />
          {error ? (
            <p className="tag tag--warning" role="alert">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p className="tag" role="status">
              {notice}
            </p>
          ) : null}
          <div className="row">
            <Button type="submit" loading={busy} disabled={!roleKnown}>
              {gate.hasPin ? t('pinChange') : t('pinCreate')}
            </Button>
            {gate.hasPin ? (
              <Button variant="secondary" onClick={() => gate.lock()}>
                {t('pinLockNow')}
              </Button>
            ) : null}
            {gate.hasPin ? (
              <Button variant="danger" onClick={removePin}>
                {t('pinRemove')}
              </Button>
            ) : null}
          </div>
        </form>
      </section>

      {/* مهلة تراجع الكاشير (المرحلة 4، بند 4): المالك بس، والقيمة بتوصل كل
          الأجهزة بالمزامنة لأنها حاكمة على سلوك الكاشير. */}
      {owner ? <UndoWindowCard /> : null}

      <section className="card">
        <h2 className="card__title">{t('settingsSignOut')}</h2>
        <p className="muted">{t('settingsSignOutHint')}</p>
        {signOutError ? (
          <p className="tag tag--warning" role="alert">
            {signOutError}
          </p>
        ) : null}
        <div className="row">
          <Button variant="secondary" loading={signOutBusy} onClick={() => void leave()}>
            {t('settingsSignOutButton')}
          </Button>
        </div>
      </section>

      <section className="card">
        <h2 className="card__title">{t('settingsOperations')}</h2>
        <p className="muted">{t('settingsOperationsHint')}</p>
        <Link className="btn btn--secondary btn--md" to="/operations">
          <span>{t('settingsOperations')}</span>
        </Link>
      </section>

      {owner ? (
        <section className="card">
          <h2 className="card__title">{t('settingsPermissions')}</h2>
          <p className="muted">{t('settingsPermissionsHint')}</p>
          <Link className="btn btn--secondary btn--md" to="/permissions">
            <span>{t('settingsPermissions')}</span>
          </Link>
        </section>
      ) : null}

      {/* 7ب (بند 5): آخر نسخة احتياطية — المالك بس، والقراءة بسياسة 0082. */}
      {owner ? <LastBackupCard /> : null}

      {owner ? <RebindDeviceCard /> : null}

      {/* بيانات الجهاز (29 ديسمبر): المسح القسري وإعادة التحميل كارت عادي للمالك
          بعد ما اتشالت شاشة «تجربة المزامنة» من التنقل ومن الإعدادات. */}
      {owner ? <DeviceDataCard /> : null}

      {owner ? (
        <section className="card">
          <h2 className="card__title">{t('homeCashiers')}</h2>
          <p className="muted">{t('homeCashiersHint')}</p>
          <Link className="btn btn--secondary btn--md" to="/cashiers">
            <span>{t('homeCashiers')}</span>
          </Link>
        </section>
      ) : null}
    </div>
  );
}
