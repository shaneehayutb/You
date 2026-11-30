/* דף פרטי הגעה אישי: directions.html?k=<קוד>
   הקוד נוצר בניהול (כרטיס הלקוחה ← "קישור פרטי הגעה"), בתוקף 60 יום.
   בלי קוד תקף — לא מוצגים קומה, דלת וקוד כניסה. */
(async function () {
  const $ = document.getElementById('app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const k = new URLSearchParams(location.search).get('k') || '';
  const logo = '<div class="d-logo"><img src="icon-512.png" alt="YOU by Shahar"></div>';
  const fail = () => { $.innerHTML = `${logo}<div class="card stack center"><h2>הקישור לא תקף</h2><p class="muted small">ייתכן שעבר זמנו. אפשר לכתוב לשחר בוואטסאפ ולקבל קישור חדש 🤍</p></div>`; };
  if (!/^[a-f0-9]{16,64}$/.test(k)) return fail();
  let r = null;
  try {
    const sb = window.supabase.createClient(SUPA_CONFIG.url, SUPA_CONFIG.anonKey, { auth: { persistSession: false } });
    const { data } = await sb.rpc('directions_by_link', { p_token: k });
    r = data;
  } catch { /* */ }
  if (!r || !r.directions) return fail();
  const d = { video: 'media/directions.mp4', ...r.directions }, q = encodeURIComponent(d.address || '');
  $.innerHTML = `${logo}
    <h1>${r.name ? `היי ${esc(r.name)}, ` : ''}איך מגיעים 🤍</h1>
    <video class="dir-video" src="${esc(d.video)}" poster="media/directions-poster.jpg" controls playsinline preload="metadata"></video>
    <div class="dir-facts">
      <p class="dir-address">${esc(d.address)}</p>
      <div class="dir-grid">
        <div><span>קומה</span><b>${esc(d.floor)}</b></div>
        <div><span>דלת</span><b>${esc(d.door)}</b></div>
        <div><span>קוד כניסה</span><b dir="ltr">${esc(d.code)}</b></div>
      </div>
    </div>
    <a class="btn block" href="https://waze.com/ul?q=${q}&navigate=yes" target="_blank" rel="noopener">ניווט ב-Waze</a>
    <a class="btn block ghost" style="margin-top:8px" href="https://maps.apple.com/?q=${q}" target="_blank" rel="noopener">ניווט במפות</a>
    <p class="tiny muted center" style="margin-top:18px">הקישור אישי בשבילך. נא לא להעביר אותו הלאה 🙏</p>`;
})();
