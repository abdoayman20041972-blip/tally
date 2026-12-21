/**
 * مخطط قاعدة الجهاز (خطة 5.3). الأسماء والأعمدة مطابقة لـ Postgres في supabase/migrations.
 * كل جدول متزامن له id نصي؛ الجداول المحلية بس معلمة localOnly.
 */
import { column, Schema, Table } from '@powersync/web';

const shops = new Table({
  name: column.text,
  created_at: column.text,
});

const shopMembers = new Table({
  user_id: column.text,
  shop_id: column.text,
  display_name: column.text,
  role: column.text,
  active: column.integer,
  pin_reset_at: column.text,
  removed_at: column.text,
});

const products = new Table({
  shop_id: column.text,
  name: column.text,
  unit: column.text,
  price: column.integer,
  sort: column.integer,
  active: column.integer,
  created_at: column.text,
  created_by: column.text,
});

/** جدول تجربة المرحلة 0 بس (PoC) — بيتشال في المرحلة 1. */
const pocNotes = new Table({
  shop_id: column.text,
  body: column.text,
  created_by: column.text,
  created_at: column.text,
});

/** عداد الفواتير محلي على الجهاز، بيفضل بعد disconnectAndClear({ clearLocal: false }). */
const localReceiptCounter = new Table(
  {
    device_code: column.text,
    business_date: column.text,
    last_seq: column.integer,
  },
  { localOnly: true },
);

export const AppSchema = new Schema({
  shops,
  shop_members: shopMembers,
  products,
  poc_notes: pocNotes,
  local_receipt_counter: localReceiptCounter,
});
