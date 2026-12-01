import { Injectable, computed, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';

export interface PlayerIdentity {
  id: string;
  name: string;
  isGuest: boolean;
  username?: string;
}

export interface AuthResult {
  ok: boolean;
  error?: string;
}

const KEYS = {
  id: 'player_id',
  name: 'player_name',
  isGuest: 'is_guest',
  username: 'player_username',
} as const;

export const MAX_DISPLAY_NAME_LENGTH = 50;

@Injectable({
  providedIn: 'root',
})
export class IdentityService {
  private readonly supabase = inject(SupabaseService);

  readonly player = signal<PlayerIdentity | null>(this.loadFromStorage());
  readonly isIdentified = computed(() => this.player() !== null);
  readonly showIdentityModal = signal<boolean>(false);
  readonly modalRequired = signal<boolean>(false);

  private pendingCallback: (() => void) | null = null;

  private loadFromStorage(): PlayerIdentity | null {
    try {
      const id = localStorage.getItem(KEYS.id)?.trim();
      const name = localStorage.getItem(KEYS.name)?.trim();
      const isGuestRaw = localStorage.getItem(KEYS.isGuest);
      const username = localStorage.getItem(KEYS.username) ?? undefined;

      if (!id || !name) return null;

      return {
        id,
        name: name.slice(0, MAX_DISPLAY_NAME_LENGTH),
        isGuest: isGuestRaw !== 'false',
        username,
      };
    } catch {
      return null;
    }
  }

  private saveToStorage(identity: PlayerIdentity): void {
    try {
      localStorage.setItem(KEYS.id, identity.id);
      localStorage.setItem(KEYS.name, identity.name);
      localStorage.setItem(KEYS.isGuest, String(identity.isGuest));
      if (identity.username) {
        localStorage.setItem(KEYS.username, identity.username);
      } else {
        localStorage.removeItem(KEYS.username);
      }
    } catch {
      // ignore storage errors
    }
    this.player.set(identity);
  }

  openModal(required = false): void {
    this.modalRequired.set(required);
    this.showIdentityModal.set(true);
  }

  closeModal(): void {
    if (this.modalRequired() && !this.isIdentified()) {
      return;
    }
    this.showIdentityModal.set(false);
    this.modalRequired.set(false);
    this.pendingCallback = null;
  }

  /**
   * Ensures user has an identity before continuing.
   * Returns true immediately if already identified, otherwise opens Identity Modal.
   */
  requireIdentity(onReady?: () => void, required = false): boolean {
    if (this.isIdentified()) {
      onReady?.();
      return true;
    }
    this.pendingCallback = onReady ?? null;
    this.openModal(required);
    return false;
  }

  private completeIdentification(): void {
    const cb = this.pendingCallback;
    this.pendingCallback = null;
    this.modalRequired.set(false);
    this.showIdentityModal.set(false);
    cb?.();
  }

  validateDisplayName(raw: string): { valid: boolean; value: string; error?: string } {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { valid: false, value: '', error: 'Vui lòng nhập tên hiển thị.' };
    }
    if (trimmed.length > MAX_DISPLAY_NAME_LENGTH) {
      return {
        valid: false,
        value: trimmed,
        error: `Tên hiển thị tối đa ${MAX_DISPLAY_NAME_LENGTH} ký tự.`,
      };
    }
    return { valid: true, value: trimmed };
  }

  saveGuest(rawName: string): AuthResult {
    const check = this.validateDisplayName(rawName);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }

    const current = this.player();
    const id = current?.isGuest ? current.id : this.generateUuid();

    this.saveToStorage({
      id,
      name: check.value,
      isGuest: true,
    });

    this.completeIdentification();
    return { ok: true };
  }

  async registerAccount(
    rawUsername: string,
    password: string,
    rawDisplayName: string
  ): Promise<AuthResult> {
    const username = rawUsername.trim().toLowerCase();
    if (!username || username.length < 3 || username.length > 30) {
      return { ok: false, error: 'Tên đăng nhập phải từ 3 đến 30 ký tự.' };
    }
    if (!/^[a-z0-9_.-]+$/.test(username)) {
      return { ok: false, error: 'Tên đăng nhập chỉ gồm chữ không dấu, số và ký tự _ . -' };
    }
    if (!password || password.length < 4) {
      return { ok: false, error: 'Mật khẩu phải có ít nhất 4 ký tự.' };
    }

    const nameCheck = this.validateDisplayName(rawDisplayName);
    if (!nameCheck.valid) {
      return { ok: false, error: nameCheck.error };
    }

    try {
      const passwordHash = await this.sha256Hex(password);

      const { data: existing, error: checkError } = await this.supabase.client
        .from('accounts')
        .select('id')
        .eq('username', username)
        .maybeSingle();

      if (checkError) {
        return { ok: false, error: this.formatSupabaseError(checkError.message, checkError.code) };
      }

      if (existing) {
        return { ok: false, error: 'Tên đăng nhập này đã có người dùng. Hãy chọn tên khác!' };
      }

      const { data, error } = await this.supabase.client
        .from('accounts')
        .insert({
          username,
          password_hash: passwordHash,
          display_name: nameCheck.value,
        })
        .select('id, username, display_name')
        .single();

      if (error || !data) {
        return {
          ok: false,
          error: this.formatSupabaseError(error?.message ?? 'Không thể tạo tài khoản.', error?.code),
        };
      }

      this.saveToStorage({
        id: String(data.id),
        name: String(data.display_name).slice(0, MAX_DISPLAY_NAME_LENGTH),
        isGuest: false,
        username: String(data.username),
      });

      this.completeIdentification();
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.',
      };
    }
  }

  async loginAccount(rawUsername: string, password: string): Promise<AuthResult> {
    const username = rawUsername.trim().toLowerCase();
    if (!username || !password) {
      return { ok: false, error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.' };
    }

    try {
      const passwordHash = await this.sha256Hex(password);

      const { data, error } = await this.supabase.client
        .from('accounts')
        .select('id, username, display_name')
        .eq('username', username)
        .eq('password_hash', passwordHash)
        .maybeSingle();

      if (error) {
        return { ok: false, error: this.formatSupabaseError(error.message, error.code) };
      }

      if (!data) {
        return { ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu.' };
      }

      this.saveToStorage({
        id: String(data.id),
        name: String(data.display_name).slice(0, MAX_DISPLAY_NAME_LENGTH),
        isGuest: false,
        username: String(data.username),
      });

      this.completeIdentification();
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.',
      };
    }
  }

  logout(): void {
    try {
      localStorage.removeItem(KEYS.id);
      localStorage.removeItem(KEYS.name);
      localStorage.removeItem(KEYS.isGuest);
      localStorage.removeItem(KEYS.username);
    } catch {
      // ignore
    }
    this.player.set(null);
  }

  private formatSupabaseError(message: string, code?: string): string {
    if (code === '42501' || message.toLowerCase().includes('permission denied')) {
      return 'Bảng accounts trên Supabase chưa cấp quyền cho role anon (GRANT). Vui lòng kiểm tra quyền SQL trên Supabase.';
    }
    if (code === '23505') {
      return 'Tên đăng nhập đã tồn tại.';
    }
    return message || 'Đã xảy ra lỗi không xác định.';
  }

  private generateUuid(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  private async sha256Hex(message: string): Promise<string> {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const msgBuffer = new TextEncoder().encode(message);
      const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    // Pure-JS fallback for non-secure HTTP LAN contexts
    return this.sha256Fallback(message);
  }

  private sha256Fallback(ascii: string): string {
    const rightRotate = (value: number, amount: number) =>
      (value >>> amount) | (value << (32 - amount));
    const maxWord = Math.pow(2, 32);
    let result = '';
    const words: number[] = [];
    const bytes = new TextEncoder().encode(ascii);
    const asciiBitLength = bytes.length * 8;

    const hash: number[] = [];
    const k: number[] = [];
    let primeCounter = 0;
    const isComposite: Record<number, boolean> = {};

    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) {
          isComposite[i] = true;
        }
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }

    const padded = Array.from(bytes);
    padded.push(0x80);
    while ((padded.length % 64) - 56) padded.push(0);

    for (let i = 0; i < padded.length; i++) {
      words[i >> 2] |= padded[i] << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;

    for (let j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);

      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15];
        const w2 = w[i - 2];
        const a = hash[0];
        const e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }

      for (let i = 0; i < 8; i++) {
        hash[i] = (hash[i] + oldHash[i]) | 0;
      }
    }

    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }
}
