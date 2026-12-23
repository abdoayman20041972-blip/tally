/** كارت الباسورد المولّد — بيتعرض مرة واحدة وبعدين بيتشال (المرحلة 1، خطة 7.8). */
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { t } from '../../i18n/ar';

export interface Secret {
  name: string;
  password: string;
}

interface SecretCardProps {
  secret: Secret;
  copied: boolean;
  onCopy(): void;
  onDismiss?(): void;
}

export function SecretCard({ secret, copied, onCopy, onDismiss }: SecretCardProps) {
  return (
    <section className="card">
      <h2 className="card__title">{t('cashiersPasswordTitle', { name: secret.name })}</h2>
      <p className="muted">{t('cashiersPasswordOnce')}</p>
      <Field label={t('cashiersPassword')} value={secret.password} readOnly numeric />
      <div className="row">
        <Button variant="secondary" onClick={onCopy}>
          {copied ? t('cashiersCopied') : t('cashiersCopy')}
        </Button>
        {onDismiss ? (
          <Button variant="ghost" onClick={onDismiss}>
            {t('cashiersRemoveNo')}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
