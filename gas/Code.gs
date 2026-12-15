/**
 * PRACTICE NOTE（練習ノート）受け口
 * 1) setupPracticeNote を1回だけ実行 → 表「PRACTICE NOTE 記録」ができる
 * 2) 表の「部員」シートに名前を書く（顧問はD列に coach・部員はF列に学年の数字 1／2／3）→ makeKeys を実行すると「はじめの合言葉」が入る（E列＝はじめ）
 *    はじめの合言葉で開くと、アプリが自分の合言葉を決めさせる。忘れた人は、A列を書き換えてE列に「はじめ」と書けば、もう一度決め直せる
 * 3) デプロイ → 新しいデプロイ → 種類「ウェブアプリ」・実行ユーザー「自分」・アクセス「全員」→ URLをアプリに貼る
 * 5) バックアップ：アプリが使われたとき、前のバックアップから7日たっていれば表の写しを作る（マイドライブ直下に
 *    「PRACTICE NOTE 記録_バックアップ_YYYYMMDD」。Drive整理が 03_部活/練習/PRACTICE NOTE バックアップ へ移す）。手で＝backupNow
 * 6) 代の切り替え：引退する学年が決まったら retireGrade3（または retireGrade2）を実行。部員シートの「役割」が「引退」になり、
 *    顧問の画面・人数・お知らせの宛先から外れる（本人は自分の記録を見られる）。ジャンプは「○○のベスト」として参考線に残る。
 *    4月に学年を1つ上げる＝nextSchoolYear。どれも先にバックアップを取る
 * 4) 自動更新：GitHub の main の gas/ が変わると、GitHub Actions が別のスクリプト「更新係」（gas-updater/）に合図し、
 *    更新係がこのスクリプトの中身を入れ替えて、新しいバージョンでデプロイし直す（このスクリプト自身は何もしない）
 */
const PROP_ID = 'PN_SHEET_ID';
const COLS = {
  members: ['合言葉', 'id', '名前', '役割', '初回', '学年', '最後に開いた'],
  entries: ['id', 'uid', 'date', 'type', 'focus', 'opp', 'n1', 'n2', 'n3', 'n4', 'r1', 'r2', 'r3', 'r4',
            'good', 'bad', 'heard', 'mgood', 'mbad', 'tgood', 'tbad', 'mprac', 'tocoach', 'next', 'at', 'received', 'star', 'priv', 'what', 'mins', 'memo', 'free'],
  replies: ['id', 'entryId', 'text', 'at', 'by', 'byId', 'edited'],
  notices: ['id', 'to', 'text', 'at', 'by', 'byId', 'edited', 'targets', 'img', 'pin'],  // img＝画像の大きさ「幅x高さ」（画像が無ければ空）／pin＝ピン留めした時刻（外すと空・2026-12-13）
  reads: ['noticeId', 'uid', 'at'],
  reports: ['id', 'matchId', 'uid', 'at', 'by', 'j1', 'j2', 'j3', 'j4', 'j5', 'j6', 'j7', 'j8'],
  jumps: ['id', 'uid', 'date', 'stand', 'run', 'reach', 'at', 'by'],
  jgoals: ['uid', 'run', 'stand', 'jh', 'vj', 'at', 'by'],  // ジャンプの目標（1人1行・部員も顧問も入れられる・2026-12-15）
  cnotes: ['id', 'uid', 'text', 'at', 'by', 'byId', 'edited'],
  creads: ['noteId', 'uid', 'at'],
  /* 仲間のGOOD：部員が仲間のよかったことを書く。顧問が確かめてから本人に届く（status：空＝確認待ち／ok＝届けた／no＝届けない） */
  kudos: ['id', 'entryId', 'from', 'to', 'date', 'text', 'at', 'status', 'by', 'decided', 'sent'],  // sent＝顧問が直して届けた文（空なら text をそのまま届ける）
  /* お知らせの画像（1つのお知らせに1枚）。data:… の文字を CHUNK ずつ d1〜d24 に分けて入れる。部員には、そのお知らせの宛先の人にだけ noticeImg で渡す */
  nimgs: ['noticeId', 'at'].concat(Array.from({ length: 24 }, (_, i) => 'd' + (i + 1))),
  /* 予定の変更（2026-12-10）：カレンダー「部活」の控え（ssnap）と、見つけた変更（schg）。変更は顧問が「部員に知らせる」を押したものだけ部員の予定に印が出る
     kind＝追加／変更／中止・status＝空＝確認待ち／ok＝知らせた／no＝知らせない・before/after＝予定の中身（JSON） */
  ssnap: ['key', 'date', 'json'],
  schg: ['id', 'key', 'kind', 'date', 'before', 'after', 'at', 'status', 'by', 'decided']
};
/* マネージャー（「部員」シートの役割＝マネージャー）が全員分のジャンプを入れられる日（日本時間）。2026-12-11 本人「今日だけジャンプの測定生徒にやらせたい」→「マネージャーに全員分記録させる」 */
const MANAGER_ROLE = 'マネージャー';
const STUDENT_JUMP_DAYS = ['2026-12-11'];
const SHEET = { members: '部員', entries: '記録', replies: '返事', notices: 'お知らせ', reads: '既読', reports: 'レポート', jumps: 'ジャンプ', cnotes: '顧問メモ', creads: '顧問既読', kudos: '仲間のGOOD', nimgs: 'お知らせ画像', jgoals: 'ジャンプ目標', ssnap: '予定の控え', schg: '予定の変更' };
const CHUNK = 40000;  // 1マスに入れる文字数（表の1マスは5万文字まで）
const PIN_MAX = 3;     // お知らせのピン留めは同時に3件まで（2026-12-13）
const NIMG_PARTS = 24; // お知らせの画像は CHUNK×24＝96万文字まで（アプリが縮めて90万文字以内にしてから送る）

