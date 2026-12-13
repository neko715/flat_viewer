(() => {
  if (location.origin !== "https://flat-view.pages.dev" ||
      !["/", "/index.html"].includes(location.pathname)) return;
  const panel = document.getElementById("usage-privacy");
  const checkbox = document.getElementById("usage-enabled");
  if (!panel || !checkbox) return;
  const settingsPage = new URLSearchParams(location.search).get("privacy") === "1";
  panel.hidden = !settingsPage;
  panel.open = settingsPage;
  const OPT_OUT = "flat-view:usage:off";
  const STATE = "flat-view:usage:week";
  const privacySignal = () => navigator.globalPrivacyControl === true ||
     navigator.doNotTrack === "1" || window.doNotTrack === "1";
  const enabled = () => !privacySignal() && localStorage.getItem(OPT_OUT) !== "1";
  try {
    checkbox.checked = enabled();
    checkbox.disabled = privacySignal();
    if (!checkbox.checked) localStorage.removeItem(STATE);
  } catch {
    checkbox.checked = false;
    checkbox.disabled = true;
    return;
  }
  let pending = false;
  async function countDay() {
    if (settingsPage || pending || document.visibilityState !== "visible") return;
    pending = true;
    try {
      if (!enabled()) return;
      const now = new Date(Date.now() + 9 * 3600000);
      const day = now.toISOString().slice(0, 10);
      const sunday = new Date(now.getTime() - now.getUTCDay() * 86400000).toISOString().slice(0, 10);
      let state;
      try { state = JSON.parse(localStorage.getItem(STATE)); } catch {}
      if (!state || state.week !== sunday || typeof state.id !== "string" ||
          !/^[\da-f-]{36}$/.test(state.id)) {
        state = { week: sunday, id: crypto.randomUUID() };
        localStorage.setItem(STATE, JSON.stringify(state));
      }
      if (state.day === day) return;
      const r = await fetch("/flat-view-usage/day", {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({week: sunday, id: state.id}), keepalive: true,
        credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
        mode: "same-origin"
      });
      if (r.status === 204 && enabled()) {
        const current = JSON.parse(localStorage.getItem(STATE));
        if (current?.week === sunday && current?.id === state.id) {
          localStorage.setItem(STATE, JSON.stringify({...state, day}));
        }
      }
    } catch {
      // Non-essential; the library continues working offline or without storage.
    } finally { pending = false; }
  }
  checkbox.addEventListener("change", () => {
    try {
      if (checkbox.checked && !privacySignal()) {
        localStorage.removeItem(OPT_OUT);
        void countDay();
      } else {
        localStorage.setItem(OPT_OUT, "1");
        localStorage.removeItem(STATE);
      }
    } catch { checkbox.checked = false; checkbox.disabled = true; }
  });
  document.addEventListener("visibilitychange", countDay);
  window.addEventListener("pageshow", countDay);
  if (document.readyState === "complete") void countDay();
})();
