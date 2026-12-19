export const publicUsernamePattern = /^[a-z0-9_]{3,30}$/;

export function publicProfilePath(username: string) {
  return `/gp/${encodeURIComponent(username)}`;
}
