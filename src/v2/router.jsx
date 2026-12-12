import React, { useEffect, useState } from 'react';

// A small path router for the Spentro interface. Paths are real URLs, so the
// browser back button, refresh and shared links all work. Vercel already
// rewrites every path to index.html.

const listeners = new Set();
let depth = 0;

// True when there is an earlier Spentro screen to go back to.
export const canGoBack = () => depth > 0;

export function back(fallback = '/') {
  if (depth > 0) window.history.back();
  else navigate(fallback, { replace: true });
}

export function navigate(to, { replace = false } = {}) {
  if (to === window.location.pathname + window.location.search) return;
  window.history[replace ? 'replaceState' : 'pushState']({}, '', to);
  if (!replace) depth += 1;
  listeners.forEach((fn) => fn());
  window.scrollTo({ top: 0 });
}

export function usePath() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const update = () => setPath(window.location.pathname);
    const onPop = () => { depth = Math.max(0, depth - 1); update(); };
    listeners.add(update);
    window.addEventListener('popstate', onPop);
    return () => {
      listeners.delete(update);
      window.removeEventListener('popstate', onPop);
    };
  }, []);
  return path;
}

export function Link({ to, onClick, children, ...rest }) {
  return (
    <a
      href={to}
      onClick={(e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (onClick) onClick(e);
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