function setupPracticeNote() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty(PROP_ID)) { Logger.log('もう作ってあります: ' + SpreadsheetApp.openById(props.getProperty(PROP_ID)).getUrl()); return; }
  const ss = SpreadsheetApp.create('PRACTICE NOTE 記録');
  Object.keys(SHEET).forEach((k, i) => {
    const sh = i === 0 ? ss.getSheets()[0].setName(SHEET[k]) : ss.insertSheet(SHEET[k]);
    sh.getRange(1, 1, sh.getMaxRows(), COLS[k].length).setNumberFormat('@');  // 全部文字のまま（日付に変えさせない）
    sh.getRange(1, 1, 1, COLS[k].length).setValues([COLS[k]]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  ss.getSheetByName(SHEET.members).getRange(2, 1, 1, 4).setValues([['', 'coach', '佐藤', 'coach']]);
  props.setProperty(PROP_ID, ss.getId());
  Logger.log('表を作りました: ' + ss.getUrl());
}

/** 名前があって合言葉が空の行に、合言葉とidを入れる */
function makeKeys() {
  ensureColumns_(book_());
  const sh = book_().getSheetByName(SHEET.members);
  const v = sh.getDataRange().getValues();
  const words = ['sora', 'umi', 'kaze', 'hoshi', 'niji', 'mori', 'yuki', 'hana', 'tsuki', 'kumo', 'nami', 'hikari'];
  const used = new Set(v.slice(1).map(r => String(r[0])));
  for (let i = 1; i < v.length; i++) {
    if (!v[i][2]) continue;
    if (!v[i][0]) {
      let k; do { k = words[Math.floor(Math.random() * words.length)] + (1000 + Math.floor(Math.random() * 9000)); } while (used.has(k));
      used.add(k); sh.getRange(i + 1, 1).setValue(k); sh.getRange(i + 1, 5).setValue('はじめ');
    }
    if (!v[i][1]) sh.getRange(i + 1, 2).setValue('u' + Utilities.getUuid().slice(0, 8));
    if (!v[i][3]) sh.getRange(i + 1, 4).setValue('student');
  }
  Logger.log('合言葉を入れました。表の「部員」シートを見てください');
}

function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    return json_(handle_(b));
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}
function doGet() { return json_({ ok: true, app: 'PRACTICE NOTE' }); }

function handle_(b) {
  const book = book_();
  ensureColumns_(book);
  toJapanTime_(book);
  const user = findUser_(book, b.key);
  if (!user) return { ok: false, error: '合言葉がちがいます' };
  const coach = user.role === 'coach';
  const a = b.action;
  if (a === 'login' || a === 'list' || a === 'coachList') { touch_(book, user); weeklyBackup_(book); detectSched_(book); }
  if (a === 'login') return { ok: true, name: user.name, me: user.id, role: coach ? 'coach' : 'student', needSet: user.first, mgr: isMgr_(user) };
  if (a === 'setKey') {
    const nk = String(b.newKey || '').trim();
    if (nk.length < 4 || nk.length > 30 || /\s/.test(nk)) return { ok: false, error: '合言葉は4〜30文字、空白なしで決めてください' };
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.members); const v = sh.getDataRange().getValues();
      if (v.slice(1).some(r => String(r[0]) === nk && String(r[1]) !== user.id)) return { ok: false, error: 'その合言葉はほかの人が使っています。別のものにしてください' };
      for (let i = 1; i < v.length; i++) if (String(v[i][1]) === user.id) { sh.getRange(i + 1, 1).setValue(clip_(nk)); sh.getRange(i + 1, 5).setValue(''); return { ok: true }; }
      return { ok: false, error: '見つかりません' };
    });
  }
  if (user.first) return { ok: false, error: '先に自分の合言葉を決めてください' };
  if (a === 'submit' && !coach) {
    const en = b.entry || {};
    if (!en.id || !en.date) return { ok: false, error: '記録の形がちがいます' };
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.entries);
      if (readAll_(sh).some(r => r.id === en.id)) return { ok: true, id: en.id };
      const row = COLS.entries.map(c => c === 'uid' ? user.id : c === 'received' ? nowJ_() : c === 'priv' ? (en.priv ? '1' : '') : c === 'star' ? '' : (en[c] == null ? '' : clip_(en[c])));
      sh.appendRow(row);
      addKudos_(book, user, en);
      notifyCoach_(user, en);
      return { ok: true, id: en.id };
    });
  }
  if (a === 'list' && !coach) {
    const entries = readAll_(book.getSheetByName(SHEET.entries)).filter(r => r.uid === user.id).map(clean_);
    const ids = new Set(entries.map(x => x.id));
    const replies = readAll_(book.getSheetByName(SHEET.replies)).filter(r => ids.has(r.entryId)).map(cleanR_);
    const notices = readAll_(book.getSheetByName(SHEET.notices)).filter(n => forUser_(n, user)).map(cleanN_);
    const reports = reportsOf_(book).filter(r => r.uid === user.id || r.uid === 'team');
    const readN = readAll_(book.getSheetByName(SHEET.reads)).filter(r => String(r.uid) === user.id).map(r => ({ noticeId: String(r.noticeId), at: String(r.at || '') }));
    const kd = readAll_(book.getSheetByName(SHEET.kudos)).map(cleanK_);
    const names = nameMap_(book);
    /* 届いた本人には、顧問が直した文だけを渡す（もとの文は渡さない） */
    const kudos = kd.filter(k => k.to === user.id && k.status === 'ok').map(k => ({ id: k.id, entryId: k.entryId, from: k.from, to: k.to, date: k.date, text: k.sent || k.text, at: k.at, status: k.status, decided: k.decided, fromName: names[k.from] || '' }));
    const kudosSent = kd.filter(k => k.from === user.id).map(k => ({ id: k.id, entryId: k.entryId, to: k.to, toName: names[k.to] || '', text: k.text, date: k.date, status: k.status, edited: !!k.sent }));
    return { ok: true, name: user.name, entries, replies, notices, readN, reports, jumps: jumpsOf_(book), jgoal: jgoalsOf_(book).find(g => g.uid === user.id) || null, mgr: isMgr_(user), jmem: isMgr_(user) ? jumpMembers_(book) : [], feat: ['priv', 'good'], schedule: markSched_(book, schedule_()), tourney: tourney_(), mates: mates_(book, user), kudos, kudosSent };
  }
  if (a === 'coachList' && coach) {
    const allMem = readAll_(book.getSheetByName(SHEET.members));
    const gone = new Set(allMem.filter(isRetired_).map(r => String(r.id)));
    const members = allMem.filter(r => r['役割'] !== 'coach' && !isRetired_(r) && r['名前']).map(r => ({ id: String(r.id), name: String(r['名前']), grade: gradeOf_(r['学年']), last: String(r['最後に開いた'] || ''), first: String(r['初回'] || '') !== '' }));
    const entries = readAll_(book.getSheetByName(SHEET.entries)).filter(r => !gone.has(String(r.uid))).map(r => hidePriv_(Object.assign(clean_(r), { uid: String(r.uid) })));
    const replies = readAll_(book.getSheetByName(SHEET.replies)).map(cleanR_);
    const notices = readAll_(book.getSheetByName(SHEET.notices)).map(cleanN_);
    const reads = readAll_(book.getSheetByName(SHEET.reads)).map(r => ({ noticeId: String(r.noticeId), uid: String(r.uid), at: String(r.at || '') }));
    const kudos = readAll_(book.getSheetByName(SHEET.kudos)).map(cleanK_).filter(k => !gone.has(k.from) && !gone.has(k.to));
    return { ok: true, feat: ['priv', 'good'], kudos, schedule: markSched_(book, schedule_()), tourney: tourney_(), schedPending: pendingSched_(book), name: user.name, me: user.id, members, entries, replies, notices, reads, reports: reportsOf_(book).filter(r => !gone.has(r.uid)), jgoals: jgoalsOf_(book).filter(g => !gone.has(g.uid)), jumps: jumpsOf_(book),
      coaches: readAll_(book.getSheetByName(SHEET.members)).filter(r => r['役割'] === 'coach' && r['名前']).map(r => ({ id: String(r.id), name: String(r['名前']) })),
      cnotes: readAll_(book.getSheetByName(SHEET.cnotes)).map(cleanC_), creads: readAll_(book.getSheetByName(SHEET.creads)).map(r => ({ noteId: String(r.noteId), uid: String(r.uid) })) };
  }
  /* 仲間のGOOD：顧問が確かめて「本人に届ける（ok）」か「届けない（no）」。もどす＝空 */
  /* 顧問：予定の変更を部員に知らせる（ok）／知らせない（no） */
  if (a === 'schedDecide' && coach) {
    const ids = new Set((b.ids || []).map(String)); const st = b.status === 'ok' ? 'ok' : b.status === 'no' ? 'no' : '';
    if (!ids.size || !st) return { ok: false, error: '選び方がちがいます' };
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.schg); const v = sh.getDataRange().getValues(); const h = v[0]; const ci = n => h.indexOf(n);
      const now = nowJ_(); const out = [];
      for (let i = 1; i < v.length; i++) {
        if (!ids.has(String(v[i][ci('id')])) || String(v[i][ci('status')]) !== '') continue;
        sh.getRange(i + 1, ci('status') + 1, 1, 3).setValues([[st, user.name, now]]); out.push(String(v[i][ci('id')]));
      }
      return { ok: true, ids: out, status: st, schedule: markSched_(book, schedule_()), schedPending: pendingSched_(book) };
    });
  }
  if (a === 'kudosDecide' && coach) {
    const ids = new Set((b.ids || []).map(String)); const st = b.status === 'ok' ? 'ok' : b.status === 'no' ? 'no' : '';
    /* 直して届ける：1件ずつ。文が空なら受け付けない */
    let sent = null;
    if (typeof b.text === 'string') { if (ids.size !== 1 || st !== 'ok') return { ok: false, error: '直して届けるのは1件ずつです' }; sent = clip_(b.text.trim().slice(0, 300)); if (!sent) return { ok: false, error: '届ける文が空です' }; }
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.kudos); const v = sh.getDataRange().getValues(); const h = v[0]; const ci = n => h.indexOf(n);
      const now = nowJ_(); const out = [];
      for (let i = 1; i < v.length; i++) {
        if (!ids.has(String(v[i][ci('id')]))) continue;
        sh.getRange(i + 1, ci('status') + 1).setValue(st); sh.getRange(i + 1, ci('by') + 1).setValue(st ? user.name : ''); sh.getRange(i + 1, ci('decided') + 1).setValue(st ? now : '');
        if (sent !== null) sh.getRange(i + 1, ci('sent') + 1).setValue(sent);
        out.push(String(v[i][ci('id')]));
      }
      return { ok: true, ids: out, status: st, by: st ? user.name : '', decided: st ? now : '', sent: sent };
    });
  }
  if (a === 'reply' && coach) {
    const text = String(b.text || '').trim();
    if (!text) return { ok: false, error: '返事が空です' };
    return withLock_(() => {
      const en = readAll_(book.getSheetByName(SHEET.entries)).find(r => r.id === b.entryId);
      if (!en) return { ok: false, error: '記録が見つかりません' };
      if (String(en.priv || '') === '1') return { ok: false, error: '本人だけの記録には返事できません' };
      const r = { id: 'r' + Utilities.getUuid().slice(0, 8), entryId: String(b.entryId), text: clip_(text), at: nowJ_(), by: user.name, byId: user.id, edited: '' };
      book.getSheetByName(SHEET.replies).appendRow(COLS.replies.map(c => r[c]));
      return { ok: true, reply: r };
    });
  }
  if ((a === 'editReply' || a === 'deleteReply') && coach) {
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.replies); const v = sh.getDataRange().getValues(); const h = v[0];
      const ci = name => h.indexOf(name);
      for (let i = 1; i < v.length; i++) {
        if (String(v[i][ci('id')]) !== String(b.replyId)) continue;
        const byId = String(v[i][ci('byId')] || ''), by = String(v[i][ci('by')] || '佐藤');
        if (byId ? byId !== user.id : by !== user.name) return { ok: false, error: '書いた顧問だけが直せます' };
        if (a === 'deleteReply') { sh.deleteRow(i + 1); return { ok: true }; }
        const text = String(b.text || '').trim();
        if (!text) return { ok: false, error: '返事が空です' };
        const now = nowJ_();
        sh.getRange(i + 1, ci('text') + 1).setValue(clip_(text));
        sh.getRange(i + 1, ci('edited') + 1).setValue(now);
        return { ok: true, reply: cleanR_({ id: v[i][ci('id')], entryId: v[i][ci('entryId')], text: clip_(text), at: v[i][ci('at')], by, byId, edited: now }) };
      }
      return { ok: false, error: '返事が見つかりません' };
    });
  }
  /* 自分だけに残した記録を、あとから顧問に見せる */
  if (a === 'share' && !coach) {
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.entries); const v = sh.getDataRange().getValues(); const h = v[0];
      for (let i = 1; i < v.length; i++) {
        if (String(v[i][h.indexOf('id')]) !== String(b.entryId)) continue;
        if (String(v[i][h.indexOf('uid')]) !== user.id) return { ok: false, error: '自分の記録だけです' };
        sh.getRange(i + 1, h.indexOf('priv') + 1).setValue('');
        return { ok: true };
      }
      return { ok: false, error: '記録が見つかりません' };
    });
  }
  if (a === 'star' && !coach) {
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.entries); const v = sh.getDataRange().getValues(); const h = v[0];
      const ci = name => h.indexOf(name);
      for (let i = 1; i < v.length; i++) {
        if (String(v[i][ci('id')]) !== String(b.entryId)) continue;
        if (String(v[i][ci('uid')]) !== user.id) return { ok: false, error: '自分の記録だけに印を付けられます' };
        sh.getRange(i + 1, ci('star') + 1).setValue(b.star ? '1' : '');
        return { ok: true };
      }
      return { ok: false, error: '記録が見つかりません' };
    });
  }
  if (a === 'readNotices' && !coach) {
    const ids = (b.ids || []).map(String).slice(0, 200);
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.reads); const have = new Set(readAll_(sh).filter(r => String(r.uid) === user.id).map(r => String(r.noticeId)));
      const mine = new Set(readAll_(book.getSheetByName(SHEET.notices)).filter(n => forUser_(n, user)).map(n => String(n.id)));
      const now = nowJ_();
      ids.filter(id => mine.has(id) && !have.has(id)).forEach(id => sh.appendRow([id, user.id, now]));
      return { ok: true };
    });
  }
  if (a === 'notice' && coach) {
    const text = String(b.text || '').trim(); const to = String(b.to || '');
    const img = b.img ? String(b.img) : '';
    if (img && (img.length > CHUNK * NIMG_PARTS || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+\/]+=*$/.test(img))) return { ok: false, error: '画像が大きすぎるか、形がちがいます' };
    const iw = Math.round(Number(b.imgW) || 0), ih = Math.round(Number(b.imgH) || 0);
    if (!text && !img) return { ok: false, error: 'お知らせが空です' };
    const studs = readAll_(book.getSheetByName(SHEET.members)).filter(m => m['役割'] !== 'coach' && !isRetired_(m) && m['名前']);
    let targets = '';
    if (/^grade:\d$/.test(to)) {
      const g = to.slice(6); const ids = studs.filter(m => gradeOf_(m['学年']) === g).map(m => String(m.id));
      if (!ids.length) return { ok: false, error: 'その学年の部員がいません' };
      targets = ids.join(',');
    } else if (!(to === 'all' || studs.some(m => String(m.id) === to))) return { ok: false, error: '宛先がちがいます' };
    return withLock_(() => {
      const n = { id: 'n' + Utilities.getUuid().slice(0, 8), to, text: clip_(text), at: nowJ_(), by: user.name, byId: user.id, edited: '', targets, pin: '',
        img: img ? (iw > 0 && ih > 0 && iw < 20000 && ih < 20000 ? iw + 'x' + ih : '1') : '' };
      if (img) {  // 画像を先に入れる（お知らせだけが出て画像が無い、を作らない）
        const parts = []; for (let i = 0; i < NIMG_PARTS; i++) { const c = img.slice(i * CHUNK, (i + 1) * CHUNK); parts.push(c ? '~' + c : ''); }
        book.getSheetByName(SHEET.nimgs).appendRow([n.id, n.at].concat(parts));
      }
      book.getSheetByName(SHEET.notices).appendRow(COLS.notices.map(c => n[c]));
      return { ok: true, notice: cleanN_(n) };
    });
  }
  if ((a === 'editNotice' || a === 'deleteNotice') && coach) {
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.notices); const v = sh.getDataRange().getValues(); const h = v[0]; const ci = name => h.indexOf(name);
      for (let i = 1; i < v.length; i++) {
        if (String(v[i][ci('id')]) !== String(b.noticeId)) continue;
        if (String(v[i][ci('byId')]) !== user.id) return { ok: false, error: '書いた顧問だけが直せます' };
        if (a === 'deleteNotice') { sh.deleteRow(i + 1); deleteNoticeImg_(book, String(b.noticeId)); return { ok: true }; }
        const text = String(b.text || '').trim(); if (!text && !String(v[i][ci('img')] || '')) return { ok: false, error: 'お知らせが空です' };
        const now = nowJ_();
        sh.getRange(i + 1, ci('text') + 1).setValue(clip_(text)); sh.getRange(i + 1, ci('edited') + 1).setValue(now);
        return { ok: true, notice: cleanN_({ id: v[i][ci('id')], to: v[i][ci('to')], text: clip_(text), at: v[i][ci('at')], by: v[i][ci('by')], byId: v[i][ci('byId')], edited: now, targets: v[i][ci('targets')], img: ci('img') < 0 ? '' : v[i][ci('img')], pin: ci('pin') < 0 ? '' : v[i][ci('pin')] }) };
      }
      return { ok: false, error: 'お知らせが見つかりません' };
    });
  }
  /* お知らせのピン留め（2026-12-13）。どの顧問でも付け外しできる。同時に付けられるのは PIN_MAX 件まで。既読はそのまま */
  if (a === 'pinNotice' && coach) {
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.notices); const v = sh.getDataRange().getValues(); const h = v[0]; const ci = name => h.indexOf(name);
      const on = b.pin === true || b.pin === 'true' || b.pin === 1;
      if (on && v.slice(1).filter(r => String(r[ci('pin')] || '') && String(r[ci('id')]) !== String(b.noticeId)).length >= PIN_MAX) return { ok: false, error: 'ピン留めは' + PIN_MAX + '件までです。先にどれかを外してください' };
      for (let i = 1; i < v.length; i++) {
        if (String(v[i][ci('id')]) !== String(b.noticeId)) continue;
        const pin = on ? (String(v[i][ci('pin')] || '') || nowJ_()) : '';
        sh.getRange(i + 1, ci('pin') + 1).setValue(pin);
        return { ok: true, noticeId: String(b.noticeId), pin };
      }
      return { ok: false, error: 'お知らせが見つかりません' };
    });
  }
  /* お知らせの画像を1枚わたす（顧問はどれでも・部員は自分あてのお知らせだけ） */
  if (a === 'noticeImg') {
    const id = String(b.noticeId || '');
    const n = readAll_(book.getSheetByName(SHEET.notices)).find(x => String(x.id) === id);
    if (!n || !(coach || forUser_(n, user))) return { ok: false, error: 'お知らせが見つかりません' };
    const row = nimgRow_(book, id); if (!row) return { ok: false, error: '画像が見つかりません' };
    const sh = book.getSheetByName(SHEET.nimgs);
    const data = sh.getRange(row, 3, 1, NIMG_PARTS).getValues()[0].map(c => String(c).replace(/^~/, '')).join('');
    return { ok: true, noticeId: id, data };
  }
  if (a === 'addReports' && coach) {
    const mid = String(b.matchId || ''); const items = Array.isArray(b.items) ? b.items : [];
    if (!mid || !items.length) return { ok: false, error: 'レポートの形がちがいます' };
    const ids = new Set(readAll_(book.getSheetByName(SHEET.members)).filter(m => m['役割'] !== 'coach' && m['名前']).map(m => String(m.id)));
    for (const it of items) {
      if (!(it.uid === 'team' || ids.has(String(it.uid)))) return { ok: false, error: '送る相手がちがいます' };
      const d = String(it.data || ''); if (d.charAt(0) !== '{' || d.length > CHUNK * 8) return { ok: false, error: 'レポートが大きすぎるか、形がちがいます' };
    }
    return withLock_(() => {
      deleteReportRows_(book, mid);
      const sh = book.getSheetByName(SHEET.reports); const now = nowJ_(); const out = [];
      items.forEach(it => {
        const d = String(it.data); const parts = [];
        for (let i = 0; i < 8; i++) { const c = d.slice(i * CHUNK, (i + 1) * CHUNK); parts.push(c ? '~' + c : ''); }
        const r = { id: 'p' + Utilities.getUuid().slice(0, 8), matchId: mid, uid: String(it.uid), at: now, by: user.name };
        sh.appendRow([r.id, r.matchId, r.uid, r.at, r.by].concat(parts));
        out.push(Object.assign(r, { data: d }));
      });
      return { ok: true, reports: out };
    });
  }
  /* ジャンプの目標（2026-12-15）。部員は自分の分だけ、顧問はどの部員の分も。空にするとその目標を消す */
  if (a === 'setJumpGoal') {
    const uid = coach ? String(b.uid || '') : user.id;
    const m = readAll_(book.getSheetByName(SHEET.members)).find(r => String(r.id) === uid);
    if (!m || m['役割'] === 'coach' || isRetired_(m)) return { ok: false, error: '部員がちがいます' };
    const g = b.goals || {}; const out = {};
    for (const [k, lo, hi] of [['run', 100, 400], ['stand', 100, 400], ['jh', 1, 150], ['vj', 1, 150]]) {
      const t = String(g[k] == null ? '' : g[k]).trim();
      if (t === '') { out[k] = ''; continue; }
      const n = Number(t); if (!(n >= lo && n <= hi)) return { ok: false, error: '目標の数字が大きすぎるか小さすぎます（cm）' };
      out[k] = String(Math.round(n * 10) / 10);
    }
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.jgoals); const v = sh.getDataRange().getValues(); const h = v[0];
      const row = [uid, out.run, out.stand, out.jh, out.vj, nowJ_(), user.name];
      let r = 0; for (let i = 1; i < v.length; i++) if (String(v[i][h.indexOf('uid')]) === uid) { r = i + 1; break; }
      if (r) sh.getRange(r, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
      return { ok: true, goal: { uid, run: out.run, stand: out.stand, jh: out.jh, vj: out.vj, at: row[5], by: user.name } };
    });
  }
  if (a === 'addJumps' && coach) {
    const rows = Array.isArray(b.rows) ? b.rows : []; if (!rows.length) return { ok: false, error: '数字がありません' };
    const ids = new Set(readAll_(book.getSheetByName(SHEET.members)).filter(m => m['役割'] !== 'coach' && m['名前']).map(m => String(m.id)));
    const ok = v => /^[0-9.\s,、　]*$/.test(String(v == null ? '' : v));
    for (const r of rows) {
      const ref = /^ref:[^,]{1,10}$/.test(String(r.uid));  // 参考（引退した先輩のベスト）。測定日は ref
      if (!ref && !ids.has(String(r.uid))) return { ok: false, error: '部員がちがいます' };
      if (ref ? String(r.date) !== 'ref' : !/^\d{4}-\d{2}-\d{2}$/.test(String(r.date))) return { ok: false, error: '測定日の形がちがいます' };
      if (!ok(r.stand) || !ok(r.run) || !ok(r.reach)) return { ok: false, error: '数字と空白だけで入れてください' };
    }
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.jumps); const v = sh.getDataRange().getValues(); const h = v[0];
      const keys = new Set(rows.map(r => r.uid + '|' + r.date));
      for (let i = v.length - 1; i >= 1; i--) if (keys.has(String(v[i][h.indexOf('uid')]) + '|' + dstr_(v[i][h.indexOf('date')]))) sh.deleteRow(i + 1);
      const now = nowJ_();
      rows.forEach(r => { sh.appendRow(['j' + Utilities.getUuid().slice(0, 8), String(r.uid), String(r.date), String(r.stand || ''), String(r.run || ''), String(r.reach || ''), now, user.name]); sh.getRange(sh.getLastRow(), 1, 1, COLS.jumps.length).setNumberFormat('@'); });
      const mine = new Set(rows.map(r => r.uid + '|' + r.date));
      return { ok: true, jumps: jumpsOf_(book).filter(j => mine.has(j.uid + '|' + j.date)) };
    });
  }
  /* マネージャーが部員全員のジャンプを入れる（決めた日だけ・その日の分だけ・同じ日の分は入れ替え・何度でも） */
  if (a === 'mgrJumps' && isMgr_(user)) {
    const t = fmtDate_(new Date());
    if (STUDENT_JUMP_DAYS.indexOf(t) < 0) return { ok: false, error: '今日はジャンプを入れられません' };
    const rows = Array.isArray(b.rows) ? b.rows.slice(0, 80) : [];
    const ids = new Set(jumpMembers_(book).map(m => m.id)); const ok = v => /^[0-9.\s,、　]{0,60}$/.test(String(v == null ? '' : v));
    for (const r of rows) {
      if (!ids.has(String(r.uid))) return { ok: false, error: '部員がちがいます' };
      if (!ok(r.stand) || !ok(r.run) || !ok(r.reach)) return { ok: false, error: '数字と空白だけで入れてください' };
    }
    const use = rows.filter(r => String(r.stand || '').trim() || String(r.run || '').trim() || String(r.reach || '').trim());
    if (!use.length) return { ok: false, error: '数字が入っていません' };
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.jumps); const v = sh.getDataRange().getValues(); const h = v[0];
      const keys = new Set(use.map(r => String(r.uid)));
      for (let i = v.length - 1; i >= 1; i--) if (keys.has(String(v[i][h.indexOf('uid')])) && dstr_(v[i][h.indexOf('date')]) === t) sh.deleteRow(i + 1);
      const now = nowJ_();
      use.forEach(r => { sh.appendRow(['j' + Utilities.getUuid().slice(0, 8), String(r.uid), t, String(r.stand || '').trim(), String(r.run || '').trim(), String(r.reach || '').trim(), now, user.name]); sh.getRange(sh.getLastRow(), 1, 1, COLS.jumps.length).setNumberFormat('@'); });
      return { ok: true, jumps: jumpsOf_(book).filter(j => j.date === t && keys.has(j.uid)) };
    });
  }
  if (a === 'deleteJumps' && coach) {
    const d = String(b.date || ''); if (d !== 'ref' && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return { ok: false, error: '測定日の形がちがいます' };
    return withLock_(() => { const sh = book.getSheetByName(SHEET.jumps); const v = sh.getDataRange().getValues(); const ci = v[0].indexOf('date');
      for (let i = v.length - 1; i >= 1; i--) if (dstr_(v[i][ci]) === d) sh.deleteRow(i + 1); return { ok: true }; });
  }
  /* 顧問だけ：連絡ボード（uid=board）と部員ごとのメモ（uid=部員のid）。部員の list には出さない */
  if (a === 'cnote' && coach) {
    const text = String(b.text || '').trim(); const to = String(b.uid || '');
    if (!text) return { ok: false, error: '空では送れません' };
    const ids = new Set(readAll_(book.getSheetByName(SHEET.members)).filter(m => m['役割'] !== 'coach' && m['名前']).map(m => String(m.id)));
    if (!(to === 'board' || ids.has(to))) return { ok: false, error: '置き場所がちがいます' };
    return withLock_(() => {
      const n = { id: 'c' + Utilities.getUuid().slice(0, 8), uid: to, text: clip_(text), at: nowJ_(), by: user.name, byId: user.id, edited: '' };
      book.getSheetByName(SHEET.cnotes).appendRow(COLS.cnotes.map(c => n[c]));
      return { ok: true, note: cleanC_(n) };
    });
  }
  if ((a === 'editCnote' || a === 'deleteCnote') && coach) {
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.cnotes); const v = sh.getDataRange().getValues(); const h = v[0]; const ci = name => h.indexOf(name);
      for (let i = 1; i < v.length; i++) {
        if (String(v[i][ci('id')]) !== String(b.noteId)) continue;
        if (String(v[i][ci('byId')]) !== user.id) return { ok: false, error: '書いた顧問だけが直せます' };
        if (a === 'deleteCnote') { sh.deleteRow(i + 1); return { ok: true }; }
        const text = String(b.text || '').trim(); if (!text) return { ok: false, error: '空では保存できません' };
        const now = nowJ_();
        sh.getRange(i + 1, ci('text') + 1).setValue(clip_(text)); sh.getRange(i + 1, ci('edited') + 1).setValue(now);
        const o = {}; h.forEach((k, j) => o[k] = v[i][j]); o.text = clip_(text); o.edited = now; return { ok: true, note: cleanC_(o) };
      }
      return { ok: false, error: 'メモが見つかりません' };
    });
  }
  if (a === 'cnoteRead' && coach) {
    const ids = (b.ids || []).map(String).slice(0, 200);
    return withLock_(() => {
      const sh = book.getSheetByName(SHEET.creads); const have = new Set(readAll_(sh).filter(r => String(r.uid) === user.id).map(r => String(r.noteId)));
      const now = nowJ_(); ids.filter(id => !have.has(id)).forEach(id => sh.appendRow([id, user.id, now])); return { ok: true };
    });
  }
  if (a === 'deleteReports' && coach) {
    const mid = String(b.matchId || ''); if (!mid) return { ok: false, error: '試合がちがいます' };
    return withLock_(() => { deleteReportRows_(book, mid); return { ok: true }; });
  }
  return { ok: false, error: 'できない操作です' };
}

