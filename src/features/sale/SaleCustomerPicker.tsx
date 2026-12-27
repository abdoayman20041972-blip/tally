/**
 * اختيار عميل للفاتورة المفتوحة (المرحلة 3، بند 6): بحث بالاسم أو التليفون،
 * «بدون عميل»، و«عميل جديد» من غير ما تسيب شاشة البيع.
 *
 * العميل الجديد بيتسجل على السيرفر الأول (السيرفر هو اللي بيولّد `id`)، فبيظهر
 * هنا في قايمة «لسه ما اترفعش» وبيتفتح للاختيار أول ما ينزل. الفاتورة الآجلة
 * محتاجة عميل بمعرّف، فالعميل الجديد أوفلاين ما بيتحطّش على فاتورة آجلة —
 * والورقة بتقول كده بدل ما تسيب الكاشير يستنى من غير سبب.
 */
import { useMemo, useState } from 'react';
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import type { CustomerRow } from '../../domain/customers';
import type { PendingCustomer } from '../../data/repos/customers';

export interface SaleCustomerPickerProps {
  open: boolean;
  customers: CustomerRow[];
  pending: PendingCustomer[];
  currentId: string | null;
  busy: boolean;
  onClose: () => void;
  onPick: (customerId: string | null) => void;
  /** بيرجع معرّف العميل الجديد (وهو `op_id`)، أو `null` لو فشل. */
  onCreate: (input: { name: string; phone: string | null }) => Promise<string | null>;
}

function matches(row: { name: string; phone: string | null }, query: string): boolean {
  if (!query) return true;
  const needle = query.trim().toLowerCase();
  return row.name.toLowerCase().includes(needle) || (row.phone ?? '').includes(needle);
}

export function SaleCustomerPicker({
  open,
  customers,
  pending,
  currentId,
  busy,
  onClose,
  onPick,
  onCreate,
}: SaleCustomerPickerProps) {
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const visible = useMemo(
    () => customers.filter((row) => row.active && matches(row, query)),
    [customers, query],
  );
  const visiblePending = useMemo(
    () => pending.filter((row) => matches(row, query)),
    [pending, query],
  );

  async function add() {
    const trimmed = name.trim();
    if (!trimmed) {
      setProblem(t('customerNameRequired'));
      return;
    }
    setAdding(true);
    setProblem(null);
    const customerId = await onCreate({ name: trimmed, phone: phone.trim() || null });
    setAdding(false);
    if (customerId) {
      setName('');
      setPhone('');
      // العميل الجديد بيتفتح على الفاتورة على طول: ده اللي الكاشير كان بيعمله.
      onPick(customerId);
    }
  }

  return (
    <Sheet
      open={open}
      title={t('salePickCustomer')}
      onClose={onClose}
      footer={
        <div className="pick__footer">
          <Button variant="secondary" onClick={() => onPick(null)} disabled={busy}>
            {t('saleNoCustomer')}
          </Button>
        </div>
      }
    >
      <label className="pick__search">
        <span className="visually-hidden">{t('saleCustomerSearch')}</span>
        <input
          className="field__input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('saleCustomerSearch')}
        />
      </label>

      <ul className="pick__list">
        {visible.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              className={row.id === currentId ? 'pick__row is-active' : 'pick__row'}
              onClick={() => onPick(row.id)}
              disabled={busy}
            >
              <span className="pick__name">{row.name}</span>
              {row.phone ? (
                <bdi dir="ltr" className="pick__phone">
                  {row.phone}
                </bdi>
              ) : null}
              <MoneyText piastres={row.balance} />
            </button>
          </li>
        ))}
        {visiblePending.map((row) => (
          <li key={row.opId}>
            <div className="pick__row pick__row--pending">
              <span className="pick__name">{row.name}</span>
              <span className="pick__badge">{t('saleCustomerPending')}</span>
            </div>
          </li>
        ))}
        {visible.length === 0 && visiblePending.length === 0 ? (
          <li className="pick__empty">{t('saleCustomerNone')}</li>
        ) : null}
      </ul>

      <div className="pick__new">
        <p className="pick__new-title">{t('saleCustomerNew')}</p>
        <label className="field">
          <span className="field__label">{t('saleCustomerName')}</span>
          <input
            className="field__input"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="field__label">{t('saleCustomerPhone')}</span>
          <input
            className="field__input"
            dir="ltr"
            inputMode="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </label>
        {problem ? (
          <p className="pick__problem" role="alert">
            {problem}
          </p>
        ) : null}
        <Button variant="secondary" onClick={() => void add()} loading={adding} disabled={busy}>
          {t('saleCustomerAdd')}
        </Button>
        <p className="pick__hint">{t('saleCustomerNeedsNet')}</p>
      </div>
    </Sheet>
  );
}
