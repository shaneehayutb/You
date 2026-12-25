/* ============================================================
   חיבור לשרת (Supabase). נטען לפני app.js.
   מצב חי = יש config + ספריית supabase, ואין ?demo= בכתובת.
   ============================================================ */
const LIVE = !!(window.SUPA_CONFIG && window.supabase) && !new URLSearchParams(location.search).has('demo');
const sb = LIVE ? window.supabase.createClient(window.SUPA_CONFIG.url, window.SUPA_CONFIG.anonKey) : null;

// האם רצים בתוך אפליקציית Capacitor (אייפון) ולא בדפדפן
const IS_NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
// באיזו מערכת: 'ios' / 'android' / 'web'
const PLATFORM = IS_NATIVE && window.Capacitor.getPlatform ? window.Capacitor.getPlatform() : 'web';
const IS_ANDROID = PLATFORM === 'android';

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
// nonce: לאפל שולחים את ה-SHA-256, ול-Supabase את המקור
async function nativeAppleSignIn() {
  const raw = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  const { SignInWithApple } = window.Capacitor.Plugins;
  const res = await SignInWithApple.authorize({
    clientId: 'com.shachardance.app',
    redirectURI: window.SUPA_CONFIG.url + '/auth/v1/callback',
    scopes: 'email name',
    nonce: await sha256Hex(raw),
  });
  const r = res.response;
  const data = await call(sb.auth.signInWithIdToken({ provider: 'apple', token: r.identityToken, nonce: raw }));
  // אפל שולחת את השם רק בפעם הראשונה — שומרים אותו
  const name = [r.givenName, r.familyName].filter(Boolean).join(' ');
  if (name) {
    await sb.auth.updateUser({ data: { full_name: name } }).catch(() => {});
    // הפרופיל נוצר לפני שהשם הגיע — שומרים אותו גם שם, כדי לא לבקש אותו שוב
    if (data?.user?.id) await sb.from('profiles').update({ full_name: name }).eq('id', data.user.id).eq('full_name', '').then(() => {}, () => {});
  }
  return data;
}

// Google: התחברות native באייפון (Client ID של iOS ב-Google Cloud, פרויקט you-by-shahar)
const GOOGLE_IOS_CLIENT_ID = '959969996716-q2v8o0c1bshsj3gmbcpe8o7jsj2562j9.apps.googleusercontent.com';
// באנדרואיד: Client ID מסוג Web (אותו שמחובר ל-Supabase). TODO: למלא לפני העלאה ל-Google Play
const GOOGLE_WEB_CLIENT_ID = '';
let googleReady = null;
async function nativeGoogleSignIn() {
  const { SocialLogin } = window.Capacitor.Plugins;
  googleReady = googleReady || SocialLogin.initialize({ google: IS_ANDROID ? { webClientId: GOOGLE_WEB_CLIENT_ID, mode: 'online' } : { iOSClientId: GOOGLE_IOS_CLIENT_ID, mode: 'online' } });
  await googleReady;
  const res = await SocialLogin.login({ provider: 'google', options: { scopes: ['email', 'profile'] } });
  const token = res?.result?.idToken;
  if (!token) throw new Error('google_no_token');
  const data = await call(sb.auth.signInWithIdToken({ provider: 'google', token }));
  const name = res.result.profile?.name;
  if (name) await sb.auth.updateUser({ data: { full_name: name } }).catch(() => {});
  return data;
}

