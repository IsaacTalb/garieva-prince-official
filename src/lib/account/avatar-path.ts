export const avatarEndpoint = "/api/account/avatar";
export const maxAvatarBytes = 2 * 1024 * 1024;
const versionPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function avatarUrl(version: string) {
  return `${avatarEndpoint}?v=${version}`;
}

export function managedAvatarVersion(value: string | null | undefined) {
  const prefix = `${avatarEndpoint}?v=`;
  const version = value?.startsWith(prefix) ? value.slice(prefix.length) : "";
  return versionPattern.test(version) ? version : null;
}

export function avatarObjectKey(userId: string, version: string) {
  return `account-avatars/${encodeURIComponent(userId)}/${version}`;
}
