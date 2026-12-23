/**
 * Edge Function: إدارة حسابات الكاشيرين (خطة 7.8).
 *
 * المفتاح الإداري (service_role) من بيئة الدالة بس، وعمره ما بيرجع للكلاينت.
 * كل الحماية في الدالة دي: بنتحقق من التوكن بتاع صاحب الطلب، وبنجيب عضويته،
 * وبنقرر بـdecide() (الملف النقي logic.ts) قبل أي كتابة.
 *
 * الردود: 200 بـ{status:'ok'} أو {status:'rejected', reason} لقواعد العمل،
 * و401 لما مفيش جلسة، و500 لما الحاجة نفسها واقعة. نفس نمط apply_operation.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { recoverExisting } from './recover.ts';
import {
  decide,
  isAction,
  needsTarget,
  parseCreate,
  parsePassword,
  removalPatch,
  toPublicMember,
  type Member,
  type Rejection,
} from './logic.ts';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MEMBER_COLUMNS = 'id, user_id, shop_id, display_name, role, active, removed_at';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function rejected(reason: Rejection): Response {
  return json({ status: 'rejected', reason });
}

function serverError(): Response {
  return json({ status: 'error', reason: 'server_error' }, 500);
}

/**
 * باسورد مبدئي 16 حرف، من غير حروف متشابهة (0/O و1/l) عشان يتكتب بالإيد
 * على ورقة أو يتقال في التليفون من غير غلط.
 */
function temporaryPassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const byte of bytes) out += alphabet.charAt(byte % alphabet.length);
  return out;
}

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ status: 'rejected', reason: 'bad_method' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !anonKey || !serviceKey) return rejected('not_configured');

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer '))
    return json({ status: 'rejected', reason: 'no_session' }, 401);

  const asUser = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await asUser.auth.getUser();
  if (userError || !userData.user) return json({ status: 'rejected', reason: 'no_session' }, 401);
  const callerId = userData.user.id;

  const body = await readBody(req);
  if (!body) return rejected('bad_action');
  const action = body.action;
  if (!isAction(action)) return rejected('bad_action');

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: callerRow, error: callerError } = await admin
    .from('shop_members')
    .select(MEMBER_COLUMNS)
    .eq('user_id', callerId)
    .is('removed_at', null)
    .maybeSingle();
  if (callerError) return serverError();
  const caller = (callerRow as Member | null) ?? null;

  const targetUserId = typeof body.user_id === 'string' ? body.user_id : '';
  let target: Member | null = null;
  if (needsTarget(action) && targetUserId && caller) {
    // الهدف المشال مش هدف: قبل كده كان ينفع تغيير باسوره أو reset_pin له،
    // و`enable` عليه كان يعمل active=true مع removed_at (مراجعة هليوم، متوسط).
    const { data: targetRow } = await admin
      .from('shop_members')
      .select(MEMBER_COLUMNS)
      .eq('user_id', targetUserId)
      .eq('shop_id', caller.shop_id)
      .is('removed_at', null)
      .maybeSingle();
    target = (targetRow as Member | null) ?? null;
  }

  const decision = decide(action, caller, target);
  if (!decision.allowed) return rejected(decision.reason);
  if (!caller) return rejected('owner_only');

  if (action === 'list') {
    const { data: rows, error: listError } = await admin
      .from('shop_members')
      .select(MEMBER_COLUMNS)
      .eq('shop_id', caller.shop_id)
      .is('removed_at', null)
      .order('display_name');
    if (listError) return serverError();

    const members = await Promise.all(
      ((rows ?? []) as Member[]).map(async (row) => {
        const { data: user } = await admin.auth.admin.getUserById(row.user_id);
        return toPublicMember(row, user.user?.email ?? '');
      }),
    );
    return json({ status: 'ok', members });
  }

  if (action === 'create') {
    const parsed = parseCreate(body);
    if (!parsed.ok) return rejected(parsed.reason);
    // المالك ممكن يكتب الباسورد بنفسه؛ لو بعت حاجة أقل من القاعدة بترفض هنا.
    const wanted = parsePassword(body);
    if (!wanted.ok) return rejected(wanted.reason);

    const password = wanted.password ?? temporaryPassword();
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: parsed.email,
      password,
      email_confirm: true,
    });
    if (createError) {
      const code = (createError as { code?: string }).code ?? '';
      const emailTaken =
        code === 'email_exists' ||
        /already registered|already been registered/i.test(createError.message);
      if (!emailTaken) return serverError();
      // الإيميل محجوز: فيه مسار استرجاع واحد بدل الفخ الدائم (عالي-1).
      const recovered = await recoverExisting(
        admin,
        parsed.email,
        parsed.display_name,
        caller,
        wanted.password,
      );
      if (!recovered) return rejected('duplicate_email');
      return recovered;
    }
    const newUserId = created.user?.id ?? '';
    if (!newUserId) return serverError();

    const { data: inserted, error: insertError } = await admin
      .from('shop_members')
      .insert({
        id: crypto.randomUUID(),
        user_id: newUserId,
        shop_id: caller.shop_id,
        display_name: parsed.display_name,
        role: 'cashier',
        active: true,
        created_by: caller.user_id,
      })
      .select(MEMBER_COLUMNS)
      .single();
    if (insertError) {
      // إعادة محاولة واحدة قبل الحذف: أغلب الفشل هنا شبكة أو سباق لحظي،
      // والحذف بيتقفل الإيميل للأبد لو نجح (عالي-1/1.6).
      const retry = await admin
        .from('shop_members')
        .insert({
          id: crypto.randomUUID(),
          user_id: newUserId,
          shop_id: caller.shop_id,
          display_name: parsed.display_name,
          role: 'cashier',
          active: true,
          created_by: caller.user_id,
        })
        .select(MEMBER_COLUMNS)
        .single();
      if (!retry.error) {
        return json({
          status: 'ok',
          member: toPublicMember(retry.data as Member, parsed.email),
          password,
        });
      }
      // حساب من غير عضوية = حساب يتيم يقدر يدخل وما يشوفش حاجة. بنشيله، ولو
      // الحذف نفسه فشل بنقول للمالك صريح إن الإيميل محتاج تدخل يدوي.
      const { error: deleteError } = await admin.auth.admin.deleteUser(newUserId);
      if (deleteError) return rejected('orphan_user');
      return serverError();
    }

    return json({
      status: 'ok',
      member: toPublicMember(inserted as Member, parsed.email),
      password,
    });
  }

  if (!target) return rejected('target_not_found');
  const now = new Date().toISOString();

  if (action === 'set_password') {
    const wanted = parsePassword(body);
    if (!wanted.ok) return rejected(wanted.reason);
    const password = wanted.password ?? temporaryPassword();
    const { error } = await admin.auth.admin.updateUserById(target.user_id, { password });
    if (error) return serverError();
    return json({ status: 'ok', user_id: target.user_id, password });
  }

  if (action === 'reset_pin') {
    const { error } = await admin
      .from('shop_members')
      .update({ pin_reset_at: now })
      .eq('id', target.id);
    if (error) return serverError();
    return json({ status: 'ok', user_id: target.user_id });
  }

  if (action === 'disable' || action === 'enable') {
    const { data: updated, error } = await admin
      .from('shop_members')
      .update({ active: action === 'enable' })
      .eq('id', target.id)
      .select(MEMBER_COLUMNS)
      .single();
    if (error) return serverError();
    const email = (await admin.auth.admin.getUserById(target.user_id)).data.user?.email ?? '';
    return json({ status: 'ok', member: toPublicMember(updated as Member, email) });
  }

  // remove: بيتظبط الاتنين مع بعض (0015).
  const { error: removeError } = await admin
    .from('shop_members')
    .update(removalPatch(now))
    .eq('id', target.id);
  if (removeError) return serverError();
  return json({ status: 'ok', user_id: target.user_id });
});
