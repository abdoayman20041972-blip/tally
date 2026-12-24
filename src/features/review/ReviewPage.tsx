/**
 * شاشة «مراجعة العمليات» (المرحلة 2، بند 9) — حد أدنى قبل شاشة المرحلة 4.
 *
 * عدّاد، وبطاقة لكل عملية مستنية القرار، وزرار موافقة ورفض (الرفض بملاحظة).
 * القرار بيتبعت للسيرفر (`decide_review`)، واللي بيحصل بعده على الجهاز
 * (الموافقة بتنزل بالمزامنة، والرفض بيرجع القيمة ويظهر السبب في «فشل رفعه»)
 * مش من الشاشة دي — `settleReviewDecisions` هي اللي بتقفل عملية الجهاز.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { ErrorState } from '../../ui/ErrorState';
import { Field } from '../../ui/Field';
import { Loading } from '../../ui/Loading';
import { showToast } from '../../ui/toast-store';
import { t } from '../../i18n/ar';
import { currentShopId } from '../../data/repos/op-log';
import {
  decideReview,
  listPendingReviewItems,
  watchReviewQueue,
} from '../../data/repos/review-queue';
import type { ReviewItem } from '../../domain/review-ops';
import { usePermissions } from '../permissions/usePermissions';
import { ReviewList } from './ReviewList';
import { reasonLabel } from './review-text';

type Load = 'loading' | 'ready' | 'failed';

export function ReviewPage() {
  const permissions = usePermissions();
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [load, setLoad] = useState<Load>('loading');
  const [busyOpId, setBusyOpId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<ReviewItem | null>(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // قرار راح السيرفر: الصف المحلي ممكن يفضل `pending` لحد المزامنة الجاية،
  // فالبطاقة ما ترجعش للعرض في النص ده.
  const decided = useRef(new Set<string>());

  const reload = useCallback(() => setAttempt((current) => current + 1), []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const shopId = await currentShopId();
        if (!alive) return;
        const rows = shopId ? await listPendingReviewItems(shopId) : [];
        if (!alive) return;
        setItems(rows.filter((row) => !decided.current.has(row.opId)));
        setLoad('ready');
      } catch {
        if (!alive) return;
        setLoad('failed');
      }
    })();
    return () => {
      alive = false;
    };
  }, [attempt]);

  // صف مراجعة جديد بينزل بالمزامنة = القايمة بتتحدّث من غير ما تخرج وتدخل.
  useEffect(() => watchReviewQueue(reload), [reload]);

  if (permissions.status === 'loading') return <Loading rows={2} />;
  // المراجعة قرار مالك بس — والكاشير ما بيشوفش صفوف غيره أصلًا على السيرفر.
  if (permissions.role !== 'owner') return <Navigate to="/" replace />;

  async function submit(item: ReviewItem, decision: 'approve' | 'reject', noteText: string | null) {
    setBusyOpId(item.opId);
    const reply = await decideReview(item.opId, decision, noteText);
    setBusyOpId(null);

    if (!reply.ok) {
      if (reply.reason === 'already_decided' || reply.reason === 'not_found') {
        // العملية اتحسمت من جهاز تاني: القايمة تتحدّث بدل ما القرار يتكرر.
        showToast(reasonLabel(reply.reason), { tone: 'warning' });
        reload();
        return;
      }
      // الرد `rejected` من `decide_review` مش فشل شبكة: القرار وصل، والتنفيذ
      // اترفض لسبب (وحدة مقفولة، حمولة غلط). الرسالة القديمة كانت بتقول «القرار
      // ما وصلش السيرفر» وده كذب (مراجعة جيمناي هليوم، متوسط-11).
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

    // الشاشة بتشيل البطاقة على طول؛ الصف على السيرفر اتقفل والقرار نهائي.
    decided.current.add(item.opId);
    setItems((prev) => prev.filter((row) => row.opId !== item.opId));
    showToast(decision === 'approve' ? t('reviewApproved') : t('reviewRejected'), {
      tone: decision === 'approve' ? 'success' : 'warning',
    });
  }

  function openReject(item: ReviewItem) {
    setRejecting(item);
    setNote('');
    setNoteError(null);
  }

  function confirmReject() {
    if (!rejecting) return;
    if (note.trim() === '') {
      // السيرفر بيرفض رفض من غير سبب (`note_required`)، فبنمنعه من هنا بدري.
      setNoteError(t('reviewRejectNoteRequired'));
      return;
    }
    const item = rejecting;
    setRejecting(null);
    void submit(item, 'reject', note.trim());
  }

  const count = items.length;

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('reviewTitle')}</h1>
        <p className="muted">{t('reviewIntro')}</p>
        <p className="review-counter">
          {count > 0 ? t('reviewCount', { count }) : t('reviewCountZero')}
        </p>
      </section>

      {load === 'loading' ? <Loading rows={2} /> : null}
      {load === 'failed' ? <ErrorState title={t('reviewLoadFailed')} onRetry={reload} /> : null}
      {load === 'ready' ? (
        <ReviewList
          items={items}
          busyOpId={busyOpId}
          onApprove={(item) => void submit(item, 'approve', null)}
          onReject={openReject}
        />
      ) : null}

      <Dialog
        open={rejecting !== null}
        title={t('reviewRejectTitle')}
        onClose={() => setRejecting(null)}
        actions={
          <>
            <Button variant="danger" onClick={confirmReject}>
              {t('reviewReject')}
            </Button>
            <Button variant="ghost" onClick={() => setRejecting(null)}>
              {t('reviewCancel')}
            </Button>
          </>
        }
      >
        <p className="muted">{t('reviewRejectHint')}</p>
        <Field
          label={t('reviewRejectNote')}
          value={note}
          {...(noteError ? { error: noteError } : {})}
          onChange={(value) => {
            setNote(value);
            if (noteError) setNoteError(null);
          }}
        />
      </Dialog>
    </div>
  );
}
