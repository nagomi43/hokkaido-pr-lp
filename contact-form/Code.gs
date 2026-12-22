/**
 * LPの相談フォームの受け取り口（Google Apps Script）。
 * 1. Turnstile でロボットでないことを確かめる
 * 2. 相談内容を自分宛てにメールする
 * 3. 相手に受付確認メールを送る
 *
 * スクリプト プロパティに TURNSTILE_SECRET を入れておくこと。コードには書かない。
 * デプロイ設定: 次のユーザーとして実行=自分 / アクセスできるユーザー=全員
 */
const HOST = 'hokkaido-pr-lp.pages.dev'; // 公開前の確認用ページ（◯◯.hokkaido-pr-lp.pages.dev）も受け付ける
const LIMITS = { shop: 100, name: 100, email: 254, url: 500, want: 3000 };

function doPost(e) {
  try {
    return reply_(handle_(JSON.parse(e.postData.contents)));
  } catch (err) {
    console.error(err);
    return reply_({ ok: false, error: 'server' });
  }
}

function handle_(data) {
  const f = {};
  for (const key in LIMITS) {
    f[key] = String(data[key] == null ? '' : data[key]).trim();
    if (f[key].length > LIMITS[key]) return { ok: false, error: 'input' };
    if (key !== 'want') f[key] = f[key].replace(/[\r\n]+/g, ' ');
  }
  if (!f.shop || !f.name || !f.want || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(f.email)) {
    return { ok: false, error: 'input' };
  }
  if (!isHuman_(data.token)) return { ok: false, error: 'robot' };

  const me = Session.getEffectiveUser().getEmail();
  MailApp.sendEmail({
    to: me,
    replyTo: f.email,
    subject: '【LPから相談】' + f.shop,
    body: [
      'お店・会社：' + f.shop,
      'お名前：' + f.name,
      'メール：' + f.email,
      'URL：' + (f.url || 'なし'),
      '',
      '動画で見せたいもの：',
      f.want,
      '',
      'このメールに返信すると、相談した方に届きます。',
    ].join('\n'),
  });

  // 確認メールが送れなくても、相談自体は届いているので受付完了とする。
  // 他人のアドレスを使った迷惑メールに悪用されないよう、入力内容は載せない。
  let confirmed = true;
  try {
    MailApp.sendEmail({
      to: f.email,
      name: 'Nagomi AI Studio',
      replyTo: me,
      subject: 'ご相談を受け付けました｜Nagomi AI Studio',
      body: [
        'ご相談ありがとうございます。Nagomi AI Studioの鈴木です。',
        '',
        '内容を受け取りました。2営業日以内に、このメールアドレスへお返事します。',
        '写真やロゴがあれば、このメールに返信してお送りいただけます。',
        '',
        'お心当たりがない場合は、このメールを削除してください。',
        '',
        'Nagomi AI Studio',
        'https://hokkaido-pr-lp.pages.dev/',
      ].join('\n'),
    });
  } catch (err) {
    console.error(err);
    confirmed = false;
  }
  return { ok: true, confirmed: confirmed };
}

function isHuman_(token) {
  if (!token || String(token).length > 2048) return false;
  const secret = PropertiesService.getScriptProperties().getProperty('TURNSTILE_SECRET');
  if (!secret) throw new Error('TURNSTILE_SECRET が設定されていません');
  const res = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'post',
    payload: { secret: secret, response: String(token) },
    muteHttpExceptions: true,
  });
  const result = JSON.parse(res.getContentText());
  const host = String(result.hostname || '');
  return result.success === true && (host === HOST || host.endsWith('.' + HOST));
}

function reply_(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}
