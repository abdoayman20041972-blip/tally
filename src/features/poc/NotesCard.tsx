import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { EmptyState } from '../../ui/EmptyState';
import { t } from '../../i18n/ar';
import type { PocNote } from '../../data/repos/poc-notes';

export interface NotesCardProps {
  notes: PocNote[];
  body: string;
  onBodyChange: (value: string) => void;
  onAdd: () => void;
}

/** كارت «نص بيتزامن» في صفحة التجربة (خطة 14). */
export function NotesCard({ notes, body, onBodyChange, onAdd }: NotesCardProps) {
  return (
    <section className="card">
      <h2 className="card__title">{t('pocNoteTitle')}</h2>
      <Field
        label={t('pocNotePlaceholder')}
        value={body}
        onChange={onBodyChange}
        placeholder={t('pocNotePlaceholder')}
      />
      <Button onClick={onAdd}>{t('pocAddNote')}</Button>
      {notes.length === 0 ? (
        <EmptyState title={t('pocNotesEmpty')} />
      ) : (
        <ul className="list">
          {notes.map((note) => (
            <li className="list__row" key={note.id}>
              <span>{note.body}</span>
              <span className="muted numeric">{note.created_at.slice(11, 19)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
