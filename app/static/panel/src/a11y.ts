let liveRegionEl: HTMLElement | null = null;

export function announce(message: string, politeness: 'polite' | 'assertive' = 'polite'): void {
  if (typeof document === 'undefined') return;
  if (!liveRegionEl) {
    liveRegionEl = document.getElementById('redline-live-region');
    if (!liveRegionEl) {
      liveRegionEl = document.createElement('div');
      liveRegionEl.id = 'redline-live-region';
      liveRegionEl.className = 'sr-only';
      document.body.appendChild(liveRegionEl);
    }
  }
  liveRegionEl.setAttribute('aria-live', politeness);
  liveRegionEl.textContent = '';
  window.setTimeout(() => {
    if (liveRegionEl) {
      liveRegionEl.textContent = message;
    }
  }, 20);
}

export function focusElement(el: HTMLElement | null | undefined): void {
  if (!el) return;
  if (typeof el.focus === 'function') {
    el.focus();
  }
}

export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const thenMs = Date.parse(iso);
  if (!Number.isFinite(thenMs)) return iso;
  const diffSec = Math.max(0, Math.floor((nowMs - thenMs) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(thenMs).toLocaleDateString();
}

export function capitaliseFirst(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}
