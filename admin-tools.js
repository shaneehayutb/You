/* ============================================================
   כלי הניהול של שחר (בתוך האפליקציה, במצב ניהול).
   נטען אחרי app.js ומשתמש באותו מצב (S, ui) ובאותן פונקציות.
   בהדגמה: נתונים לדוגמה במכשיר. במצב חי: הכול דרך השרת (API ב-live.js).
   ============================================================ */

/* ---------- עזרים ---------- */
const DAY = 864e5;
const waLink = (phone, text = '') => {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '972' + d.slice(1);
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
};
const firstName = n => String(n || '').trim().split(' ')[0];
const HEALTH_LABELS = { joints: 'מפרקים', surgery: 'ניתוח', pregnant: 'הריון' };
/** צילום: מסמנים רק מי שלא מצטלמת או רק בלי פנים (ומי שעוד לא בחרה) */
const photoBadge = p => p === 'no' ? '<span class="tag warn">🚫 לא מצטלמת</span>' : !p ? '<span class="tag">📷 עוד לא בחרה</span>' : '';
const healthBadges = h => !h ? '<span class="tag warn">אין הצהרה</span>'
  // מה שהלקוחה כתבה בעצמה מוצג במקום התגית הכללית (מפרקים / ניתוח / הריון)
  : [...(String(h.details || '').trim() ? [`<span class="tag rose">📝 ${esc(String(h.details).trim().slice(0, 80))}${String(h.details).trim().length > 80 ? '…' : ''}</span>`]
       : Object.keys(HEALTH_LABELS).filter(k => h.dance?.[k]).map(k => `<span class="tag rose">${HEALTH_LABELS[k]}</span>`)),
     h.needsCert && !h.cert ? '<span class="tag warn">חסר אישור רפואי</span>' : ''].join(' ');

/* ---------- נתוני תלמידות לדוגמה (רק בהדגמה) ---------- */
function ensureDemoStudents() {
  if (LIVE || S.students) return;
  const last = ['כהן', 'לוי', 'מזרחי', 'פרץ', 'ביטון', 'אברהם', 'פרידמן', 'שפירא', 'דהן', 'אזולאי', 'גבאי', 'חדד', 'עמר', 'סויסה'];
  const heard = ['אינסטגרם', 'חברה המליצה', 'אינסטגרם', 'אחר'];
  S.students = OTHER_NAMES.map((n, i) => {
    const prod = CONFIG.products[i % 3];
    const at = now() - (3 + ((i * 11) % 40)) * DAY;
    const remaining = [3, 1, 4, 6, 2, 8, 0, 4, 2, 5, 2, 7, 3, 1][i];
    const expiresAt = i === 8 ? now() - 5 * DAY : i === 2 ? now() + 6 * DAY : Math.max(at + prod.days * DAY, now() + 12 * DAY);
    return {
      id: 'st' + i, name: `${n} ${last[i]}`, phone: `05${2 + (i % 3)}-${String(4000000 + i * 137731).slice(0, 7)}`,
      age: 24 + ((i * 7) % 30), joinedAt: i % 5 === 0 ? now() - (2 + i) * DAY : at - 20 * DAY, heard: heard[i % 4], blocked: false, termsAt: i === 4 ? null : now() - 30 * DAY, photo: i % 6 === 1 ? 'no' : 'yes',
      attended: i % 7 === 6 ? 0 : 3 + ((i * 5) % 22), lastAt: i % 7 === 6 ? null : now() - ((i * 9) % 40) * DAY, first: i % 7 === 6,
      health: i === 11 ? null : {
        dance: { joints: i % 5 === 1, surgery: i % 6 === 3, pregnant: i === 2 },
        needsCert: i === 4 || i === 9, cert: i === 9 ? { at: now() } : null,
        validUntil: now() + (300 - i * 10) * DAY,
      },
      purchases: [{ id: 'sp' + i, name: prod.name, credits: prod.credits, remaining: Math.min(remaining, prod.credits), price: prod.price, at, expiresAt }],
    };
  });
  S.att = S.att || {};
  addDemoHistory();
  save();
}

/** היסטוריית רכישות לדוגמה (שנה אחורה, במגמת עלייה) כדי שמסך ההכנסות יראה משהו */
function addDemoHistory() {
  if (LIVE || S._hist) return;
  const names = { single: 'שיעור בודד', five: 'כרטיסיית 5', ten: 'כרטיסיית 10' };
  S.students.forEach((st, i) => {
    for (let m = 1; m <= 11; m++) {
      if ((i * 7 + m * 3) % 10 < 4 + Math.floor((11 - m) / 3)) {
        const prod = CONFIG.products[(i + m) % 3];
        const d = new Date(); d.setDate(3 + ((i * 5 + m) % 24)); d.setMonth(d.getMonth() - m);
        st.purchases.push({ id: `h${i}-${m}`, name: names[prod.id] || prod.name, productId: prod.id, credits: prod.credits, remaining: 0, price: prod.price, at: d.getTime(), expiresAt: d.getTime() + prod.days * DAY });
      }
    }
    if (i % 4 === 0) { const d = new Date(); d.setDate(2); d.setMonth(d.getMonth() - (i % 3)); st.purchases.push({ id: `m${i}`, name: '2 שיעורים (הוספה ידנית)', credits: 2, remaining: 0, price: 0, at: d.getTime(), expiresAt: d.getTime() + 30 * DAY, note: 'שילמה בביט' }); }
  });
  S._hist = true;
}

/** מי רשומה לשיעור: בחי מהשרת, בהדגמה תלמידות לדוגמה לפי מספר הרשומות */
function rosterFor(c) {
  if (LIVE) return (ui.sheet?.roster || []).map(r => ({
    id: r.user_id, bookingId: r.id, name: r.name, phone: r.phone, photo: r.photo, health: r.health, first: r.first,
    attended: r.status === 'attended' ? true : r.status === 'no_show' ? false : null,
  }));
  ensureDemoStudents();
  const idx = S.classes.indexOf(c), list = S.students.filter(s => !s.blocked);
  const out = [];
  for (let k = 0; k < Math.min(c.others, list.length); k++) out.push(list[(idx * 3 + k) % list.length]);
  const att = S.att?.[c.id] || {};
  return out.map(s => ({ ...s, first: s.first && c.start > now(), bookingId: s.id, attended: att[s.id] ?? null }));
}

/** הכנסות החודש (₪) */
function allPurchases() {
  return LIVE ? (S.adminData?.purchases || []) : [...S.purchases, ...(ensureDemoStudents(), addDemoHistory(), S.students || []).flatMap(s => s.purchases)];
}
const monthStart = (back = 0) => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() - back); return d.getTime(); };
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

/** הכנסה נטו בטווח: רכישות ששולמו פחות זיכויים שבוצעו באותו טווח (זיכוי נספר בחודש שבו נעשה) */
const refundsBetween = (all, from, to) => all.filter(p => p.refunded > 0 && p.refundedAt >= from && p.refundedAt < to).reduce((t, p) => t + p.refunded, 0);
function incomeBetween(from, to) {
  const all = allPurchases();
  return all.filter(p => p.price > 0 && p.at >= from && p.at < to).reduce((t, p) => t + p.price, 0) - refundsBetween(all, from, to);
}

/** הכנסות לפי חודש: 12 חודשים אחורה, מהישן לחדש */
function revenueByMonth() {
  const all = allPurchases();
  return Array.from({ length: 12 }, (_, k) => {
    const back = 11 - k, from = monthStart(back), to = monthStart(back - 1);
    const ps = all.filter(p => p.at >= from && p.at < to);
    const paid = ps.filter(p => p.price > 0), manual = ps.filter(p => !(p.price > 0));
    const byName = {};
    for (const p of paid) { const n = p.credits === 1 ? 'שיעור בודד' : p.name; byName[n] = (byName[n] || 0) + 1; }
    const held = heldClasses(from, to);
    const rent = held.length * studioRate();
    const fixed = Math.round(fixedFor(from));
    const refunds = refundsBetween(all, from, to);
    const total = paid.reduce((s, p) => s + p.price, 0) - refunds;
    return { refunds, from, label: MONTHS[new Date(from).getMonth()], year: new Date(from).getFullYear(),
      total, rent, fixed, held: held.length, net: total - rent - fixed, count: paid.length, byName,
      manual: manual.length, manualLessons: manual.reduce((s, p) => s + p.credits, 0) };
  });
}
/** תשלום לסטודיו על כל שיעור שהתקיים (₪) — ניתן לשינוי בהגדרות */
const studioRate = () => +(S.studioRate ?? CONFIG.studioRatePerHour ?? 130);
/** שיעורים שמשלמים עליהם לסטודיו: כל שיעור שמועדו עבר, כולל שיעורים שבוטלו (ליתר ביטחון) */
function heldClasses(from, to) {
  const list = LIVE ? (S.adminData?.classes || []) : S.classes;
  return list.filter(c => c.start >= from && c.start < to && c.start <= now());
}
/** הוצאות קבועות: חודשיות, או שנתיות שמתחלקות ל-12. נספרות מהחודש שבו נוספו */
const DEFAULT_EXPENSES = [
  { id: 'apple', name: 'Apple (חשבון מפתחת)', amount: 365, period: 'year', since: monthStart(0) },
  { id: 'claude', name: 'Claude', amount: 70, period: 'month', since: monthStart(0) },
];
const fixedExpenses = () => S.fixedExpenses || DEFAULT_EXPENSES;
const monthlyCost = e => e.period === 'year' ? e.amount / 12 : e.amount;
const fixedFor = from => fixedExpenses().filter(e => !e.since || e.since <= from).reduce((t, e) => t + monthlyCost(e), 0);
function monthRevenue() { return revenueByMonth()[11].total.toLocaleString('he-IL'); }

function students() {
  if (LIVE) return S.adminData?.students || [];
  ensureDemoStudents();
  return S.students;
}
const activeCard = s => s.purchases.filter(p => p.remaining > 0 && p.expiresAt > now()).sort((a, b) => a.expiresAt - b.expiresAt)[0];

/** מי צריכה תשומת לב: כרטיסייה נגמרת, פג תוקף, חסר אישור רפואי */
// מנויה: מנוי פעיל (או מבוטל שעוד לא הסתיים)
const subOf = s => (S.adminData?.subs || []).find(x => x.user_id === s.id && ['active', 'cancelled', 'failed'].includes(x.status) && (!x.ends_at || Date.parse(x.ends_at) > now()) && (!x.started_at || Date.parse(x.started_at) <= now()));
// לקוחה פעילה = יש לה מנוי או כרטיסייה בתוקף
const isActiveClient = s => !!(subOf(s) || activeCard(s) || (s.nextAt && isFinite(s.nextAt)));

// "דורש תשומת לב": רק מה ששחר צריכה לטפל בו — הרשמה לא גמורה (תקנון / הצהרה / אישור רפואי), ומנויה שלא הגיעה
function attention() {
  const out = [];
  for (const s of students()) {
    if (s.blocked || (s.archived && !isActiveClient(s))) continue;
    const fn = firstName(s.name), why = [];
    let msg = '';
    if (!s.termsAt) { why.push('עוד לא אישרה תקנון'); msg ||= `היי ${fn} 🤍 כדי להשלים את ההרשמה צריך רק לאשר את התקנון באפליקציה`; }
    else if (S.termsVersion && s.termsAt < S.termsVersion) { why.push('עוד לא אישרה את התקנון החדש'); msg ||= `היי ${fn} 🤍 עדכנתי את התקנון. אפשר לאשר אותו כשנכנסים לאפליקציה`; }
    if (!s.health || (s.health.validUntil && s.health.validUntil < now())) { why.push('עוד לא מילאה הצהרת בריאות'); msg ||= `היי ${fn} 🤍 לפני השיעור צריך למלא הצהרת בריאות קצרה באפליקציה`; }
    else if (s.health.needsCert && !s.health.cert) { why.push('חסר אישור רפואי'); msg ||= `היי ${fn} 🤍 רק תזכורת להעלות לאפליקציה אישור רפואי לפני השיעור הבא`; }
    if (subOf(s) && s.noShowAt && s.noShowAt > now() - 30 * DAY) { why.push(`מנויה · לא הגיעה ב-${fmtDate(s.noShowAt)}`); msg ||= `היי ${fn} 🤍 התגעגעתי אלייך בשיעור! הכול בסדר?`; }
    // חדשה בלי מנוי: הגיעה לשיעור (ניסיון) או מילאה פרטים, ועברו 3 ימים בלי מנוי ובלי שיעור קרוב
    const everSub = (S.adminData?.subs || []).some(x => x.user_id === s.id) || subOf(s);
    const nextOk = s.nextAt && isFinite(s.nextAt);
    if (!everSub && !nextOk && !s.archived && s.joinedAt > now() - 60 * DAY) {
      if (s.firstAt && isFinite(s.firstAt) && s.lastAt && s.lastAt < now() - 3 * DAY) { why.unshift(`הגיעה לשיעור ב-${fmtDate(s.lastAt)} · עוד בלי מנוי`); msg = `היי ${fn} 🤍 היה כיף שבאת! אם בא לך להמשיך, המנוי שומר לך מקום קבוע בכל שבוע. נרשמים כאן: https://shaneehayutb.github.io/You/`; }
      else if (!s.firstAt && s.joinedAt < now() - 3 * DAY) { why.unshift(`מילאה פרטים ב-${fmtDate(s.joinedAt)} · עוד בלי מנוי`); msg = `היי ${fn} 🤍 רוצה להמשיך איתנו? המנוי שומר לך מקום קבוע בכל שבוע. נרשמים כאן: https://shaneehayutb.github.io/You/`; }
    }
    if (why.length && (S.attDismissed || {})[s.id] !== why.join(' · ')) out.push({ s, why: why.join(' · '), msg });
  }
  return out;
}

/* ---------- לשונית "לקוחות" ---------- */
function adminEnsureLoaded() {
  if (LIVE && !S.adminData && !(S._adminErrAt && Date.now() - S._adminErrAt < 15e3)) refreshAdminData();
}

