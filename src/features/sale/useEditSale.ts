/**
 * حالة شاشة تعديل الفاتورة (بند 5).
 *
 * كل الأرقام هنا من صفوف الجهاز: اللقطة بتبني بـ`baseSnapshotOf` بنفس صيغة
 * السيرفر، والفرق والصلاحيات المطلوبة من `domain/edit.ts`. الحفظ بيمر من
 * البوابة (`submitOp`) زي أي عملية، فالكتابة المحلية والمعاملة واحدة.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { parseMoneyInput } from '../../domain/amount-input';
import {
  canEdit,
  diffSale,
  lineTotal,
  missingPermissions,
  saleTotal,
  unionPermissions,
  type EditLine,
  type SaleState,
  type Settle,
  type Unit,
} from '../../domain/edit';
import type { PermissionKey, Role } from '../../domain/permissions';
import { readDeviceCode } from '../../data/repos/device';
import { submitOp } from '../../data/write-gate';
import {
  baseSnapshotOf,
  loadSale,
  pendingOpsForSale,
  type SaleWithLines,
} from '../../data/repos/sales';

export interface LineDraft extends EditLine {
  name: string;
}

export interface EditSaleState {
  status: 'loading' | 'ready' | 'missing' | 'failed';
  sale: SaleWithLines | null;
  lines: LineDraft[];
  paidText: string;
  creditText: string;
  customerId: string | null;
  settle: Settle;
  refundText: string;
  pending: boolean;
  reviewPending: boolean;
  window: 'allowed' | 'late_arrival' | 'past_window';
  diff: ReturnType<typeof diffSale> | null;
  required: PermissionKey[];
  missing: PermissionKey[];
  canSave: boolean;
  error: string | null;
}

export function useEditSale(input: {
  saleId: string;
  role: Role | null;
  allowed: (permission: PermissionKey) => boolean;
  undoMinutes: number;
}) {
  const [state, setState] = useState<EditSaleState>({
    status: 'loading',
    sale: null,
    lines: [],
    paidText: '',
    creditText: '',
    customerId: null,
    settle: 'credit',
    refundText: '',
    pending: false,
    reviewPending: false,
    window: 'allowed',
    diff: null,
    required: [],
    missing: [],
    canSave: false,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const loaded = await loadSale(input.saleId);
        if (!alive) return;
        if (!loaded) {
          setState((prev) => ({ ...prev, status: 'missing' }));
          return;
        }
        const ops = await pendingOpsForSale(input.saleId);
        if (!alive) return;
        const drafts: LineDraft[] = loaded.lines.map((line) => ({
          lineId: line.id,
          productId: line.product_id,
          name: line.name_snapshot,
          unit: line.unit as Unit,
          qty: Number(line.qty),
          price: Number(line.price_snapshot),
          originalPrice: Number(line.original_price_snapshot),
          removed: line.removed_at !== null,
        }));
        setState((prev) => ({
          ...prev,
          status: 'ready',
          sale: loaded,
          lines: drafts,
          paidText: (Number(loaded.sale.paid_cash) / 100).toString(),
          creditText: (Number(loaded.sale.on_credit) / 100).toString(),
          customerId: loaded.sale.customer_id,
          pending: ops.some((op) => op.status === 'queued'),
          reviewPending: ops.some((op) => op.status === 'review'),
          window: canEdit({
            role: input.role,
            anchorAt: loaded.sale.finalized_at,
            performedAt: new Date().toISOString(),
            receivedAt: new Date().toISOString(),
            undoMinutes: input.undoMinutes,
          }),
        }));
      } catch {
        if (alive) setState((prev) => ({ ...prev, status: 'failed' }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [input.saleId, input.role, input.undoMinutes, attempt]);

  const saleState: SaleState | null = useMemo(() => {
    if (!state.sale) return null;
    return {
      saleId: state.sale.sale.id,
      rev: Number(state.sale.sale.rev),
      total: Number(state.sale.sale.total),
      paidCash: Number(state.sale.sale.paid_cash),
      onCredit: Number(state.sale.sale.on_credit),
      customerId: state.sale.sale.customer_id,
      lines: state.sale.lines.map((line) => ({
        lineId: line.id,
        productId: line.product_id,
        qty: Number(line.qty),
        unit: line.unit as Unit,
        price: Number(line.price_snapshot),
        originalPrice: Number(line.original_price_snapshot),
        removed: line.removed_at !== null,
      })),
    };
  }, [state.sale]);

  const nextState: SaleState | null = useMemo(() => {
    if (!saleState) return null;
    const paid = parseMoneyInput(state.paidText);
    const credit = parseMoneyInput(state.creditText);
    return {
      ...saleState,
      paidCash: paid.ok ? paid.piastres : saleState.paidCash,
      onCredit: credit.ok ? credit.piastres : saleState.onCredit,
      customerId: state.customerId,
      lines: state.lines.map((line) => ({
        lineId: line.lineId,
        productId: line.productId,
        qty: line.qty,
        unit: line.unit,
        price: line.price,
        originalPrice: line.originalPrice,
        removed: line.removed,
      })),
    };
  }, [saleState, state.paidText, state.creditText, state.customerId, state.lines]);

  const diff = useMemo(
    () => (saleState && nextState ? diffSale(saleState, nextState) : null),
    [saleState, nextState],
  );
  const required = useMemo(() => (diff ? unionPermissions(diff) : []), [diff]);
  const missing = useMemo(
    () => missingPermissions(required, input.role, input.allowed),
    [required, input.role, input.allowed],
  );

  const update = useCallback((patch: Partial<EditSaleState>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  /** سطر جديد (بند 5): بيبدأ من الصنف بسعر المنتج، والواجهة بتعدّله بعد كده. */
  const addLine = useCallback((draft: LineDraft) => {
    setState((prev) => ({ ...prev, lines: [...prev.lines, draft] }));
  }, []);

  const removeLineDraft = useCallback((lineId: string) => {
    setState((prev) => ({
      ...prev,
      // السطر الجديد اللي لسه مااتحفظش بيتشال خالص؛ الموجود بيتشال بعلامة.
      lines: prev.lines.filter((line) => line.lineId !== lineId),
    }));
  }, []);

  const setLine = useCallback((lineId: string, patch: Partial<LineDraft>) => {
    setState((prev) => ({
      ...prev,
      lines: prev.lines.map((line) => (line.lineId === lineId ? { ...line, ...patch } : line)),
    }));
  }, []);

  const save = useCallback(async (): Promise<{ ok: boolean; problem?: string }> => {
    if (!saleState || !nextState || !state.sale || !diff) return { ok: false, problem: 'loading' };
    if (diff.empty) return { ok: false, problem: 'no_change' };
    if (state.window === 'past_window') return { ok: false, problem: 'past_window' };
    // إعادة الفحص لحظة الحفظ (مراجعة ميوز، عالي-20): القفل كان بيتقرأ عند فتح
    // الشاشة بس، فتبويب تاني على نفس الفاتورة كان بيكتب فوق الأساس الأول.
    try {
      const live = await pendingOpsForSale(input.saleId);
      if (live.some((op) => op.status === 'queued' || op.status === 'review')) {
        return { ok: false, problem: 'pending_exists' };
      }
    } catch {
      return { ok: false, problem: 'unknown' };
    }
    const snapshot = baseSnapshotOf(state.sale);
    const refund = parseMoneyInput(state.refundText);
    // تغيير العميل لوحده نوع عملية مستقل (بند 1)، مش تعديل سطور.
    const customerOnly =
      diff.customerChanged &&
      diff.linesAdded === 0 &&
      diff.linesRemoved === 0 &&
      !diff.qtyChanged &&
      !diff.priceChanged &&
      !diff.paymentChanged;
    setBusy(true);
    try {
      if (customerOnly) {
        await submitOp('change_customer', {
          saleId: saleState.saleId,
          deviceCode: readDeviceCode(),
          baseRev: snapshot.rev,
          baseSnapshot: snapshot,
          customerId: nextState.customerId,
          settle: state.settle,
          refundAmount: refund.ok ? refund.piastres : 0,
          reason: null,
          dependsOn: [],
        });
        setAttempt((value) => value + 1);
        return { ok: true };
      }
      await submitOp('edit_sale', {
        saleId: saleState.saleId,
        // كود الجهاز اللي بيكتب، مش كود مالك الفاتورة: السيرفر بيقارن
        // الاتنين ويرجّع owner_changed لو مختلفين (بند 1).
        deviceCode: readDeviceCode(),
        baseRev: snapshot.rev,
        baseSnapshot: snapshot,
        lines: nextState.lines.map((line) => ({
          lineId: line.lineId,
          productId: line.productId,
          qty: line.qty,
          unit: line.unit,
          price: line.price,
          originalPrice: line.originalPrice,
          removed: line.removed,
        })),
        total: saleTotal(nextState.lines),
        paidCash: nextState.paidCash,
        onCredit: nextState.onCredit,
        customerId: nextState.customerId,
        settle: state.settle,
        refundAmount: refund.ok ? refund.piastres : 0,
        reason: null,
        dependsOn: [],
      });
      setAttempt((value) => value + 1);
      return { ok: true };
    } catch (error) {
      return { ok: false, problem: error instanceof Error ? error.message : 'unknown' };
    } finally {
      setBusy(false);
    }
  }, [
    saleState,
    nextState,
    state.sale,
    state.settle,
    state.refundText,
    state.window,
    diff,
    input.saleId,
  ]);

  return {
    ...state,
    busy,
    canSave:
      state.status === 'ready' &&
      diff !== null &&
      !diff.empty &&
      missing.length === 0 &&
      !state.pending &&
      state.window !== 'past_window',
    linesTotal: nextState ? saleTotal(nextState.lines) : 0,
    lineTotalOf: lineTotal,
    setLine,
    addLine,
    removeLineDraft,
    update,
    save,
    reload: () => setAttempt((value) => value + 1),
  };
}
