const config = require('../config');

async function sendOtpViaProvider(phone, otp) {
  if (config.otpProvider === 'msg91') {
    if (!config.msg91AuthKey || !config.msg91TemplateId) throw new Error('MSG91 credentials are not configured');
    const response = await fetch('https://control.msg91.com/api/v5/otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authkey: config.msg91AuthKey },
      body: JSON.stringify({ template_id: config.msg91TemplateId, mobile: `91${phone}`, otp }),
    });
    if (!response.ok) throw new Error(`MSG91 OTP failed: ${response.status}`);
    return;
  }
  if (config.otpProvider === 'twilio') {
    if (!config.twilioAccountSid || !config.twilioAuthToken || !config.twilioFrom) throw new Error('Twilio credentials are not configured');
    const body = new URLSearchParams({ To: `+91${phone}`, From: config.twilioFrom, Body: `Your SpotEarn OTP is ${otp}. It expires in 5 minutes.` });
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.twilioAccountSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.twilioAccountSid}:${config.twilioAuthToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    if (!response.ok) throw new Error(`Twilio OTP failed: ${response.status}`);
    return;
  }
  if (config.isProduction) throw new Error('OTP_PROVIDER must be msg91 or twilio in production');
}

module.exports = { sendOtpViaProvider };
