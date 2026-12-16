// Itchy Lemon STORE — Apps Script transactional relay. No public checkout access.
// Run initializeStoreMailer once as the script owner, then deploy as a web app.
// Copy STORE_MAIL_SECRET directly from Script Properties to the Worker secret.
// Do not change STORE_MAIL_MODE from test to live until explicitly approved.
function initializeStoreMailer() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('STORE_MAIL_SECRET')) {
    p.setProperty('STORE_MAIL_SECRET', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').toLowerCase());
  }
  if (!p.getProperty('STORE_MAIL_MODE')) p.setProperty('STORE_MAIL_MODE', 'test');
  if (!p.getProperty('STORE_MAIL_TEST_TO')) p.setProperty('STORE_MAIL_TEST_TO', 'itchylemon.booking@gmail.com');
}
function relayResponse_(status, id) {
  return ContentService.createTextOutput(JSON.stringify({status: status, id: id || ''})).setMimeType(ContentService.MimeType.JSON);
}
function relayHex_(bytes) {
  return bytes.map(function(b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function relayEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function doPost(e) {
  let id = '';
  try {
    const raw = e && e.postData && e.postData.contents;
    if (typeof raw !== 'string' || raw.length > 200000) return relayResponse_('rejected');
    const envelope = JSON.parse(raw);
    if (typeof envelope.payload !== 'string' || !/^[a-f0-9]{64}$/.test(envelope.signature || '')) return relayResponse_('rejected');
    const props = PropertiesService.getScriptProperties();
    const secret = props.getProperty('STORE_MAIL_SECRET');
    if (!/^[a-f0-9]{64}$/.test(secret || '')) return relayResponse_('disabled');
    const expected = relayHex_(Utilities.computeHmacSha256Signature('il-store-mail-v1:' + envelope.payload, secret, Utilities.Charset.UTF_8));
    if (!relayEqual_(expected, envelope.signature)) return relayResponse_('rejected');
    const payload = JSON.parse(envelope.payload);
    const now = Math.floor(Date.now() / 1000);
    if (!/^[a-f0-9]{64}$/.test(payload.id || '') || !Number.isSafeInteger(payload.created) || payload.created > now + 30 || now - payload.created > 300) return relayResponse_('rejected');
    id = payload.id;
    const mode = props.getProperty('STORE_MAIL_MODE');
    if (mode !== 'test' && mode !== 'live') return relayResponse_('disabled', id);
    if (payload.action === 'ping') return relayResponse_('ready', id);
    if (payload.action !== 'send' || typeof payload.to !== 'string' || payload.to.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(payload.to)) return relayResponse_('rejected', id);
    const testRecipients = [props.getProperty('STORE_MAIL_TEST_TO'), props.getProperty('STORE_MAIL_TEST_TO_EXTRA')].filter(Boolean).map(function(v) { return v.trim().toLowerCase(); });
    if (mode === 'test' && !testRecipients.includes(payload.to.trim().toLowerCase())) return relayResponse_('rejected', id);
    if (mode === 'live' && payload.test === true) return relayResponse_('rejected', id);
    if (!['Itchy Lemon | Your order confirmation','Itchy Lemon | Your renewed order access','Itchy Lemon | STORE email test','Itchy Lemon | Your order confirmation [TEST]'].includes(payload.subject)) return relayResponse_('rejected', id);
    if (payload.subject === 'Itchy Lemon | Your order confirmation [TEST]' && (mode !== 'test' || payload.test !== true)) return relayResponse_('rejected', id);
    if (payload.subject === 'Itchy Lemon | STORE email test' && mode !== 'test') return relayResponse_('rejected', id);
    if (typeof payload.text !== 'string' || !payload.text || payload.text.length > 65000 || typeof payload.html !== 'string' || !payload.html || payload.html.length > 110000) return relayResponse_('rejected', id);
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) return relayResponse_('busy', id);
    const key = 'relay_' + id;
    try {
      const all = props.getProperties();
      for (const k in all) {
        if (k.indexOf('relay_') === 0 && Number(all[k].split(':')[0]) < now - 900) props.deleteProperty(k);
      }
      const prior = props.getProperty(key);
      if (prior) return relayResponse_(prior.endsWith(':sent') ? 'sent' : 'unknown', id);
      if (MailApp.getRemainingDailyQuota() < 1) return relayResponse_('quota', id);
      // Persist claim before attempting delivery; do not retry an ambiguous outcome.
      props.setProperty(key, now + ':pending');
      try {
        MailApp.sendEmail({to: payload.to, subject: payload.subject, body: payload.text, htmlBody: payload.html, name: 'ITCHY LEMON STORE', replyTo: 'contact@itchylemon.com'});
        props.setProperty(key, now + ':sent');
        return relayResponse_('sent', id);
      } catch (_) {
        return relayResponse_('unknown', id);
      }
    } finally { lock.releaseLock(); }
  } catch (_) { return relayResponse_('rejected', id); }
}