const ERR_HE = {
  not_signed_in: 'צריך להתחבר קודם',
  terms_missing: 'צריך לאשר את התקנון',
  health_missing: 'צריך למלא הצהרת בריאות (ואם ענית "כן" — להעלות אישור רפואי)',
  class_unavailable: 'השיעור כבר לא זמין להרשמה',
  already_booked: 'כבר נרשמת לשיעור הזה',
  class_full: 'השיעור הזה כבר מלא',
  no_credits: 'אין לך שיעורים בכרטיסייה',
  client_no_credits: 'אין לה שיעורים בכרטיסייה לשיעור הזה. קודם מוסיפים לה שיעור ידנית',
  client_health_missing: 'היא עוד לא מילאה הצהרת בריאות (או חסר אישור רפואי)',
  client_already_booked: 'היא כבר רשומה לשיעור הזה',
  bad_input: 'בדקי את הפרטים',
  trial_used: 'כבר השתמשת בשיעור הניסיון. אפשר להמשיך עם מנוי 🤍',
  already_subscribed: 'כבר יש לך מנוי פעיל. אפשר לשנות מסלול מתוך ניהול המנוי',
  not_upgrade: 'המסלול הזה לא יקר יותר, אז הוא ייכנס מיום החידוש',
  change_pending: 'כבר יש שינוי מסלול שמחכה ליום החידוש. אפשר לכתוב לשחר',
  no_subscription: 'לא נמצא מנוי פעיל',
  withdraw_expired: 'עברו 14 יום מהרכישה, אז אפשר רק להפסיק את החיובים הבאים',
  withdraw_used: 'כבר השתתפת בשיעור במנוי, אז אפשר רק להפסיק את החיובים הבאים',
  subs_unavailable: 'המנויים עוד לא זמינים',
  not_yet_available: 'המסלול הזה ייפתח בקרוב',
  cancel_failed: 'הביטול לא עבר בתקבול. נסי שוב, או כתבי לשחר',
  active_subscription: 'יש לך מנוי פעיל. קודם מבטלים את המנוי, ואז אפשר למחוק את החשבון',
  booking_not_found: 'ההרשמה לא נמצאה',
  class_started: 'השיעור כבר התחיל',
  not_admin: 'רק שחר יכולה לעשות את זה',
  merge_two_subs: 'לשני החשבונות יש מנוי פעיל. צריך לבטל אחד מהם לפני האיחוד',
  merge_same: 'בחרת את אותו חשבון פעמיים',
  merge_admin: 'אי אפשר לאחד את חשבון המנהלת',
  merge_not_found: 'אחד החשבונות כבר לא קיים. רענני ונסי שוב',
  user_blocked: 'אי אפשר להירשם כרגע. כדאי לפנות לשחר',
  admin_cannot_delete: 'אי אפשר למחוק את החשבון של המנהלת',
  refund_failed: 'הזיכוי לא עבר בתקבול. אפשר לנסות שוב או לבדוק באתר של תקבול',
  bad_refund_amount: 'הסכום גדול ממה ששולם על הכרטיסייה',
  not_takbull_purchase: 'אפשר לזכות רק רכישה ששולמה באפליקציה',
  'Invalid login credentials': 'המייל או הסיסמה לא נכונים',
  payment_unavailable: 'התשלום לא זמין כרגע, נסי שוב בעוד רגע',
  no_product: 'המוצר הזה כבר לא זמין',
  test_payments_off: 'התשלום עוד לא מחובר',
  anonymous_provider_disabled: 'כניסת הבדיקה עוד לא הופעלה בשרת',
  'Anonymous sign-ins are disabled': 'כניסת הבדיקה עוד לא הופעלה בשרת',
  'provider is not enabled': 'ההתחברות הזו עוד לא מחוברת — בקרוב',
  'error 1001': 'ההתחברות בוטלה',
  'canceled': 'ההתחברות בוטלה',
  'cancelled': 'ההתחברות בוטלה',
};
function errHe(e) {
  const m = (e && (e.message || e.error_description || e.msg)) || String(e || '');
  for (const k in ERR_HE) if (m.includes(k)) return ERR_HE[k];
  console.warn('server error:', m);
  return 'משהו השתבש, נסי שוב';
}
async function call(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}

// סרטונים נשמרים כרגע רק במכשיר (IndexedDB); כאן רק "איזו הרשמה יש לה סרטון"
const VMETA_KEY = 'shachar-video-meta';
const videoMeta = () => { try { return JSON.parse(localStorage.getItem(VMETA_KEY)) || {}; } catch { return {}; } };
function setVideoMeta(bookingId, meta) {
  const m = videoMeta(); if (meta) m[bookingId] = meta; else delete m[bookingId];
  try { localStorage.setItem(VMETA_KEY, JSON.stringify(m)); } catch {}
}

