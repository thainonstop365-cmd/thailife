/* ============================================
   타이라이프 · Supabase 데이터 레이어
   localStorage를 대체합니다.
   ============================================ */
const SUPABASE_URL = (window.TL_CONFIG && window.TL_CONFIG.url) || '';
const SUPABASE_KEY = (window.TL_CONFIG && window.TL_CONFIG.anonKey) || '';

// SDK 로드 확인
if (!window.supabase || !window.supabase.createClient) {
  throw new Error('Supabase SDK를 불러오지 못했습니다. 인터넷 연결 또는 광고 차단 프로그램을 확인하세요.');
}
if (!SUPABASE_URL || !SUPABASE_KEY) {
  throw new Error('config.js에 Supabase 주소와 키가 없습니다.');
}
if (!/^https:\/\/.+\.supabase\.co$/.test(SUPABASE_URL)) {
  throw new Error('config.js의 url 형식이 올바르지 않습니다: ' + SUPABASE_URL);
}

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true }
});

// 회원끼리 볼 수 있는 공개 항목 (실명·전화번호 제외)
const TL_PUBLIC_COLS = 'id,nick,level,blocked,posts,chats,logins,last_seen,created_at';
// 로그인하지 않은 방문자가 볼 수 있는 항목 (접속 시각·활동 횟수는 제외)
const TL_ANON_COLS = 'id,nick,level,blocked,created_at';
// 닉네임에 쓸 수 있는 글자 (서버에서도 같은 규칙으로 검사)
const TL_NICK_RE = /^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ_.-]{2,20}$/;

