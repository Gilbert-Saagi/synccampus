// Notification bell for Guild staff, shown on the dashboard and in the workspace.
// It polls /notifications, shows an unread badge and a list, and pops a desktop
// alert (or an in-page toast) when something new arrives: a concern assigned to
// you, a reminder, an escalation, a student reply, a new task.

const BELL_POLL_MS = 45000;
const bell = { timer: null, userId: null, getToken: null, onUpdate: null, items: [], unread: 0, open: false };
const baseTitle = document.title;

const bellStore = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
};

const timeAgo = (iso) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + " min ago";
  if (s < 86400) return Math.floor(s / 3600) + " h ago";
  return Math.floor(s / 86400) + " d ago";
};

/**
 * mount: element to draw the bell in. getToken(): the signed-in staff token.
 * userId: whose notifications these are (used to remember what was already alerted).
 * onUpdate(data): optional, receives each /notifications response.
 */
function startBell({ mount, getToken, userId, onUpdate }) {
  clearInterval(bell.timer);
  Object.assign(bell, { getToken, userId, onUpdate, items: [], unread: 0, open: false });
  mount.innerHTML = `<div class="bell">
      <button class="bell-btn" id="bellBtn" type="button" aria-haspopup="true" aria-expanded="false" aria-label="Notifications">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/></svg>
        <span class="bell-count hide" id="bellCount"></span>
      </button>
      <div class="bell-panel hide" id="bellPanel" role="dialog" aria-label="Notifications"></div>
    </div>`;
  $("#bellBtn").onclick = (e) => { e.stopPropagation(); toggleBell(!bell.open); };
  if (!bell.listening) {
    bell.listening = true; // switching accounts restarts the bell; page listeners are added once
    document.addEventListener("click", (e) => { if (bell.open && !e.target.closest(".bell")) toggleBell(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && bell.open) toggleBell(false); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) pollBell(); });
  }
  pollBell();
  bell.timer = setInterval(pollBell, BELL_POLL_MS);
}

async function pollBell() {
  const token = bell.getToken();
  if (!token) return;
  let result;
  try {
    result = await api("/notifications", { token });
  } catch {
    return; // offline or signed out: try again on the next tick
  }
  bell.items = result.items;
  bell.unread = result.unread;
  drawBadge();
  if (bell.open) drawPanel();
  alertNew(result.items);
  bell.onUpdate?.(result);
}

function drawBadge() {
  const badge = $("#bellCount");
  if (!badge) return;
  badge.textContent = bell.unread > 9 ? "9+" : String(bell.unread);
  badge.classList.toggle("hide", bell.unread === 0);
  $("#bellBtn").setAttribute("aria-label", bell.unread ? `Notifications, ${bell.unread} unread` : "Notifications");
  document.title = (bell.unread ? `(${bell.unread}) ` : "") + baseTitle;
}

function toggleBell(open) {
  bell.open = open;
  $("#bellPanel").classList.toggle("hide", !open);
  $("#bellBtn").setAttribute("aria-expanded", String(open));
  if (open) drawPanel();
}

function drawPanel() {
  const canAsk = "Notification" in window && Notification.permission === "default";
  $("#bellPanel").innerHTML = `
    <div class="bell-head"><b>Notifications</b>${bell.unread ? '<button class="link" id="bellAllRead" type="button">Mark all read</button>' : ""}</div>
    ${canAsk ? '<button class="bell-enable" id="bellEnable" type="button">Turn on desktop alerts for new assignments</button>' : ""}
    <ul class="bell-list">${bell.items.map((n) => `
      <li><button type="button" class="bell-item${n.read ? "" : " unread"}" data-id="${n.id}" data-link="${esc(n.link)}">
        <span class="bell-dot" aria-hidden="true"></span>
        <span><b>${esc(n.title)}</b>${n.body ? `<small>${esc(n.body)}</small>` : ""}<em>${timeAgo(n.at)}</em></span>
      </button></li>`).join("") || '<li class="bell-empty">Nothing yet. You will be told here when a concern is assigned to you.</li>'}</ul>`;
  $("#bellAllRead")?.addEventListener("click", () => markRead({ all: true }));
  $("#bellEnable")?.addEventListener("click", async () => {
    await Notification.requestPermission();
    drawPanel();
  });
  $$("#bellPanel .bell-item").forEach((b) => (b.onclick = async () => {
    await markRead({ ids: [Number(b.dataset.id)] });
    const link = b.dataset.link;
    if (link && link !== location.pathname + location.hash) location.href = link;
    else location.reload();
  }));
}

async function markRead(body) {
  try {
    const result = await api("/notifications/read", { method: "POST", body, token: bell.getToken() });
    bell.unread = result.unread;
    bell.items = bell.items.map((n) => (body.all || body.ids.includes(n.id) ? { ...n, read: true } : n));
    drawBadge();
    if (bell.open) drawPanel();
  } catch {}
}

// Alerts once per notification: a desktop notification when the tab is in the
// background (if allowed), otherwise a short toast on the page.
function alertNew(items) {
  const key = "saagi_bell_seen_" + bell.userId;
  const newest = items.length ? items[0].id : 0;
  const seen = Number(bellStore.get(key));
  if (!bellStore.get(key)) { bellStore.set(key, String(newest)); return; } // first visit: don't replay history
  const fresh = items.filter((n) => n.id > seen && !n.read).reverse();
  if (!fresh.length) return;
  bellStore.set(key, String(newest));
  for (const n of fresh.slice(-3)) {
    if (document.hidden && "Notification" in window && Notification.permission === "granted") {
      const note = new Notification(n.title, { body: n.body, icon: "/assets/icons/icon-192.png", tag: "saagi-" + n.id });
      note.onclick = () => { window.focus(); if (n.link) location.href = n.link; };
    } else {
      toast(n);
    }
  }
}

function toast(n) {
  let box = $("#toasts");
  if (!box) {
    box = document.createElement("div");
    box.id = "toasts";
    box.setAttribute("role", "status");
    box.setAttribute("aria-live", "polite");
    document.body.appendChild(box);
  }
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = `<b>${esc(n.title)}</b>${n.body ? `<small>${esc(n.body)}</small>` : ""}`;
  el.onclick = () => { if (n.link) location.href = n.link; };
  box.appendChild(el);
  setTimeout(() => el.remove(), 9000);
}
