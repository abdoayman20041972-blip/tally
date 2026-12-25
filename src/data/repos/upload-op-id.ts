/**
 * `op_id` ثابت لكل عملية رفع (المرحلة 1، بند 3).
 *
 * PowerSync بيعيد المحاولة على نفس الصف بنفس `clientId`، فالـid لازم يفضل هو هو
 * عشان `applied_ops` تمنع التنفيذ مرتين. بندخّره **مشتق** من (كود الجهاز، الجدول،
 * clientId) بـUUID v5 — مش في خريطة localStorage، لأن أي سقف/مسح للخريطة كان
 * بيولّد id جديد لنفس العملية ويعني تنفيذ مزدوج.
 */
const NAMESPACE = '6f9619ff-8b86-d011-b42d-00c04fc964ff';

function bytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** UUID v5 (SHA-1) — نفس المدخلات = نفس المعرّف دائمًا، على أي جهاز. */
export async function opIdFor(
  deviceCode: string,
  table: string,
  clientId: number,
): Promise<string> {
  const name = `${deviceCode}:${table}:${clientId}`;
  const data = new Uint8Array([
    ...bytes(NAMESPACE.replace(/-/g, '')),
    ...new TextEncoder().encode(name),
  ]);
  const digest = toHex(await crypto.subtle.digest('SHA-1', data));
  const versioned = `5${digest.slice(13, 16)}`;
  const variant = ((parseInt(digest.slice(16, 18), 16) & 0x3f) | 0x80).toString(16);
  return [
    digest.slice(0, 8),
    digest.slice(8, 12),
    versioned,
    `${variant}${digest.slice(18, 20)}`,
    digest.slice(20, 32),
  ].join('-');
}