/* ---- 試合レポート（1人分のデータを、j1〜j8の8マスに分けて入れる。先頭の ~ は式にさせないための印） ---- */
function reportsOf_(book) {
  return readAll_(book.getSheetByName(SHEET.reports)).map(r => ({
    id: String(r.id), matchId: String(r.matchId), uid: String(r.uid), at: String(r.at), by: String(r.by || ''),
    data: ['j1', 'j2', 'j3', 'j4', 'j5', 'j6', 'j7', 'j8'].map(k => String(r[k] == null ? '' : r[k]).replace(/^~/, '')).join('')
  }));
}
/* ---- ジャンプ測定（1行＝測定日×部員。名前は部員シートから付ける） ---- */
function jgoalsOf_(book) {
  const sh = book.getSheetByName(SHEET.jgoals); if (!sh) return [];
  return readAll_(sh).filter(g => String(g.uid)).map(g => ({ uid: String(g.uid), run: String(g.run || ''), stand: String(g.stand || ''), jh: String(g.jh || ''), vj: String(g.vj || ''), at: String(g.at || ''), by: String(g.by || '') }));
}
function jumpsOf_(book) {
  const names = {}, gone = {}; readAll_(book.getSheetByName(SHEET.members)).forEach(m => { names[String(m.id)] = String(m['名前'] || ''); if (isRetired_(m)) gone[String(m.id)] = true; });
  const nm = u => /^ref:/.test(u) ? u.slice(4) : names[u];
  const rows = readAll_(book.getSheetByName(SHEET.jumps)).filter(r => nm(String(r.uid))).map(r => ({
    id: String(r.id), uid: String(r.uid), name: nm(String(r.uid)), date: dstr_(r.date), stand: String(r.stand || ''), run: String(r.run || ''), reach: String(r.reach || '')
  }));
  /* 引退した部員は、測定の一覧から外して「○○のベスト」（参考線）1行にまとめる */
  const best = {}; const top = v => Math.max.apply(null, String(v || '').split(/[\s,、　]+/).map(Number).filter(x => x > 0).concat([0]));
  rows.filter(r => gone[r.uid]).sort((a, b) => a.date.localeCompare(b.date)).forEach(r => {
    const b = best[r.uid] = best[r.uid] || { id: 'x' + r.uid, uid: 'ref:' + r.name, name: r.name, date: 'ref', stand: 0, run: 0, reach: '' };
    b.stand = Math.max(b.stand, top(r.stand)); b.run = Math.max(b.run, top(r.run)); if (top(r.reach)) b.reach = String(top(r.reach));
  });
  return rows.filter(r => !gone[r.uid]).concat(Object.keys(best).map(k => Object.assign(best[k], { stand: best[k].stand ? String(best[k].stand) : '', run: best[k].run ? String(best[k].run) : '' })));
}
function deleteReportRows_(book, mid) {
  const sh = book.getSheetByName(SHEET.reports); const v = sh.getDataRange().getValues(); const ci = v[0].indexOf('matchId');
  for (let i = v.length - 1; i >= 1; i--) if (String(v[i][ci]) === mid) sh.deleteRow(i + 1);
}

