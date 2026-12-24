const SUPABASE_URL = "https://woxjzunzkjgdnasesvnv.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_MbCbKlhymlQ0M90DfeHZGg_FaEiKv4n";
const NETLIFY_API = "https://api.netlify.com/api/v1";
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

async function authorizeManager(request) {
  const match = (request.headers.get("authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!match) return json(401, { error: "يلزم تسجيل الدخول." });
  const headers = { apikey: SUPABASE_PUBLISHABLE_KEY, authorization: "Bearer " + match[1] };
  const userResponse = await fetch(SUPABASE_URL + "/auth/v1/user", { headers });
  if (!userResponse.ok) return json(401, { error: "جلسة الدخول غير صالحة أو انتهت." });
  const user = await userResponse.json();
  if (!user || !user.id) return json(401, { error: "تعذر التحقق من هوية المستخدم." });
  const profileUrl = new URL(SUPABASE_URL + "/rest/v1/staff_profiles");
  profileUrl.searchParams.set("select", "role,active");
  profileUrl.searchParams.set("user_id", "eq." + user.id);
  profileUrl.searchParams.set("limit", "1");
  const profileResponse = await fetch(profileUrl, { headers });
  if (!profileResponse.ok) return json(403, { error: "تعذر التحقق من صلاحيات المدير." });
  const profiles = await profileResponse.json();
  const profile = Array.isArray(profiles) ? profiles[0] : null;
  if (!profile || profile.active !== true || profile.role !== "manager") return json(403, { error: "هذه الصفحة متاحة لمدير النظام فقط." });
  return null;
}
function pick(data, keys) {
  for (const key of keys) {
    const value = data && data[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") return String(value).trim();
  }
  return "";
}
async function netlifyGet(path, token) {
  const response = await fetch(NETLIFY_API + path, { headers: { authorization: "Bearer " + token, accept: "application/json", "user-agent": "Alshamsi-Center-Customer-Admin" } });
  if (!response.ok) { const error = new Error("Netlify API request failed"); error.status = response.status; throw error; }
  return response;
}
export default async function handler(request) {
  if (request.method !== "GET") return json(405, { error: "طريقة الطلب غير مدعومة." });
  const authError = await authorizeManager(request);
  if (authError) return authError;
  const token = process.env.NETLIFY_ACCESS_TOKEN;
  const siteId = process.env.NETLIFY_SITE_ID;
  if (!token || !siteId) return json(503, { error: "إعدادات Netlify السرية غير مكتملة على الخادم." });
  try {
    const formsResponse = await netlifyGet("/sites/" + encodeURIComponent(siteId) + "/forms", token);
    const forms = await formsResponse.json();
    const form = Array.isArray(forms) ? forms.find(item => item.name === "customer-registration") : null;
    if (!form || !form.id) return json(404, { error: "لم يتم العثور على نموذج customer-registration." });
    const submissions = [];
    let page = 1;
    const perPage = 100;
    while (page <= 1000) {
      const response = await netlifyGet("/forms/" + encodeURIComponent(form.id) + "/submissions?page=" + page + "&per_page=" + perPage, token);
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("Unexpected submissions response");
      submissions.push(...rows);
      const hasNext = /rel="next"/i.test(response.headers.get("link") || "");
      if (!hasNext && rows.length < perPage) break;
      if (rows.length === 0) break;
      page += 1;
    }
    if (page > 1000) return json(502, { error: "تجاوز عدد صفحات التسجيلات الحد الآمن." });
    const customers = submissions.map(item => {
      const data = item.data || {};
      return {
        id: item.id || "",
        name: pick(data, ["name", "full_name", "customer_name", "الاسم"]) || item.name || "",
        phone: pick(data, ["phone", "mobile", "mobile_number", "whatsapp", "رقم الجوال", "الجوال"]),
        car: pick(data, ["car", "vehicle", "car_type", "السيارة"]),
        created_at: item.created_at || ""
      };
    }).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    return json(200, { total: customers.length, customers });
  } catch (error) {
    return json(502, { error: error.status === 401 || error.status === 403 ? "رفض Netlify الوصول إلى بيانات النماذج. تحقق من رمز الوصول." : "تعذر جلب تسجيلات العملاء من Netlify حالياً." });
  }
}