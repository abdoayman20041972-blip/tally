import { useMemo, useState } from 'react';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import { logError } from '../../infra/logger';
import { createAnonClient, supabase } from '../../data/supabase';
import { runPermissionGate, type GateProbe, type GateResult } from './gate';

function probeLabel(probe: GateProbe): string {
  const status = probe.status ? ` (${probe.status})` : '';
  if (!probe.allowed) return `${t('pocGateBlocked')}${status}`;
  return `${t('pocGateAllowed')}${status} · ${t('pocGateRows', { count: probe.rows ?? 0 })}`;
}

/** كارت بوابة الصلاحيات: القياس بعميلين مختلفين، والنتيجة مفسّرة. */
export function GateCard() {
  const [gate, setGate] = useState<GateResult | null>(null);
  const [busy, setBusy] = useState(false);
  // عميل anon واحد بيتعمل مرة واحدة، مش مع كل ضغطة.
  const anonClient = useMemo(() => createAnonClient(), []);

  async function checkGate() {
    const anon = anonClient;
    if (!anon || !supabase) return;
    setBusy(true);
    try {
      setGate(await runPermissionGate(anon, supabase));
    } catch (error) {
      logError('poc.gate', error);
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
      {gate ? (
        <>
          <ul className="list">
            <li className="list__row">
              <span>{t('pocGateAnonymous')}</span>
              <span className={`tag ${gate.anon.allowed ? 'tag--danger' : 'tag--success'}`}>
                {probeLabel(gate.anon)}
              </span>
            </li>
            <li className="list__row">
              <span>{t('pocGateMember')}</span>
              <span className={`tag ${gate.member.allowed ? 'tag--success' : 'tag--warning'}`}>
                {probeLabel(gate.member)}
              </span>
            </li>
          </ul>
          <p className="muted">
            {gate.verdict === 'pass'
              ? t('pocGatePass')
              : gate.verdict === 'unknown'
                ? t('pocGateUnknown')
                : t('pocGateFail')}
          </p>
        </>
      ) : null}
    </section>
  );
}