/** 列が足りない古い表に、見出しを足す（初回の列を足すときは、合言葉の入っている全員を「はじめ」にする） */
function ensureColumns_(book) {
  Object.keys(SHEET).forEach(k => {
    let sh = book.getSheetByName(SHEET[k]);
    if (!sh) { sh = book.insertSheet(SHEET[k]); sh.getRange(1, 1, sh.getMaxRows(), COLS[k].length).setNumberFormat('@'); sh.getRange(1, 1, 1, COLS[k].length).setValues([COLS[k]]).setFontWeight('bold'); sh.setFrozenRows(1); return; }
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    COLS[k].forEach((name, i) => {
      if (head.indexOf(name) !== -1) return;
      sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@');
      sh.getRange(1, i + 1).setValue(name).setFontWeight('bold');
      if (k === 'members' && name === '初回') {
        const v = sh.getDataRange().getValues();
        for (let r = 1; r < v.length; r++) if (v[r][0] !== '') sh.getRange(r + 1, i + 1).setValue('はじめ');
      }
    });
  });
}

/* ---- 道具 ---- */
function book_() {
  const id = PropertiesService.getScriptProperties().getProperty(PROP_ID);
  if (!id) throw new Error('setupPracticeNote がまだです');
  return SpreadsheetApp.openById(id);
}
function findUser_(book, key) {
  key = String(key || '').trim(); if (!key) return null;
  const r = readAll_(book.getSheetByName(SHEET.members)).find(x => String(x['合言葉']) === key && x['名前']);
  return r ? { id: String(r.id), name: String(r['名前']), role: String(r['役割'] || 'student'), first: String(r['初回'] || '') !== '', grade: gradeOf_(r['学年']) } : null;
}
/** アプリを開いた時刻を「部員」シートの「最後に開いた」に残す（5分以内の書き直しはしない） */
function touch_(book, user) {
  try {
    const sh = book.getSheetByName(SHEET.members); const v = sh.getDataRange().getValues(); const h = v[0];
    const ci = h.indexOf('最後に開いた'), ii = h.indexOf('id'); if (ci < 0 || ii < 0) return;
    const now = new Date();
    for (let i = 1; i < v.length; i++) {
      if (String(v[i][ii]) !== user.id) continue;
      const prev = Date.parse(tstr_(v[i][ci]));
      if (!(prev && now - prev < 5 * 60 * 1000)) sh.getRange(i + 1, ci + 1).setValue(nowJ_());
      return;
    }
  } catch (e) {}
}
/* ===== 予定：Googleカレンダー「部活」を読んで、部員に見せてよいものだけ返す =====
 * 出すもの：名前・日付・時刻・場所。説明欄（メモ）は出さない。
 * 出さないもの：名前に「顧問」が入る予定・名前の頭に🔒
 * 誕生日（🎂／誕生日）は出すが、名前の（ ）の中（フルネーム）は消す
 * カレンダーは名前「部活」で探す（IDはここに書かない）。10分ごとに読み直す */
