import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Confirm } from '../../ui/Confirm';
import { t } from '../../i18n/ar';
import type { ManagedMember } from '../../app/manage-accounts';
import { memberTagKey } from './cashiers';
import { PasswordFields } from './PasswordFields';
import { passwordProblemText, usePasswordDraft } from './password-draft';
import { passwordPayload, validateTypedPassword } from '../../domain/password';

export interface CashiersListProps {
  members: ManagedMember[];
  busy: string | null;
  onRemove: (member: ManagedMember) => void;
  onChangePassword: (member: ManagedMember, payload: { password?: string }) => void;
  onResetPin: (member: ManagedMember) => void;
  onToggle: (member: ManagedMember) => void;
}

/**
 * قايمة الحسابات. كل تأكيد أو فورم بيتفتح تحت صفّه جوه `.inline-panel`
 * (flex-basis 100% على صف بيلف) — مش عمود جوه صف الأزرار.
 */
export function CashiersList({
  members,
  busy,
  onRemove,
  onChangePassword,
  onResetPin,
  onToggle,
}: CashiersListProps) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [passwordId, setPasswordId] = useState<string | null>(null);
  const draft = usePasswordDraft();

  function openPassword(member: ManagedMember) {
    setConfirmingId(null);
    draft.reset();
    setPasswordId(member.id);
  }

  function submitPassword(member: ManagedMember) {
    if (draft.mode === 'typed') {
      const found = validateTypedPassword(draft.password, draft.confirmation);
      if (found) {
        draft.setProblem(found);
        return;
      }
    }
    const payload = passwordPayload(draft.mode, draft.password);
    setPasswordId(null);
    draft.reset();
    onChangePassword(member, payload);
  }

  return (
    <ul className="list">
      {members.map((member) => (
        <li key={member.id} className="list__row list__row--wrap users__row">
          <div className="list__member users__member">
            <div className="users__identity">
              <strong className="users__name">{member.display_name}</strong>
              <span className="tag">{t(memberTagKey(member))}</span>
            </div>
            <p className="muted users__email">{member.email}</p>
          </div>
          <div className="row users__actions">
            {member.role === 'cashier' ? (
              <Button
                variant="secondary"
                loading={busy === `password-${member.id}`}
                onClick={() => openPassword(member)}
              >
                {t('cashiersSetPassword')}
              </Button>
            ) : null}
            {member.role === 'cashier' ? (
              <Button
                variant="ghost"
                loading={busy === `reset-pin-${member.id}`}
                onClick={() => onResetPin(member)}
              >
                {t('cashiersResetPin', { name: member.display_name })}
              </Button>
            ) : null}
            {member.role === 'cashier' ? (
              <Button
                variant="ghost"
                loading={busy === `toggle-${member.id}`}
                onClick={() => onToggle(member)}
              >
                {member.status === 'active' ? t('cashiersDisable') : t('cashiersEnable')}
              </Button>
            ) : null}
            {member.role === 'cashier' ? (
              <Button variant="danger" onClick={() => setConfirmingId(member.id)}>
                {t('cashiersRemove')}
              </Button>
            ) : null}
          </div>
          {confirmingId === member.id ? (
            <Confirm
              busy={busy === `remove-${member.id}`}
              confirmLabel={
                busy === `remove-${member.id}` ? t('cashiersLoading') : t('cashiersRemoveYes')
              }
              onConfirm={() => {
                setConfirmingId(null);
                onRemove(member);
              }}
              cancelLabel={t('cashiersRemoveNo')}
              onCancel={() => setConfirmingId(null)}
            >
              {t('cashiersRemoveConfirm', { name: member.display_name })}
            </Confirm>
          ) : null}
          {passwordId === member.id ? (
            <div className="inline-panel">
              <PasswordFields draft={draft} />
              {draft.problem ? (
                <p className="field__error" role="alert">
                  {passwordProblemText(draft.problem)}
                </p>
              ) : null}
              <div className="inline-panel__actions">
                <Button
                  variant="danger"
                  loading={busy === `password-${member.id}`}
                  onClick={() => submitPassword(member)}
                >
                  {t('passwordSave')}
                </Button>
                <Button variant="ghost" onClick={() => setPasswordId(null)}>
                  {t('passwordCancel')}
                </Button>
              </div>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