function vClients() {
  adminEnsureLoaded();
  // "הוסרו" — לקוחות ששחר הסירה מהרשימה (לא נמחקות; חוזרות לבד אם קונות או נרשמות)
  // מי שיש לה מנוי / כרטיסייה / שיעור קרוב — תמיד ברשימה, גם אם הוסרה בטעות
  const all = students(), removed = all.filter(s => s.archived && !isActiveClient(s)), list = all.filter(s => !removed.includes(s));
  const att = attention(), q = (ui.clientQ || '').trim();
  const loading = LIVE && !S.adminData;
  const m0 = new Date(); m0.setDate(1); m0.setHours(0, 0, 0, 0);
  const active = list.filter(s => !s.blocked && isActiveClient(s)).length;
  const fresh = list.filter(s => s.joinedAt >= m0.getTime()).length;
  const tab = ui.clientTab === 'inactive' || (ui.clientTab === 'removed' && removed.length) ? ui.clientTab : 'active';
  const nAct = list.filter(isActiveClient).length, nArch = list.length - nAct;
  // פעילות = מנוי או כרטיסייה בתוקף. בחיפוש — מחפשות בכל הלקוחות (כולל שהוסרו)
  const shown = (q ? all : tab === 'removed' ? removed : list.filter(s => tab === 'inactive' ? !isActiveClient(s) : isActiveClient(s)))
    .filter(s => !q || s.name.includes(q) || String(s.phone).replace(/\D/g, '').includes(q.replace(/\D/g, '') || '§'))
    .sort((a, b) => a.name.localeCompare(b.name, 'he'));
  return `${header('לקוחות')}
    <div class="stats">
      <div class="card center"><p class="muted small">כל הלקוחות</p><h2>${list.length}</h2></div>
      <div class="card center"><p class="muted small">פעילות</p><h2>${active}</h2></div>
      <div class="card center"><p class="muted small">חדשות החודש</p><h2>${fresh}</h2></div>
    </div>
    <button class="btn block soft" style="margin-top:14px" data-act="adBroadcast">✉️ הודעה לכל הלקוחות</button>
    ${LIVE ? (() => { intakesEnsureLoaded(); adminEnsureLoaded(); const open = (S.intakes || []).filter(intakeOpen).length;
      return `<button class="btn block soft" style="margin-top:8px" data-act="adIntakes">📝 טפסי הרשמה מהאתר${open ? ` · <b>${open} חדשים</b>` : ''}</button>`; })() : ''}

    <div class="section-title"><h2>דורש תשומת לב</h2></div>
    ${att.length ? `<div class="card" style="padding:4px 18px">${att.map(({ s, why, msg }) => `
      <div class="list-row">
        <button class="grow plain" data-act="adStudent" data-id="${s.id}"><b>${esc(s.name)}</b><p class="tiny muted">${esc(why)}</p></button>
        ${s.phone ? `<a class="btn sm ghost" href="${waLink(s.phone, msg)}" target="_blank" rel="noopener">וואטסאפ</a>` : ''}
        <button class="btn sm ghost" data-act="adAttDismiss" data-id="${s.id}" aria-label="הסרה מהרשימה: ${esc(s.name)}">✕</button>
      </div>`).join('')}</div>`
      : `<div class="card muted center small">${loading ? 'טוען…' : 'הכול בסדר, אין מה לטפל בו כרגע 🤍'}</div>`}

    <div class="section-title"><h2>כל הלקוחות</h2></div>
    <div class="row" style="gap:8px;margin-bottom:10px">
      <button class="chip ${tab === 'active' ? 'on' : ''}" data-act="adClientTab" data-v="active" aria-pressed="${tab === 'active'}">פעילות (${nAct})</button>
      <button class="chip ${tab === 'inactive' ? 'on' : ''}" data-act="adClientTab" data-v="inactive" aria-pressed="${tab === 'inactive'}">לא פעילות (${nArch})</button>
      ${removed.length ? `<button class="chip ${tab === 'removed' ? 'on' : ''}" data-act="adClientTab" data-v="removed" aria-pressed="${tab === 'removed'}">הוסרו (${removed.length})</button>` : ''}
    </div>
    <input class="input" id="cl-q" data-search="clients" value="${esc(q)}" placeholder="חיפוש לפי שם או טלפון">
    <div class="card" style="padding:2px 14px;margin-top:12px">
      ${shown.map(s => { const card = activeCard(s); return `<button class="list-row plain" data-act="adStudent" data-id="${s.id}" style="width:100%">
        <div class="grow"><b>${esc(s.name)}</b>${s.blocked ? ' <span class="tag warn">חסומה</span>' : ''}${q && s.archived ? ' <span class="tag">הוסרה</span>' : q && !isActiveClient(s) ? ' <span class="tag">לא פעילה</span>' : ''}
          <p class="tiny muted">${subOf(s) ? `מנוי · ${esc((S.subPlans || []).find(p => p.id === subOf(s).plan_id)?.name || '')}` : card ? `${card.remaining} שיעורים · עד ${fmtDate(card.expiresAt)}` : s.nextAt && isFinite(s.nextAt) ? `רשומה לשיעור ב-${fmtDate(s.nextAt)}` : 'אין מנוי או כרטיסייה'}</p></div>
        <span class="muted">‹</span></button>`; }).join('') || `<p class="muted small" style="padding:12px 0">${loading ? 'טוען…' : 'לא נמצאו לקוחות'}</p>`}
    </div>`;
}

/* ---------- גיליונות ---------- */
function shAdminClass2({ id }) {
  const c = cls(id);
  const past = c.start < now() + 60 * 60e3;
  const roster = rosterFor(c);
  const songs = c.songs || [];
  return `<div class="stack">
    <div class="row between"><div><p class="muted small">${fmtDay(c.start)} · ${fmtTime(c.start)}</p><h1>${esc(c.title)}</h1>${c.note ? `<p class="small" style="color:var(--rose-deep)">${esc(c.note)}</p>` : ''}</div>
      ${c.cancelled ? '' : `<button class="btn sm ghost" data-act="adEditClass" data-id="${c.id}">עריכה</button>`}</div>

    <div class="row between"><h3>${past ? 'נוכחות' : 'רשומות'} (${roster.length}/${c.cap})</h3>
      ${past && !c.cancelled && roster.some(r => r.attended !== true) ? `<button class="btn sm soft" data-act="adAttendAll" data-id="${c.id}">✓ כולן הגיעו</button>` : ''}</div>
    ${past && !c.cancelled && roster.length ? '<p class="tiny muted" style="margin-top:-4px">מסמנים ✓ למי שהגיעה ו-✕ למי שלא. אפשר "כולן הגיעו" ואז לתקן רק את מי שחסרה.</p>' : ''}
    <div class="card" style="padding:2px 14px;margin:0">
      ${roster.map(r => `<div class="list-row">
        <button class="grow plain" style="text-align:right" ${LIVE ? `data-act="adFile" data-id="${r.id}"` : `data-act="adStudent" data-id="${r.id}"`} aria-label="תיק לקוחה של ${esc(r.name)}"><b>${esc(r.name)}</b> <span class="muted small">‹</span><div class="tags">${r.first ? '<span class="tag first">פעם ראשונה ✨</span>' : ''}${photoBadge(r.photo)}${healthBadges(r.health)}</div></button>
        ${!past && !c.cancelled && LIVE ? `<button class="btn sm ghost" data-act="adMove" data-b="${r.bookingId}" data-u="${r.id}" data-c="${c.id}" data-k="${classKind(c)}">העברה</button>` : ''}
        ${past && !c.cancelled ? `<div class="att">
          <button class="${r.attended === true ? 'on' : ''}" data-act="adAttend" data-id="${c.id}" data-b="${r.bookingId}" data-v="1" aria-label="הגיעה">✓</button>
          <button class="${r.attended === false ? 'on no' : ''}" data-act="adAttend" data-id="${c.id}" data-b="${r.bookingId}" data-v="0" aria-label="לא הגיעה">✕</button>
        </div>` : ''}
      </div>`).join('') || '<p class="muted small" style="padding:12px 0">עוד אין רשומות</p>'}
    </div>

    ${!c.cancelled && c.start > now() - 7 * DAY ? (() => {
      adminEnsureLoaded();
      const inIds = new Set(roster.map(r => r.id));
      const opts = students().filter(x => !x.blocked && !inIds.has(x.id)).sort((a, b) => a.name.localeCompare(b.name, 'he'));
      return opts.length ? `<details class="card" style="margin:0;padding:10px 14px"><summary class="small"><b>+ רישום לקוחה לשיעור</b></summary>
        <p class="tiny muted" style="margin:6px 0">יורד לה שיעור מהכרטיסייה${c.start > now() ? ', והיא מקבלת הודעה' : ''}. ${classKind(c) === 'flex' ? 'אם אין לה שיעור לגמישות: בפעם הראשונה נרשמת כשיעור ניסיון, ואחר כך אפשר לרשום מה ששילמה לך.' : 'אם אין לה שיעורים, אפשר לרשום מה ששילמה לך (ביט או מזומן) והיא נרשמת באותה לחיצה.'}</p>
        <select class="input" id="bf-user"><option value="">בחירת לקוחה</option>${opts.map(x => {
          const left = x.purchases.filter(p => p.remaining > 0 && p.expiresAt > c.start).reduce((t, p) => t + p.remaining, 0);
          return `<option value="${x.id}">${esc(x.name)} · ${left ? `${left} בכרטיסייה` : 'אין שיעורים'}</option>`; }).join('')}</select>
        <button class="btn block soft" style="margin-top:8px" data-act="adBookFor" data-id="${c.id}">רישום לשיעור</button></details>` : '';
    })() : ''}

    ${!c.cancelled && roster.length ? `<h3>הודעה לרשומות לשיעור</h3>
    <p class="tiny muted" style="margin-top:4px">תגיע רק ל-${roster.length} הרשומות, כהודעה באפליקציה וכהתראה בטלפון. למשל: "מביאות היום מגבת קטנה 🤍"</p>
    <textarea class="input" id="cm-body" rows="2" placeholder="מה רוצה לעדכן?"></textarea>
    <button class="btn block soft" data-act="adClassMsg" data-id="${c.id}">שליחה ל-${roster.length} ${roster.length === 1 ? 'רשומה' : 'רשומות'}</button>` : ''}

${classKind(c) === 'flex' ? '' : `    <h3>🎵 השירים מהשיעור</h3>
    <p class="tiny muted" style="margin-top:4px">יופיעו לכל מי שהייתה בשיעור, ב"המסע שלי"${past ? '' : ' (אחרי השיעור)'}</p>
    ${songs.length ? `<div class="card" style="padding:2px 14px;margin:8px 0 0">${songs.map((sg, i) => `<div class="list-row">
        <span class="song-n">${i + 1}</span>
        <div class="grow"><b>${esc(sg.title)}</b>${sg.artist ? `<p class="tiny muted">${esc(sg.artist)}</p>` : ''}</div>
        <button class="btn sm ghost" data-act="adSongDel" data-id="${c.id}" data-i="${i}" aria-label="הסרת השיר">הסרה</button>
      </div>`).join('')}</div>` : ''}
    <div class="row">
      <label class="field grow"><span>שם השיר</span><input class="input" id="sg-title"></label>
      <label class="field grow"><span>אמן/ית</span><input class="input" id="sg-artist"></label>
    </div>
    <label class="field"><span>קישור לספוטיפיי (לא חובה)</span><input class="input" id="sg-url" dir="ltr" placeholder="https://open.spotify.com/track/…"></label>
    <button class="btn block soft" data-act="adSongAdd" data-id="${c.id}">+ הוספת שיר</button>`}

    ${c.cancelled ? '<div class="note warn">השיעור בוטל</div>' : c.start > now() ? `
      <button class="btn block ghost" data-act="adminCancel" data-id="${c.id}" style="color:var(--rose-deep)">ביטול השיעור (כל הרשומות יקבלו הודעה)</button>` : ''}
  </div>`;
}

function shEditClass({ id, all }) {
  const c = cls(id), d = new Date(c.start);
  return `<div class="stack">
    <h1>עריכת שיעור</h1>
    <p class="muted small">${fmtDay(c.start)} · ${fmtTime(c.start)}</p>
    <label class="field"><span>שם השיעור</span><input class="input" id="ec-title" value="${esc(c.title)}"></label>
    <label class="field"><span>הערה ללקוחות (לא חובה)</span><input class="input" id="ec-note" value="${esc(c.note || '')}" placeholder="למשל: רמת מתחילות"></label>
    <div class="row">
      <label class="field grow"><span>תאריך</span><input class="input" id="ec-date" type="date" value="${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}"></label>
      <label class="field grow"><span>שעה</span><input class="input" id="ec-time" type="time" value="${fmtTime(c.start)}"></label>
    </div>
    <label class="field"><span>מקומות</span><input class="input" id="ec-cap" type="number" value="${c.cap}"></label>
    ${c.seriesId ? `<div class="card" style="margin:0;padding:6px 14px">
      <label class="check" style="margin:6px 0"><input type="radio" name="ec-scope" value="one" ${all ? '' : 'checked'}> <span>רק השיעור של ${fmtDate(c.start)}</span></label>
      <label class="check" style="margin:6px 0"><input type="radio" name="ec-scope" value="all" ${all ? 'checked' : ''}> <span>כל השיעורים הקבועים של יום ${dayNames[d.getDay()]} ${fmtTime(c.start)}, מהתאריך הזה והלאה</span></label>
      <p class="tiny muted">"כל השיעורים" משנה שם, הערה ומקומות. שינוי של תאריך או שעה חל רק על השיעור הזה.</p>
    </div>` : '<p class="tiny muted">הרשומות יקבלו הודעה אם השעה משתנה.</p>'}
    <button class="btn block" data-act="adSaveClass" data-id="${c.id}">שמירה</button>
  </div>`;
}

function shBroadcast() {
  const n = students().filter(s => !s.blocked).length;
  return `<div class="stack">
    <h1>הודעה לכל הלקוחות</h1>
    <p class="muted small">ההודעה תופיע אצל ${n} לקוחות במסך הבית של האפליקציה.</p>
    <label class="field"><span>כותרת</span><input class="input" id="bc-title" placeholder="השבוע נרקוד עם עקבים 👠"></label>
    <label class="field"><span>ההודעה</span><textarea class="input" id="bc-body" rows="4" placeholder="תביאו נעלי עקב נוחות ובקבוק מים 🤍"></textarea></label>
    <button class="btn block" data-act="adSend">שליחה</button>
  </div>`;
}

function shStudents() {
  const q = (ui.sheet.q || '').trim();
  const list = students().filter(s => !q || s.name.includes(q) || String(s.phone).replace(/\D/g, '').includes(q.replace(/\D/g, '') || '§'))
    .sort((a, b) => a.name.localeCompare(b.name, 'he'));
  return `<div class="stack">
    <h1>תלמידות</h1>
    <input class="input" id="st-q" data-search="students" value="${esc(q)}" placeholder="חיפוש לפי שם או טלפון">
    <div class="card" style="padding:2px 14px;margin-top:12px">
      ${list.map(s => { const card = activeCard(s); return `<button class="list-row plain" data-act="adStudent" data-id="${s.id}" style="width:100%">
        <div class="grow"><b>${esc(s.name)}</b>${s.blocked ? ' <span class="tag warn">חסומה</span>' : ''}
          <p class="tiny muted">${card ? `${card.remaining} שיעורים · עד ${fmtDate(card.expiresAt)}` : 'אין כרטיסייה פעילה'}</p></div>
        <span class="muted">‹</span></button>`; }).join('') || '<p class="muted small" style="padding:12px 0">לא נמצאו תלמידות</p>'}
    </div>
  </div>`;
}

