import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { EmptyState } from '../../ui/EmptyState';
import { t } from '../../i18n/ar';
import type { PocNote } from '../../data/repos/poc-notes';
import { formatNoteTime } from './note-time';
import { writtenWhileInactive } from './note-marker';

export interface NotesCardProps {
  notes: PocNote[];
  body: string;
  onBodyChange: (value: string) => void;
  onAdd: () => void;
  /** مش داخل؟ الخانة والزرار بيتعطّلوا مع سبب واضح. */
  disabled?: boolean;
  hint?: string | null;
}

/** كارت «نص بيتزامن» في صفحة التجربة (خطة 14). */
export function NotesCard({
  notes,
  body,
  onBodyChange,
  onAdd,
  disabled = false,
  hint = null,
}: NotesCardProps) {
  return (
    <section className="card">
      <h2 className="card__title">{t('pocNoteTitle')}</h2>
      <Field
        label={t('pocNoteLabel')}
        value={body}
        onChange={onBodyChange}
        placeholder={t('pocNotePlaceholder')}
        disabled={disabled}
      />
      <Button onClick={onAdd} disabled={disabled}>
        {t('pocAddNote')}
      </Button>
      {hint ? <p className="muted">{hint}</p> : null}
      {notes.length === 0 ? (
        <EmptyState title={t('pocNotesEmpty')} />
      ) : (
        <ul className="list">
          {notes.map((note) => (
            <li className="list__row" key={note.id}>
              <span className="list__body">{note.body}</span>
              <span className="muted numeric list__time">
                {/* النقطة الحمراء جنب التوقيت من ناحية الكلام: النص اتكتب
                    والحساب مش نشط (0026). بتيجي من العمود المتزامن، مش محسوبة هنا. */}
                {writtenWhileInactive(note) ? (
                  <span
                    className="list__inactive-dot"
                    role="img"
                    aria-label={t('pocNoteInactiveMark')}
                    title={t('pocNoteInactiveMark')}
                  />
                ) : null}
                {formatNoteTime(note.created_at) ?? note.created_at}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