let pushStarted = false, pushToken = null;
const API = {
  uid: null,
  provider: null,

  async session() {
    const { data } = await sb.auth.getSession();
    this.uid = data.session?.user?.id || null;
    this.provider = data.session?.user?.app_metadata?.provider || null;
    return data.session;
  },

  /** טוען הכול מהשרת וממיר לצורה שהאפליקציה מציגה (S) */
  async sync() {
    const uid = this.uid;
    if (!uid) return this.syncGuest();
    const D = 864e5, from = new Date(Date.now() - 150 * D).toISOString(), to = new Date(Date.now() + 61 * D).toISOString();
    let [prof, health, prods, purch, classes, avail, books, notes, series, settings] = await Promise.all([
      call(sb.from('profiles').select('*').eq('id', uid).maybeSingle()),
      call(sb.from('health_declarations').select('*').eq('user_id', uid).order('signed_at', { ascending: false }).limit(1).maybeSingle()),
      call(sb.from('products').select('*')),
      call(sb.from('purchases').select('*').eq('user_id', uid)),
      call(sb.from('classes').select('*').gte('starts_at', from).lte('starts_at', to).order('starts_at')),
      call(sb.from('class_availability').select('*')),
      call(sb.from('bookings').select('*').eq('user_id', uid)),
      call(sb.from('notices').select('*').eq('user_id', uid).order('created_at', { ascending: false }).limit(20)),
      call(sb.from('class_series').select('*')),
      call(sb.rpc('client_settings')),   // לקוחה: וואטסאפ, טקסטים, ופרטי הגעה רק אם רשומה
    ]);
    // שחר רואה את כל ההגדרות (כולל הוצאות ותעריף סטודיו)
    if (prof?.is_admin) settings = await call(sb.from('app_settings').select('*').eq('id', 1).maybeSingle());
    const ts = x => x ? Date.parse(x) : null;
    const pname = id => prods.find(p => p.id === id)?.name || id;
    const vm = videoMeta();
    const myBooked = new Set(books.filter(b => b.status === 'booked' || b.status === 'attended').map(b => b.class_id));
    const taken = Object.fromEntries(avail.map(a => [a.id, a.taken]));

    S.isAdmin = !!prof?.is_admin;
    if (!S.isAdmin) S.admin = false;
    if (prof && prof.remind24 != null) S.prefs = { remind24: prof.remind24, remind2: prof.remind2, notify: !!prof.notify_studio };
    S.user = prof ? {
      id: prof.id, auth: this.provider, name: prof.full_name || '', age: prof.age, phone: prof.phone || '', email: prof.email || '',
      profile: { danced: prof.danced, wants: prof.wants || [], heard: prof.heard },
      health: health ? {
        id: health.id, answers: health.answers, dance: health.dance, signedAt: ts(health.signed_at), validUntil: ts(health.valid_until),
        needsCert: health.needs_cert, cert: health.cert_path ? { name: 'אישור רפואי', at: ts(health.cert_uploaded_at) } : null,
      } : null,
      termsAt: ts(prof.terms_accepted_at),
      photo: prof.photo_consent || null,
    } : null;
    S.purchases = purch.filter(p => !String(p.product_id).startsWith('sub_')).map(p => ({ id: p.id, productId: p.product_id, name: pname(p.product_id), credits: p.credits, remaining: p.remaining, price: p.price_ils, at: ts(p.purchased_at), expiresAt: ts(p.expires_at) }));
    S.classes = classes.map(c => ({
      id: c.id, seriesId: c.series_id, kind: c.kind || 'dance', title: c.title, note: c.note || '', start: ts(c.starts_at), dur: c.duration_min, cap: c.capacity,
      cancelled: !!c.cancelled_at,
      songs: Array.isArray(c.songs) && c.songs.length ? c.songs
        : c.song_title ? [{ title: c.song_title, artist: c.song_artist || '', url: c.song_url || spotifySearch(c.song_title, c.song_artist || '') }] : [],
      others: Math.max(0, (taken[c.id] || 0) - (myBooked.has(c.id) ? 1 : 0)),
    }));
    // "attended" בשרת = "booked" באפליקציה (היא הייתה בשיעור)
    S.bookings = books.map(b => ({ id: b.id, classId: b.class_id, purchaseId: b.purchase_id, subId: b.subscription_id || null, status: b.status === 'attended' ? 'booked' : b.status, at: ts(b.created_at), video: vm[b.id] || null }));
    S.notices = notes.map(n => ({ id: n.id, title: n.title, text: n.body, read: !!n.read_at, classId: n.class_id || null }));
    if (settings?.directions) S.directions = settings.directions;
    if (settings?.studio_rate != null) S.studioRate = settings.studio_rate;
    if (Array.isArray(settings?.fixed_expenses)) S.fixedExpenses = settings.fixed_expenses;
    if (settings?.whatsapp) S.whatsapp = settings.whatsapp;
    if (settings?.texts) S.texts = settings.texts;
    if (settings?.admin_notify) S.adminNotify = settings.admin_notify;
    if (settings?.attention_dismissed) S.attDismissed = settings.attention_dismissed;
    if (typeof applyProducts === 'function') applyProducts(prods.map(p => ({ id: p.id, price: p.price_ils, credits: p.credits, days: p.valid_days })));
    // ניהול: לא מוחקים את הנתונים (כדי שהמסך לא יתרוקן), רק מרעננים ברקע
    if (S.isAdmin && typeof refreshAdminData === 'function') refreshAdminData();
    // מנויים חודשיים
    S.subsEnabled = !!settings?.subs_enabled;
    S.termsVersion = settings?.terms_version ? Date.parse(settings.terms_version) : null;
    // תקנון חדש פורסם בזמן שהאפליקציה פתוחה — מבקשים לאשר
    if (typeof termsOutdated === 'function' && termsOutdated() && S.user?.health && typeof ui !== 'undefined' && ui.screen == null) ui.screen = 'terms';
    if (S.subsEnabled || S.isAdmin) {
      const [plans, slots, subs] = await Promise.all([
        call(sb.from('sub_plans').select('*').eq('active', true).order('sort')),
        call(sb.from('sub_slots').select('*')),
        call(sb.from('subscriptions').select('*').eq('user_id', uid).order('created_at', { ascending: false })),
      ]);
      S.subPlans = plans.filter(p => S.isAdmin || !p.admin_only);
      S.subSlots = slots;
      S.subs = subs;
    } else { S.subPlans = []; S.subSlots = []; S.subs = []; }
    S.series = series.map(x => { const [h, m] = x.start_time.split(':').map(Number); return { id: x.id, dow: x.dow, h, m, title: x.title, dur: x.duration_min, cap: x.capacity, until: ts(x.active_until) }; });
  },

  /** בלי התחברות: מערכת שיעורים, מחירים ומקומות פנויים (מידע ציבורי בלבד) */
  async syncGuest() {
    const D = 864e5, to = new Date(Date.now() + 61 * D).toISOString();
    const [prods, classes, avail, settings] = await Promise.all([
      call(sb.from('products').select('*')),
      call(sb.from('classes').select('*').gte('starts_at', new Date(Date.now() - D).toISOString()).lte('starts_at', to).order('starts_at')),
      call(sb.from('class_availability').select('*')),
      call(sb.rpc('client_settings')),
    ]);
    const ts = x => x ? Date.parse(x) : null;
    const taken = Object.fromEntries(avail.map(a => [a.id, a.taken]));
    S.isAdmin = false; S.admin = false; S.user = null;
    S.purchases = []; S.bookings = []; S.notices = [];
    S.classes = classes.map(c => ({ id: c.id, seriesId: c.series_id, kind: c.kind || 'dance', title: c.title, note: c.note || '', start: ts(c.starts_at), dur: c.duration_min, cap: c.capacity, cancelled: !!c.cancelled_at, songs: [], others: taken[c.id] || 0 }));
    if (settings?.whatsapp) S.whatsapp = settings.whatsapp;
    if (settings?.texts) S.texts = settings.texts;
    if (typeof applyProducts === 'function') applyProducts(prods.map(p => ({ id: p.id, price: p.price_ils, credits: p.credits, days: p.valid_days })));
    // מחירי המנויים לתצוגה בדף הבית (מידע ציבורי)
    S.subsEnabled = !!settings?.subs_enabled;
    S.subPlans = S.subsEnabled ? (await call(sb.from('sub_plans').select('*').eq('active', true).order('sort'))).filter(p => !p.admin_only) : [];
  },

  /* ---- התחברות ---- */
  // כניסה עם מייל וסיסמה (חשבון הבדיקה של אפל)
  signInPassword(email, password) { return call(sb.auth.signInWithPassword({ email, password })); },
  async signIn(provider) {
    if (provider === 'test') return call(sb.auth.signInAnonymously());
    // באפליקציית האייפון: התחברות native של אפל (חלון של המערכת), ואז מעבירים את הטוקן ל-Supabase
    if (provider === 'apple' && PLATFORM === 'ios') return nativeAppleSignIn();
    if (provider === 'google' && IS_NATIVE) return nativeGoogleSignIn();
    return call(sb.auth.signInWithOAuth({ provider, options: { redirectTo: (location.origin + location.pathname).replace(/\/(index\.html)?$/, '') } }));
  },
  async signOut() {
    if (pushToken) await sb.from('push_tokens').delete().eq('token', pushToken).then(() => {}, () => {});
    return sb.auth.signOut();
  },

  /** התראות לטלפון — רק אחרי שהלקוחה הדליקה מתג בפרופיל (דרישה של אפל). מחזיר true אם אישרה */
  async enablePush(ask = true) {
    // התראות לטלפון כרגע רק באייפון (באנדרואיד צריך עוד חיבור ל-Firebase)
    const PN = PLATFORM === 'ios' && window.Capacitor.Plugins.PushNotifications;
    if (!PN || !this.uid) return false;
    try {
      if (!pushStarted) {
        pushStarted = true;
        PN.addListener('registration', async t => {
          pushToken = t.value;
          await sb.from('push_tokens').upsert({ token: t.value, user_id: this.uid, platform: 'ios', updated_at: new Date().toISOString() });
        });
        PN.addListener('registrationError', e => console.warn('push', e));
      }
      let perm = await PN.checkPermissions();
      if (ask && (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale')) perm = await PN.requestPermissions();
      if (perm.receive !== 'granted') return false;
      await PN.register();
      return true;
    } catch (e) { console.warn('push', e); return false; }
  },
  /** כשכל המתגים כבויים — מוחקים את הטלפון מרשימת ההתראות */
  async disablePush() {
    await sb.from('push_tokens').delete().eq('user_id', this.uid).then(() => {}, () => {});
  },
  savePrefs(prefs) { return call(sb.from('profiles').update({ remind24: !!prefs.remind24, remind2: !!prefs.remind2, notify_studio: !!prefs.notify }).eq('id', this.uid)); },
  classMessage(classId, title, body) { return call(sb.rpc('admin_class_message', { p_class: classId, p_title: title, p_body: body })); },
  // מחיקת חשבון: קודם האישורים הרפואיים (קבצים), אחר כך כל השאר בשרת
  async deleteAccount() {
    const { data: files } = await sb.storage.from('certs').list(this.uid);
    if (files?.length) await sb.storage.from('certs').remove(files.map(f => `${this.uid}/${f.name}`));
    await call(sb.rpc('delete_my_account'));
    await sb.auth.signOut().catch(() => {});
  },

  /* ---- הרשמה ראשונית ---- */
  saveProfile(fields) { return call(sb.from('profiles').update(fields).eq('id', this.uid)); },
  async signHealth({ answers, dance, details, signature, parentName }, certFile) {
    const row = await call(sb.from('health_declarations').insert({ user_id: this.uid, answers, dance, details, signature }).select().single());
    if (parentName) await this.saveProfile({ parent_name: parentName });
    if (certFile && row.needs_cert) await this.uploadCert(row.id, certFile);
    return row;
  },
  async uploadCert(healthId, file) {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${this.uid}/cert-${Date.now()}.${ext}`;
    await call(sb.storage.from('certs').upload(path, file, { contentType: file.type || undefined }));
    await call(sb.from('health_declarations').update({ cert_path: path, cert_uploaded_at: new Date().toISOString() }).eq('id', healthId));
  },
  acceptTerms(photo) { return this.saveProfile({ terms_accepted_at: new Date().toISOString(), ...(photo ? { photo_consent: photo, photo_consent_at: new Date().toISOString() } : {}) }); },
  savePhoto(photo) { return this.saveProfile({ photo_consent: photo, photo_consent_at: new Date().toISOString() }); },

  /* ---- פעולות לקוחה ---- */
  book(classId) { return call(sb.rpc('book_class', { p_class: classId })); },
  cancel(bookingId) { return call(sb.rpc('cancel_booking', { p_booking: bookingId })); },
  // תקבול: יוצרים הזמנה בשרת ומקבלים קישור לטופס האשראי (נפתח בתוך האפליקציה)
  async payCreate(productId) {
    const { data: r, error } = await sb.functions.invoke('takbull', { body: { action: 'create', productId } });
    if (error) {
      const b = await error.context?.json?.().catch(() => null);
      const e = new Error(b?.error || 'payment_unavailable'); e.detail = b?.detail || (error.context?.status ? 'HTTP ' + error.context.status : error.message); throw e;
    }
    if (!r?.url) { const e = new Error(r?.error || 'payment_unavailable'); e.detail = r?.detail; throw e; }
    return r;
  },
  /* ---- מנויים ---- */
  async subOrder(action, planId, day) {
    const { data: r, error } = await sb.functions.invoke('takbull', { body: { action, planId, day } });
    if (error) {
      const b = await error.context?.json?.().catch(() => null);
      const e = new Error(b?.error || 'payment_unavailable'); e.detail = b?.detail; throw e;
    }
    if (!r?.url) { const e = new Error(r?.error || 'payment_unavailable'); e.detail = r?.detail; throw e; }
    return r;
  },
  async subCancel(subId) {
    const { data: r, error } = await sb.functions.invoke('takbull', { body: subId ? { action: 'subCancelFor', subId } : { action: 'subCancel' } });
    if (error) { const b = await error.context?.json?.().catch(() => null); const e = new Error(b?.error || 'cancel_failed'); e.detail = b?.detail; throw e; }
    return r;
  },
  async subWithdraw() {
    const { data: r, error } = await sb.functions.invoke('takbull', { body: { action: 'subWithdraw' } });
    if (error) { const b = await error.context?.json?.().catch(() => null); const e = new Error(b?.error || 'refund_failed'); e.detail = b?.detail; throw e; }
    return r;
  },
  subUnskip(bookingId) { return call(sb.rpc('sub_unskip', { p_booking: bookingId })); },
  subChangeDay(day) { return call(sb.rpc('sub_change_day', { p_day: day })); },

  async payCheck(uniqId) {
    const r = await call(sb.functions.invoke('takbull', { body: { action: 'check', uniqId } }));
    return r?.status;
  },
  readNotice(id) { return call(sb.from('notices').update({ read_at: new Date().toISOString() }).eq('id', id)); },

  /* ---- פעולות של שחר ---- */
  adminCancelClass(classId, message) { return call(sb.rpc('admin_cancel_class', { p_class: classId, p_message: message || null })); },
  adminStopSeries(seriesId) { return call(sb.rpc('admin_stop_series', { p_series: seriesId, p_message: null })); },
  addSeries({ title, dow, h, m, dur, cap }) {
    return call(sb.from('class_series').insert({ title, dow, start_time: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, duration_min: dur, capacity: cap }));
  },
  addClass({ title, start, dur, cap }) { return call(sb.from('classes').insert({ title, starts_at: new Date(start).toISOString(), duration_min: dur, capacity: cap })); },
  /* ---- טפסים מהאתר (form.html) ---- */
  async intakesLoad() {
    return call(sb.from('intake_forms').select('*').order('created_at', { ascending: false }).limit(200));
  },
  // תיק לקוחה (שחר): כל ההצהרות, התקנון, הצילומים, המנויים וטופס מהאתר
  async clientFile(userId) {
    const [prof, hs, subs, books, allForms, docs] = await Promise.all([
      call(sb.from('profiles').select('full_name,phone,email,age,parent_name,photo_consent,photo_consent_at,terms_accepted_at,created_at').eq('id', userId).single()),
      call(sb.from('health_declarations').select('*').eq('user_id', userId).order('signed_at', { ascending: false })),
      call(sb.from('subscriptions').select('plan_id,status,day,price_ils,created_at,started_at,ends_at,cancelled_at').eq('user_id', userId).in('status', ['active', 'cancelled', 'failed']).order('created_at', { ascending: false })),
      call(sb.from('bookings').select('id,status,created_at,cancelled_at,purchase_id,subscription_id,classes(id,title,kind,starts_at,cancelled_at)').eq('user_id', userId)).catch(() => []),
      call(sb.from('intake_forms').select('*').order('created_at', { ascending: false }).limit(300)).catch(() => []),
      this.clientDocs(userId).catch(() => []),
    ]);
    const digits = x => String(x || '').replace(/\D/g, '').slice(-9);
    const ph = digits(prof?.phone), em = String(prof?.email || '').toLowerCase();
    const forms = (ph || em) ? allForms.filter(f => (ph && digits(f.phone) === ph) || (em && String(f.email || '').toLowerCase() === em)) : [];
    return { prof, hs, subs, forms, docs, books: books.filter(b => b.classes).sort((x, y) => Date.parse(x.classes.starts_at) - Date.parse(y.classes.starts_at)) };
  },
  // מסמכים רפואיים בתיקייה הפרטית של הלקוחה (שחר בלבד)
  async clientDocs(userId) {
    const { data, error } = await sb.storage.from('certs').list(userId, { sortBy: { column: 'created_at', order: 'desc' } });
    if (error) throw error;
    return (data || []).filter(f => f.name && !f.name.startsWith('.')).map(f => ({ path: `${userId}/${f.name}`, at: f.created_at ? Date.parse(f.created_at) : null }));
  },
  async adminUploadDoc(userId, file) {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    await call(sb.storage.from('certs').upload(`${userId}/doc-${Date.now()}.${ext}`, file, { contentType: file.type || undefined }));
  },
  async certUrl(path) {
    const { data, error } = await sb.storage.from('certs').createSignedUrl(path, 600);
    if (error) throw error; return data.signedUrl;
  },
  intakeHandled(id, handled) { return call(sb.from('intake_forms').update({ handled }).eq('id', id)); },

  /* ---- רשימת משימות (רק שחר) ---- */
  async tasksLoad() {
    const rows = await call(sb.from('admin_tasks').select('*').order('created_at', { ascending: true }));
    return rows.map(t => ({ id: t.id, title: t.title, done: t.done }));
  },
  taskAdd(title) { return call(sb.from('admin_tasks').insert({ title })); },
  taskToggle(id, done) { return call(sb.from('admin_tasks').update({ done, done_at: done ? new Date().toISOString() : null }).eq('id', id)); },
  taskDel(id) { return call(sb.from('admin_tasks').delete().eq('id', id)); },

  saveSongs(classId, songs) {
    const first = songs[0];
    return call(sb.from('classes').update({ songs, song_title: first?.title || null, song_artist: first?.artist || null, song_url: first?.url || null }).eq('id', classId));
  },
  /** רשימת רשומות מיידית מהנתונים שכבר נטענו (בלי שרת). null אם אין נתונים */
  localRoster(classId) {
    const d = S.adminData; if (!d?.bookings) return null;
    const c = S.classes.find(x => x.id === classId); if (!c) return null;
    const rows = d.bookings.filter(b => b.class_id === classId && ['booked', 'attended', 'no_show'].includes(b.status));
    return rows.map(r => {
      const st = d.students.find(x => x.id === r.user_id), h = (d.health || []).find(x => x.user_id === r.user_id);
      const first = !d.bookings.some(b => b.user_id === r.user_id && b.classes && Date.parse(b.classes.starts_at) < c.start);
      return { id: r.id, status: r.status, user_id: r.user_id, first, name: st?.name || '—', phone: st?.phone, photo: st?.photo || null,
        health: h ? { dance: h.dance, details: h.details || '', needsCert: h.needs_cert, cert: h.cert_path ? {} : null, validUntil: Date.parse(h.valid_until) } : null };
    });
  },
  async classRoster(classId) {
    const rows = await call(sb.from('bookings').select('id,status,user_id').eq('class_id', classId).in('status', ['booked', 'attended', 'no_show']));
    if (!rows.length) return [];
    const ids = rows.map(r => r.user_id);
    const [profs, hs, cl, prev] = await Promise.all([
      call(sb.from('profiles').select('id,full_name,phone,photo_consent').in('id', ids)),
      call(sb.from('health_declarations').select('user_id,dance,details,needs_cert,cert_path,valid_until,signed_at').in('user_id', ids).order('signed_at', { ascending: false })),
      call(sb.from('classes').select('starts_at').eq('id', classId).single()),
      call(sb.from('bookings').select('user_id,classes(starts_at)').in('user_id', ids).in('status', ['booked', 'attended', 'no_show', 'late_cancel'])),
    ]);
    // פעם ראשונה = אין לה אף שיעור קודם לשיעור הזה
    const t0 = Date.parse(cl.starts_at);
    const hadBefore = new Set(prev.filter(b => b.classes && Date.parse(b.classes.starts_at) < t0).map(b => b.user_id));
    return rows.map(r => {
      const p = profs.find(x => x.id === r.user_id), h = hs.find(x => x.user_id === r.user_id);
      return { ...r, first: !hadBefore.has(r.user_id), name: p?.full_name || '—', phone: p?.phone, photo: p?.photo_consent || null, health: h ? { dance: h.dance, details: h.details || '', needsCert: h.needs_cert, cert: h.cert_path ? {} : null, validUntil: Date.parse(h.valid_until) } : null };
    });
  },

  /* ---- כלי ניהול ---- */
  async adminLoad() {
    // חשבון הבודק של אפל (John Apple): לא מוצג ברשימת הלקוחות. לא למחוק אותו
    const HIDDEN_CLIENTS = ['284616f2-4330-4063-87da-344d53d442ee', 'a6f7ac69-bc4e-4d4f-9f36-3541f789edd1'];   // הבודק של אפל · חשבון בדיקה Shsb
    const yearAgo = new Date(Date.now() - 400 * 864e5).toISOString();
    const [profs, purch, hs, books, prods, cls, orders, subs] = await Promise.all([
      call(sb.from('profiles').select('*').eq('is_admin', false).not('id', 'in', `(${HIDDEN_CLIENTS.join(',')})`)),
      call(sb.from('purchases').select('*')),
      call(sb.from('health_declarations').select('user_id,dance,details,needs_cert,cert_path,valid_until,signed_at').order('signed_at', { ascending: false })),
      call(sb.from('bookings').select('id,class_id,user_id,status,created_at,classes(starts_at)').in('status', ['attended', 'booked', 'no_show', 'late_cancel'])),
      call(sb.from('products').select('id,name')),
      call(sb.from('classes').select('starts_at,duration_min,cancelled_at').gte('starts_at', yearAgo)),
      call(sb.from('payment_orders').select('purchase_id,tx_number,paid_at').eq('status', 'paid')),
      call(sb.from('subscriptions').select('*').in('status', ['active', 'cancelled', 'failed']).order('created_at', { ascending: false })).catch(() => []),
    ]);
    const txOf = {}; for (const o of orders) if (o.purchase_id) txOf[o.purchase_id] = o.tx_number || '';
    const ts = x => x ? Date.parse(x) : null;
    const pname = id => id === 'manual' ? 'הוספה ידנית' : prods.find(p => p.id === id)?.name || id;
    const purchases = purch.map(p => ({ id: p.id, userId: p.user_id, name: pname(p.product_id), credits: p.credits, remaining: p.remaining, price: p.price_ils, at: ts(p.purchased_at), expiresAt: ts(p.expires_at), note: p.note,
      refunded: +p.refunded_ils || 0, refundedAt: ts(p.refunded_at), takbull: !!p.takbull_ref && !/^(MANUAL|TEST)-/.test(p.takbull_ref), tx: txOf[p.id] || '' }));
    const students = profs.map(p => {
      const h = hs.find(x => x.user_id === p.id);
      const past = books.filter(b => b.user_id === p.id && b.status !== 'late_cancel' && b.classes && ts(b.classes.starts_at) < Date.now());
      const mine = past.filter(b => b.status !== 'no_show');
      const lastPast = past.sort((x, y) => ts(y.classes.starts_at) - ts(x.classes.starts_at))[0];
      return {
        id: p.id, name: p.full_name || (p.phone ? 'בלי שם · ' + p.phone : p.email && !/privaterelay\.appleid\.com$/i.test(p.email) ? 'בלי שם · ' + p.email : 'בלי שם · נרשמה עם Apple'), phone: p.phone || '', email: p.email || '', photo: p.photo_consent || null, termsAt: p.terms_accepted_at ? Date.parse(p.terms_accepted_at) : null, archived: !!p.archived, age: p.age, heard: p.heard, joinedAt: ts(p.created_at), blocked: !!p.blocked,
        attended: mine.length,   // כל שיעור שעבר והיא הייתה רשומה אליו (חוץ מ'לא הגיעה')
        lastAt: Math.max(0, ...mine.map(b => ts(b.classes.starts_at))) || null,
        firstAt: Math.min(Infinity, ...mine.map(b => ts(b.classes.starts_at))) || null,
        apple: /privaterelay\.appleid\.com$/i.test(p.email || ''),
        // שיעור קרוב שהיא רשומה אליו (כדי שתופיע ב"פעילות" גם בלי כרטיסייה בתוקף)
        nextAt: Math.min(Infinity, ...books.filter(b => b.user_id === p.id && b.status === 'booked' && b.classes && ts(b.classes.starts_at) > Date.now()).map(b => ts(b.classes.starts_at))) || null,
        noShowAt: lastPast?.status === 'no_show' ? ts(lastPast.classes.starts_at) : null,   // השיעור האחרון שלה — שחר סימנה "לא הגיעה"
        health: h ? { dance: h.dance, details: h.details || '', needsCert: h.needs_cert, cert: h.cert_path ? {} : null, validUntil: ts(h.valid_until) } : null,
        purchases: purchases.filter(x => x.userId === p.id),
      };
    });
    const classes = cls.map(c => ({ start: ts(c.starts_at), dur: c.duration_min, cancelled: !!c.cancelled_at }));
    const nameOf = id => profs.find(p => p.id === id)?.full_name || '—';
    return { students, purchases, classes, subs: subs.map(x => ({ ...x, name: nameOf(x.user_id) })), bookings: books, health: hs };
  },
  mergeClients(keep, dup) { return call(sb.rpc('admin_merge_clients', { p_keep: keep, p_dup: dup })); },
  markAttendance(bookingId, attended) { return call(sb.rpc('admin_mark_attendance', { p_booking: bookingId, p_attended: attended })); },
  updateClass(classId, { title, note, start, cap, all }) {
    return call(sb.rpc('admin_edit_class', { p_class: classId, p_title: title, p_note: note || '', p_starts_at: new Date(start).toISOString(), p_capacity: cap, p_all: !!all }));
  },
  broadcast(title, body) { return call(sb.rpc('admin_broadcast', { p_title: title, p_body: body })); },
  grantCredits(userId, credits, days, note, price = 0) { return call(sb.rpc('admin_grant_credits', { p_user: userId, p_credits: credits, p_days: days, p_note: note || null, p_price: price || 0 })); },
  adjustRemaining(purchaseId, delta) { return call(sb.rpc('admin_adjust_remaining', { p_purchase: purchaseId, p_delta: delta })); },
  moveBooking(bookingId, classId) { return call(sb.rpc('admin_move_booking', { p_booking: bookingId, p_class: classId })); },
  holidaysLoad() { return call(sb.from('holidays').select('*').order('day')); },
  holidayAdd(day, name) { return call(sb.from('holidays').insert({ day, name })); },
  holidayDel(day) { return call(sb.from('holidays').delete().eq('day', day).is('announced_at', null)); },
  bookFor(userId, classId) { return call(sb.rpc('admin_book_for', { p_user: userId, p_class: classId })); },
  adminBookTrial(userId, classId, price) { return call(sb.rpc('admin_book_trial', { p_user: userId, p_class: classId, p_price: price })); },
  // זיכוי דרך תקבול (השרת בודק שזו שחר, מבצע בתקבול ורק אז רושם)
  async refund(purchaseId, amount) {
    const { data, error } = await sb.functions.invoke('takbull', { body: { action: 'refund', purchaseId, amount } });
    if (error) {
      const b = await error.context?.json?.().catch(() => null);
      throw new Error(b?.error || 'refund_failed');
    }
    return data;
  },
  markRefunded(purchaseId, amount) { return call(sb.rpc('admin_mark_refunded', { p_purchase: purchaseId, p_amount: amount })); },
  extendPurchase(purchaseId, days) { return call(sb.rpc('admin_extend_purchase', { p_purchase: purchaseId, p_days: days })); },
  setArchived(userId, archived) { return call(sb.rpc('admin_set_archived', { p_user: userId, p_archived: archived })); },
  directionsLink(userId) { return call(sb.rpc('admin_directions_link', { p_user: userId })); },
  setBlocked(userId, blocked) { return call(sb.rpc('admin_set_blocked', { p_user: userId, p_blocked: blocked })); },
  async saveSubPrices(list) {
    for (const p of list) {
      await call(sb.from('sub_plans').update({ price_ils: p.price }).eq('id', p.id));
      await call(sb.from('products').update({ price_ils: p.price }).eq('id', 'sub_' + p.id));
    }
  },
  async saveProducts(list) {
    for (const p of list) await call(sb.from('products').update({ price_ils: p.price, credits: p.credits, valid_days: p.days }).eq('id', p.id));
  },
  saveSettings(patch) { return call(sb.from('app_settings').update(patch).eq('id', 1)); },
  saveExpenses(list) { return call(sb.from('app_settings').update({ fixed_expenses: list }).eq('id', 1)); },
  saveStudioRate(r) { return call(sb.from('app_settings').update({ studio_rate: r }).eq('id', 1)); },
  saveDirections(d) { return call(sb.from('app_settings').update({ directions: d }).eq('id', 1)); },
};