const CAL_NAME = '部活';
const SCHED_DAYS = 21;
function schedule_() {
  let cache = null; try { cache = CacheService.getScriptCache(); const hit = cache.get('pn_sched'); if (hit) return JSON.parse(hit); } catch (e) {}
  let out = [];
  try {
    const cal = CalendarApp.getCalendarsByName(CAL_NAME)[0];
    if (!cal) return [];
    const now = new Date(); const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const to = new Date(from.getTime() + SCHED_DAYS * 86400000);
    out = cal.getEvents(from, to).filter(showEv_).map(evObj_).sort(evSort_);
  } catch (e) { return []; }
  try { if (cache) cache.put('pn_sched', JSON.stringify(out), 600); } catch (e) {}
  return out;
}
/* ===== 次の大会（2026-12-10 本人「大会まであと何日かアプリで示してわかりやすく」→名前に「大会」「予選」が入る予定・次の1つだけ・ホームと予定のタブ）
   予定の一覧（3週間）より先にもあるので、120日先まで探す。①②などの番号は外して出す。日数はアプリが端末の日付で数える ---- */
const TOUR_DAYS = 120;
function tourney_() {
  let cache = null; try { cache = CacheService.getScriptCache(); const hit = cache.get('pn_tour'); if (hit) return JSON.parse(hit); } catch (e) {}
  let out = null;
  try {
    const cal = CalendarApp.getCalendarsByName(CAL_NAME)[0]; if (!cal) return null;
    const now = new Date(); const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const to = new Date(from.getTime() + TOUR_DAYS * 86400000);
    const es = cal.getEvents(from, to).filter(showEv_).map(evObj_).filter(e => /大会|予選/.test(e.title)).sort(evSort_);
    if (es.length) out = { title: es[0].title.replace(/[\s　]*[①-⑳0-9０-９]+$/, '').trim(), date: es[0].date, place: es[0].place || '' };
  } catch (e) { return null; }
  try { if (cache) cache.put('pn_tour', JSON.stringify(out), 600); } catch (e) {}
  return out;
}
/** 部員に出す予定か（名前に「顧問」が入る予定・頭に🔒の予定は出さない） */
function showEv_(ev) { const t = String(ev.getTitle() || '').trim(); return !!t && t.indexOf('顧問') < 0 && t.indexOf('🔒') !== 0; }
/** カレンダーの予定を、アプリに渡す形に。key＝予定を見分ける印（くり返しの予定は日付つき。部員には渡さない） */
function evObj_(ev) {
  const f = d => Utilities.formatDate(d, 'Asia/Tokyo', 'yyyy-MM-dd'), hm = d => Utilities.formatDate(d, 'Asia/Tokyo', 'H:mm');
  let title = String(ev.getTitle()).trim();
  if (title.indexOf('🎂') >= 0 || title.indexOf('誕生日') >= 0) title = title.replace(/[（(][^）)]*[）)]/g, '').trim();
  const all = ev.isAllDayEvent();
  const st = all ? ev.getAllDayStartDate() : ev.getStartTime(), en = all ? ev.getAllDayEndDate() : ev.getEndTime();
  let rec = false; try { rec = ev.isRecurringEvent(); } catch (e) {}
  return { key: String(ev.getId()) + (rec ? '@' + f(st) : ''), title, date: f(st), end: all ? f(new Date(en.getTime() - 86400000)) : f(en), allDay: all,
    start: all ? '' : hm(st), endTime: all ? '' : hm(en), place: String(ev.getLocation() || '').trim() };
}
function evSort_(a, b) { return (a.date + (a.start || '00:00').padStart(5, '0')).localeCompare(b.date + (b.start || '00:00').padStart(5, '0')); }
const EV_FIELDS = ['title', 'date', 'end', 'allDay', 'start', 'endTime', 'place'];
function evSame_(a, b) { return !!a && !!b && EV_FIELDS.every(k => String(a[k]) === String(b[k])); }
function evPick_(e) { const o = {}; EV_FIELDS.forEach(k => o[k] = e[k]); return o; }
function pj_(s) { try { return s ? JSON.parse(String(s)) : null; } catch (e) { return null; } }

