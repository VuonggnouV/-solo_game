/**
 * Cấu hình STUN/TURN cho Voice Chat WebRTC.
 *
 * Để nghe gọi ổn định giữa Wi-Fi ↔ 4G/5G (vượt Symmetric NAT / CGNAT):
 * Cách 1 (Khuyên dùng - Miễn phí 50GB/tháng trên Metered.ca):
 *   1. Đăng ký tài khoản miễn phí tại https://www.metered.ca/tools/openrelay/
 *   2. Tạo app trong Dashboard -> vào mục "TURN Server" -> "API Key"
 *   3. Dán URL lấy credentials vào `meteredTurnUrl` bên dưới:
 *      Ví dụ: 'https://<ten-app>.metered.live/api/v1/turn/credentials?apiKey=<API_KEY>'
 *
 * Cách 2 (Điền trực tiếp static TURN server nếu dùng Cloudflare / coturn riêng):
 *   Thêm object { urls: 'turn:...', username: '...', credential: '...' } vào `customIceServers`.
 */
export const VOICE_CONFIG = {
  meteredTurnUrl: '',
  xirsys: {
    path: 'https://global.xirsys.net',
    ident: 'gnouv',
    secret: '89fc3da4-ef23-11f1-be47-2e46809f0a0a',
    channel: 'channel8c67c6f8',
  },
  customIceServers: [] as RTCIceServer[],
  defaultStunServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ] as RTCIceServer[],
};
