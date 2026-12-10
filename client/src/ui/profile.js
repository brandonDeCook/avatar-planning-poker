import { DEFAULT_AVATAR, sanitizeAvatar, sanitizeName } from '../../../shared/avatar.js';

// Your name and avatar, remembered in this browser (localStorage) so you're
// the same person in every room. Never needed: a blocked storage just means
// you pick again next time.

const KEY = 'poker.profile';

export function loadProfile() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
    return { name: sanitizeName(raw?.name) ?? '', avatar: sanitizeAvatar(raw?.avatar) };
  } catch {
    return { name: '', avatar: { ...DEFAULT_AVATAR } };
  }
}

export function saveProfile(profile) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(profile));
  } catch {
    // Private window or blocked storage: fine.
  }
}
