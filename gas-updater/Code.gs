/**
 * SLOTHFRONT 更新係（別のスクリプト・旧名 PRACTICE NOTE 更新係）
 * GitHub Actions の合図を受けて、アプリのGAS（受け口）の中身を GitHub の main と同じにし、新しいバージョンでデプロイし直す。
 * 2026-11-28 から何個でものアプリを受け持つ（下の TARGETS に1行ずつ）。合図に repo が無いときは PRACTICE NOTE（前と同じ動き）。
 * 本体のGASには手を入れずに済むよう、Apps Script API はこの「更新係」だけが使う（自分の Google Cloud プロジェクトにつなぐのはこちらだけ）。
 *
 * 最初に1回だけ（PRACTICE NOTE のときに済んでいる）：
 *  1) makeUpdateToken を実行 → ログの1行を GitHub の Secrets「GAS_UPDATE_TOKEN」へ（アプリのリポジトリごとに同じ値を入れる）
 *  2) デプロイ → ウェブアプリ・実行ユーザー「自分」・アクセス「全員」→ URL を GitHub の Secrets「GAS_UPDATER_URL」へ（同じく、リポジトリごとに同じ値）
 * アプリを足すとき：TARGETS に1行（scriptId＝本体のプロジェクトの設定にある「スクリプトID」・deployId＝本体の GAS_URL の /s/ と /exec の間）
 */
const TARGETS = {
  'slothfront/practice-note': {
    name: 'PRACTICE NOTE',
    scriptId: '',   // ← PRACTICE NOTE 本体のスクリプトID（前のコードの MAIN_SCRIPT_ID と同じもの）
    deployId: 'AKfycbxONTyT55jOqV12OJ_zWSkl8_twA-D3VZa05XI5MdI6baa14Qw06jIdtZdWlyLu8OE2',
    mustHave: ['function handle_(', 'function doPost('],   // これが無いコードは入れない（別のアプリのコードの取り違えを止める）
  },
  'slothfront/learn-forever': {
    name: 'LEARN FOREVER',
    scriptId: '',   // ← LEARN FOREVER 本体のスクリプトID
    deployId: 'AKfycbw5WPIT_TaPFNTPnfhR6gCJ9i6Q8Jq3gvaD1nMfWjSljbClWnmWS4CHLuZTqdnUnEig',   // LEARN FOREVER のウェブアプリ（GAS_URL の /s/ と /exec の間）
    mustHave: ['function mergeState_(', 'function doPost('],
  },
};
const DEFAULT_REPO = 'slothfront/practice-note';   // 合図に repo が無いとき（PRACTICE NOTE の Actions は repo を送らない）
const UPDATE_PROP = 'PN_UPDATE_TOKEN';              // 合言葉の置き場（名前は前のまま＝作り直さなくてよい）

function doPost(e) {
  let b = {};
  try { b = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: '形がちがいます' }); }
  const t = PropertiesService.getScriptProperties().getProperty(UPDATE_PROP);
  if (!t || String(b.token || '') !== t) return json_({ ok: false, error: '合図がちがいます' });
  const l = LockService.getScriptLock(); l.waitLock(60000);
  try { return json_(updateMain_(String(b.repo || DEFAULT_REPO), String(b.sha || ''))); } finally { l.releaseLock(); }
}
function doGet() { return json_({ ok: true, app: 'SLOTHFRONT 更新係', targets: Object.keys(TARGETS) }); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** 最初に1回だけ実行：合図用の合言葉を作る（許可の画面もここで出る）。作り直すと、全部のリポジトリの Secrets を入れ直すことになる */
function makeUpdateToken() {
  const t = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty(UPDATE_PROP, t);
  ScriptApp.getOAuthToken(); UrlFetchApp.getRequest('https://api.github.com/');
  Logger.log('GitHub の Secrets「GAS_UPDATE_TOKEN」に、次の1行をそのまま入れてください（ここ以外には貼らない）\n' + t);
}
/** 手で動かすとき（つながるかの確認にも使える） */
function updateNow() { Logger.log(JSON.stringify(updateMain_(DEFAULT_REPO, ''))); }
function updateLearnForever() { Logger.log(JSON.stringify(updateMain_('slothfront/learn-forever', ''))); }

function updateMain_(repo, shaIn) {
  let sha = '';
  const T = TARGETS[repo];
  const out = (ok, msg) => { Logger.log((T ? T.name + '：' : '') + msg); return { ok, repo, sha: sha.slice(0, 7), result: (T ? T.name + '：' : '') + msg }; };
  try {
    if (!T) return out(false, '受け持っていないリポジトリです（' + repo + '）');
    if (!T.scriptId || !T.deployId) return out(false, 'TARGETS の scriptId か deployId がまだ空です');
    const gh = u => UrlFetchApp.fetch(u, { muteHttpExceptions: true, headers: { 'User-Agent': 'slothfront-updater' } });
    if (/^[0-9a-f]{40}$/.test(shaIn)) sha = shaIn;
    else {
      const c = gh('https://api.github.com/repos/' + repo + '/commits/main');
      if (c.getResponseCode() !== 200) return out(false, 'GitHubに届きません（' + c.getResponseCode() + '）');
      sha = String(JSON.parse(c.getContentText()).sha || '');
    }
    const raw = path => {
      const r = gh('https://raw.githubusercontent.com/' + repo + '/' + sha + '/' + path);
      if (r.getResponseCode() !== 200) throw new Error(path + ' が読めません（' + r.getResponseCode() + '）');
      return r.getContentText();
    };
    const code = raw('gas/Code.gs'), manifest = raw('gas/appsscript.json');
    try { new Function(code); JSON.parse(manifest); } catch (e) { return out(false, '入れ替えない：コードの形がちがう（' + e.message + '）'); }
    if (T.mustHave.some(s => code.indexOf(s) < 0)) return out(false, '入れ替えない：' + T.name + ' の受け口のコードではない');
    const api = (method, path, body) => {
      const o = { method, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
      if (body) { o.contentType = 'application/json'; o.payload = JSON.stringify(body); }
      const r = UrlFetchApp.fetch('https://script.googleapis.com/v1/projects/' + T.scriptId + path, o);
      const j = JSON.parse(r.getContentText() || '{}');
      if (r.getResponseCode() >= 300) throw new Error('Apps Script API ' + r.getResponseCode() + '：' + ((j.error && j.error.message) || ''));
      return j;
    };
    const cur = api('get', '/content');
    const same = (cur.files || []).filter(f => f.type === 'SERVER_JS').length === 1 && (cur.files || []).some(f => f.type === 'SERVER_JS' && f.source === code) && (cur.files || []).some(f => f.name === 'appsscript' && f.source === manifest);
    if (!same) {
      /* 本体のスクリプトのファイル（コード.gs など名前がちがっても）は全部この1枚に置きかえる。HTMLがあれば残す */
      const files = (cur.files || []).filter(f => f.type === 'HTML')
        .concat([{ name: 'Code', type: 'SERVER_JS', source: code }, { name: 'appsscript', type: 'JSON', source: manifest }]);
      api('put', '/content', { files });
    }
    const v = api('post', '/versions', { description: 'GitHub ' + sha.slice(0, 7) });
    api('put', '/deployments/' + T.deployId, { deploymentConfig: { versionNumber: v.versionNumber, manifestFileName: 'appsscript', description: 'GitHub ' + sha.slice(0, 7) } });
    return out(true, (same ? '中身は同じ・' : '中身を入れ替え・') + 'バージョン ' + v.versionNumber + ' でデプロイしました');
  } catch (e) {
    return out(false, '失敗：' + String(e && e.message || e));
  }
}
