/**
 * كارت «مهلة تراجع الكاشير» في الإعدادات (بند 4): المالك يضبط المهلة بالدقايق،
 * والقيمة بتوصل كل الأجهزة بالمزامنة لأنها حاكمة على سلوك الكاشير.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { showToast } from '../../ui/toast-store';
import { t } from '../../i18n/ar';
import { UNDO_MINUTES_MAX, UNDO_MINUTES_MIN } from '../../data/ops/limits';
import { readUndoMinutes, saveUndoMinutes } from '../../data/repos/undo-window';

export function UndoWindowCard() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void readUndoMinutes().then((minutes) => setText(String(minutes)));
  }, []);

  async function save() {
    // (م-16) `Number('')` = 0 وهو داخل المدى، فحقل فاضي كان بيقفل مهلة الكاشير
    // بصمت. الفاضي بقى خطأ صريح.
    const trimmed = text.trim();
    const minutes = trimmed === '' ? Number.NaN : Number(trimmed);
    if (!Number.isInteger(minutes) || minutes < UNDO_MINUTES_MIN || minutes > UNDO_MINUTES_MAX) {
      setError(t('undoInvalid'));
      return;
    }
    setBusy(true);
    setError(null);
    const result = await saveUndoMinutes(minutes);
    setBusy(false);
    if (result.ok) {
      showToast(t('undoDone'), { tone: 'success' });
      return;
    }
    setError(t('undoInvalid'));
  }

  return (
    <section className="card">
      <h2 className="card__title">{t('undoTitle')}</h2>
      <p className="muted">{t('undoIntro')}</p>
      <Field
        label={t('undoMinutes')}
        value={text}
        numeric
        {...(error ? { error } : {})}
        onChange={(value) => {
          setText(value);
          if (error) setError(null);
        }}
      />
      <p className="muted">{t('undoHint')}</p>
      <Button onClick={() => void save()} loading={busy}>
        {t('undoSave')}
      </Button>
    </section>
  );
}
