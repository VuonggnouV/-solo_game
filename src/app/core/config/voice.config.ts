/**
 * Cấu hình Voice Chat qua Agora SFU (10.000 phút/tháng miễn phí).
 *
 * - `agoraAppId`: App ID công khai của project Agora (`playbox-voice`).
 * - `agoraTokenFunction`: Tên Supabase Edge Function dùng để cấp RTC Token động
 *   (giữ bí mật `AGORA_APP_CERTIFICATE` trong Supabase Secrets, không để lộ ở frontend).
 */
export const VOICE_CONFIG = {
  agoraAppId: 'af21439049374963ace429cf0d1b817e',
  agoraTokenFunction: 'agora-token',
};
