/**
 * شاشة «مراجعة العمليات» الكاملة (المرحلة 4، بند 7).
 *
 * تاب «مستنية» وتاب «محسومة»، وبطاقة لكل عملية فيها الاسم والوقت والسبب
 * ومقارنة قبل/بعد. الملاحظة اختيارية (بند 1 والملزمة 9.3). البطاقة اللي
 * أساسها اتغير بتبقى `stale` وبينزل عليها زر «إعادة تأسيس الأساس» (للمالك).
 *
 * القرار على السيرفر (`decide_review`)، واللي بيحصل على الجهاز بعد القرار
 * (`settleReviewDecisions`) مش من الشاشة دي.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Dialog } from '../../ui/Dialog';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Field } from '../../ui/Field';
import { Loading } from '../../ui/Loading';
import { showToast } from '../../ui/toast-store';
import { t } from '../../i18n/ar';
import { currentShopId } from '../../data/repos/op-log';
import {
  decideReview,
  listReviewItems,
  resetReviewBase,
  watchReviewQueue,
} from '../../data/repos/review-queue';
import type { ReviewItem } from '../../domain/review-ops';
import { usePermissions } from '../permissions/usePermissions';
import { listCustomers } from '../../data/repos/customers';
import { ReviewList } from './ReviewList';
import { reasonLabel } from './review-text';

type Load = 'loading' | 'ready' | 'failed';
type Tab = 'pending' | 'decided';

export function ReviewPage() {
  const permissions = usePermissions();
  const [tab, setTab] = useState<Tab>('pending');
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [load, setLoad] = useState<Load>('loading');
  const [busyOpId, setBusyOpId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<ReviewItem | null>(null);
  const [note, setNote] = useState('');
  const [attempt, setAttempt] = useState(0);
  const decided = useRef(new Set<string>());
  // أسماء العملاء لبطاقة تغيير العميل: البطاقة نفسها عرض بس، فالخريطة بتتبني
  // هنا وتتمرر لها (جولة 2 عالي-10).
  const [customerNames, setCustomerNames] = useState<Record<string, string>>({});

  const reload = useCallback(() => setAttempt((current) => current + 1), []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const shopId = await currentShopId();
        if (!alive) return;
        const rows = shopId ? await listReviewItems(shopId, tab) : [];
        if (!alive) return;
        setItems(rows.filter((row) => !decided.current.has(row.opId)));
        // (م-17) القائمة تبان جاهزة قبل أسماء العملاء: جلب الأسماء تجميلي وكان
        // بيأخّر `ready` خلف استعلام مش ضروري.
        setLoad('ready');
        if (shopId) {
          // الأسماء تجميلية: فشل جلبها ما يوقّعش القائمة كلها كفشل (مراجعة ميوز،
          // جولة 4 متوسط).
          try {
            const people = await listCustomers(shopId);
            if (alive) {
              setCustomerNames(
                Object.fromEntries(people.map((person) => [person.id, person.name])),
              );
            }
          } catch {
            // البطاقات بتتعرض بالمعرّفات، والقائمة تفضل شغالة.
          }
        }
      } catch {
        if (!alive) return;
        setLoad('failed');
      }
    })();
    return () => {
      alive = false;
    };
  }, [attempt, tab]);

  useEffect(() => watchReviewQueue(reload), [reload]);

  if (permissions.status === 'loading') return <Loading rows={2} />;
  if (permissions.role !== 'owner') return <Navigate to="/" replace />;

  async function submit(item: ReviewItem, decision: 'approve' | 'reject', noteText: string | null) {
    setBusyOpId(item.opId);
    const reply = await decideReview(item.opId, decision, noteText);
    setBusyOpId(null);

    if (!reply.ok) {
      if (reply.reason === 'already_decided' || reply.reason === 'not_found') {
        showToast(reasonLabel(reply.reason), { tone: 'warning' });
        reload();
        return;
      }
      if (reply.reason === 'stale_base') {
        // الأساس اتغير: البطاقة بتفضل مفتوحة بحالتها الجديدة.
        showToast(t('reviewStaleTitle'), { tone: 'warning' });
        reload();
        return;
      }
      const transport = new Set(['offline', 'request_failed', 'no_client', 'unknown']);
      if (!transport.has(reply.reason)) {
        showToast(t('reviewRejectedByServer', { reason: reasonLabel(reply.reason) }), {
          tone: 'danger',
        });
        reload();
        return;
      }
      const text = reply.reason === 'offline' ? t('reviewOffline') : t('reviewFailed');
      showToast(reply.reason === 'offline' ? text : `${text} (${reasonLabel(reply.reason)})`, {
        tone: 'danger',
      });
      return;
    }

    decided.current.add(item.opId);
    setItems((prev) => prev.filter((row) => row.opId !== item.opId));
    showToast(decision === 'approve' ? t('reviewApproved') : t('reviewRejected'), {
      tone: decision === 'approve' ? 'success' : 'warning',
    });
  }

  async function resetBase(item: ReviewItem) {
    setBusyOpId(item.opId);
    const reply = await resetReviewBase(item.opId);
    setBusyOpId(null);
    if (reply.ok) {
      showToast(t('reviewResetDone'), { tone: 'success' });
    } else {
      showToast(reasonLabel(reply.reason), { tone: 'danger' });
    }
    reload();
  }

  const staleItems = items.filter((item) => item.state === 'stale');

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('reviewTitle')}</h1>
        <p className="muted">{t('reviewIntro')}</p>
        <div className="row" role="tablist">
          <Chip active={tab === 'pending'} onClick={() => setTab('pending')}>
            {t('reviewTabsPending')}
          </Chip>
          <Chip active={tab === 'decided'} onClick={() => setTab('decided')}>
            {t('reviewTabsDecided')}
          </Chip>
        </div>
        <p className="review-counter">
          {items.length > 0 ? t('reviewCount', { count: items.length }) : t('reviewCountZero')}
        </p>
      </section>

      {staleItems.length > 0 ? (
        <Banner tone="warning" title={t('reviewStaleTitle')}>
          {t('reviewStaleHint')}
        </Banner>
      ) : null}

      {load === 'loading' ? <Loading rows={2} /> : null}
      {load === 'failed' ? <ErrorState title={t('reviewLoadFailed')} onRetry={reload} /> : null}
      {load === 'ready' && items.length === 0 && tab === 'decided' ? (
        <EmptyState title={t('reviewEmptyDecided')} />
      ) : null}
      {load === 'ready' ? (
        <ReviewList
          items={items}
          busyOpId={busyOpId}
          onApprove={(item) => void submit(item, 'approve', null)}
          onReject={(item) => {
            setRejecting(item);
            setNote('');
          }}
          onResetBase={(item) => void resetBase(item)}
          decided={tab === 'decided'}
          customerNames={customerNames}
        />
      ) : null}

      <Dialog
        open={rejecting !== null}
        title={t('reviewRejectTitle')}
        onClose={() => setRejecting(null)}
        actions={
          <>
            <Button
              variant="danger"
              onClick={() => {
                if (!rejecting) return;
                const item = rejecting;
                setRejecting(null);
                void submit(item, 'reject', note.trim() === '' ? null : note.trim());
              }}
            >
              {t('reviewReject')}
            </Button>
            <Button variant="ghost" onClick={() => setRejecting(null)}>
              {t('reviewCancel')}
            </Button>
          </>
        }
      >
        <p className="muted">{t('reviewRejectHint')}</p>
        <Field label={t('reviewNoteOptional')} value={note} onChange={setNote} />
      </Dialog>
    </div>
  );
}
