/**
 * استرجاع الإيميل المحروق (مراجعة موحّدة، عالي-1).
 *
 * الحالة اللي بيغطيها: كاشير اتشال (صف العضوية بقى removed) أو إنشاء حساب نجح
 * وفشل إدخال العضوية (حساب Auth يتيم). قبل كده `createUser` كان يرد
 * `duplicate_email` والإيميل يتقفل للأبد من غير طريق رجوع.
 */
import { toPublicMember, type Member } from './logic.ts';

const MEMBER_COLUMNS = 'id, user_id, shop_id, display_name, role, active, removed_at';

/* deno check بيشتغل على الملف ده؛ الأنواع هنا ضيقة على قد اللي بنستخدمه
   لأن عميل Supabase العام بيمشّي الأنواع العامة وده بيوقع الفحص. */
interface AdminUser {
  id: string;
  email?: string | null;
}

export interface SupabaseLike {
  auth: {
    admin: {
      listUsers(options?: { page?: number; perPage?: number }): Promise<{
        data?: { users?: AdminUser[] } | null;
        error?: unknown;
      }>;
      updateUserById(id: string, attributes: { password?: string }): Promise<{ error?: unknown }>;
    };
  };
  // deno-lint-ignore no-explicit-any
  from(table: string): any;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Content-Type': 'application/json',
    },
  });
}

function rejected(reason: string): Response {
  return json({ status: 'rejected', reason });
}

function serverError(): Response {
  return json({ status: 'error', reason: 'server_error' }, 500);
}

/**
 * بندور على حساب Auth بالإيميل. `createUser` بيرد `email_exists` من غير الـid،
 * فبندور في صفحات المستخدمين. محل واحد صغير، والحد 5 صفحات × 200 مستخدم.
 */
async function findUserByEmail(admin: SupabaseLike, email: string): Promise<{ id: string } | null> {
  const wanted = email.trim().toLowerCase();
  for (let page = 1; page <= 5; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return null;
    const users = data?.users ?? [];
    const hit = users.find(
      (user: { id: string; email?: string | null }) => (user.email ?? '').toLowerCase() === wanted,
    );
    if (hit) return { id: hit.id };
    if (users.length < 200) return null;
  }
  return null;
}

/** باسورد مبدئي 16 حرف من غير حروف متشابهة (نفس منطق index.ts). */
function temporaryPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const byte of bytes) out += alphabet.charAt(byte % alphabet.length);
  return out;
}

/**
 * إحياء عضوية مشالة في نفس المحل، أو تبنّي حساب Auth بلا أي عضوية.
 * بيرجّع رد نجاح جاهز، أو null لو الحالة مش قابلة للاسترجاع.
 */
export async function recoverExisting(
  admin: SupabaseLike,
  email: string,
  displayName: string,
  caller: { user_id: string; shop_id: string },
  wantedPassword: string | null = null,
): Promise<Response | null> {
  const existing = await findUserByEmail(admin, email);
  if (!existing) return null;

  const { data: rows, error: rowsError } = await admin
    .from('shop_members')
    .select('id, shop_id, role, removed_at')
    .eq('user_id', existing.id);
  if (rowsError) return serverError();

  const memberships = (rows ?? []) as {
    id: string;
    shop_id: string;
    role: string;
    removed_at: string | null;
  }[];
  const sameShop = memberships.find((row) => row.shop_id === caller.shop_id);
  // نفس باسورد المالك لو كتبه، وإلا واحد مولّد (مراجعة 23 ديسمبر).
  const password = wantedPassword ?? temporaryPassword();

  if (sameShop) {
    // عضو نشط بالفعل: مفيش استرجاع، ده تكرار حقيقي.
    if (!sameShop.removed_at) return rejected('duplicate_email');
    // إحياء صف مالك كان بيدي صلاحية مالك بباسورد يعرفه المتصل (مراجعة 12).
    if (sameShop.role !== 'cashier') return rejected('target_not_cashier');
    // وعضوية حية في محل تاني معناها هيبقى له صفين نشطين ويضيع الـclaims.
    const liveElsewhere = memberships.some(
      (row) => row.shop_id !== caller.shop_id && row.removed_at === null,
    );
    if (liveElsewhere) return rejected('duplicate_email');
    // تحديث شرطي: الصف لازم يكون لسه مشال وقت التحديث.
    const { data: revived, error: reviveError } = await admin
      .from('shop_members')
      .update({ active: true, removed_at: null, display_name: displayName })
      .eq('id', sameShop.id)
      .not('removed_at', 'is', null)
      .select(MEMBER_COLUMNS)
      .single();
    if (reviveError) return serverError();
    // باسورد جديد لازم ينجح، وإلا العضو هيبقى نشط بباسورد قديم والشاشة بتقول غيره.
    const { error: resetError } = await admin.auth.admin.updateUserById(existing.id, { password });
    if (resetError) return serverError();
    return json({
      status: 'ok',
      member: toPublicMember(revived as Member, email),
      password,
      revived: true,
    });
  }

  // عضو في محل تاني: ما بنلمسوش، ولا بنأكد وجوده.
  if (memberships.length > 0) return rejected('duplicate_email');

  // حساب Auth يتيم بلا أي عضوية: بنتبنّاه بدل ما الإيميل يفضل محروق.
  const { data: adopted, error: adoptError } = await admin
    .from('shop_members')
    .insert({
      id: crypto.randomUUID(),
      user_id: existing.id,
      shop_id: caller.shop_id,
      display_name: displayName,
      role: 'cashier',
      active: true,
      created_by: caller.user_id,
    })
    .select(MEMBER_COLUMNS)
    .single();
  if (adoptError) return serverError();
  const { error: adoptResetError } = await admin.auth.admin.updateUserById(existing.id, {
    password,
  });
  if (adoptResetError) return serverError();
  return json({
    status: 'ok',
    member: toPublicMember(adopted as Member, email),
    password,
    adopted: true,
  });
}
