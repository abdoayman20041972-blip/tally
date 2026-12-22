/** شاشة الكاشيرين — للمالك بس (المرحلة 1، بند 6 — خطة 7.8). */
import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { t } from '../../i18n/ar';
import { SecretCard, type Secret } from './SecretCard';
import { isOwner, lookupMyMembership } from '../../data/repos/membership';
import {
  callManage,
  manageRejectionKey,
  type ManageAction,
  type ManagedMember,
} from '../../app/manage-accounts';
import { dropCashier, sortCashiers, statusLabelKey, upsertCashier } from './cashiers';

type ScreenState = 'checking' | 'denied' | 'ready' | 'error';

export function CashiersPage() {
  const [screen, setScreen] = useState<ScreenState>('checking');
  const [members, setMembers] = useState<ManagedMember[]>([]);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState<ManagedMember | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const lookup = await lookupMyMembership();
    // فشل الفحص مش «مش مالك»: المالك كان بيتطرد للرئيسية لما النت يقطع
    // (مراجعة هليوم، متوسط). بنفرّق بين الحالتين.
    if (lookup.status === 'error') {
      setError(t('cashiersNetwork'));
      setScreen('error');
      return;
    }
    if (lookup.status !== 'ok' || !isOwner(lookup.membership)) {
      setScreen('denied');
      return;
    }
    const result = await callManage('list');
    if (result.outcome !== 'ok') {
      setError(
        result.outcome === 'retry' ? t('cashiersNetwork') : t(manageRejectionKey(result.reason)),
      );
      setScreen('error');
      return;
    }
    setMembers(sortCashiers(result.data?.members ?? []));
    setScreen('ready');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: ManageAction, payload: Record<string, unknown>): Promise<boolean> {
    setBusy(action);
    setError(null);
    setCopied(false);
    try {
      const result = await callManage(action, payload);
      if (result.outcome === 'ok') return true;
      setError(
        result.outcome === 'retry' ? t('cashiersNetwork') : t(manageRejectionKey(result.reason)),
      );
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function addCashier(event: React.FormEvent) {
    event.preventDefault();
    setBusy('create');
    setError(null);
    setCopied(false);
    try {
      // الباسورد بيرجع مرة واحدة في الرد — لازم يتعرض هنا، مش يترمي (مراجعة 8، 1.2).
      const result = await callManage('create', { email, display_name: name });
      if (result.outcome !== 'ok') {
        setError(
          result.outcome === 'retry' ? t('cashiersNetwork') : t(manageRejectionKey(result.reason)),
        );
        return;
      }
      const created = result.data?.member;
      const password = result.data?.password ?? '';
      setEmail('');
      setName('');
      if (created && password) setSecret({ name: created.display_name, password });
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function resetPin(member: ManagedMember) {
    const ok = await run('reset_pin', { user_id: member.user_id });
    if (ok) setNotice(t('cashiersPinReset', { name: member.display_name }));
  }

  async function changePassword(member: ManagedMember) {
    setBusy(`password-${member.id}`);
    setError(null);
    setCopied(false);
    try {
      const result = await callManage('set_password', { user_id: member.user_id });
      if (result.outcome !== 'ok') {
        setError(
          result.outcome === 'retry' ? t('cashiersNetwork') : t(manageRejectionKey(result.reason)),
        );
        return;
      }
      setSecret({ name: member.display_name, password: result.data?.password ?? '' });
    } finally {
      setBusy(null);
    }
  }

  async function toggleMember(member: ManagedMember) {
    const action: ManageAction = member.status === 'active' ? 'disable' : 'enable';
    setBusy(`toggle-${member.id}`);
    setError(null);
    try {
      const result = await callManage(action, { user_id: member.user_id });
      if (result.outcome !== 'ok') {
        setError(
          result.outcome === 'retry' ? t('cashiersNetwork') : t(manageRejectionKey(result.reason)),
        );
        return;
      }
      const updated = result.data?.member;
      if (updated) setMembers((current) => upsertCashier(current, updated));
    } finally {
      setBusy(null);
    }
  }

  async function removeMember(member: ManagedMember) {
    setBusy(`remove-${member.id}`);
    setError(null);
    try {
      const result = await callManage('remove', { user_id: member.user_id });
      if (result.outcome !== 'ok') {
        setError(
          result.outcome === 'retry' ? t('cashiersNetwork') : t(manageRejectionKey(result.reason)),
        );
        return;
      }
      setMembers((current) => dropCashier(current, member.id));
      setConfirming(null);
    } finally {
      setBusy(null);
    }
  }

  async function copySecret() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret.password);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  // الكاشير اللي بيفتح الرابط بيرجع للرئيسية — الإخفاء مش كفاية.
  if (screen === 'denied') return <Navigate to="/" replace />;
  if (screen === 'checking') return <p className="muted">{t('cashiersLoading')}</p>;
  // حالة خطأ ما تعرضش فورم إضافة ولا قايمة فاضية كأن مفيش كاشيرين (مراجعة 8، 1.10).
  if (screen === 'error') {
    // السر بيتعرض هنا كمان: لو إعادة التحميل بعد الإنشاء فشلت، الباسورد ما يضيعش
    // مع شاشة الخطأ (مراجعة 9، أولوية 2).
    return (
      <div className="page">
        <section className="card">
          <h1 className="card__title">{t('cashiersTitle')}</h1>
          <Banner tone="danger" actionLabel={t('cashiersRetry')} onAction={() => void load()}>
            {error ?? t('cashiersNetwork')}
          </Banner>
        </section>
        {secret ? (
          <SecretCard secret={secret} copied={copied} onCopy={() => void copySecret()} />
        ) : null}
      </div>
    );
  }

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('cashiersTitle')}</h1>
        <p className="muted">{t('cashiersIntro')}</p>
        {error ? (
          <Banner tone="danger" actionLabel={t('cashiersRetry')} onAction={() => void load()}>
            {error}
          </Banner>
        ) : null}
        {notice ? (
          <p className="tag" role="status">
            {notice}
          </p>
        ) : null}
      </section>

      {secret ? (
        <SecretCard
          secret={secret}
          copied={copied}
          onCopy={() => void copySecret()}
          onDismiss={() => setSecret(null)}
        />
      ) : null}

      <section className="card">
        <h2 className="card__title">{t('cashiersAddTitle')}</h2>
        <form onSubmit={(event) => void addCashier(event)} noValidate>
          <Field label={t('cashiersName')} value={name} onChange={setName} />
          <Field label={t('cashiersEmail')} value={email} onChange={setEmail} numeric />
          <Button type="submit" loading={busy === 'create'}>
            {t('cashiersAdd')}
          </Button>
        </form>
      </section>

      <section className="card">
        <h2 className="card__title">{t('cashiersTitle')}</h2>
        {members.length === 0 ? (
          <p className="muted">{t('cashiersEmpty')}</p>
        ) : (
          <ul className="list">
            {members.map((member) => (
              <li key={member.id} className="list__row">
                <div>
                  <strong>{member.display_name}</strong>
                  <p className="muted">{member.email}</p>
                  <span className="tag">{t(statusLabelKey(member.status))}</span>
                </div>
                <div className="row">
                  {member.role === 'cashier' ? (
                    <Button
                      variant="secondary"
                      loading={busy === `password-${member.id}`}
                      onClick={() => void changePassword(member)}
                    >
                      {t('cashiersSetPassword')}
                    </Button>
                  ) : null}
                  {member.role === 'cashier' ? (
                    <Button
                      variant="ghost"
                      loading={busy === `reset-pin-${member.id}`}
                      onClick={() => void resetPin(member)}
                    >
                      {t('cashiersResetPin')}
                    </Button>
                  ) : null}
                  {member.role === 'cashier' ? (
                    <Button
                      variant="ghost"
                      loading={busy === `toggle-${member.id}`}
                      onClick={() => void toggleMember(member)}
                    >
                      {member.status === 'active' ? t('cashiersDisable') : t('cashiersEnable')}
                    </Button>
                  ) : null}
                  {member.role === 'cashier' ? (
                    <Button variant="danger" onClick={() => setConfirming(member)}>
                      {t('cashiersRemove')}
                    </Button>
                  ) : null}
                </div>
                {confirming && confirming.id === member.id ? (
                  <Banner
                    tone="warning"
                    title={t('cashiersRemove')}
                    actionLabel={
                      busy === `remove-${member.id}` ? t('cashiersLoading') : t('cashiersRemoveYes')
                    }
                    onAction={() => void removeMember(member)}
                    secondaryLabel={t('cashiersRemoveNo')}
                    onSecondary={() => setConfirming(null)}
                  >
                    {t('cashiersRemoveConfirm', { name: member.display_name })}
                  </Banner>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
