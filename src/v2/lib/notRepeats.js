import { useApp } from '../../hooks/useAppContext';

// Repeats Spentro found that the person said aren't repeats (a couple of
// same-price orders, say), so they aren't suggested again. Kept in the
// account's settings as notRepeats, a list of keys like "expense|swiggy"
// (repeatKey in plan.js), through the existing updateSettings, which merges
// it into the user record. The classic app doesn't read it.
export function useNotRepeats() {
  const { settings, userData, updateSettings } = useApp();
  const list = Array.isArray(settings && settings.notRepeats) ? settings.notRepeats
    : Array.isArray(userData && userData.settings && userData.settings.notRepeats) ? userData.settings.notRepeats : [];
  const save = (next) => { if (typeof updateSettings === 'function') updateSettings({ notRepeats: next.slice(-300) }); };
  return {
    list,
    hide: (key) => save([...list.filter((k) => k !== key), key]),
    show: (key) => save(list.filter((k) => k !== key)),
  };
}
