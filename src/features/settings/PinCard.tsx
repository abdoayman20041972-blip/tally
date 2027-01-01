/**
 * كارت القفل بالـPIN ومدة الخمول (كان جوّه شاشة الإعدادات، اتفصل 1 يناير 2027
 * عشان الشاشة تتقسم قسمين وتفضل الملفات صغيرة).
 */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Field } from '../../ui/Field';
import { t } from '../../i18n/ar';
import { currentUserId } from '../../app/auth-operations';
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
import { pinProblemKey } from '../pin/pin-text';

export interface PinCardProps {
  role: PinRole;
  roleKnown: boolean;
  resetAt: string | null;
  /** المالك بيشوف تلميح الطول الأدنى. */
  owner: boolean;
}

export function PinCard({ role, roleKnown, resetAt, owner }: PinCardProps) {
  const gate = usePinGate();
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [idle, setIdle] = useState<IdleMinutes>(
    () => readIdleOverride() ?? readPin()?.idleMinutes ?? DEFAULT_IDLE_MINUTES,
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    <section className="card settings__card">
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
  );
}
