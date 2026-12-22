import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!serviceKey) return json({ error: "إعدادات خدمة إنشاء الحساب غير مكتملة." }, 500);

  const authHeader = req.headers.get("Authorization") || "";
  const jwt = authHeader.replace(/^Bearer\s+/i, "");
  if (!jwt) return json({ error: "يجب تسجيل الدخول أولاً." }, 401);

  const callerClient = createClient(url, anon, { global: { headers: { Authorization: "Bearer " + jwt } } });
  const { data: userData, error: userError } = await callerClient.auth.getUser(jwt);
  if (userError || !userData.user) return json({ error: "جلسة المدير غير صالحة." }, 401);

  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: manager, error: managerError } = await admin
    .from("staff_profiles").select("role,active").eq("user_id", userData.user.id).maybeSingle();
  if (managerError || !manager || manager.active !== true || manager.role !== "manager") {
    return json({ error: "هذه العملية متاحة لمدير النظام فقط." }, 403);
  }

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "بيانات الطلب غير صحيحة." }, 400); }
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const full_name = String(body.full_name || "").trim();
  const role = body.role === "manager" ? "manager" : "staff";
  const active = body.active === true;
  const permissions = body.permissions && typeof body.permissions === "object" ? body.permissions : {};
  if (!email || !email.includes("@") || password.length < 8 || !full_name) {
    return json({ error: "أدخل اسماً وبريداً صحيحاً وكلمة مرور لا تقل عن 8 أحرف." }, 400);
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name, created_by_admin: true },
  });
  if (createError || !created.user) return json({ error: createError?.message || "تعذر إنشاء حساب الدخول." }, 400);

  const { error: profileError } = await admin.from("staff_profiles").upsert({
    user_id: created.user.id, full_name, role, active, permissions,
  }, { onConflict: "user_id" });
  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return json({ error: "تعذر حفظ ملف الموظف؛ تم إلغاء حساب الدخول تلقائياً. " + profileError.message }, 400);
  }
  return json({ success: true, user_id: created.user.id, message: "تم إنشاء حساب الموظف وحفظ الصلاحيات." });
});