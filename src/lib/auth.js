function getSlotFromLocation() {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('slot') || '';
  } catch {
    return '';
  }
}

export function getAuthStorageKey(slotOverride = null) {
  const slot = slotOverride !== null ? slotOverride : getSlotFromLocation();
  return slot ? `mediplus_auth_${slot}` : 'mediplus_auth_default';
}

export function getAuth(slotOverride = null) {
  try {
    const raw = sessionStorage.getItem(getAuthStorageKey(slotOverride));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getToken(slotOverride = null) {
  return getAuth(slotOverride)?.token || null;
}

export function setAuth(token, user, slotOverride = null) {
  sessionStorage.setItem(
    getAuthStorageKey(slotOverride),
    JSON.stringify({ token, user })
  );
  window.dispatchEvent(new Event('mediplus-auth-change'));
}

export function clearAuth(slotOverride = null) {
  sessionStorage.removeItem(getAuthStorageKey(slotOverride));
  window.dispatchEvent(new Event('mediplus-auth-change'));
}