/* ===== 予定の変更を見つける（2026-12-10 本人「予定が変更された場合 それを分かりやすく表示したい」→顧問が確かめてから部員に印）
   アプリが使われたとき（10分に1回まで）、60日先までの予定を前の控えと比べる。前の控えの範囲に入っていた日の予定だけ「追加」にする
   （日がたって範囲に入ってきただけの予定は追加にしない）。同じ予定の確認待ちが残っていれば、1件にまとめ直す ---- */
const SCHG_DAYS = 60, SCHG_PROP = 'PN_SCHED_HZ';
function detectSched_(book) {
  try {
    const cache = CacheService.getScriptCache(); if (cache.get('pn_sdet')) return;
    const l = LockService.getScriptLock(); if (!l.tryLock(3000)) return;
    try {
      if (cache.get('pn_sdet')) return;
      const cal = CalendarApp.getCalendarsByName(CAL_NAME)[0]; if (!cal) return;
      const now = new Date(); const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const to = new Date(from.getTime() + SCHG_DAYS * 86400000);
      const f = d => Utilities.formatDate(d, 'Asia/Tokyo', 'yyyy-MM-dd'); const t = f(from), hz = f(new Date(to.getTime() - 86400000));
      const cur = {}; cal.getEvents(from, to).filter(showEv_).map(evObj_).forEach(e => { cur[e.key] = e; });
      const props = PropertiesService.getScriptProperties(); const prevHz = props.getProperty(SCHG_PROP);
      const snap = book.getSheetByName(SHEET.ssnap); const prev = {};
      readAll_(snap).forEach(r => { const e = pj_(r.json); if (e) prev[String(r.key)] = e; });
      if (prevHz) {
        const found = [];
        Object.keys(cur).forEach(k => {
          const a = cur[k], b = prev[k];
          if (!b) { if (a.date <= prevHz) found.push({ key: k, before: null, after: a }); }
          else if (!evSame_(a, b)) found.push({ key: k, before: b, after: a });
        });
        Object.keys(prev).forEach(k => { const b = prev[k]; if (!cur[k] && (b.end || b.date) >= t && b.date <= hz) found.push({ key: k, before: b, after: null }); });
        if (found.length) saveChanges_(book, found);
      }
      const rows = Object.keys(cur).map(k => [k, cur[k].date, JSON.stringify(evPick_(cur[k]))]);
      const last = snap.getLastRow(); if (last > 1) snap.getRange(2, 1, last - 1, 3).clearContent();
      if (rows.length) snap.getRange(2, 1, rows.length, 3).setNumberFormat('@').setValues(rows);
      props.setProperty(SCHG_PROP, hz);
      cache.put('pn_sdet', '1', 600);
    } finally { l.releaseLock(); }
  } catch (e) {}
}
/** 見つけた変更を「予定の変更」シートへ。同じ予定の確認待ちがあれば、もとの姿（before）は残して1件にまとめ直す */
function saveChanges_(book, found) {
  const sh = book.getSheetByName(SHEET.schg); const v = sh.getDataRange().getValues(); const h = v[0]; const ci = n => h.indexOf(n);
  const kindOf = (b, a) => !b ? '追加' : !a ? '中止' : '変更';
  const dateOf = (b, a) => (a || b).date;
  const del = [];
  found.forEach(x => {
    let row = -1;
    for (let i = 1; i < v.length; i++) if (String(v[i][ci('key')]) === x.key && String(v[i][ci('status')]) === '') { row = i; break; }
    if (row < 0) {
      const r = { id: 's' + Utilities.getUuid().slice(0, 8), key: x.key, kind: kindOf(x.before, x.after), date: dateOf(x.before, x.after),
        before: x.before ? JSON.stringify(evPick_(x.before)) : '', after: x.after ? JSON.stringify(evPick_(x.after)) : '', at: nowJ_(), status: '', by: '', decided: '' };
      sh.appendRow(COLS.schg.map(c => r[c])); return;
    }
    const b0 = pj_(v[row][ci('before')]);
    if ((!b0 && !x.after) || (b0 && x.after && evSame_(b0, x.after))) { del.push(row + 1); return; }  // 増えてすぐ消えた／もとにもどった
    sh.getRange(row + 1, 1, 1, COLS.schg.length).setValues([COLS.schg.map(c => c === 'kind' ? kindOf(b0, x.after) : c === 'date' ? dateOf(b0, x.after)
      : c === 'after' ? (x.after ? JSON.stringify(evPick_(x.after)) : '') : c === 'at' ? nowJ_() : v[row][ci(c)])]);
  });
  del.sort((a, b) => b - a).forEach(r => sh.deleteRow(r));
}
/** 部員に渡す予定に、顧問が「知らせる」にした変更の印を付ける（予定の日が過ぎるまで）。中止の予定は、取り消し線で出すために足す */
function markSched_(book, list) {
  const t = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd'), lastDay = Utilities.formatDate(new Date(Date.now() + SCHED_DAYS * 86400000), 'Asia/Tokyo', 'yyyy-MM-dd');
  const latest = {};
  readAll_(book.getSheetByName(SHEET.schg)).filter(r => r.status === 'ok' || r.status === 'no').forEach(r => {
    const k = String(r.key), p = latest[k]; if (!p || Date.parse(tstr_(r.decided)) >= Date.parse(tstr_(p.decided))) latest[k] = r;
  });
  const keys = new Set(list.map(e => e.key));
  const out = list.map(e => {
    const r = latest[e.key]; const o = Object.assign({}, e); delete o.key;
    if (r && r.status === 'ok' && r.kind !== '中止') { o.chg = String(r.kind); o.cid = String(r.id); const b = pj_(r.before); if (b && r.kind === '変更') o.was = b; }
    return o;
  });
  Object.keys(latest).forEach(k => {
    const r = latest[k]; if (r.status !== 'ok' || r.kind !== '中止' || keys.has(k)) return;
    const b = pj_(r.before); if (!b || (b.end || b.date) < t || b.date > lastDay) return;
    out.push(Object.assign(evPick_(b), { chg: '中止', cid: String(r.id), cancel: true }));
  });
  return out.sort(evSort_);
}
/** 顧問：確認待ちの予定の変更（予定の日が過ぎたものは出さない） */
function pendingSched_(book) {
  const t = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');
  return readAll_(book.getSheetByName(SHEET.schg)).filter(r => !String(r.status) && String(r.date) >= t)
    .map(r => ({ id: String(r.id), kind: String(r.kind), date: String(r.date), before: pj_(r.before), after: pj_(r.after), at: tstr_(r.at) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** 最初に1回だけ（カレンダーを読む許可を出すため）エディタで実行。見つかった予定の数をログに出す */
function checkSchedule() {
  CacheService.getScriptCache().removeAll(['pn_sched', 'pn_tour']);
  const cal = CalendarApp.getCalendarsByName(CAL_NAME)[0];
  Logger.log(cal ? 'カレンダー「' + CAL_NAME + '」が見つかりました。部員に出す予定：' + schedule_().length + '件' : 'カレンダー「' + CAL_NAME + '」が見つかりません（共有がまだか、名前がちがいます）');
}
function readAll_(sh) {
  const v = sh.getDataRange().getValues(); const h = v[0];
  return v.slice(1).filter(r => r.some(c => c !== '')).map(r => { const o = {}; h.forEach((k, i) => o[k] = r[i] instanceof Date ? (TIME_KEYS.has(k) ? tstr_(r[i]) : fmtDate_(r[i])) : r[i]); return o; });
}
/** 表が日付に変えてしまったマスも、文字の日付（2026-10-13）にそろえる */
function dstr_(x) { return x instanceof Date ? fmtDate_(x) : String(x); }
function fmtDate_(d) { return Utilities.formatDate(d, 'Asia/Tokyo', 'yyyy-MM-dd'); }
/* ---- 時刻は日本時間の文字で書く（2026-12-10T07:04:03+09:00。末尾の +09:00 が日本時間の印）。2026-12-10までは世界標準時（…Z）で書いていた ---- */
const TIME_KEYS = new Set(['at', 'received', 'edited', 'decided', '最後に開いた']);
function jst_(d) { return Utilities.formatDate(d, 'Asia/Tokyo', "yyyy-MM-dd'T'HH:mm:ss") + '+09:00'; }
function nowJ_() { return jst_(new Date()); }
/** 表が日時に変えてしまったマスも、日本時間の文字にそろえる */
function tstr_(x) { return x instanceof Date ? jst_(x) : String(x == null ? '' : x); }
/** 前に世界標準時（…Z）で書いた時刻を、1回だけ日本時間の文字に直す（先にバックアップを取る） */
const TZ_PROP = 'PN_TIME_JST';
function toJapanTime_(book) {
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty(TZ_PROP)) return;
    const l = LockService.getScriptLock(); if (!l.tryLock(0)) return;
    try {
      if (props.getProperty(TZ_PROP)) return;
      backup_(book, '日本時間に直す前');
      let n = 0;
      Object.keys(SHEET).forEach(k => {
        const sh = book.getSheetByName(SHEET[k]); if (!sh) return;
        const last = sh.getLastRow(); if (last < 2) return;
        const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
        head.forEach((name, i) => {
          if (!TIME_KEYS.has(String(name))) return;
          const rg = sh.getRange(2, i + 1, last - 1, 1); const v = rg.getValues(); let ch = false;
          v.forEach(r => { const s = String(r[0]); if (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(s)) { const d = new Date(s); if (!isNaN(d)) { r[0] = jst_(d); ch = true; n++; } } });
          if (ch) rg.setValues(v);
        });
      });
      props.setProperty(TZ_PROP, nowJ_() + ' ' + n + '件');
    } finally { l.releaseLock(); }
  } catch (e) {}
}
/** 手で直す（エディタで実行。ふだんはアプリが使われたときに自動で1回だけ動く） */
function toJapanTimeNow() { toJapanTime_(book_()); Logger.log(PropertiesService.getScriptProperties().getProperty(TZ_PROP) || 'まだ直していません'); }
function clean_(r) {
  const o = {}; COLS.entries.forEach(c => { if (c !== 'uid' && c !== 'received') o[c] = r[c]; });
  ['n1', 'n2', 'n3', 'n4'].forEach(k => o[k] = o[k] === '' ? 0 : Number(o[k]));
  ['id', 'date', 'type', 'at'].forEach(k => o[k] = String(o[k]));
  o.star = String(o.star || '') === '1';
  o.priv = String(o.priv || '') === '1';
  return o;
}
/** 本人が「自分だけ」にした記録は、顧問には日付・練習／試合・数字だけ渡す（中身はここで消してから送る） */
const PRIV_TEXT = ['focus', 'opp', 'r1', 'r2', 'r3', 'r4', 'good', 'bad', 'heard', 'mgood', 'mbad', 'tgood', 'tbad', 'mprac', 'tocoach', 'next', 'what', 'memo', 'free'];
function hidePriv_(e) { if (!e.priv) return e; const o = Object.assign({}, e); PRIV_TEXT.forEach(k => o[k] = ''); o.star = false; return o; }
function cleanR_(r) { return { id: String(r.id), entryId: String(r.entryId), text: String(r.text).replace(/^'/, ''), at: String(r.at), by: String(r.by || '佐藤'), byId: String(r.byId || ''), edited: String(r.edited || '') }; }
function cleanC_(n) { return { id: String(n.id), uid: String(n.uid), text: String(n.text).replace(/^'/, ''), at: String(n.at), by: String(n.by || ''), byId: String(n.byId || ''), edited: String(n.edited || '') }; }
function cleanK_(k) { return { id: String(k.id), entryId: String(k.entryId), from: String(k.from), to: String(k.to), date: dstr_(k.date), text: String(k.text).replace(/^'/, ''), at: String(k.at), status: String(k.status || ''), by: String(k.by || ''), decided: String(k.decided || ''), sent: String(k.sent || '').replace(/^'/, '') }; }
/* 部員（引退していない・自分以外）の名前。仲間のGOODで「だれのことか」を選ぶため */
function mates_(book, user) { return readAll_(book.getSheetByName(SHEET.members)).filter(r => r['役割'] !== 'coach' && !isRetired_(r) && r['名前'] && String(r.id) !== user.id).map(r => ({ id: String(r.id), name: String(r['名前']), grade: gradeOf_(r['学年']) })); }
function nameMap_(book) { const o = {}; readAll_(book.getSheetByName(SHEET.members)).forEach(r => { o[String(r.id)] = String(r['名前'] || ''); }); return o; }
/* 記録と一緒に届いた仲間のGOODを、確認待ちとして表に足す（同じ記録を2回送っても1回だけ） */
function addKudos_(book, user, en) {
  let list = en.kudos; if (typeof list === 'string') { try { list = JSON.parse(list); } catch (e) { list = []; } }
  if (!Array.isArray(list) || !list.length) return;
  const ok = new Set(mates_(book, user).map(m => m.id));
  const sh = book.getSheetByName(SHEET.kudos); const have = new Set(readAll_(sh).map(r => String(r.entryId)));
  if (have.has(String(en.id))) return;
  const now = nowJ_();
  /* 1つのGOODを何人にも送れる（アプリが選んだ人数分に分けて送る）。3欄×人数ぶんまで */
  list.slice(0, 30).forEach((k, i) => {
    const to = String(k && k.to || ''), text = String(k && k.text || '').trim();
    if (!ok.has(to) || !text) return;
    sh.appendRow([String(en.id) + '_' + i, String(en.id), user.id, to, String(en.date), clip_(text.slice(0, 300)), now, '', '', '']);
  });
}
function cleanN_(n) { return { id: String(n.id), to: String(n.to), targets: String(n.targets || ''), text: String(n.text).replace(/^'/, ''), at: String(n.at), by: String(n.by || '佐藤'), byId: String(n.byId || ''), edited: String(n.edited || ''), img: String(n.img || ''), pin: String(n.pin || '') }; }
/** お知らせの画像の行（表の行番号）。画像の表は大きいので全部は読まず、A列だけを探す */
function nimgRow_(book, id) {
  const sh = book.getSheetByName(SHEET.nimgs); if (!sh || sh.getLastRow() < 2) return 0;
  const hit = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(id).matchEntireCell(true).findNext();
  return hit ? hit.getRow() : 0;
}
function deleteNoticeImg_(book, id) { const r = nimgRow_(book, id); if (r) book.getSheetByName(SHEET.nimgs).deleteRow(r); }
/** 学年の欄から数字だけ取り出す（「2」「2年」どちらでも） */
function gradeOf_(v) { const m = String(v == null ? '' : v).normalize('NFKC').match(/[1-3]/); return m ? m[0] : ''; }
/** そのお知らせがこの部員あてか（学年あては、送ったときの部員の一覧で決める） */
const RETIRED = '引退';
const isMgr_ = u => String(u && u.role || '').trim() === MANAGER_ROLE;
/** マネージャーが測る相手＝引退していない部員（顧問・マネージャーは除く） */
function jumpMembers_(book) { return readAll_(book.getSheetByName(SHEET.members)).filter(r => r['役割'] !== 'coach' && !isRetired_(r) && String(r['役割'] || '').trim() !== MANAGER_ROLE && r['名前']).map(r => ({ id: String(r.id), name: String(r['名前']) })); }
const isRetired_ = r => String(r['役割'] || '').trim() === RETIRED;
function forUser_(n, user) { const to = String(n.to); if (to === user.id) return true; if (user.role === RETIRED) return false; if (to === 'all') return true; return /^grade:/.test(to) && String(n.targets || '').split(',').indexOf(user.id) !== -1; }
function clip_(s) { s = String(s); if (/^[=+@]/.test(s)) s = "'" + s; return s.slice(0, 4000); }
function withLock_(fn) { const l = LockService.getScriptLock(); l.waitLock(15000); try { return fn(); } finally { l.releaseLock(); } }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ===== 記録が届いたら顧問にメールで知らせる =====
 * 宛先はスクリプトのプロパティ PN_NOTIFY_EMAIL（公開リポジトリなのでコードには書かない）。無ければ送らない。
 * 中身は書かない：だれが・いつの・練習／試合／自主練・顧問に見せるか自分だけか・仲間のGOODの件数だけ。
 * 送れなくても記録の保存は止めない（メールの許可がまだのときなど）。 */
const NOTIFY_PROP = 'PN_NOTIFY_EMAIL';
const APP_URL = 'https://slothfront.github.io/practice-note/';
function notifyCoach_(user, en) {
  try {
    const to = PropertiesService.getScriptProperties().getProperty(NOTIFY_PROP);
    if (!to) return;
    const kind = { match: '試合', practice: '練習', self: '自主練' }[String(en.type)] || '記録';
    const vis = en.priv ? '自分だけに残す' : '顧問に見せる';
    let ks = en.kudos; if (typeof ks === 'string') { try { ks = JSON.parse(ks); } catch (e) { ks = []; } }
    const nk = Array.isArray(ks) ? ks.length : 0;
    const body = [user.name + 'が記録を書きました。', '', '日付：' + String(en.date), '種類：' + kind, '公開：' + vis + (en.priv ? '（中身は顧問の画面に出ません）' : '')]
      .concat(nk ? ['仲間のGOOD：' + nk + '件（ホームで確認待ち）'] : []).concat(['', APP_URL]).join('\n');
    MailApp.sendEmail({ to: to, subject: '【PRACTICE NOTE】' + user.name + 'が記録を書きました（' + kind + '・' + vis + '）', body: body, name: 'PRACTICE NOTE' });
  } catch (err) { console.error('notifyCoach_', err); }
}
/** 最初の1回だけエディタで実行：メールを送る許可を出し、試しのメールを1通送る */
function setupNotify() {
  const to = PropertiesService.getScriptProperties().getProperty(NOTIFY_PROP);
  if (!to) { Logger.log('先に「プロジェクトの設定」→「スクリプト プロパティ」に ' + NOTIFY_PROP + '（届けたいメールアドレス）を入れてください'); return; }
  MailApp.sendEmail({ to: to, subject: '【PRACTICE NOTE】記録の知らせを始めました', body: '部員が記録を提出すると、このアドレスに知らせが届きます。\n' + APP_URL, name: 'PRACTICE NOTE' });
  Logger.log('試しのメールを送りました：' + to + '（今日あと送れる数：' + MailApp.getRemainingDailyQuota() + '）');
}

/* ===== バックアップ（表の写し） ===== */
const BACKUP_PROP = 'PN_LAST_BACKUP';
/** 前のバックアップから7日たっていたら写しを作る（アプリが使われたときに呼ばれる。同時に2つ作らない） */
function weeklyBackup_(book) {
  try {
    const props = PropertiesService.getScriptProperties();
    const last = Number(props.getProperty(BACKUP_PROP) || 0);
    if (Date.now() - last < 7 * 86400000) return;
    const l = LockService.getScriptLock(); if (!l.tryLock(0)) return;
    try {
      if (Date.now() - Number(props.getProperty(BACKUP_PROP) || 0) < 7 * 86400000) return;
      backup_(book, '');
      props.setProperty(BACKUP_PROP, String(Date.now()));
    } finally { l.releaseLock(); }
  } catch (e) {}
}
function backup_(book, tag) {
  const name = 'PRACTICE NOTE 記録_バックアップ_' + (tag ? tag + '_' : '') + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyyMMdd_HHmm');
  const copy = book.copy(name);
  return { name, url: copy.getUrl() };
}
/** 手でバックアップを取る（エディタで実行） */
function backupNow() { const r = backup_(book_(), '手動'); Logger.log('作りました：' + r.name + '\n' + r.url); }

/* ===== 代の切り替え（エディタで実行。どれも先にバックアップを取る） ===== */
/** 3年生を引退にする */
function retireGrade3() { retireGrade_('3'); }
/** 2年生を引退にする（3年生がいない年に2年生が引退するとき） */
function retireGrade2() { retireGrade_('2'); }
function retireGrade_(g) {
  const book = book_(); backup_(book, g + '年引退前');
  const sh = book.getSheetByName(SHEET.members); const v = sh.getDataRange().getValues(); const h = v[0];
  const ri = h.indexOf('役割'), gi = h.indexOf('学年'), ni = h.indexOf('名前'); const done = [];
  for (let i = 1; i < v.length; i++) {
    if (!v[i][ni] || String(v[i][ri]) === 'coach' || String(v[i][ri]).trim() === RETIRED) continue;
    if (gradeOf_(v[i][gi]) !== g) continue;
    sh.getRange(i + 1, ri + 1).setValue(RETIRED); done.push(String(v[i][ni]));
  }
  try { CacheService.getScriptCache().remove('pn_sched'); } catch (e) {}
  Logger.log(done.length ? g + '年生を引退にしました：' + done.join('・') + '（もどすときは「役割」を student に）' : g + '年生の部員が見つかりませんでした');
}
/** 4月：引退していない部員の学年を1つ上げる */
function nextSchoolYear() {
  const book = book_(); backup_(book, '学年を上げる前');
  const sh = book.getSheetByName(SHEET.members); const v = sh.getDataRange().getValues(); const h = v[0];
  const ri = h.indexOf('役割'), gi = h.indexOf('学年'), ni = h.indexOf('名前'); const done = [];
  for (let i = 1; i < v.length; i++) {
    if (!v[i][ni] || String(v[i][ri]) === 'coach' || String(v[i][ri]).trim() === RETIRED) continue;
    const g = Number(gradeOf_(v[i][gi])); if (!g) continue;
    sh.getRange(i + 1, gi + 1).setValue(String(g + 1)); done.push(String(v[i][ni]) + ' ' + g + '→' + (g + 1));
  }
  Logger.log('学年を上げました：' + done.join('、'));
}
