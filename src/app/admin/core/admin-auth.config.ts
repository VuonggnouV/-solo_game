export const HACKER_ADMIN_USERNAME = 'vuongth6@hacker.com';
export const HACKER_ADMIN_ACCOUNT_ID = '9de9f2b0-603b-434e-8bac-c3cecc7edb2b';

export function isHackerAdminPlayer(
  player: { id?: string | null; username?: string | null } | null | undefined
): boolean {
  if (!player) return false;
  if (player.username?.trim().toLowerCase() === HACKER_ADMIN_USERNAME) return true;
  if (player.id === HACKER_ADMIN_ACCOUNT_ID) return true;
  return false;
}
