import { useMemo, useState } from 'react';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import { logError } from '../../infra/logger';
import { createAnonClient, supabase } from '../../data/supabase';
import { runPermissionGate, type GateProbe, type GateResult } from './gate';

function probeLabel(probe: GateProbe): string {
  const status = probe.status ? ` (${probe.status})` : '';
  if (probe.outcome === 'unknown') return `${t('pocGateUnknownTag')}${status}`;
  if (probe.outcome === 'empty') return `${t('pocGateEmpty')}${status}`;
  if (!probe.allowed) return `${t('pocGateBlocked')}${status}`;
  return `${t('pocGateAllowed')}${status} · ${t('pocGateRows', { count: probe.rows ?? 0 })}`;
}

/** لون التاج: «مش معروف» و«صفر صفوف» محايد، مش نجاح ولا فشل. */
function probeTone(probe: GateProbe, role: 'anon' | 'member'): string {
  if (probe.outcome === 'unknown' || probe.outcome === 'empty') return 'muted';
  if (role === 'anon') return probe.outcome === 'denied' ? 'success' : 'danger';
  return probe.outcome === 'allowed' ? 'success' : 'warning';
}

/** كارت بوابة الصلاحيات: القياس بعميلين مختلفين، والنتيجة مفسّرة. */
export function GateCard() {
  const [gate, setGate] = useState<GateResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // عميل anon واحد بيتعمل مرة واحدة، مش مع كل ضغطة.
  const anonClient = useMemo(() => createAnonClient(), []);

  async function checkGate() {
    const anon = anonClient;
    if (!anon || !supabase) return;
    setBusy(true);
    setFailed(false);
    try {
      setGate(await runPermissionGate(anon, supabase));
    } catch (error) {
      logError('poc.gate', error);
      // نتيجة قديمة مش من حقها تفضل معروضة كأنها نتيجة القياس الحالي.
      setGate(null);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2 className="card__title">{t('pocGateTitle')}</h2>
      <p className="muted">{t('pocGateHint')}</p>
      <div className="row">
        <Button variant="secondary" onClick={() => void checkGate()}>
          {busy ? t('pocGateChecking') : t('pocGateTitle')}
        </Button>
      </div>
      {failed ? <p className="field__error">{t('pocGateUnknown')}</p> : null}
      {gate ? (
        <>
          <ul className="list">
            <li className="list__row">
              <span>{t('pocGateAnonymous')}</span>
              <span className={`tag tag--${probeTone(gate.anon, 'anon')}`}>
                {probeLabel(gate.anon)}
              </span>
            </li>
            <li className="list__row">
              <span>{t('pocGateMember')}</span>
              <span className={`tag tag--${probeTone(gate.member, 'member')}`}>
                {probeLabel(gate.member)}
              </span>
            </li>
          </ul>
          <p className="muted">
            {gate.verdict === 'pass'
              ? t('pocGatePass')
              : gate.verdict === 'unknown'
                ? t('pocGateUnknown')
                : gate.member.outcome === 'empty'
                  ? t('pocGateEmptyVerdict')
                  : t('pocGateFail')}
          </p>
        </>
      ) : null}
    </section>
  );
}