function shStudent({ id }) {
  const s = students().find(x => x.id === id);
  if (!s) return '<p class="muted">התלמידה לא נמצאה</p>';
  const h = s.health;
  return `<div class="stack">
    <div><h1>${esc(s.name)}</h1><p class="muted small">${s.age ? `בת ${s.age} · ` : ''}הצטרפה ב-${fmtDate(s.joinedAt)}${s.heard ? ` · הגיעה דרך ${esc(s.heard)}` : ''}</p></div>
    ${(() => {
      // שיעורים זמינים: כל הרכישות בתוקף שנשארו בהן שיעורים (כרטיסייה, שיעור בודד, ניסיון, הוספה ידנית)
      const act = s.purchases.filter(p => p.remaining > 0 && p.expiresAt > now()).sort((a, b) => a.expiresAt - b.expiresAt);
      const n = act.reduce((t, p) => t + p.remaining, 0), sb = subOf(s);
      return `<div class="card" style="margin:0;padding:10px 14px">
        <p class="small"><b>🎟️ שיעורים זמינים: ${n}</b>${n ? ` · ${act.map(p => `${p.remaining} עד ${fmtDate(p.expiresAt)}${p.note ? ` (${esc(p.note)})` : ''}`).join(' · ')}` : ''}</p>
        ${sb ? `<p class="small" style="margin-top:4px">🔁 ${esc((S.subPlans || []).find(p => p.id === sb.plan_id)?.name || 'מנוי')} · ${sb.status === 'active' ? 'פעיל' : sb.status === 'failed' ? 'החיוב לא עבר' : sb.ends_at ? `בוטל, פעיל עד ${fmtDate(Date.parse(sb.ends_at))}` : 'בוטל'}</p>` : ''}
      </div>`;
    })()}
    <div class="row" style="gap:8px">
      ${s.phone ? `<a class="btn sm" href="${waLink(s.phone)}" target="_blank" rel="noopener">וואטסאפ</a>` : '<span class="tiny muted">אין לה טלפון במערכת</span>'}
      <span class="small muted" dir="ltr">${esc(s.phone)}</span>
    </div>
    ${s.email && /privaterelay\.appleid\.com$/i.test(s.email) ? `<div class="note" style="margin-top:-6px">📧 המייל שלה מוסתר על ידי אפל, ולכן קבלות לא מגיעות אליה. כדאי לבקש ממנה לעדכן מייל בפרופיל באפליקציה.</div>` : ''}
    ${s.email && !/privaterelay\.appleid\.com$/i.test(s.email) ? `<div class="row" style="gap:8px;margin-top:-6px"><span class="tiny muted">מייל לקבלות:</span>
      <span class="small" dir="ltr" style="user-select:all;word-break:break-all">${esc(s.email)}</span>
      <button class="btn sm ghost" data-act="adCopy" data-v="${esc(s.email)}">העתקה</button></div>` : ''}
    ${LIVE ? `<button class="btn block soft" data-act="adFile" data-id="${s.id}">📄 תיק לקוחה: שיעורים, הצהרת בריאות ותקנון</button>` : ''}
    ${LIVE ? `<button class="btn block soft" data-act="adDirLink" data-id="${s.id}">📍 שליחת קישור לפרטי ההגעה</button>` : ''}
    <div class="row" style="gap:12px">
      <div class="card grow center" style="margin:0"><p class="muted small">שיעורים שרקדה</p><h2>${s.attended || 0}</h2></div>
      <div class="card grow center" style="margin:0"><p class="muted small">שיעור אחרון</p><h2 style="font-size:20px">${s.lastAt ? fmtDate(s.lastAt) : '—'}</h2></div>
    </div>

    <h3>צילומים</h3>
    <div class="card" style="margin:0"><div class="tags">${photoBadge(s.photo) || '<span class="tag green">📷 מאשרת צילום ושיתוף</span>'}</div>
      ${LIVE && !s.termsAt ? '<p class="tiny muted" style="margin-top:6px">עוד לא סיימה את ההרשמה (לא אישרה תקנון)</p>' : ''}
      ${LIVE && s.termsAt && S.termsVersion && s.termsAt < S.termsVersion ? '<p class="tiny muted" style="margin-top:6px">עוד לא אישרה את התקנון החדש</p>' : ''}</div>

    <h3>בריאות</h3>
    <div class="card" style="margin:0">${h ? `<div class="tags">${healthBadges(h) || '<span class="tag green">ללא הערות</span>'}</div>
      <p class="tiny muted" style="margin-top:6px">הצהרה בתוקף עד ${fmtDate(h.validUntil)}.${String(new Date(h.validUntil).getFullYear()).slice(2)}${h.cert ? ' · אישור רפואי התקבל' : ''}</p>` : '<span class="tag warn">עוד לא מילאה הצהרת בריאות</span>'}</div>

    <h3>כרטיסיות</h3>
    ${s.purchases.length ? [...s.purchases].sort((a, b) => b.at - a.at).map(p => {
      const active = p.remaining > 0 && p.expiresAt > now();
      return `<div class="card" style="margin:0">
        <div class="row between"><b>${esc(p.name)}</b>${active ? '<span class="tag green">פעילה</span>' : '<span class="tag">הסתיימה</span>'}</div>
        <p class="small muted" style="margin-top:4px">${p.remaining}/${p.credits} נותרו · בתוקף עד ${fmtDate(p.expiresAt)}</p>
        <div class="pay-box tiny" style="margin-top:6px;padding:8px 10px;border-radius:10px;background:rgba(0,0,0,.03);line-height:1.7">
          <div>📅 נקנה ב-${fmtDate(p.at)}.${String(new Date(p.at).getFullYear()).slice(2)} · ${new Date(p.at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</div>
          <div>💳 ${p.takbull ? 'שולם באפליקציה (תקבול)' : 'הוספה ידנית'}${p.price > 0 ? ` · <b>${p.price} ₪</b>` : ' · ללא תשלום'}</div>
          ${p.tx ? `<div>🧾 מס׳ עסקה בתקבול: <span dir="ltr" style="user-select:all">${esc(p.tx)}</span></div>` : ''}
          ${p.note ? `<div>📝 ${esc(p.note)}</div>` : ''}
        </div>
        ${p.refunded > 0 ? `<p class="small" style="margin-top:4px;color:var(--rose-deep)">זוכה ${p.refunded} ₪ · ${fmtDate(p.refundedAt)}</p>` : ''}
        ${p.takbull && p.price > 0 && p.refunded < p.price ? `<div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">
          <button class="btn sm ghost" data-act="adRefund" data-id="${s.id}" data-p="${p.id}">זיכוי דרך תקבול</button>
          <button class="btn sm ghost" data-act="adRefund" data-mark="1" data-id="${s.id}" data-p="${p.id}">כבר זיכיתי באתר של תקבול</button></div>` : ''}
        ${p.expiresAt > now() ? `<div class="row" style="gap:6px;margin-top:8px"><span class="tiny muted">שיעורים בכרטיסייה:</span>
          <button class="btn sm ghost" data-act="adAdjust" data-id="${s.id}" data-p="${p.id}" data-d="-1" ${p.remaining <= 0 ? 'disabled' : ''}>הורדת שיעור</button>
          <button class="btn sm ghost" data-act="adAdjust" data-id="${s.id}" data-p="${p.id}" data-d="1" ${p.remaining >= p.credits ? 'disabled' : ''}>החזרת שיעור</button></div>` : ''}
        <div class="row" style="gap:6px;margin-top:8px"><span class="tiny muted">הארכת תוקף:</span>
          ${[7, 14, 30].map(d => `<button class="btn sm ghost" data-act="adExtend" data-id="${s.id}" data-p="${p.id}" data-d="${d}">+${d} יום</button>`).join('')}</div>
      </div>`; }).join('') : '<div class="card muted center small" style="margin:0">אין כרטיסיות</div>'}

    <h3>הוספת שיעורים ידנית</h3>
    <p class="tiny muted" style="margin-top:4px">למשל כששילמה במזומן או בביט, או כמתנה. היא תקבל הודעה באפליקציה.</p>
    <div class="row">
      <label class="field grow"><span>כמה שיעורים</span><input class="input" id="gc-n" type="number" min="1" value="1"></label>
      <label class="field grow"><span>בתוקף (ימים)</span><input class="input" id="gc-days" type="number" min="1" value="30"></label>
    </div>
    <div class="row">
      <label class="field grow"><span>כמה שילמה (₪)</span><input class="input" id="gc-price" type="number" min="0" placeholder="0 = מתנה"></label>
      <label class="field grow"><span>הערה (רק את רואה)</span><input class="input" id="gc-note" placeholder="שילמה בביט"></label>
    </div>
    <p class="tiny muted" style="margin-top:-4px">הסכום ייכנס להכנסות החודש ולקובץ האקסל.</p>
    <button class="btn block soft" data-act="adGrant" data-id="${s.id}">הוספה</button>

    ${isActiveClient(s) ? `<p class="tiny muted center">יש לה מנוי, כרטיסייה או שיעור קרוב, ולכן היא ברשימת הפעילות.</p>` : `<button class="btn block soft" data-act="adArchive" data-id="${s.id}">${s.archived ? '↩︎ החזרה לרשימת הלקוחות' : 'הסרה מהרשימה'}</button>
    <p class="tiny muted center" style="margin-top:-6px">${s.archived ? 'היא ברשימת "הוסרו".' : 'היא לא נמחקת, רק עוברת ל"הוסרו". כל הפרטים שלה נשמרים.'} אם תקנה או תירשם לשיעור, תחזור לבד.</p>`}
    ${LIVE ? `<button class="btn block ghost" data-act="adMergePick" data-id="${s.id}">🔗 איחוד עם חשבון כפול שלה</button>` : ''}
    <button class="btn block ghost" data-act="adBlock" data-id="${s.id}" style="color:var(--rose-deep)">${s.blocked ? 'ביטול החסימה' : 'חסימה (לא תוכל להירשם לשיעורים)'}</button>
  </div>`;
}

/* ---------- לשונית "פרופיל" של שחר ---------- */
const NOTIFY = [
  ['booked', 'מישהי נרשמה לשיעור (שיעור בודד, ניסיון או כרטיסייה)'],
  ['cancelled', 'מישהי ביטלה הרשמה, סימנה "לא אגיע" או ביטלה מנוי'],
  ['purchase', 'מישהי קנתה (שיעור, כרטיסייה או מנוי חדש)'],
  ['newClient', 'לקוחה חדשה סיימה הרשמה'],
  ['attendance', 'תזכורת לסמן נוכחות (שעה אחרי שיעור)'],
  ['weekly', 'סיכום שבועי (יום ראשון בבוקר)'],
  ['songs', 'תזכורת להעלות שירים (4 שעות אחרי שיעור)'],
]
const notifyPrefs = () => ({ booked: true, cancelled: true, purchase: true, newClient: true, attendance: true, weekly: true, songs: false, ...(S.adminNotify || {}) });

/* ---------- טפסי הרשמה מהאתר (form.html) ---------- */
const FORM_URL = 'https://shaneehayutb.github.io/You/form.html';
function intakesEnsureLoaded(force) {
  if (!LIVE || S._intakesLoading || (S.intakes && !force)) return;
  if (!force && S._intakesErrAt && Date.now() - S._intakesErrAt < 15e3) return;
  S._intakesLoading = true;
  API.intakesLoad().then(r => { S.intakes = r; render(); if (ui.sheet?.type === 'intakes') renderSheet(); })
    .catch(() => { S._intakesErrAt = Date.now(); })
    .finally(() => { S._intakesLoading = false; });
}
const HEALTH_SHORT = ['מחלת לב / לחץ דם', 'כאב בחזה במנוחה', 'כאב בחזה ביום-יום', 'כאב בחזה במאמץ', 'סחרחורת', 'איבוד הכרה', 'אסתמה: תרופות', 'אסתמה: קוצר נשימה', 'משפחה: מחלת לב', 'משפחה: מוות פתאומי', 'פעילות רק בהשגחה', 'מחלה כרונית', 'הריון בסיכון'];
const DANCE_SHORT = { joints: 'כאב/פציעה במפרקים', surgery: 'ניתוח ב-6 חודשים', pregnant: 'הריון / אחרי לידה' };
function intakeHasUser(x) {
  const st = students(); if (!st.length) return false;
  const ph = String(x.phone || '').replace(/\D/g, '').slice(-9), em = String(x.email || '').trim().toLowerCase();
  return st.some(s => s.id === x.user_id
    || (ph.length >= 9 && String(s.phone || '').replace(/\D/g, '').slice(-9) === ph)
    || (em && String(s.email || '').trim().toLowerCase() === em));
}
const intakeOpen = x => !x.handled && !intakeHasUser(x);
function shIntakes({ id }) {
  const list = S.intakes || [];
  if (id) {
    const x = list.find(i => i.id === id); if (!x) return '<p class="muted">הטופס לא נמצא</p>';
    const yes = (x.answers || []).map((v, i) => v === true ? HEALTH_SHORT[i] : null).filter(Boolean);
    const dance = Object.entries(x.dance || {}).filter(([, v]) => v === true).map(([k]) => DANCE_SHORT[k] || k);
    const d = new Date(x.created_at);
    return `<div class="stack">
      <button class="link small" data-act="adIntakes" style="align-self:flex-start">→ חזרה לטפסים</button>
      <div><h1>${esc(x.full_name)}</h1><p class="muted small">${x.age ? `בת ${x.age} · ` : ''}מילאה ב-${fmtDate(d)}.${String(d.getFullYear()).slice(2)}</p></div>
      ${x.phone ? `<div class="row" style="gap:8px"><a class="btn sm" href="${waLink(x.phone)}" target="_blank" rel="noopener">וואטסאפ</a><span class="small muted" dir="ltr">${esc(x.phone)}</span></div>` : ''}
      ${x.email ? `<div class="row" style="gap:8px"><span class="tiny muted">מייל לקבלות:</span><span class="small" dir="ltr" style="user-select:all;word-break:break-all">${esc(x.email)}</span>
        <button class="btn sm ghost" data-act="adCopy" data-v="${esc(x.email)}">העתקה</button></div>` : ''}
      <h3>בריאות</h3>
      <div class="card" style="margin:0">
        <p class="tiny muted">הצהרת הבריאות</p>
        <div class="tags">${x.needs_cert ? '<span class="tag warn">צריך אישור רפואי</span>' : '<span class="tag green">תקינה, לא צריך אישור רפואי</span>'}
          ${yes.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
        ${dance.length ? `<p class="tiny muted" style="margin-top:10px">להתאמת התנועה</p><div class="tags">${dance.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
        ${x.details ? `<p class="tiny muted" style="margin-top:10px">מה שכתבה לך</p><p class="small">📝 ${esc(x.details)}</p>` : ''}
        ${x.parent_name ? `<p class="small" style="margin-top:6px">הסכמת הורה: ${esc(x.parent_name)}</p>` : ''}</div>
      <h3>צילומים</h3>
      <div class="card" style="margin:0"><div class="tags">${x.photo === 'no' ? '<span class="tag warn">🚫 לא מצטלמת</span>' : '<span class="tag green">📷 מאשרת צילום ושיתוף</span>'}</div></div>
      <h3>תקנון וחתימה</h3>
      <div class="card" style="margin:0"><p class="small">✓ אישרה תקנון ומדיניות פרטיות · חתמה: <b>${esc(x.signature)}</b></p></div>
      <button class="btn block ${x.handled ? 'ghost' : ''}" data-act="adIntakeDone" data-id="${x.id}" data-v="${x.handled ? 0 : 1}">${x.handled ? 'החזרה ל"חדשים"' : '✓ טיפלתי (שילמה ונרשמה)'}</button>
    </div>`;
  }
  const row = x => `<button class="list-row plain" style="width:100%;text-align:right" data-act="adIntake" data-id="${x.id}">
      <span class="grow"><b>${esc(x.full_name)}</b><span class="tiny muted" style="display:block">${fmtDate(new Date(x.created_at))}${x.age ? ` · בת ${x.age}` : ''}${x.needs_cert ? ' · <b style="color:var(--rose-deep)">צריך אישור רפואי</b>' : ''}${x.photo === 'no' ? ' · 🚫 לא מצטלמת' : ''}</span></span>
      <span class="muted">‹</span></button>`;
  // מי שכבר יש לה משתמש באפליקציה — לא כפולה ב"חדשים" (היא מופיעה ברשימת הלקוחות, והטופס בתיק שלה)
  const open = list.filter(intakeOpen), withUser = list.filter(x => !x.handled && intakeHasUser(x)), done = list.filter(x => x.handled);
  return `<div class="stack">
    <h1>טפסי הרשמה מהאתר</h1>
    <p class="small muted">למי שמגיעה לשיעור ראשון בלי האפליקציה. שולחים לה את הקישור:</p>
    <div class="row" style="gap:8px"><span class="small" dir="ltr" style="user-select:all;word-break:break-all">${FORM_URL}</span>
      <button class="btn sm ghost" data-act="adCopy" data-v="${FORM_URL}">העתקה</button></div>
    <h3>חדשים (${open.length})</h3>
    <div class="card" style="padding:4px 18px;margin:0">${open.map(row).join('') || `<p class="muted small" style="padding:12px 0">${S.intakes ? 'אין טפסים חדשים' : 'טוען…'}</p>`}</div>
    ${withUser.length ? `<details><summary class="small muted" style="padding:6px 0">כבר יש להן משתמש באפליקציה (${withUser.length})</summary><div class="card" style="padding:4px 18px;margin:0">${withUser.map(row).join('')}</div></details>` : ''}
    ${done.length ? `<details><summary class="small muted" style="padding:6px 0">טופלו (${done.length})</summary><div class="card" style="padding:4px 18px;margin:0">${done.map(row).join('')}</div></details>` : ''}
  </div>`;
}

/* ---------- רשימת משימות (במסך הניהול) ---------- */
function tasksEnsureLoaded() {
  if (!LIVE) { S.tasks = S.tasks || []; return; }
  if (!S.tasks && !S._tasksLoading && !(S._tasksErrAt && Date.now() - S._tasksErrAt < 15e3)) {
    S._tasksLoading = true;
    API.tasksLoad().then(t => { S.tasks = t; render(); })
      .catch(() => { S._tasksErrAt = Date.now(); })   // בלי לולאה: ניסיון חוזר רק אחרי 15 שניות
      .finally(() => { S._tasksLoading = false; });
  }
}
function tasksBlock() {
  tasksEnsureLoaded();
  const t = S.tasks || [], open = t.filter(x => !x.done), done = t.filter(x => x.done);
  const row = x => `<div class="list-row task ${x.done ? 'done' : ''}">
      <button class="task-check" data-act="adTaskToggle" data-id="${x.id}" aria-label="${x.done ? 'החזרה לרשימה' : 'בוצע'}">${x.done ? '✓' : ''}</button>
      <span class="grow">${esc(x.title)}</span>
      <button class="btn sm ghost" data-act="adTaskDel" data-id="${x.id}" aria-label="מחיקה">✕</button></div>`;
  return `<div class="section-title"><h2>משימות</h2></div>
    <div class="card" style="padding:4px 18px">
      ${LIVE && !S.tasks ? '<p class="muted small" style="padding:12px 0">טוען…</p>' : (open.map(row).join('') || '<p class="muted small" style="padding:12px 0">אין משימות פתוחות 🤍</p>')}
      <div class="row" style="padding:10px 0"><input class="input grow" id="task-new" placeholder="משימה חדשה" maxlength="300">
        <button class="btn sm" data-act="adTaskAdd">הוספה</button></div>
      ${done.length ? `<details><summary class="tiny muted" style="padding:6px 0">בוצעו (${done.length})</summary>${done.map(row).join('')}</details>` : ''}
    </div>`;
}
async function tasksDo(fn) {
  try { await fn(); S.tasks = await API.tasksLoad(); render(); } catch (e) { toast(errHe(e)); }
}

function vAdminProfile() {
  const d = { ...CONFIG.directions, ...(S.directions || {}) };
  const np = notifyPrefs();
  return `${header('הפרופיל שלי')}
    <div class="card row">
      <div class="avatar" style="width:52px;height:52px;font-size:22px">ש</div>
      <div class="grow"><h3>שחר שני</h3><p class="small muted">מנהלת · YOU by Shahar</p></div>
    </div>

    <div class="section-title"><h2>פרטי העסק</h2></div>
    <div class="card stack" style="margin:0">
      <label class="field"><span>וואטסאפ ללקוחות</span><input class="input" id="bz-wa" type="tel" dir="ltr" style="text-align:right" value="${esc(S.whatsapp || CONFIG.whatsapp)}"></label>
      <button class="btn block soft" data-act="adSaveWa">שמירה</button>
    </div>

    <div class="section-title"><h2>איך מגיעים</h2></div>
    <div class="card stack" style="margin:0">
      <label class="field"><span>כתובת</span><input class="input" id="dr-address" value="${esc(d.address)}"></label>
      <div class="row">
        <label class="field grow"><span>קומה</span><input class="input" id="dr-floor" value="${esc(d.floor)}"></label>
        <label class="field grow"><span>דלת</span><input class="input" id="dr-door" value="${esc(d.door)}"></label>
        <label class="field grow"><span>קוד כניסה</span><input class="input" id="dr-code" value="${esc(d.code)}" dir="ltr"></label>
      </div>
      <button class="btn block soft" data-act="adSaveDirections">שמירת פרטי ההגעה</button>
    </div>

    ${LIVE && (S.subPlans || []).length ? `<div class="section-title"><h2>מחירי המנויים</h2></div>
    <div class="card stack" style="margin:0">
      ${S.subPlans.filter(p => !p.admin_only).map(p => `<label class="field"><span>${esc(p.name)} (₪ לחודש)</span>
        <input class="input" id="sp-${p.id}" type="number" value="${p.price_ils}"></label>`).join('')}
      <p class="tiny muted">מחיר חדש חל על מנויות חדשות. מי שכבר במנוי ממשיכה במחיר שבו נרשמה.</p>
      <button class="btn block soft" data-act="adSaveSubPrices">שמירת מחירי המנויים</button>
    </div>` : ''}

    <div class="section-title"><h2>${LIVE && (S.subPlans || []).length ? 'שיעור בודד ושיעור ניסיון' : 'מחירים'}</h2></div>
    <div class="card stack" style="margin:0">
      ${CONFIG.products.map((p, i) => p.card ? '' : `<div>
        <b>${esc(p.name)}</b>
        <div class="row" style="margin-top:6px">
          <label class="field grow"><span>מחיר (₪)</span><input class="input" id="pr-price-${i}" type="number" value="${p.price}"></label>
          <label class="field grow"><span>שיעורים</span><input class="input" id="pr-credits-${i}" type="number" value="${p.credits}"></label>
          <label class="field grow"><span>תוקף (ימים)</span><input class="input" id="pr-days-${i}" type="number" value="${p.days}"></label>
        </div></div>`).join('')}
      <button class="btn block soft" data-act="adSavePrices">שמירת המחירים</button>
    </div>

    <div class="section-title"><h2>הוצאות</h2></div>
    <div class="card stack" style="margin:0">
      <label class="field"><span>תשלום לסטודיו על כל שיעור (₪)</span><input class="input" id="st-rate" type="number" value="${studioRate()}"></label>
      <p class="tiny muted">נספר על כל שיעור, בלי קשר לאורך שלו או לכמה הגיעו. כרגע גם שיעור שבוטל נספר.</p>
      <button class="btn block soft" data-act="adSaveRate">שמירה</button>
      <hr>
      <b>הוצאות קבועות</b>
      <p class="tiny muted">הוצאה שנתית מתחלקת ל-12 ויורדת כל חודש.</p>
      <div>${fixedExpenses().map(e => `<div class="list-row">
        <div class="grow"><b>${esc(e.name)}</b><p class="tiny muted">${e.amount.toLocaleString('he-IL')} ₪ ${e.period === 'year' ? `לשנה · ${Math.round(e.amount / 12)} ₪ לחודש` : 'לחודש'}</p></div>
        <button class="btn sm ghost" data-act="adExpDel" data-id="${e.id}">הסרה</button></div>`).join('') || '<p class="muted small">אין הוצאות קבועות</p>'}</div>
      <label class="field"><span>שם ההוצאה</span><input class="input" id="ex-name" placeholder="ביטוח"></label>
      <div class="row">
        <label class="field grow"><span>סכום (₪)</span><input class="input" id="ex-amount" type="number"></label>
        <label class="field grow"><span>כל</span><select class="input" id="ex-period"><option value="month">חודש</option><option value="year">שנה</option></select></label>
      </div>
      <button class="btn block soft" data-act="adExpAdd">+ הוספת הוצאה</button>
    </div>

    <div class="section-title"><h2>הטקסטים שלי</h2></div>
    <div class="card stack" style="margin:0">
      <label class="field"><span>המשפט במסך הפתיחה</span><textarea class="input" id="tx-quote" rows="3">${esc(txt('welcomeQuote'))}</textarea></label>
      <label class="field"><span>ההודעה למי שנרשמת לשיעור הראשון</span><textarea class="input" id="tx-first" rows="6">${esc(txt('firstLetter'))}</textarea></label>
      <button class="btn block soft" data-act="adSaveTexts">שמירת הטקסטים</button>
      <button class="btn block ghost" data-act="adPreviewFirst">איך זה נראה אצל הלקוחה?</button>
    </div>

    <div class="section-title"><h2>חגים · אין שיעורים</h2></div>
    ${holidaysBlock()}

    <div class="section-title"><h2>התראות אלייך</h2></div>
    <div class="card" style="padding:4px 18px;margin:0">
      ${NOTIFY.map(([k, label]) => `<div class="list-row"><span class="grow">${label}</span>
        <button class="switch ${np[k] ? 'on' : ''}" data-act="adNotify" data-k="${k}" aria-label="${label}"></button></div>`).join('')}
    </div>
    <p class="tiny muted" style="margin:8px 4px 0">ההתראות מגיעות לטלפון (באפליקציה באייפון) וגם כהודעה באפליקציה. טופס חדש מהאתר — תמיד. לא נשלחות התראות על מה שאת עושה בעצמך.</p>

    <div class="section-title"><h2>עוד</h2></div>
    <div class="card" style="padding:4px 18px;margin:0">
      <button class="list-row plain" data-act="legal" data-id="privacy" style="width:100%"><span class="grow">מדיניות פרטיות, ביטולים ותמיכה</span><span class="muted">‹</span></button>
      <button class="list-row plain" data-act="adViewClient" style="width:100%"><span class="grow">צפייה באפליקציה כמו לקוחה</span><span class="muted">‹</span></button>
      <button class="list-row plain" data-act="reset" style="width:100%"><span class="grow" style="color:var(--rose-deep)">${LIVE ? 'התנתקות' : 'איפוס ההדגמה'}</span></button>
    </div>`;
}

function shRevenue() {
  const rows = revenueByMonth();
  const sel = ui.sheet.m ?? 11, m = rows[sel], prev = rows[sel - 1];
  const partial = sel === 11;
  // החודש הנוכחי עוד לא נגמר: משווים לאותם ימים בחודש הקודם
  let prevNet = prev ? prev.net : 0;
  if (prev && partial) {
    const cut = prev.from + (now() - m.from);
    const inc = incomeBetween(prev.from, cut);
    const rent = heldClasses(prev.from, cut).length * studioRate();
    prevNet = inc - rent - prev.fixed;
  }
  const delta = prevNet > 0 ? Math.round((m.net - prevNet) / prevNet * 100) : null;
  const ils = n => `${n < 0 ? '−' : ''}${Math.abs(Math.round(n)).toLocaleString('he-IL')} ₪`;

  // גרף: עמודה = הכנסות, מחולקת לשכירות (למטה) ולמה שנשאר (למעלה)
  const max = Math.max(1, ...rows.map(r => Math.max(r.total, r.rent + r.fixed)));
  const W = 340, H = 150, top = 18, base = 128, bw = 18, step = W / 12, sc = v => (v / max) * (base - top);
  const seg = (x, y0, h, cls, round) => {
    if (h <= 0) return '';
    const y = y0 - h;
    return round && h > 5
      ? `<path class="${cls}" d="M${x} ${y0} V${y + 4} Q${x} ${y} ${x + 4} ${y} H${x + bw - 4} Q${x + bw} ${y} ${x + bw} ${y + 4} V${y0} Z"/>`
      : `<rect class="${cls}" x="${x}" y="${y}" width="${bw}" height="${h}"/>`;
  };
  const bars = rows.map((r, i) => {
    const x = i * step + (step - bw) / 2, on = i === sel;
    const cost = r.rent + r.fixed;
    const rentH = sc(Math.min(cost, r.total)), netH = sc(Math.max(0, r.net));
    const lossH = sc(Math.max(0, cost - r.total));
    return `<g class="rv-bar${on ? ' on' : ''}" data-act="adRevMonth" data-m="${i}">
      <rect x="${i * step}" y="0" width="${step}" height="${H}" fill="transparent"/>
      ${seg(x, base, rentH, 'rv-rent', !netH && !lossH)}
      ${seg(x, base - rentH - (netH ? 2 : 0), netH ? netH - 2 : 0, 'rv-net', true)}
      ${seg(x, base - rentH - (lossH ? 2 : 0), lossH ? lossH - 2 : 0, 'rv-loss', true)}
      ${i % 2 === 1 || on ? `<text x="${x + bw / 2}" y="${H - 4}" text-anchor="middle">${r.label.slice(0, 3)}</text>` : ''}
    </g>`;
  }).join('');

  return `<div class="stack">
    <h1>הכנסות</h1>
    <div class="center">
      <p class="muted small">${m.label} ${m.year}${partial ? ' · עד היום' : ''} · נשאר לך בפועל</p>
      <div class="rv-hero${m.net < 0 ? ' neg' : ''}">${ils(m.net)}</div>
      ${delta !== null ? `<p class="small ${delta >= 0 ? 'rv-up' : 'rv-down'}">${delta >= 0 ? '↑' : '↓'} ${Math.abs(delta)}% ${partial ? `מאותה תקופה ב${prev.label}` : `מ${prev.label}`}</p>` : '<p class="small muted">&nbsp;</p>'}
    </div>
    <div class="card rv-calc" style="margin:0">
      ${m.refunds ? `<div class="row between"><span>מכירות</span><b class="num">${ils(m.total + m.refunds)}</b></div>
      <div class="row between"><span>זיכויים</span><b class="num">− ${ils(m.refunds)}</b></div>` : ''}
      <div class="row between"><span>הכנסות${m.refunds ? ' נטו' : ''}</span><b class="num">${ils(m.total)}</b></div>
      <div class="row between"><span>שכירות לסטודיו <span class="tiny muted">(${m.held} ${m.held === 1 ? 'שיעור' : 'שיעורים'} × ${studioRate()} ₪)</span></span><b class="num">− ${ils(m.rent)}</b></div>
      ${m.fixed ? `<div class="row between"><span>הוצאות קבועות <span class="tiny muted">(${fixedExpenses().filter(e => !e.since || e.since <= m.from).map(e => esc(e.name.split(' (')[0])).join(', ')})</span></span><b class="num">− ${ils(m.fixed)}</b></div>` : ''}
      <div class="row between rv-total"><span>נשאר</span><b class="num">${ils(m.net)}</b></div>
    </div>
    <svg class="rv-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="הכנסות לפי חודש, מחולקות לשכירות ולמה שנשאר">
      <line x1="0" y1="${base}" x2="${W}" y2="${base}" class="rv-axis"/>
      ${bars}
    </svg>
    <div class="rv-legend"><span><i class="rv-net"></i>נשאר</span><span><i class="rv-rent"></i>הוצאות</span>${rows.some(r => r.net < 0) ? '<span><i class="rv-loss"></i>הפסד</span>' : ''}</div>
    <p class="tiny muted center" style="margin-top:0">לחצי על חודש כדי לראות פירוט</p>
    <button class="btn block ghost" data-act="adExport" data-m="${sel}">⬇︎ ייצוא ${m.label} לרואה החשבון (אקסל)</button>
    <div class="card" style="margin:0" data-act="adSales" data-m="${sel}" role="button">
      <div class="row between"><h3>${m.label}: מה נמכר</h3>${m.count || m.manual || m.refunds ? '<span class="small" style="color:var(--rose-deep)">פירוט ‹</span>' : ''}</div>
      ${m.count ? Object.entries(m.byName).map(([n, c]) => `<div class="row between small" style="margin-top:6px"><span>${esc(n)}</span><b>${c}</b></div>`).join('') : '<p class="small muted" style="margin-top:6px">לא היו מכירות</p>'}
      ${m.manual ? `<p class="tiny muted" style="margin-top:10px">ועוד ${m.manualLessons} שיעורים שהוספת ידנית (מזומן / ביט / מתנה), לא כלולים בסכום</p>` : ''}
    </div>
    <h3>כל החודשים</h3>
    <div class="card" style="padding:2px 14px;margin:0">
      ${[...rows].reverse().map((r, k) => `<button class="list-row plain${11 - k === sel ? ' rv-sel' : ''}" data-act="adRevMonth" data-m="${11 - k}" style="width:100%">
        <span class="grow">${r.label} ${r.year}<span class="tiny muted" style="display:block">הכנסות ${ils(r.total)} · הוצאות ${ils(r.rent + r.fixed)}</span></span>
        <b class="num${r.net < 0 ? ' neg' : ''}">${ils(r.net)}</b></button>`).join('')}
    </div>
  </div>`;
}

/** קובץ לרואה החשבון: כל המכירות והזיכויים בחודש (CSV שנפתח באקסל, בעברית) */
async function exportMonth(sel) {
  const m = revenueByMonth()[sel], to = monthStart(10 - sel);
  const who = {};
  for (const st of students()) for (const p of st.purchases) who[p.id] = st;
  const d = t => { const x = new Date(t); return `${pad(x.getDate())}/${pad(x.getMonth() + 1)}/${x.getFullYear()}`; };
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const all = allPurchases();
  const lines = [
    q('דוח מכירות חודשי · ' + m.label + ' ' + m.year),
    q('שאיין · שני חיות · עוסק מס׳ 212291546 · בר יהודה 17, בת ים'),
    q('הופק מהאפליקציה ב-' + d(now()) + ' · הקבלות והחשבוניות הרשמיות נמצאות במערכת תקבול'),
    '',
    ['תאריך', 'סוג', 'לקוחה', 'טלפון', 'מייל', 'מוצר', 'סכום (₪)', 'מס׳ עסקה בתקבול', 'הערה'].map(q).join(',')];
  for (const p of all.filter(p => p.at >= m.from && p.at < to).sort((a, b) => a.at - b.at))
    lines.push([d(p.at), p.takbull ? 'מכירה (תקבול)' : p.price > 0 ? 'מכירה (ידני)' : 'הוספה ידנית', who[p.id]?.name || '—', who[p.id]?.phone || '', who[p.id]?.email || '', p.credits === 1 ? 'שיעור בודד' : p.name, p.price > 0 ? p.price : 0, p.tx || '', p.note || ''].map(q).join(','));
  for (const p of all.filter(p => p.refunded > 0 && p.refundedAt >= m.from && p.refundedAt < to).sort((a, b) => a.refundedAt - b.refundedAt))
    lines.push([d(p.refundedAt), 'זיכוי', who[p.id]?.name || '—', who[p.id]?.phone || '', who[p.id]?.email || '', p.credits === 1 ? 'שיעור בודד' : p.name, -p.refunded, p.tx || '', `זיכוי על רכישה מ-${d(p.at)}`].map(q).join(','));
  lines.push('', [q('סה"כ מכירות'), '', '', '', '', '', m.total + m.refunds, '', ''].join(','));
  if (m.refunds) lines.push([q('סה"כ זיכויים'), '', '', '', '', '', -m.refunds, '', ''].join(','));
  lines.push([q('סה"כ הכנסות נטו'), '', '', '', '', '', m.total, '', ''].join(','));
  const name = `YOU-${m.year}-${pad(new Date(m.from).getMonth() + 1)}.csv`;
  const file = new File(['\ufeff' + lines.join('\r\n')], name, { type: 'text/csv' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) return await navigator.share({ files: [file], title: name });
  } catch (e) { if (e?.name === 'AbortError') return; }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
  document.body.appendChild(a); a.click(); a.remove();
}

/** פירוט המכירות בחודש: מי קנתה, מה, מתי וכמה (כולל זיכויים והוספות ידניות) */
function shSales({ m: sel }) {
  const m = revenueByMonth()[sel], to = monthStart(10 - sel);
  const who = {};
  for (const st of students()) for (const p of st.purchases) who[p.id] = st;
  const all = allPurchases();
  const sold = all.filter(p => p.at >= m.from && p.at < to).sort((a, b) => b.at - a.at);
  const refunds = all.filter(p => p.refunded > 0 && p.refundedAt >= m.from && p.refundedAt < to).sort((a, b) => b.refundedAt - a.refundedAt);
  const when = t => `${fmtDate(t)} · ${new Date(t).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`;
  const row = (p, right, sub) => { const st = who[p.id]; return `<button class="list-row plain" style="width:100%;text-align:right" ${st ? `data-act="adStudent" data-id="${st.id}"` : ''}>
      <span class="grow"><b>${esc(st?.name || 'לקוחה שמחקה את החשבון')}</b><span class="tiny muted" style="display:block">${sub}</span></span>${right}</button>`; };
  return `<div class="stack">
    <button class="link small" data-act="adRevenue" data-m="${sel}" style="align-self:flex-start">→ חזרה להכנסות</button>
    <h1>מכירות · ${m.label} ${m.year}</h1>
    <p class="small muted">${sold.filter(p => p.price > 0).length} רכישות · ${m.total + m.refunds} ₪${m.refunds ? ` · זיכויים ${m.refunds} ₪` : ''}</p>
    <div class="card" style="padding:4px 18px;margin:0">
      ${sold.length ? sold.map(p => row(p,
        p.price > 0 ? `<b class="num">${p.price} ₪</b>` : '<span class="tag">ידני</span>',
        `${esc(p.credits === 1 ? 'שיעור בודד' : p.name)} · ${when(p.at)}${p.refunded > 0 ? ` · <span style="color:var(--rose-deep)">זוכה ${p.refunded} ₪</span>` : ''}${p.note && !(p.price > 0) ? ` · ${esc(p.note)}` : ''}`)).join('')
        : '<p class="small muted center" style="padding:14px 0">לא היו מכירות החודש</p>'}
    </div>
    ${refunds.length ? `<h3>זיכויים החודש</h3><div class="card" style="padding:4px 18px;margin:0">
      ${refunds.map(p => row(p, `<b class="num" style="color:var(--rose-deep)">− ${p.refunded} ₪</b>`, `${esc(p.credits === 1 ? 'שיעור בודד' : p.name)} · זוכה ב-${when(p.refundedAt)}`)).join('')}
    </div>` : ''}
    <p class="tiny muted center">לחיצה על לקוחה פותחת את הכרטיס שלה</p>
  </div>`;
}


/* ---------- תיק לקוחה: על מה חתמה ומתי ---------- */
// העלאת מסמך לתיק לקוחה (שחר)
document.addEventListener('change', async e => {
  const inp = e.target.closest?.('input[data-admin-doc]'); if (!inp || !inp.files?.[0] || !LIVE) return;
  const uid = inp.dataset.adminDoc, file = inp.files[0];
  if (file.size > 15 * 1024 * 1024) return toast('הקובץ גדול מדי (עד 15MB)');
  toast('מעלה…');
  try {
    await API.adminUploadDoc(uid, file);
    (S.clientFile ||= {})[uid] = await API.clientFile(uid);
    if (ui.sheet?.type === 'clientFile') renderSheet();
    toast('המסמך נשמר בתיק ✓');
  } catch (err) { toast(errHe(err)); }
});
const fdt = t => { const d = new Date(t); return `${fmtDate(d)}.${String(d.getFullYear()).slice(2)} · ${d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`; };
function shClientFile({ id }) {
  const s = students().find(x => x.id === id), f = S.clientFile?.[id];
  const back = `<button class="link small" data-act="adStudent" data-id="${id}" style="align-self:flex-start">→ חזרה ל${esc(s?.name || 'לקוחה')}</button>`;
  if (!f) return `<div class="stack">${back}<p class="muted">טוען…</p></div>`;
  const { prof, hs, subs, forms } = f, books = f.books || [];
  // שיעורים: קרובים (רשומה) והיסטוריה
  const BST = { booked: 'הגיעה', attended: 'הגיעה', no_show: 'לא הגיעה', cancelled: 'ביטלה בזמן', late_cancel: 'ביטול מאוחר (נספר)', studio_cancelled: 'השיעור בוטל' };
  const pname = b => b.subscription_id ? 'מנוי' : (s?.purchases || []).find(p => p.id === b.purchase_id)?.name || (b.purchase_id ? 'כרטיסייה' : '');
  const when = b => { const d = new Date(b.classes.starts_at); return `${dayNames[d.getDay()]} ${fmtDate(d)}.${String(d.getFullYear()).slice(2)} · ${d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`; };
  const upcoming = books.filter(b => Date.parse(b.classes.starts_at) > now() && b.status === 'booked' && !b.classes.cancelled_at);
  const past = books.filter(b => !upcoming.includes(b)).reverse();
  const row = (b, st) => `<div class="list-row"><span class="grow">${esc(b.classes.title)}<span class="tiny muted" style="display:block">${when(b)}${pname(b) ? ' · ' + esc(pname(b)) : ''}</span></span><span class="small">${st}</span></div>`;
  const lessons = `<h3>רשומה לשיעורים</h3>
    <div class="card" style="padding:2px 14px;margin:0">${upcoming.map(b => row(b, `<button class="btn sm ghost" data-act="adMove" data-b="${b.id}" data-u="${id}" data-c="${b.classes.id || ''}" data-k="${b.classes.kind || ''}">העברה</button>`)).join('') || '<p class="small muted" style="padding:10px 0">לא רשומה לשיעורים קרובים</p>'}</div>
    <h3>היסטוריית שיעורים</h3>
    <div class="card" style="padding:2px 14px;margin:0">${past.map(b => row(b, Date.parse(b.classes.starts_at) > now() && b.status !== 'booked' ? esc(BST[b.status] || b.status) : b.classes.cancelled_at ? 'השיעור בוטל' : esc(BST[b.status] || b.status))).join('') || '<p class="small muted" style="padding:10px 0">עוד אין שיעורים</p>'}</div>`;
  const yn = v => v === true ? '<b style="color:var(--rose-deep)">כן</b>' : v === false ? 'לא' : (typeof v === 'string' && v.trim()) ? `<b>${esc(v)}</b>` : '—';
  // הצהרות כפולות (נשלחו כמה פעמים באותה דקה עם אותן תשובות) מוצגות פעם אחת
  const hkey = h => [String(h.signed_at).slice(0, 16), JSON.stringify(h.answers), JSON.stringify(h.dance), h.details || '', h.signature].join('|');
  const hsU = hs.filter((h, i) => hs.findIndex(x => hkey(x) === hkey(h)) === i);
  const health = hsU.map((h, i) => `<div class="card" style="margin:0">
      <div class="row between"><b>${i === 0 ? 'הצהרת בריאות' : 'הצהרה קודמת'}</b>${i === 0 && new Date(h.valid_until) > new Date() ? '<span class="tag green">בתוקף</span>' : i === 0 ? '<span class="tag">לא בתוקף</span>' : '<span class="tag">הוחלפה בחדשה</span>'}</div>
      <p class="small" style="margin-top:6px">✍️ חתמה: <b>${esc(h.signature)}</b></p>
      <p class="tiny muted">נחתמה ב-${fdt(h.signed_at)} · בתוקף עד ${fmtDate(new Date(h.valid_until))}.${String(new Date(h.valid_until).getFullYear()).slice(2)}</p>
      ${i === 0 && prof?.parent_name ? `<p class="small">הסכמת הורה: <b>${esc(prof.parent_name)}</b></p>` : ''}
      <details style="margin-top:8px"><summary class="small">כל התשובות</summary>
        <div class="tiny" style="line-height:1.8;margin-top:6px">${CONFIG.healthQuestions.map((q, k) => `<div>${q.g ? esc(q.g) + ' ' : ''}${esc(q.q)} ${yn((h.answers || [])[k])}</div>`).join('')}
        ${Object.keys(h.dance || {}).length ? `<p class="muted" style="margin-top:6px">התאמת תנועה (שאלות מהטופס הקודם):</p>${CONFIG.danceQuestions.map(q => `<div>${esc(q.q)} ${yn((h.dance || {})[q.k])}</div>`).join('')}` : ''}</div></details>
      ${h.details ? `<p class="small" style="margin-top:6px"><span class="muted">מה שכתבה לך:</span> 📝 ${esc(h.details)}</p>` : ''}
      ${h.needs_cert ? (h.cert_path ? `<p class="small" style="margin-top:6px">✓ אישור רפואי הועלה ב-${fdt(h.cert_uploaded_at)} <button class="btn sm ghost" data-act="adCertView" data-v="${esc(h.cert_path)}">לצפייה</button></p>`
        : '<p class="small" style="margin-top:6px;color:var(--rose-deep)">צריך אישור רפואי, עוד לא הועלה</p>') : ''}
    </div>`).join('') || '<div class="card muted small" style="margin:0">עוד לא מילאה הצהרת בריאות</div>';
  const tAt = prof?.terms_accepted_at && Date.parse(prof.terms_accepted_at);
  const PLAN = id => (S.subPlans || []).find(p => p.id === id)?.name || id;
  return `<div class="stack">${back}
    <h1>📄 תיק לקוחה</h1>
    <p class="muted small">${esc(prof?.full_name || s?.name || '')} · נרשמה לאפליקציה ב-${prof?.created_at ? fdt(prof.created_at) : '—'}</p>

${lessons}

    <h3>בריאות</h3>${health}

    <h3>מסמכים רפואיים</h3>
    <div class="card" style="margin:0">
      ${(f.docs || []).map((d, i) => `<div class="list-row"><span class="grow">📄 מסמך ${(f.docs.length - i)}<span class="tiny muted" style="display:block">${d.at ? 'הועלה ב-' + fdt(d.at) : ''}</span></span>
        <button class="btn sm ghost" data-act="adCertView" data-v="${esc(d.path)}">לצפייה</button></div>`).join('') || '<p class="small muted">אין מסמכים</p>'}
      <label class="btn block soft" style="margin-top:10px">+ העלאת מסמך (תמונה או PDF)<input type="file" accept="image/*,application/pdf" hidden data-admin-doc="${id}"></label>
      <p class="tiny muted" style="margin-top:6px">נשמר בתיק הפרטי שלה. רק את רואה (והיא עצמה).</p>
    </div>

    <h3>תקנון ומדיניות פרטיות</h3>
    <div class="card" style="margin:0">${tAt ? `<p class="small">✓ אישרה ב-<b>${fdt(tAt)}</b></p>
      <p class="tiny muted">${S.termsVersion ? (tAt >= S.termsVersion ? 'אישרה את התקנון החדש' : '<b style="color:var(--rose-deep)">אישרה את התקנון הקודם. עוד לא אישרה את החדש</b>') : 'התקנון שהיה בתוקף באותו יום'}</p>
      <button class="link small" data-act="legal" data-id="cancel">לקריאת התקנון ‹</button>` : '<p class="small muted">עוד לא אישרה תקנון</p>'}</div>

    <h3>צילומים</h3>
    <div class="card" style="margin:0"><p class="small">${prof?.photo_consent === 'no' ? '🚫 לא מצטלמת' : prof?.photo_consent ? '📷 מאשרת צילום ושיתוף' : 'עוד לא בחרה'}</p>
      ${prof?.photo_consent_at ? `<p class="tiny muted">נבחר ב-${fdt(prof.photo_consent_at)}</p>` : ''}</div>

    ${subs.length ? `<h3>מנוי</h3>${subs.map(x => `<div class="card" style="margin:0">
      <p class="small"><b>${esc(PLAN(x.plan_id))}</b> · ${x.price_ils}₪ לחודש</p>
      <p class="tiny muted">✓ אישרה את תנאי המנוי וחיוב חודשי אוטומטי ב-${fdt(x.created_at)}</p>
      ${x.started_at ? `<p class="tiny muted">התחיל ב-${fdt(x.started_at)}</p>` : ''}
      ${x.cancelled_at ? `<p class="tiny muted">בוטל ב-${fdt(x.cancelled_at)}${x.ends_at ? ` · פעיל עד ${fmtDate(new Date(x.ends_at))}` : ''}</p>` : ''}</div>`).join('')}` : ''}

    ${forms.length ? `<h3>טופס מהאתר</h3>${forms.map(x => `<div class="card" style="margin:0">
      <p class="small">✍️ חתמה: <b>${esc(x.signature)}</b> · ${fdt(x.created_at)}</p>
      <button class="link small" data-act="adIntake" data-id="${x.id}">לטופס המלא ‹</button></div>`).join('')}` : ''}
  </div>`;
}

// קישור פרטי הגעה: קודם רואים ובודקים, ורק אז שולחים
function shDirLink({ id, url }) {
  const s = students().find(x => x.id === id);
  const msg = `היי ${firstName(s?.name || '')} 🤍 הנה כל פרטי ההגעה לסטודיו, כולל סרטון קצר:\n${url}`;
  return `<div class="stack">
    <button class="link small" data-act="adStudent" data-id="${id}" style="align-self:flex-start">→ חזרה ל${esc(s?.name || 'לקוחה')}</button>
    <h1>📍 קישור לפרטי ההגעה</h1>
    <p class="muted small">קישור אישי ל${esc(s?.name || 'לקוחה')}, בתוקף 60 יום.</p>
    <a class="btn block soft" href="${esc(url)}" target="_blank" rel="noopener">👀 לראות את הדף שהיא תקבל</a>
    <div class="card" style="margin:0"><p class="tiny muted">ההודעה שתישלח:</p><p class="small" style="white-space:pre-wrap;word-break:break-all;margin-top:4px">${esc(msg)}</p></div>
    ${s?.phone ? `<a class="btn block" href="${waLink(s.phone, msg)}" target="_blank" rel="noopener">שליחה בוואטסאפ</a>` : '<p class="tiny muted">אין לה טלפון במערכת. אפשר להעתיק ולשלוח.</p>'}
    <button class="btn block ghost" data-act="adDirCopy" data-v="${esc(msg)}">העתקת ההודעה</button>
  </div>`;
}
// חגים: שחר מוסיפה תאריך. 30 יום לפני — השיעורים באותו יום מבוטלים אוטומטית וכל הלקוחות מקבלות הודעה
function holidaysBlock() {
  if (!LIVE) return '<div class="card muted small" style="margin:0">בהדגמה אין רשימת חגים</div>';
  if (!S.holidays && !S._holLoading && !(S._holErrAt && Date.now() - S._holErrAt < 15e3)) { S._holLoading = true; API.holidaysLoad().then(h => { S.holidays = h; render(); }).catch(() => { S._holErrAt = Date.now(); }).finally(() => { S._holLoading = false; }); }
  const list = (S.holidays || []).filter(h => h.day >= new Date().toISOString().slice(0, 10));
  const d = x => { const [y, m, dd] = x.split('-'); return `${dayNames[new Date(x + 'T12:00').getDay()]} ${+dd}.${+m}.${y.slice(2)}`; };
  return `<div class="card" style="padding:4px 18px;margin:0">
      ${list.map(h => `<div class="list-row"><span class="grow"><b>${esc(h.name)}</b><span class="tiny muted" style="display:block">${d(h.day)}${h.announced_at ? ' · הלקוחות כבר קיבלו הודעה' : ''}</span></span>
        ${h.announced_at ? '' : `<button class="btn sm ghost" data-act="adHolDel" data-v="${h.day}" aria-label="מחיקת ${esc(h.name)}">מחיקה</button>`}</div>`).join('') || '<p class="small muted" style="padding:10px 0">אין חגים ברשימה</p>'}
    </div>
    <div class="row" style="gap:8px;margin-top:10px">
      <label class="field grow"><span>תאריך</span><input class="input" id="hol-day" type="date"></label>
      <label class="field grow"><span>שם החג</span><input class="input" id="hol-name" placeholder="חנוכה"></label>
    </div>
    <button class="btn block soft" data-act="adHolAdd">+ הוספת חג</button>
    <p class="tiny muted" style="margin-top:6px">30 יום לפני החג, השיעורים באותו יום מתבטלים לבד, וכל הלקוחות מקבלות הודעה. חג שכבר הודיעו עליו אי אפשר למחוק.</p>`;
}

// העברת לקוחה לשיעור אחר: שיעורים עתידיים מאותו סוג, עם מקום
function shMoveBooking({ bookingId, userId, fromClass, kind }) {
  const s = students().find(x => x.id === userId);
  const opts = S.classes.filter(c => c.start > now() && !c.cancelled && c.id !== fromClass && (!kind || classKind(c) === kind)).slice(0, 16);
  return `<div class="stack">
    <h1>🔄 העברה לשיעור אחר</h1>
    <p class="muted small">${esc(s?.name || 'הלקוחה')} · בוחרים שיעור, והיא תקבל הודעה שהשיעור שלה הועבר.</p>
    <div class="card" style="padding:2px 14px;margin:0">${opts.map(c => { const left = spotsLeft(c); return `<button class="list-row plain" style="width:100%;text-align:right" ${left > 0 ? `data-act="adMoveTo" data-b="${bookingId}" data-u="${userId}" data-id="${c.id}"` : 'disabled'}>
      <span class="grow"><b>${fmtDay(c.start)} · ${fmtTime(c.start)}</b><span class="tiny muted" style="display:block">${esc(c.title)} · ${left > 0 ? `נשארו ${left} מקומות` : 'מלא'}</span></span><span class="muted">‹</span></button>`; }).join('') || '<p class="small muted" style="padding:10px 0">אין שיעורים מתאימים</p>'}</div>
  </div>`;
}
// איחוד חשבונות כפולים: בחירת החשבון השני, ואז מסך אישור (שום דבר לא קורה בלי אישור של שחר)
const mergeWeight = s => (s.purchases || []).length * 3 + (s.attended || 0) * 2 + (s.termsAt ? 1 : 0) + (s.health ? 1 : 0) + (subOf(s) ? 5 : 0);
const digits9 = p => String(p || '').replace(/\D/g, '').slice(-9);
function mergeSummary(s) {
  const sub = subOf(s), plan = sub && (S.subPlans || []).find(p => p.id === sub.plan_id);
  return `<b>${esc(s.name)}</b>
    <p class="tiny muted">${[s.phone ? 'טלפון ' + esc(s.phone) : 'בלי טלפון', s.apple ? 'Apple (מייל מוסתר)' : s.email ? esc(s.email) : 'בלי מייל'].join(' · ')}</p>
    <p class="tiny muted">נפתח ב-${fmtDate(s.joinedAt)} · ${(s.purchases || []).length} רכישות · ${s.attended || 0} שיעורים${plan ? ` · מנוי ${esc(plan.name)}` : ''}</p>
    <p class="tiny muted">${s.termsAt ? 'תקנון ✓' : 'בלי תקנון'} · ${s.health ? 'הצהרה ✓' : 'בלי הצהרה'}</p>`;
}
function shMergePick({ id }) {
  const s = students().find(x => x.id === id);
  if (!s) return '<p class="muted">לא נמצאה</p>';
  const empty = x => !x.termsAt && !x.health && !(x.purchases || []).length && !x.attended;
  const likely = x => (digits9(x.phone) && digits9(x.phone) === digits9(s.phone)) || (x.email && !x.apple && x.email.toLowerCase() === (s.email || '').toLowerCase()) || empty(x) !== empty(s) && (empty(x) || empty(s)) && Math.abs(x.joinedAt - s.joinedAt) < 45 * DAY;
  const others = students().filter(x => x.id !== id && !x.blocked).sort((a, b) => (likely(b) - likely(a)) || a.name.localeCompare(b.name, 'he'));
  const row = x => { const [keep, dup] = mergeWeight(x) > mergeWeight(s) ? [x.id, s.id] : [s.id, x.id];
    return `<button class="list-row plain" style="width:100%;text-align:right" data-act="adMergeSel" data-keep="${keep}" data-dup="${dup}">
      <span class="grow"><b>${esc(x.name)}</b><span class="tiny muted" style="display:block">${x.phone ? esc(x.phone) + ' · ' : ''}נפתח ב-${fmtDate(x.joinedAt)}${empty(x) ? ' · חשבון ריק' : ''}</span></span><span class="muted">‹</span></button>`; };
  const top = others.filter(likely), rest = others.filter(x => !likely(x));
  return `<div class="stack">
    <h1>🔗 איחוד חשבונות</h1>
    <p class="muted small">ל${esc(s.name)} יש עוד חשבון? בוחרים אותו, ובמסך הבא תראי בדיוק מה יקרה לפני שמאשרים.</p>
    ${top.length ? `<h3>אולי זו היא</h3><div class="card" style="padding:2px 14px;margin:0">${top.map(row).join('')}</div>` : ''}
    <h3>${top.length ? 'שאר הלקוחות' : 'כל הלקוחות'}</h3>
    <div class="card" style="padding:2px 14px;margin:0">${rest.map(row).join('') || '<p class="small muted" style="padding:10px 0">אין</p>'}</div>
  </div>`;
}
function shMergeConfirm({ keep, dup }) {
  const k = students().find(x => x.id === keep), d = students().find(x => x.id === dup);
  if (!k || !d) return '<p class="muted">אחד החשבונות לא נמצא</p>';
  return `<div class="stack">
    <button class="link small" data-act="adMergePick" data-id="${keep}" style="align-self:flex-start">→ חזרה</button>
    <h1>לאחד את החשבונות?</h1>
    <div class="card" style="margin:0"><p class="tiny muted">✓ החשבון שנשאר</p>${mergeSummary(k)}</div>
    <div class="card" style="margin:0;opacity:.75"><p class="tiny muted">✕ החשבון שיימחק</p>${mergeSummary(d)}</div>
    <button class="link small" data-act="adMergeSel" data-keep="${dup}" data-dup="${keep}">להשאיר דווקא את השני ⇅</button>
    <div class="card" style="margin:0">
      <p class="small">• כל הרכישות, השיעורים, המנוי, ההצהרה וההודעות עוברים לחשבון שנשאר.</p>
      <p class="small">• היא תוכל להיכנס בכל דרך שנכנסה בעבר (Apple / Google / מייל), ותגיע לאותו חשבון.</p>
      <p class="small">• פרטים שחסרים בחשבון שנשאר (טלפון, מייל, שם בעברית) נלקחים מהשני.</p>
      <p class="small muted">אי אפשר לבטל את האיחוד אחרי שמאשרים.</p>
    </div>
    <button class="btn block rose" data-act="adMergeGo" data-keep="${keep}" data-dup="${dup}">כן, לאחד</button>
    <button class="btn block ghost" data-act="adStudent" data-id="${keep}">ביטול</button>
  </div>`;
}
window.EXTRA_SHEETS = { mergePick: shMergePick, mergeConfirm: shMergeConfirm, moveBooking: shMoveBooking, intakes: shIntakes, dirLink: shDirLink, clientFile: shClientFile, sales: shSales, revenue: shRevenue, adminClass: shAdminClass2, editClass: shEditClass, broadcast: shBroadcast, students: shStudents, student: shStudent };

/* ---------- פעולות ---------- */
const reopen = () => { renderSheet(); render(); };
// פעולת ניהול: מאשרות מיד, והנתונים מתרעננים ברקע (בלי לחכות)
async function afterLive(p, msg) {
  if (busy) return; busy = true;
  try { await p(); }
  catch (e) { busy = false; return toast(errHe(e)); }
  busy = false;
  if (msg) toast(msg);
  renderSheet();
  API.sync().then(() => render()).catch(() => {});   // כולל רענון נתוני הניהול
}
// רענון נתוני הניהול ברקע — פעם אחת בכל רגע נתון
function refreshAdminData() {
  if (!LIVE) return;
  if (S._adminLoading) return S._adminLoadP;
  S._adminLoading = true;
  S._adminLoadP = API.adminLoad().then(d => {
    S.adminData = d; render();
    // לא מרעננים חלון פתוח בזמן שמקלידים בו
    const a = document.activeElement;
    if (ui.sheet && !(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.closest('.sheet'))) renderSheet();
  }).catch(e => {
    // בלי אינטרנט / תקלה: הודעה אחת, וניסיון חוזר רק אחרי 15 שניות (לא לולאה)
    if (!S._adminErrAt || Date.now() - S._adminErrAt > 15e3) toast(errHe(e));
    S._adminErrAt = Date.now();
  }).finally(() => { S._adminLoading = false; });
  return S._adminLoadP;
}

document.addEventListener('input', e => {
  if (e.target.dataset.search === 'clients') {
    ui.clientQ = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const el = document.getElementById('cl-q'); el.focus(); el.setSelectionRange(pos, pos);
    return;
  }
  if (e.target.dataset.search === 'students') {
    ui.sheet.q = e.target.value;
    const pos = e.target.selectionStart;
    renderSheet();
    const el = document.getElementById('st-q'); el.focus(); el.setSelectionRange(pos, pos);
  }
});

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || !el.dataset.act.startsWith('ad') || el.dataset.act === 'adminClass' || el.dataset.act === 'adminCancel' || el.dataset.act === 'admin') return;
  const act = el.dataset.act, id = el.dataset.id;

  switch (act) {
    case 'adBroadcast': return openSheet({ type: 'broadcast' });
    case 'adRevenue': return openSheet({ type: 'revenue', ...(el.dataset.m != null ? { m: +el.dataset.m } : {}) });
    case 'adExport': return exportMonth(+el.dataset.m);
    case 'adSales': return openSheet({ type: 'sales', m: +el.dataset.m });
    case 'adRevMonth': ui.sheet.m = +el.dataset.m; return renderSheet();
    case 'adStudents': return openSheet({ type: 'students' });
    case 'adStudent': return openSheet({ type: 'student', id });
    case 'adEditClass': return openSheet({ type: 'editClass', id });
    case 'adEditSeries': {
      // עריכת שיעור קבוע: נפתח השיעור הקרוב בסדרה, עם "כל השיעורים" מסומן
      const next = S.classes.filter(c => c.seriesId === id && c.start > now() && !c.cancelled).sort((a, b) => a.start - b.start)[0];
      if (!next) return toast('אין שיעור קרוב בסדרה הזו לעריכה');
      return openSheet({ type: 'editClass', id: next.id, all: true });
    }

    case 'adAttend': {
      const v = el.dataset.v === '1', b = el.dataset.b;
      const who = rosterFor(cls(id)).find(x => String(x.bookingId) === String(b));   // אותו מבנה כמו ברשימה שעל המסך
      // סימון "לא הגיעה" — שאלה אם לשלוח לה וואטסאפ
      const askWa = () => {
        if (v || !who?.phone || who.attended === false) return;
        if (confirm(`לשלוח ל${who.name} הודעה בוואטסאפ?`)) {
          window.open(waLink(who.phone, `היי ${firstName(who.name)} 🤍 התגעגעתי אלייך היום בשיעור! הכול בסדר?`), '_blank');
        }
      };
      if (LIVE) return API.markAttendance(b, v).then(() => API.classRoster(id)).then(r => { ui.sheet.roster = r; renderSheet(); askWa(); refreshAdminData(); }).catch(err => toast(errHe(err)));
      S.att = S.att || {}; S.att[id] = S.att[id] || {};
      S.att[id][b] = S.att[id][b] === v ? null : v;
      save(); return renderSheet();
    }

    case 'adClassMsg': {
      const body = val('cm-body'), c = cls(id);
      if (body.length < 2) return toast('מה רוצה לכתוב?');
      const title = `עדכון לשיעור ${c.title} · ${fmtDay(c.start)}`;
      if (LIVE) return liveDo(() => API.classMessage(id, title, body), n => `ההודעה נשלחה ל-${n} ${n === 1 ? 'רשומה' : 'רשומות'} 🤍`, false).then(() => renderSheet());
      return toast(`ההודעה נשלחה ל-${rosterFor(c).length} רשומות 🤍`);
    }
    case 'adAttendAll': {
      const rows = rosterFor(cls(id)).filter(r => r.attended !== true);
      if (LIVE) return Promise.all(rows.map(r => API.markAttendance(r.bookingId, true))).then(() => API.classRoster(id))
        .then(r => { ui.sheet.roster = r; renderSheet(); toast('סומן: כולן הגיעו ✓'); refreshAdminData(); }).catch(err => toast(errHe(err)));
      S.att = S.att || {}; S.att[id] = S.att[id] || {};
      for (const r of rows) S.att[id][r.bookingId] = true;
      save(); renderSheet(); return toast('סומן: כולן הגיעו ✓');
    }

    case 'adSongAdd': {
      const c = cls(id), title = val('sg-title'), artist = val('sg-artist');
      if (!title) return toast('מה שם השיר?');
      const songs = [...(c.songs || []), { title, artist, url: val('sg-url') || spotifySearch(title, artist) }];
      if (LIVE) return liveDo(() => API.saveSongs(id, songs), 'השיר נוסף 🎶', false, () => { const cc = cls(id); if (cc) cc.songs = songs; }).then(() => openSheet({ ...ui.sheet }));
      c.songs = songs; save(); reopen();
      return toast('השיר נוסף 🎶');
    }
    case 'adSongDel': {
      const c = cls(id), songs = (c.songs || []).filter((_, i) => i !== +el.dataset.i);
      if (LIVE) return liveDo(() => API.saveSongs(id, songs), 'השיר הוסר', false, () => { const cc = cls(id); if (cc) cc.songs = songs; }).then(() => openSheet({ ...ui.sheet }));
      c.songs = songs; save(); return reopen();
    }

    case 'adSaveClass': {
      const c = cls(id), title = val('ec-title'), note = val('ec-note'), date = val('ec-date'), time = val('ec-time'), cap = +val('ec-cap');
      const all = document.querySelector('input[name=ec-scope]:checked')?.value === 'all';
      if (!title || !date || !time || !cap) return toast('חסרים פרטים');
      const start = new Date(`${date}T${time}`).getTime();
      if (cap < c.cap - spotsLeft(c)) return toast('כבר רשומות יותר נשים ממספר המקומות הזה');
      if (LIVE) return liveDo(() => API.updateClass(id, { title, note, start, cap, all }), all ? 'כל השיעורים הקבועים עודכנו' : 'השיעור עודכן');
      const moved = start !== c.start;
      if (all && c.seriesId) S.classes.filter(k => k.seriesId === c.seriesId && k.start > c.start && !k.cancelled).forEach(k => Object.assign(k, { title, note, cap }));
      Object.assign(c, { title, note, start, cap });
      S.classes.sort((a, b) => a.start - b.start);
      if (moved && myBooking(c)) S.notices.unshift({ id: uid(), title: `השיעור ${title} הוזז`, text: `השיעור עבר ל${fmtDay(start)} בשעה ${fmtTime(start)}. ההרשמה שלך נשמרה 🤍`, read: false });
      save(); closeSheet(); render();
      return toast(moved ? 'השיעור עודכן · הרשומות קיבלו הודעה' : 'השיעור עודכן');
    }

    case 'adSend': {
      const title = val('bc-title'), body = val('bc-body');
      if (!title || !body) return toast('חסרים כותרת או הודעה');
      if (LIVE) return liveDo(() => API.broadcast(title, body), n => `ההודעה נשלחה ל-${n} תלמידות 🤍`);
      const n = students().filter(s => !s.blocked).length;
      S.notices.unshift({ id: uid(), title, text: body, read: false });
      save(); closeSheet(); render();
      return toast(`ההודעה נשלחה ל-${n} תלמידות 🤍`);
    }

    case 'adGrant': {
      const n = +val('gc-n'), days = +val('gc-days'), note = val('gc-note'), price = Math.round(+val('gc-price') || 0);
      if (!(n > 0) || !(days > 0)) return toast('בדקי את מספר השיעורים והתוקף');
      if (price < 0) return toast('בדקי את הסכום');
      if (LIVE) return afterLive(() => API.grantCredits(id, n, days, note, price), `נוספו ${n} שיעורים 🤍`);
      const s = students().find(x => x.id === id);
      s.purchases.push({ id: uid(), name: n === 1 ? 'שיעור (הוספה ידנית)' : `${n} שיעורים (הוספה ידנית)`, credits: n, remaining: n, price, at: now(), expiresAt: now() + days * DAY, note });
      save(); renderSheet(); render();
      return toast(`נוספו ל${firstName(s.name)} ${n} שיעורים 🤍`);
    }
    case 'adRefund': {
      const pid = el.dataset.p;
      const p = students().find(x => x.id === id).purchases.find(x => x.id === pid);
      const left = p.price - (p.refunded || 0);
      const mark = el.dataset.mark === '1';
      // ביטול בתוך 14 יום: המחיר פחות דמי ביטול (5% או 100 ₪, הנמוך מביניהם)
      const net = Math.round((p.price - Math.min(p.price * 0.05, 100)) * 100) / 100;
      const def = !p.refunded && !mark ? net : left;
      const v = prompt(mark ? `כמה זיכית באתר של תקבול? (עד ${left} ₪)\nהאפליקציה רק תעדכן את ההכנסות, בלי לזכות שוב.` : `סכום הזיכוי בשקלים (עד ${left} ₪).\nביטול בתוך 14 יום: ${net} ₪ (אחרי דמי ביטול). זיכוי מלא: ${left}.`, String(def));
      if (v == null) return;
      const amount = Math.round(+String(v).replace(/[^\d.]/g, '') * 100) / 100;
      if (!(amount > 0) || amount > left) return toast(`הסכום צריך להיות בין 1 ל-${left} ₪`);
      if (!confirm(mark ? `לסמן זיכוי של ${amount} ₪?\nהשיעורים שנשארו בכרטיסייה יבוטלו, והיא תקבל הודעה.` : `לזכות ${amount} ₪ בכרטיס האשראי של הלקוחה?\nהשיעורים שנשארו בכרטיסייה יבוטלו, והיא תקבל הודעה.`)) return;
      if (!LIVE) { p.refunded = (p.refunded || 0) + amount; p.refundedAt = now(); p.remaining = 0; save(); renderSheet(); render(); return toast(`זוכו ${amount} ₪`); }
      return afterLive(() => mark ? API.markRefunded(pid, amount) : API.refund(pid, amount), mark ? `סומן זיכוי של ${amount} ₪ ✓` : `זוכו ${amount} ₪ ✓`);
    }
    case 'adCopy': {
      const v = el.dataset.v || '';
      return (navigator.clipboard?.writeText(v) || Promise.reject()).then(() => toast('הועתק ✓'), () => toast(v));
    }
    case 'adIntakes': intakesEnsureLoaded(true); return openSheet({ type: 'intakes' });
    case 'adIntake': return openSheet({ type: 'intakes', id });
    case 'adFile': {
      if (!LIVE) return toast('בתצוגת הדגמה אין תיק לקוחה');
      openSheet({ type: 'clientFile', id });
      API.clientFile(id).then(r => { (S.clientFile ||= {})[id] = r; if (ui.sheet?.type === 'clientFile') renderSheet(); })
        .catch(e => toast(errHe(e)));
      return;
    }
    case 'adCertView': {
      const w = window.open('', '_blank');
      API.certUrl(el.dataset.v).then(u => { if (w) w.location = u; else location.href = u; }).catch(e => { w?.close(); toast(errHe(e)); });
      return;
    }
    case 'adIntakeDone': {
      const v = el.dataset.v === '1', x = (S.intakes || []).find(i => i.id === id);
      return API.intakeHandled(id, v).then(() => { if (x) x.handled = v; render(); openSheet({ type: 'intakes' }); toast(v ? 'סומן כטופל ✓' : 'הוחזר לחדשים'); }).catch(err => toast(errHe(err)));
    }
    case 'adAdjust': {
      const d = +el.dataset.d, pid = el.dataset.p;
      if (d < 0 && !confirm('להוריד שיעור אחד מהכרטיסייה?')) return;
      if (LIVE) return afterLive(() => API.adjustRemaining(pid, d), d < 0 ? 'ירד שיעור מהכרטיסייה' : 'השיעור הוחזר לכרטיסייה');
      const p = students().find(x => x.id === id).purchases.find(x => x.id === pid);
      p.remaining = Math.min(p.credits, Math.max(0, p.remaining + d));
      save(); renderSheet(); render();
      return toast(d < 0 ? 'ירד שיעור מהכרטיסייה' : 'השיעור הוחזר לכרטיסייה');
    }
    case 'adBookFor': {
      const uidSel = document.getElementById('bf-user')?.value;
      if (!uidSel) return toast('בחרי לקוחה');
      const s = students().find(x => x.id === uidSel);
      if (!confirm(`לרשום את ${s ? s.name : 'הלקוחה'} לשיעור? יורד לה שיעור מהכרטיסייה`)) return;
      if (LIVE) return (async () => {
        const refresh = async () => { API.classRoster(id).then(r => { if (ui.sheet?.id === id) { ui.sheet.roster = r; renderSheet(); } }).catch(() => {}); refreshAdminData(); };
        try { await API.bookFor(uidSel, id); await refresh(); return toast('נרשמה לשיעור 🤍'); }
        catch (e) {
          const m = String(e?.message || '');
          if (!m.includes('client_no_credits')) return toast(errHe(e));
          const nm = s ? s.name : 'לקוחה', money = v => Math.max(0, Math.round(+String(v).replace(/[^\d.]/g, '') || 0));
          // גמישות, פעם ראשונה → שיעור ניסיון גמישות
          if (classKind(cls(id) || {}) === 'flex') {
            const v = prompt(`ל${nm} אין שיעור לגמישות.\nלרשום אותה כשיעור ניסיון גמישות? (פעם אחת לכל לקוחה)\n\nכמה שילמה? (₪)`, String(product('trial_flex')?.price ?? 60));
            if (v == null) return;
            try { await API.adminBookTrial(uidSel, id, money(v)); await refresh(); return toast('נרשמה לשיעור ניסיון גמישות 🤍'); }
            catch (e2) { if (!String(e2?.message || '').includes('client_trial_used')) return toast(errHe(e2)); }
          }
          // שילמה לשחר (ביט / מזומן) → מוסיפים שיעור אחד ונרשמת, בלחיצה אחת
          const v2 = prompt(`ל${nm} אין שיעור${classKind(cls(id) || {}) === 'flex' ? ' (וכבר עשתה שיעור ניסיון)' : ''}.\nשילמה לך בביט או במזומן? מוסיפים לה שיעור אחד ורושמים אותה.\n\nכמה שילמה? (₪)`, String(product('single')?.price ?? 75));
          if (v2 == null) return;
          try { await API.grantCredits(uidSel, 1, 30, 'שילמה לשחר ונרשמה', money(v2)); }
          catch (e3) { return toast(errHe(e3)); }
          try { await API.bookFor(uidSel, id); await refresh(); return toast('נוסף שיעור ונרשמה 🤍'); }
          catch (e4) { await refresh(); return toast(`השיעור נוסף לה, אבל ההרשמה לא עברה: ${errHe(e4)}`); }
        }
      })();
      return toast('בהדגמה: נרשמה לשיעור 🤍');
    }
    case 'adExtend': {
      const d = +el.dataset.d, pid = el.dataset.p;
      if (LIVE) return afterLive(() => API.extendPurchase(pid, d), `התוקף הוארך ב-${d} יום`);
      const p = students().find(x => x.id === id).purchases.find(x => x.id === pid);
      p.expiresAt = Math.max(p.expiresAt, now()) + d * DAY;
      save(); renderSheet(); render();
      return toast(`התוקף הוארך עד ${fmtDate(p.expiresAt)}`);
    }
    case 'adDirLink': {
      const s = students().find(x => x.id === id); if (!s) return;
      return API.directionsLink(id).then(t => openSheet({ type: 'dirLink', id, url: `https://shaneehayutb.github.io/You/directions.html?k=${t}` }))
        .catch(e => toast(errHe(e)));
    }
    case 'adDirCopy': { const v = el.dataset.v || ''; return (navigator.clipboard?.writeText(v) || Promise.reject()).then(() => toast('הועתק ✓'), () => toast(v)); }
    case 'adMergePick': return openSheet({ type: 'mergePick', id });
    case 'adMergeSel': return openSheet({ type: 'mergeConfirm', keep: el.dataset.keep, dup: el.dataset.dup });
    case 'adMergeGo': {
      const keep = el.dataset.keep, dup = el.dataset.dup, k = students().find(x => x.id === keep);
      if (!confirm(`לאחד סופית? כל הנתונים יעברו ל${k?.name || 'החשבון שנשאר'}, והחשבון השני יימחק.`)) return;
      return afterLive(() => API.mergeClients(keep, dup), 'החשבונות אוחדו ✓').then(() => {
        if (S.adminData) S.adminData.students = (S.adminData.students || []).filter(x => x.id !== dup);
        refreshAdminData()?.then?.(() => { if (ui.sheet?.type === 'student') renderSheet(); });
        openSheet({ type: 'student', id: keep });
      });
    }
    case 'adMove': return openSheet({ type: 'moveBooking', bookingId: el.dataset.b, userId: el.dataset.u, fromClass: el.dataset.c, kind: el.dataset.k });
    case 'adMoveTo': {
      const c = cls(id), s = students().find(x => x.id === el.dataset.u);
      if (!confirm(`להעביר את ${s?.name || 'הלקוחה'} ל${c.title} ב${fmtDay(c.start)} בשעה ${fmtTime(c.start)}?`)) return;
      const uid_ = el.dataset.u;
      return afterLive(() => API.moveBooking(el.dataset.b, id), 'הועברה ✓ היא קיבלה הודעה 🤍').then(async () => {
        (S.clientFile ||= {})[uid_] = await API.clientFile(uid_).catch(() => S.clientFile?.[uid_]);
        openSheet({ type: 'clientFile', id: uid_ });
      });
    }
    case 'adHolAdd': {
      const day = document.getElementById('hol-day')?.value, name = (document.getElementById('hol-name')?.value || '').trim();
      if (!day) return toast('בחרי תאריך');
      if (name.length < 2) return toast('מה שם החג?');
      if (day < new Date().toISOString().slice(0, 10)) return toast('התאריך כבר עבר');
      return API.holidayAdd(day, name).then(async () => { S.holidays = await API.holidaysLoad(); render(); toast('החג נוסף 🤍'); })
        .catch(e => toast(String(e?.message || '').includes('duplicate') ? 'כבר יש חג בתאריך הזה' : errHe(e)));
    }
    case 'adHolDel': {
      if (!confirm('למחוק את החג מהרשימה?')) return;
      return API.holidayDel(el.dataset.v).then(async () => { S.holidays = await API.holidaysLoad(); render(); toast('נמחק'); }).catch(e => toast(errHe(e)));
    }
    case 'adAttDismiss': {
      const it = attention().find(x => x.s.id === id); if (!it) return;
      const prev = S.attDismissed || {};
      S.attDismissed = { ...prev, [id]: it.why };
      render(); toast('הוסרה מהרשימה 🤍');
      if (LIVE) API.saveSettings({ attention_dismissed: S.attDismissed }).catch(err => { S.attDismissed = prev; render(); toast(errHe(err)); });
      else save();
      return;
    }
    case 'adClientTab': { ui.clientTab = el.dataset.v; return render(); }
    case 'adArchive': {
      const s = students().find(x => x.id === id); if (!s) return;
      const to = !s.archived;
      if (to && !confirm(`להסיר את ${s.name} מהרשימה? היא לא נמחקת, ואפשר להחזיר אותה בכל רגע.`)) return;
      const done = () => { closeSheet(); render(); };
      if (LIVE) return afterLive(() => API.setArchived(id, to), to ? 'הוסרה מהרשימה' : 'חזרה לרשימה 🤍').then(done);
      s.archived = to; save(); done();
      return toast(to ? 'הוסרה מהרשימה' : 'חזרה לרשימה 🤍');
    }
    case 'adBlock': {
      const s = students().find(x => x.id === id);
      if (!s.blocked && !confirm(`לחסום את ${s.name}? היא לא תוכל להירשם לשיעורים חדשים.`)) return;
      if (LIVE) return afterLive(() => API.setBlocked(id, !s.blocked), s.blocked ? 'החסימה בוטלה' : 'התלמידה נחסמה');
      s.blocked = !s.blocked; save(); renderSheet(); render();
      return toast(s.blocked ? 'התלמידה נחסמה' : 'החסימה בוטלה');
    }

    case 'adSavePrices': {
      const list = CONFIG.products.map((p, i) => ({ ...p, price: +val(`pr-price-${i}`) || p.price, credits: +val(`pr-credits-${i}`) || p.credits, days: +val(`pr-days-${i}`) || p.days }));
      if (LIVE) return liveDo(() => API.saveProducts(list), 'המחירים עודכנו');
      applyProducts(list); S.productsOverride = list; save(); closeSheet(); render();
      return toast('המחירים עודכנו');
    }
    case 'adSaveSubPrices': {
      const list = (S.subPlans || []).filter(p => !p.admin_only).map(p => ({ id: p.id, price: Math.round(+val(`sp-${p.id}`)) }));
      if (list.some(x => !(x.price > 0))) return toast('בדקי את המחירים');
      return liveDo(() => API.saveSubPrices(list), 'מחירי המנויים עודכנו');
    }
    case 'adSaveWa': {
      const wa = val('bz-wa');
      if (wa.replace(/\D/g, '').length < 9) return toast('המספר לא נראה תקין');
      if (LIVE) return liveDo(() => API.saveSettings({ whatsapp: wa }), 'המספר נשמר');
      S.whatsapp = wa; save(); render(); return toast('המספר נשמר');
    }
    case 'adSaveTexts': {
      const texts = { welcomeQuote: val('tx-quote'), firstLetter: val('tx-first') };
      if (!texts.welcomeQuote || !texts.firstLetter) return toast('הטקסטים לא יכולים להיות ריקים');
      if (LIVE) return liveDo(() => API.saveSettings({ texts }), 'הטקסטים נשמרו');
      S.texts = texts; save(); render(); return toast('הטקסטים נשמרו');
    }
    case 'adPreviewFirst': {
      const c = S.classes.find(x => x.start > now() && !x.cancelled);
      if (!c) return toast('אין שיעור קרוב להצגה');
      return openSheet({ type: 'firstClass', id: c.id, preview: true });
    }
    case 'adNotify': {
      const k = el.dataset.k, on = !notifyPrefs()[k], np = { ...notifyPrefs(), [k]: on };
      return (async () => {
        // התראה לטלפון של שחר: צריך אישור התראות באייפון
        if (LIVE && on && !(await API.enablePush(true))) {
          return toast(PLATFORM === 'ios' ? 'כדי לקבל התראות צריך לאשר אותן בהגדרות האייפון ← YOU ← הודעות' : 'התראות לטלפון מגיעות רק באפליקציה באייפון');
        }
        S.adminNotify = np; save(); render();
        if (LIVE) API.saveSettings({ admin_notify: np }).catch(err => toast(errHe(err)));
      })();
    }
    case 'adTaskAdd': {
      const title = (document.getElementById('task-new')?.value || '').trim();
      if (!title) return toast('מה המשימה?');
      if (!LIVE) { S.tasks.push({ id: uid(), title, done: false }); save(); return render(); }
      return tasksDo(() => API.taskAdd(title));
    }
    case 'adTaskToggle': {
      const t = (S.tasks || []).find(x => x.id === id); if (!t) return;
      if (!LIVE) { t.done = !t.done; save(); return render(); }
      t.done = !t.done; render();
      return tasksDo(() => API.taskToggle(id, t.done));
    }
    case 'adTaskDel': {
      if (!LIVE) { S.tasks = S.tasks.filter(x => x.id !== id); save(); return render(); }
      S.tasks = S.tasks.filter(x => x.id !== id); render();
      return tasksDo(() => API.taskDel(id));
    }
    case 'adViewClient': S.admin = false; save(); toast('תצוגת לקוחה · כדי לחזור: פרופיל ← מצב ניהול'); return go({ tab: 'home' });
    case 'adSaveRate': {
      const r = +val('st-rate');
      if (!(r >= 0)) return toast('בדקי את הסכום');
      if (LIVE) return liveDo(() => API.saveStudioRate(r), 'השכירות עודכנה');
      S.studioRate = r; save(); closeSheet(); render();
      return toast('השכירות עודכנה');
    }
    case 'adExpAdd': case 'adExpDel': {
      let list = [...fixedExpenses()];
      if (act === 'adExpDel') list = list.filter(e => e.id !== id);
      else {
        const name = val('ex-name'), amount = +val('ex-amount'), period = val('ex-period');
        if (!name || !(amount > 0)) return toast('חסרים שם או סכום');
        list.push({ id: uid(), name, amount, period, since: monthStart(0) });
      }
      if (LIVE) return liveDo(() => API.saveExpenses(list), act === 'adExpDel' ? 'ההוצאה הוסרה' : 'ההוצאה נוספה', false).then(() => renderSheet());
      S.fixedExpenses = list; save(); renderSheet(); render();
      return toast(act === 'adExpDel' ? 'ההוצאה הוסרה' : 'ההוצאה נוספה');
    }
    case 'adSaveDirections': {
      const d = { address: val('dr-address'), floor: val('dr-floor'), door: val('dr-door'), code: val('dr-code') };
      if (!d.address) return toast('חסרה כתובת');
      if (LIVE) return liveDo(() => API.saveDirections(d), 'פרטי ההגעה עודכנו');
      S.directions = d; save(); closeSheet(); render();
      return toast('פרטי ההגעה עודכנו');
    }
  }
});

/** מחירים: מעדכן את CONFIG.products (כולל הטקסט הקטן מתחת) */
function applyProducts(list) {
  for (const n of list) {
    const p = CONFIG.products.find(x => x.id === n.id);
    if (!p) continue;
    Object.assign(p, { price: n.price, credits: n.credits, days: n.days });
    const per = Math.round(p.price / p.credits);
    const valid = p.days % 30 === 0 && p.days >= 60 ? `${p.days / 30 === 2 ? 'חודשיים' : `${p.days / 30} חודשים`}` : `${p.days} יום`;
    p.note = p.trial ? `פעם אחת · לשיעור ${p.kind === 'flex' ? 'גמישות' : 'ריקוד'} · בתוקף ${valid}` : p.credits === 1 ? `בתוקף ${valid}` : `${per} ₪ לשיעור · בתוקף ${valid}`;
  }
}
if (!LIVE && S.productsOverride) applyProducts(S.productsOverride);

// Enter בשדה משימה חדשה = הוספה
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target?.id === 'task-new') { e.preventDefault(); document.querySelector('[data-act="adTaskAdd"]')?.click(); }
});
