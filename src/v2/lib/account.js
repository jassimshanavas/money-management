import { updateProfile } from 'firebase/auth';
import { auth } from '../../lib/firebase.config';
import { updateUserData } from '../../lib/firebase.userData';

// Saves a new display name to the user's record and to their sign-in profile,
// as the classic Profile screen does (it also saved email; see Profile.jsx).
export async function saveProfileName(uid, name) {
  await updateUserData(uid, { name });
  if (auth.currentUser && auth.currentUser.uid === uid) {
    await updateProfile(auth.currentUser, { displayName: name });
  }
}

// The app keeps a copy of your data in this browser so it opens quickly. Removing
// it only affects this device: everything loads again from your account.
export function clearDeviceCopy() {
  try { localStorage.removeItem('moneyTrackerData'); } catch { /* storage may be blocked */ }
}

export function initialsOf(name, fallback = 'U') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return fallback.slice(0, 1).toUpperCase();
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0][0]).toUpperCase();
}

export function signInMethod(user) {
  const id = user && user.providerData && user.providerData[0] && user.providerData[0].providerId;
  if (id === 'google.com') return 'Google';
  if (id === 'password' || !id) return 'Email and password';
  return id;
}
