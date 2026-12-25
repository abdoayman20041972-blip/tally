/** فئات المصروفات (بند 7): إضافة فئة وإيقاف/تفعيل — نفس صلاحية المصروف. */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import type { ExpenseCategoryRow } from '../../data/repos/expenses';

export interface CategoriesSheetProps {
  open: boolean;
  busy: boolean;
  categories: ExpenseCategoryRow[];
  onClose: () => void;
  onAdd: (name: string) => void;
  onToggle: (row: ExpenseCategoryRow) => void;
}

export function CategoriesSheet({
  open,
  busy,
  categories,
  onClose,
  onAdd,
  onToggle,
}: CategoriesSheetProps) {
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setProblem(null);
  }, [open]);

  function submit() {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (categories.some((row) => row.name.trim() === trimmed)) {
      setProblem(t('categoriesDuplicate'));
      return;
    }
    setProblem(null);
    onAdd(trimmed);
    setName('');
  }

  return (
    <Sheet
      open={open}
      title={t('categoriesTitle')}
      onClose={onClose}
      footer={
        <div className="row">
          <Button loading={busy} onClick={submit}>
            {t('categoriesSave')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('suppliersCancel')}
          </Button>
        </div>
      }
    >
      <p className="muted">{t('categoriesIntro')}</p>
      <Field label={t('categoriesName')} value={name} onChange={setName} maxLength={80} />
      {problem ? (
        <p className="tag tag--warning" role="alert">
          {problem}
        </p>
      ) : null}
      {categories.length === 0 ? (
        <p className="muted">{t('categoriesEmpty')}</p>
      ) : (
        <ul className="list">
          {categories.map((row) => (
            <li className="list__row" key={row.id}>
              <span>{row.name}</span>
              {row.active ? null : <span className="chip">{t('categoriesInactive')}</span>}
              <Button variant="ghost" onClick={() => onToggle(row)}>
                {row.active ? t('suppliersDeactivate') : t('suppliersActivate')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
