/** شاشة الكاشيرين — للمالك بس (المرحلة 1، بند 6 — خطة 7.8). */
import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { EmailField, Field } from '../../ui/Field';
import { t } from '../../i18n/ar';
import { SecretCard, type Secret } from './SecretCard';
import { CashiersList } from './CashiersList';
import { PasswordFields } from './PasswordFields';
import { passwordProblemText, usePasswordDraft } from './password-draft';
import { isOwner, lookupMyMembership } from '../../data/repos/membership';
import {
  callManage,
  manageRejectionKey,
  type ManageAction,
  type ManageCallResult,
  type ManagedMember,
} from '../../app/manage-accounts';
import { validateEmail } from '../../domain/auth';
import { passwordPayload, validateTypedPassword } from '../../domain/password';
import { dropCashier, sortCashiers, upsertCashier } from './cashiers';

type ScreenState = 'checking' | 'denied' | 'ready' | 'error';

/** نص خطأ النداء: الشبكة أو سبب الرفض — نفس الصياغة في كل الإجراءات. */
function errorText(result: ManageCallResult): string {
  return result.outcome === 'retry' ? t('cashiersNetwork') : t(manageRejectionKey(result.reason));
}

export function CashiersPage() {
  const [screen, setScreen] = useState<ScreenState>('checking');
  const [members, setMembers] = useState<ManagedMember[]>([]);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const draft = usePasswordDraft();

  const load = useCallback(async () => {
    const lookup = await lookupMyMembership();
    // فشل الفحص مش «مش مالك»: المالك كان بيتطرد للرئيسية لما النت يقطع.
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
      setError(errorText(result));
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
      setError(errorText(result));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function addCashier(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setCopied(false);
    // فحص الإيميل محليًا الأول: الإيميل الغلط ما يستاهلش رحلة سيرفر (خطة 7.8).
    if (!validateEmail(email)) {
      setError(t('manageRejectBadEmail'));
      return;
    }
    // الباسورد المكتوب بيتفحص بنفس القاعدة اللي على السيرفر قبل أي نداء.
    if (draft.mode === 'typed') {
      const found = validateTypedPassword(draft.password, draft.confirmation);
      if (found) {
        draft.setProblem(found);
        return;
      }
    }
    draft.setProblem(null);
    setBusy('create');
    try {
      // الباسورد بيرجع مرة واحدة في الرد — لازم يتعرض هنا، مش يترمي (مراجعة 8، 1.2).
      const result = await callManage('create', {
        email,
        display_name: name,
        ...passwordPayload(draft.mode, draft.password),
      });
      if (result.outcome !== 'ok') {
        setError(errorText(result));
        return;
      }
      const created = result.data?.member;
      const createdPassword = result.data?.password ?? '';
      setEmail('');
      setName('');
      draft.reset();
      if (created && createdPassword)
        setSecret({ name: created.display_name, password: createdPassword });
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function resetPin(member: ManagedMember) {
    const ok = await run('reset_pin', { user_id: member.user_id });
    if (ok) setNotice(t('cashiersPinReset', { name: member.display_name }));
  }

  async function changePassword(member: ManagedMember, payload: { password?: string }) {
    setBusy(`password-${member.id}`);
    setError(null);
    setCopied(false);
    try {
      const result = await callManage('set_password', { user_id: member.user_id, ...payload });
      if (result.outcome !== 'ok') {
        setError(errorText(result));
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
        setError(errorText(result));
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
        setError(errorText(result));
        return;
      }
      setMembers((current) => dropCashier(current, member.id));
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
    // السر بيتعرض هنا كمان: لو إعادة التحميل بعد الإنشاء فشلت، الباسورد ما يضيعش.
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
          <EmailField label={t('cashiersEmail')} value={email} onChange={setEmail} />
          <PasswordFields draft={draft} />
          {draft.problem ? (
            <p className="field__error" role="alert">
              {passwordProblemText(draft.problem)}
            </p>
          ) : null}
          <Button type="submit" loading={busy === 'create'}>
            {t('cashiersAdd')}
          </Button>
        </form>
      </section>

      <section className="card">
        <h2 className="card__title">{t('cashiersListTitle')}</h2>
        {members.length === 0 ? (
          <p className="muted">{t('cashiersEmpty')}</p>
        ) : (
          <CashiersList
            members={members}
            busy={busy}
            onRemove={(member) => void removeMember(member)}
            onChangePassword={(member, payload) => void changePassword(member, payload)}
            onResetPin={(member) => void resetPin(member)}
            onToggle={(member) => void toggleMember(member)}
          />
        )}
      </section>
    </div>
  );
}