const TL = {
  _me: null,        // { id, nick, name, phone, level, blocked }
  _isAdmin: false,

  /* ---------- 인증 ---------- */
  async init() {
    const { data: { session } } = await sb.auth.getSession();
    if (session) await this._loadMe(session.user.id);
    sb.auth.onAuthStateChange(async (_e, s) => {
      if (s) await this._loadMe(s.user.id); else { this._me = null; this._isAdmin = false; }
      window.dispatchEvent(new CustomEvent('tl:auth'));
    });
    return this._me;
  },

  async _loadMe(uid) {
    // 실명·전화번호는 본인만 볼 수 있는 서버 함수(my_profile)로 조회
    let data = null;
    try {
      const r = await sb.rpc('my_profile');
      if (!r.error) data = Array.isArray(r.data) ? (r.data[0] || null) : (r.data || null);
    } catch (e) { data = null; }
    if (!data) {
      const q = await sb.from('profiles').select(TL_ANON_COLS).eq('id', uid).maybeSingle();
      data = q.data || null;
    }
    this._me = data || null;
    if (data) {
      const { data: a } = await sb.from('admins').select('user_id').eq('user_id', uid).maybeSingle();
      this._isAdmin = !!a;
      await sb.from('profiles').update({
        last_seen: new Date().toISOString(),
        logins: (data.logins || 0) + 1
      }).eq('id', uid);
    }
  },

  me() { return this._me; },
  nick() { return this._me?.nick || null; },
  isAdmin() { return this._isAdmin; },

  async signUp({ nick, name, phone, email, password }) {
    if (!TL_NICK_RE.test(nick || '')) throw new Error('닉네임은 한글·영문·숫자와 _ . - 만 쓸 수 있습니다. (2~20자)');
    // 닉네임 중복 확인
    const { data: dup } = await sb.from('profiles').select('nick').eq('nick', nick).maybeSingle();
    if (dup) throw new Error('이미 사용 중인 닉네임입니다.');
    const { data, error } = await sb.auth.signUp({
      email, password,
      options: { data: { nick, name, phone } }
    });
    if (error) throw new Error(this._authMsg(error.message));
    // 세션이 없으면(이메일 확인 설정이 켜진 경우) 즉시 로그인 시도
    if (!data.session) {
      const { error: e2 } = await sb.auth.signInWithPassword({ email, password });
      if (e2) throw new Error('가입은 완료됐지만 자동 로그인에 실패했습니다. Supabase에서 Confirm email을 꺼주세요.');
    }
    const { data: { session } } = await sb.auth.getSession();
    if (session) await this._loadMe(session.user.id);
    return data;
  },

  async signIn(email, password) {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error('핸드폰번호 또는 비밀번호가 올바르지 않습니다.');
    // 프로필 로드를 끝까지 기다림 (이게 없으면 로그인 직후 내 정보가 안 보임)
    if (data.user) await this._loadMe(data.user.id);
    return data;
  },

  async signOut() { await sb.auth.signOut(); this._me = null; this._isAdmin = false; },

  // 본인 탈퇴 (wipe=true 이면 내가 쓴 글·채팅도 삭제). 서버에 기능이 없으면 e.nofunc=true
  async deleteMyAccount(wipe) {
    const { error } = await sb.rpc('delete_my_account', { p_wipe: !!wipe });
    if (error) {
      if (error.code === 'PGRST202' || /could not find the function|function not found/i.test(error.message || '')) {
        const e = new Error('탈퇴 기능이 아직 설치되지 않았습니다.'); e.nofunc = true; throw e;
      }
      throw new Error(error.message);
    }
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) {}
    this._me = null; this._isAdmin = false;
  },
  async changePassword(newPw) {
    const { error } = await sb.auth.updateUser({ password: newPw });
    if (error) throw new Error(error.message);
  },

  // 서버가 요청을 거부했을 때, 이유(차단·채팅 중지 등)를 알기 쉬운 문구로 바꿔 줌
  async _denyMsg(error) {
    const m = (error && error.message) || '';
    if (!/row-level security|permission denied|violates/i.test(m)) return m || '처리 중 오류가 발생했습니다.';
    try {
      if (this._me) {
        const q = await sb.from('profiles').select('blocked').eq('id', this._me.id).maybeSingle();
        if (q.data && q.data.blocked) {
          let reason = '';
          try { const r = await sb.rpc('my_block_reason'); if (!r.error && r.data) reason = String(r.data); } catch (e) {}
          return '이용이 제한된 계정입니다.' + (reason ? ' (사유: ' + reason + ')' : '') + ' 문의는 메뉴의 "관리자 쪽지"를 이용해주세요.';
        }
      }
      const lock = await this.getSetting('chat_lock', null);
      if (lock && lock.on) return lock.msg ? ('채팅이 일시 중지되었습니다: ' + lock.msg) : '지금은 채팅이 일시 중지되었습니다.';
    } catch (e) {}
    return '권한이 없어 처리할 수 없습니다.';
  },

  _authMsg(m) {
    if (/already registered/i.test(m)) return '이미 가입된 핸드폰번호입니다. 로그인해주세요.';
    if (/database error/i.test(m)) return '사용할 수 없는 닉네임이거나 이미 사용 중인 닉네임입니다.';
    if (/confirmation|rate limit|sending|not authorized/i.test(m)) return '서버의 이메일 확인 설정이 켜져 있어 가입할 수 없습니다. 운영자에게 문의해주세요.';
    if (/password/i.test(m)) return '비밀번호는 6자 이상이어야 합니다.';
    if (/email/i.test(m)) return '핸드폰번호 형식을 확인해주세요.';
    return m;
  },

  /* ---------- 회원 ---------- */
  // 관리자는 실명·전화 포함 전체, 그 외에는 공개 항목만
  async members() {
    if (this._isAdmin) {
      const r = await sb.rpc('admin_members');
      if (!r.error && Array.isArray(r.data)) return r.data;
    }
    if (this._me) {
      const { data, error } = await sb.from('profiles').select(TL_PUBLIC_COLS).order('created_at', { ascending: false });
      if (!error) return data || [];
    }
    const { data } = await sb.from('profiles').select(TL_ANON_COLS).order('created_at', { ascending: false });
    return data || [];
  },
  // 관리자: 등급 변경
  async setLevel(nick, level) {
    const { data, error } = await sb.from('profiles').update({ level }).eq('nick', nick).select('nick');
    if (error) throw new Error(error.message);
    if (!data || !data.length) throw new Error('변경 권한이 없거나 회원을 찾을 수 없습니다.');
  },
  // 관리자: 차단 / 차단 해제
  async setBlocked(nick, blocked) {
    const { data, error } = await sb.from('profiles').update({ blocked }).eq('nick', nick).select('nick');
    if (error) throw new Error(error.message);
    if (!data || !data.length) throw new Error('변경 권한이 없거나 회원을 찾을 수 없습니다.');
  },
  // 관리자: 회원 탈퇴 처리 (wipe=true 이면 작성 글·채팅도 삭제)
  async kickMember(nick, wipe) {
    const { error } = await sb.rpc('admin_kick_member', { p_nick: nick, p_wipe: !!wipe });
    if (error) throw new Error(error.message);
  },

  /* ---------- 채팅 ---------- */
  async chatList(limit = 100) {
    // 최신 글부터 limit 개를 받아 시간순으로 되돌림 (오래된 순으로 받으면 글이 limit 개를 넘는 순간 새 글이 안 보임)
    const { data: latest } = await sb.from('chats').select('*').order('created_at', { ascending: false }).limit(limit);
    const data = (latest || []).slice().reverse();
    const ids = data.map(c => c.id);
    let reps = [];
    if (ids.length) {
      const { data: r } = await sb.from('chat_replies').select('*').in('chat_id', ids).order('created_at');
      reps = r || [];
    }
    return data.map(c => ({ ...c, replies: reps.filter(r => r.chat_id === c.id) }));
  },
  async chatSend(text, { notice = false, isAdmin = false } = {}) {
    const me = this._me; if (!me) throw new Error('로그인이 필요합니다.');
    const { error } = await sb.from('chats').insert({
      user_id: me.id, nick: notice || isAdmin ? '관리자' : me.nick,
      text, notice, is_admin: isAdmin
    });
    if (error) throw new Error(await this._denyMsg(error));
  },
  async replySend(chatId, text) {
    const me = this._me; if (!me) throw new Error('로그인이 필요합니다.');
    const { error } = await sb.from('chat_replies').insert({
      chat_id: chatId, user_id: me.id, nick: me.nick, text, is_admin: this._isAdmin
    });
    if (error) throw new Error(await this._denyMsg(error));
  },
  async chatDelete(id) {
    const { error } = await sb.from('chats').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
  async replyDelete(id) {
    const { error } = await sb.from('chat_replies').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
  async chatDeleteByNick(nick) {
    const { error } = await sb.from('chats').delete().eq('nick', nick);
    if (error) throw new Error(error.message);
  },
  onChat(cb) {
    return sb.channel('chat-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chats' }, cb)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_replies' }, cb)
      .subscribe();
  },

  /* ---------- 게시판 ---------- */
  async posts(board) {
    const { data } = await sb.from('posts').select('*').eq('board', board).order('created_at', { ascending: false });
    return data || [];
  },
  async postAdd(board, obj) {
    const me = this._me; if (!me) throw new Error('로그인이 필요합니다.');
    const { error } = await sb.from('posts').insert({
      board, user_id: me.id,
      author: (board === 'news' || this._isAdmin) && obj._asAdmin ? '관리자' : me.nick,
      ...obj, _asAdmin: undefined
    });
    if (error) throw new Error(await this._denyMsg(error));
    await sb.from('profiles').update({ posts: (me.posts || 0) + 1 }).eq('id', me.id);
  },
  async postUpdate(id, patch) {
    const { error } = await sb.from('posts').update(patch).eq('id', id);
    if (error) throw new Error(error.message);
  },
  async postDelete(id) {
    const { data, error } = await sb.from('posts').delete().eq('id', id).select('id');
    if (error) throw new Error(error.message);
    if (!data || !data.length) throw new Error('삭제 권한이 없거나 이미 삭제된 글입니다.');
  },
  // 정모 참여 / 참여 취소 — 서버에서 처리하고 최신 참여 명단을 돌려받음
  async joinMeet(id) {
    if (!this._me) throw new Error('로그인이 필요합니다.');
    const { data, error } = await sb.rpc('toggle_join', { p_id: id });
    if (error) throw new Error(/제한된/.test(error.message) ? await this._denyMsg({ message: 'row-level security' }) : error.message);
    return Array.isArray(data) ? data : [];
  },

  /* ---------- 알림 ---------- */
  async notifs() {
    const { data } = await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50);
    return data || [];
  },
  async notifSend(target, icon, title, body) {
    const { error } = await sb.from('notifications').insert({ target, icon, title, body });
    if (error) throw new Error(error.message);
  },
  async unreadCount() {
    const me = this._me;            // 조회 도중 로그아웃·탈퇴해도 오류가 나지 않도록 미리 잡아 둠
    if (!me) return 0;
    const { data: r } = await sb.from('notif_reads').select('last_read').eq('user_id', me.id).maybeSingle();
    const last = r?.last_read || '1970-01-01';
    const { count } = await sb.from('notifications')
      .select('*', { count: 'exact', head: true })
      .gt('created_at', last)
      .or(`target.eq.@all,target.eq.${me.nick}`);
    return count || 0;
  },
  async markRead() {
    if (!this._me) return;
    await sb.from('notif_reads').upsert({ user_id: this._me.id, last_read: new Date().toISOString() });
  },
  onNotif(cb) {
    return sb.channel('notif-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, cb)
      .subscribe();
  },

  /* ---------- 쿠폰 ---------- */
  async myCoupons() {
    if (!this._me) return [];
    const { data } = await sb.from('coupons').select('*').eq('nick', this._me.nick).order('created_at', { ascending: false });
    return data || [];
  },
  async couponSend(nick, { title, partner, descr, code }) {
    const { error } = await sb.from('coupons').insert({ nick, title, partner, descr, code });
    if (error) throw new Error(error.message);
    await this.notifSend(nick, '🎟', '쿠폰 선물이 도착했어요!',
      `"${title}"${partner ? ' — ' + partner : ''}\n프로필 → 내 쿠폰함에서 확인하세요!`);
  },
  // 관리자: 발송된 모든 쿠폰 조회
  async allCoupons() {
    const { data } = await sb.from('coupons').select('*').order('created_at', { ascending: false });
    return data || [];
  },
  // 관리자: 예약·문의 알림(@admin) 조회
  async adminInbox(limit = 100) {
    const { data } = await sb.from('notifications')
      .select('*').eq('target', '@admin')
      .order('created_at', { ascending: false }).limit(limit);
    return data || [];
  },
  // 관리자: 예약·문의 항목 삭제
  async adminInboxDelete(id) {
    const { error } = await sb.from('notifications').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
  // 관리자: 수신함 전체 비우기
  async adminInboxClear() {
    const { error } = await sb.from('notifications').delete().eq('target', '@admin');
    if (error) throw new Error(error.message);
  },

  /* ---------- 1:1 쪽지 (DM) ---------- */
  // 회원: 내 쪽지 전체
  async myDMs() {
    if (!this._me) return [];
    const { data } = await sb.from('dms').select('*')
      .eq('member_id', this._me.id).order('created_at', { ascending: true });
    return data || [];
  },
  // 회원: 관리자에게 보내기
  async sendDMToAdmin(text) {
    const me = this._me; if (!me) throw new Error('로그인이 필요합니다.');
    const { error } = await sb.from('dms').insert({
      member_id: me.id, member_nick: me.nick, sender: me.id,
      from_admin: false, text, read_by_member: true, read_by_admin: false
    });
    if (error) throw new Error(error.message);
  },
  // 회원: 내 쪽지 읽음 처리
  async markDMReadMember() {
    const me = this._me; if (!me) return;
    await sb.from('dms').update({ read_by_member: true })
      .eq('member_id', me.id).eq('from_admin', true).eq('read_by_member', false);
  },
  // 회원: 안읽은 쪽지 수
  async unreadDMMember() {
    const me = this._me; if (!me) return 0;
    const { count } = await sb.from('dms').select('id', { count: 'exact', head: true })
      .eq('member_id', me.id).eq('from_admin', true).eq('read_by_member', false);
    return count || 0;
  },
  // 관리자: 전체 쪽지 (대화 목록 구성용)
  async allDMs(limit = 1000) {
    const { data } = await sb.from('dms').select('*')
      .order('created_at', { ascending: true }).limit(limit);
    return data || [];
  },
  // 관리자: 특정 회원에게 보내기
  async sendDMToMember(memberId, memberNick, text) {
    const me = this._me; if (!me) throw new Error('로그인이 필요합니다.');
    const { error } = await sb.from('dms').insert({
      member_id: memberId, member_nick: memberNick, sender: me.id,
      from_admin: true, text, read_by_member: false, read_by_admin: true
    });
    if (error) throw new Error(error.message);
  },
  // 관리자: 특정 회원 대화 읽음 처리
  async markDMReadAdmin(memberId) {
    await sb.from('dms').update({ read_by_admin: true })
      .eq('member_id', memberId).eq('from_admin', false).eq('read_by_admin', false);
  },
  // 관리자: 안읽은 쪽지 총 수
  async unreadDMAdmin() {
    const { count } = await sb.from('dms').select('id', { count: 'exact', head: true })
      .eq('from_admin', false).eq('read_by_admin', false);
    return count || 0;
  },
  // 관리자: 회원 목록 (쪽지 대상 선택용)
  async memberList() {
    const { data } = await sb.from('profiles').select('id, nick').order('nick');
    return data || [];
  },
  // 관리자: 특정 회원 대화 전체 삭제
  async deleteDMThread(memberId) {
    const { error } = await sb.from('dms').delete().eq('member_id', memberId);
    if (error) throw new Error(error.message);
  },
  // 실시간 쪽지 구독
  onDM(cb) {
    return sb.channel('dm-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dms' }, cb)
      .subscribe();
  },
  // 회원이 자기 쿠폰을 사용 처리
  async useCoupon(id) {
    const { error } = await sb.from('coupons').update({ used: true }).eq('id', id);
    if (error) throw new Error(error.message);
  },
  // 관리자: 사용 여부 토글 (사용확인/취소)
  async setCouponUsed(id, used) {
    const { error } = await sb.from('coupons').update({ used }).eq('id', id);
    if (error) throw new Error(error.message);
  },

  /* ---------- 관리자 확장 기능 ---------- */
  // 회원 비밀번호 초기화
  async resetPassword(nick, newPw) {
    const { error } = await sb.rpc('admin_reset_password', { p_nick: nick, p_new: newPw });
    if (error) throw new Error(error.message);
  },
  // 관리자 지정 / 해제
  async setAdmin(nick, on) {
    const { error } = await sb.rpc('admin_set_admin', { p_nick: nick, p_on: !!on });
    if (error) throw new Error(error.message);
  },
  // 관리자 계정 id 목록
  async adminIds() {
    const { data } = await sb.from('admins').select('user_id');
    return (data || []).map(x => x.user_id);
  },
  // 회원 닉네임 변경 (글·채팅·쿠폰·쪽지까지 함께 변경)
  async renameMember(oldNick, newNick) {
    const { error } = await sb.rpc('admin_rename_member', { p_old: oldNick, p_new: newNick });
    if (error) throw new Error(error.message);
  },
  // 회원별 관리자 메모·차단 사유 (관리자만)
  async memberNotes() {
    const { data } = await sb.from('member_admin').select('*');
    const map = {};
    (data || []).forEach(r => { map[r.user_id] = r; });
    return map;
  },
  async saveMemberNote(userId, patch) {
    const { error } = await sb.from('member_admin').upsert({ user_id: userId, ...patch, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
  },
  // 차단된 회원 본인이 보는 사유
  async myBlockReason() {
    const { data, error } = await sb.rpc('my_block_reason');
    return error ? '' : (data || '');
  },
  // 관리 기록
  async adminLog(action, target, detail) {
    try {
      const me = this._me; if (!me) return;
      await sb.from('admin_logs').insert({ admin_id: me.id, admin_nick: me.nick, action, target: target || '', detail: detail || '' });
    } catch (e) {}
  },
  async adminLogs(limit = 300) {
    const { data } = await sb.from('admin_logs').select('*').order('created_at', { ascending: false }).limit(limit);
    return data || [];
  },
  // 쿠폰 회수(삭제)
  async couponDelete(id) {
    const { error } = await sb.from('coupons').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
  // 쪽지 1건 삭제
  async dmDelete(id) {
    const { error } = await sb.from('dms').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },
  // 보낸 전체 알림 목록
  async sentNotices(limit = 30) {
    const { data } = await sb.from('notifications').select('*').eq('target', '@all')
      .order('created_at', { ascending: false }).limit(limit);
    return data || [];
  },
  // 채팅 일시 중지
  async chatLock() { return await this.getSetting('chat_lock', { on: false, msg: '' }); },
  async setChatLock(on, msg) { await this.setSetting('chat_lock', { on: !!on, msg: msg || '' }); },
  /* 채팅 자동 삭제
     설정: { on, minutes(10~525600), mode:'all'|'old', keepNotice, since }
       all = 설정한 시간마다(since 기준) 그때까지의 채팅을 모두 지움, old = 올린 지 설정한 시간이 지난 채팅만 지움 */
  chatAutoNorm(c) {
    c = (c && typeof c === 'object' && !Array.isArray(c)) ? c : {};
    let m = Math.round(Number(c.minutes)); if (!isFinite(m) || m < 10) m = 1440; if (m > 525600) m = 525600;
    return { on: c.on === true, minutes: m, mode: c.mode === 'old' ? 'old' : 'all', keepNotice: c.keepNotice !== false, since: typeof c.since === 'string' ? c.since : '' };
  },
  // 이 시각(ms)보다 먼저 올라온 채팅은 지워진 것으로 봄. 0 이면 지울 것 없음
  chatAutoCutoff(c, now) {
    c = this.chatAutoNorm(c); if (!c.on) return 0;
    const iv = c.minutes * 60000; now = now || Date.now();
    if (c.mode === 'old') return now - iv;
    const since = Date.parse(c.since); if (!isFinite(since) || now < since + iv) return 0;
    return since + Math.floor((now - since) / iv) * iv;
  },
  // 다음에 전체가 비워지는 시각(ms). all 방식이 아닐 때는 0
  chatAutoNext(c, now) {
    c = this.chatAutoNorm(c); if (!c.on || c.mode !== 'all') return 0;
    const iv = c.minutes * 60000, since = Date.parse(c.since); now = now || Date.now();
    if (!isFinite(since)) return 0;
    return now < since ? since + iv : since + (Math.floor((now - since) / iv) + 1) * iv;
  },
  async chatAuto() { return this.chatAutoNorm(await this.getSetting('chat_autoclear', null)); },
  async setChatAuto(cfg) { await this.setSetting('chat_autoclear', this.chatAutoNorm(cfg)); },
  /* 실제 삭제. 서버에 함수(chat_autoclean)가 있으면 서버가 지우고,
     아직 없으면(추가 SQL 미실행) 관리자가 접속해 있을 때만 관리자 권한으로 지움 */
  async chatAutoClean(cfg) {
    const { data, error } = await sb.rpc('chat_autoclean');
    if (!error) return { n: Number(data) || 0, via: 'server' };
    const nofunc = error.code === 'PGRST202' || /could not find the function|function not found/i.test(error.message || '');
    if (!nofunc || !this._isAdmin) return { n: 0, via: 'none' };
    const c = this.chatAutoNorm(cfg), cut = this.chatAutoCutoff(c);
    if (!cut) return { n: 0, via: 'none' };
    let q = sb.from('chats').delete().lt('created_at', new Date(cut).toISOString());
    if (c.keepNotice) q = q.eq('notice', false);
    const { error: e2 } = await q;
    if (e2) throw new Error(e2.message);
    return { n: -1, via: 'admin' };
  },
  onSettings(cb) {
    return sb.channel('settings-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, cb)
      .subscribe();
  },

  /* ---------- 설정 ---------- */
  async getSetting(key, def = null) {
    const { data } = await sb.from('settings').select('value').eq('key', key).maybeSingle();
    return data?.value ?? def;
  },
  async setSetting(key, value) {
    const { error } = await sb.from('settings').upsert({ key, value, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
  },

  /* ---------- 이미지 업로드 ---------- */
  async uploadImage(file, folder = 'gallery') {
    const me = this._me; if (!me) throw new Error('로그인이 필요합니다.');
    // 사진 파일(jpg·png·webp·gif)만, 10MB 이하만 올릴 수 있음. 저장 이름은 서버가 정한 규칙으로만 만듦
    const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
    const ext = TYPES[file && file.type];
    if (!ext) throw new Error('사진 파일(jpg, png, webp, gif)만 올릴 수 있습니다.');
    if (file.size > 10 * 1024 * 1024) throw new Error('사진은 10MB 이하만 올릴 수 있습니다.');
    const dir = /^[a-z]{2,12}$/.test(folder) ? folder : 'gallery';
    const path = `${dir}/${me.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await sb.storage.from('images').upload(path, file, { upsert: false, contentType: file.type });
    if (error) throw new Error('이미지 업로드 실패: ' + await this._denyMsg(error));
    const { data } = sb.storage.from('images').getPublicUrl(path);
    return data.publicUrl;
  }
};

window.TL = TL;
window.sb = sb;
