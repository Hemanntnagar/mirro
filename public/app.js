// The standalone build uses native elements. Next dispatches these commands from React.
const controls = window.mirroControls;
const action = (element) => controls?.action(element) ?? element;
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const paths = {
  cursor: '<path d="m5 3 14 10-7 1-3 7-4-18Z"/>',
  hand: '<path d="M8 13V5a2 2 0 0 1 4 0v7-9a2 2 0 0 1 4 0v9-6a2 2 0 0 1 4 0v10c0 4-3 6-7 6s-6-2-8-5l-2-4a2 2 0 0 1 3-2l2 2Z"/>',
  sticky: '<path d="M4 4h16v11l-5 5H4Z"/><path d="M15 20v-5h5"/>',
  rect: '<rect x="4" y="5" width="16" height="14" rx="2"/>',
  circle: '<circle cx="12" cy="12" r="8"/>',
  text: '<path d="M5 5h14M12 5v15M8 20h8"/>',
  arrow: '<path d="m4 19 15-15M10 4h9v9"/>',
  frame: '<path d="M8 3 6 21M18 3l-2 18M3 9h18M3 15h18"/>',
  comment: '<path d="M20 11a8 8 0 0 1-8 8H4l2-4a8 8 0 1 1 14-4Z"/>',
  mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  undo: '<path d="M4 11h10a6 6 0 0 1 0 12M4 11l5-5M4 11l5 5" transform="translate(0 -2)"/>',
  redo: '<path d="M20 11H10a6 6 0 0 0 0 12M20 11l-5-5M20 11l-5 5" transform="translate(0 -2)"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 5m0 3h.01"/>',
  sparkles:
    '<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5L12 2Zm7 0v5m-2.5-2.5h5"/>',
  layers:
    '<path d="m12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  diagram:
    '<rect x="8" y="2" width="8" height="5" rx="1"/><rect x="2" y="17" width="8" height="5" rx="1"/><rect x="14" y="17" width="8" height="5" rx="1"/><path d="M12 7v5H6v5m6-5h6v5"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  users:
    '<circle cx="10" cy="8" r="3"/><path d="M3 20v-3a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v3m1-15a3 3 0 0 1 0 6m1 2a4 4 0 0 1 3 4v3"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 8-3 8-3 10h18c0-2-3-2-3-10m-8 13h4"/>',
  history: '<path d="M3 12a9 9 0 1 1 3 7M3 4v8h8m1-5v5l4 2"/>',
  palette:
    '<path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-4 2 2 0 0 1 2-3h3a2 2 0 0 0 2-2 9 9 0 0 0-9-9Z"/><path d="M6 11h.01M9 6h.01M15 6h.01M18 10h.01"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
  trash: '<path d="M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
};
const icon = (n) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  (paths[n] || "") +
  "</svg>";
$$("[data-icon]").forEach((el) =>
  el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon)),
);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const random = () => crypto.randomUUID(),
  qs = new URLSearchParams(location.search);
let token =
    qs.get("token") ||
    qs.get("access_token") ||
    localStorage.getItem("mirro-token"),
  user,
  board =
    qs.get("board") ||
    qs.get("board_id") ||
    location.pathname.match(/\/boards?\/([^/]+)/)?.[1] ||
    localStorage.getItem("mirro-board"),
  role = "viewer",
  meta,
  confirmed = new Map(),
  objs = new Map(),
  selected = new Set(),
  cursor = 0,
  queue = [],
  undoStack = [],
  redoStack = [],
  tool = "select",
  camera = { x: 112, y: 92, z: 0.91 },
  drag = null,
  initialized = false,
  syncBusy = false,
  editing = null,
  client = random(),
  clock = 0,
  lastMouse = { x: 0, y: 0 },
  color = ["#7055db", "#b34175", "#157c75", "#285ac7", "#ad5214"][
    Math.floor(Math.random() * 5)
  ],
  sideMode = "",
  replyTo = null;
const scene = $("#scene"),
  world = $("#world"),
  layer = $("#objects"),
  edges = $("#edges"),
  cursors = $("#cursors");
let pendingAI = false;
let toastTimer;
function toast(t) {
  $("#toast").textContent = t;
  $("#toast").classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").classList.add("hidden"), 3000);
}
const canEdit = () => role === "owner" || role === "editor";
async function api(path, method = "GET", data) {
  const parse = async (r) => {
    const result = await r.json();
    if (!r.ok)
      throw Object.assign(Error(result.error || "Request failed"), {
        status: r.status,
      });
    return result;
  };
  if (window.initialBoard?.path === path) {
    const initial = window.initialBoard;
    delete window.initialBoard;
    const response = await initial.response;
    if (response) return parse(response);
  }
  return fetch("/api/" + path, {
    signal: AbortSignal.timeout(20000),
    method,
    headers: {
      "Content-Type": "application/json",
      ...(path.startsWith("auth/") ? { "X-Mirro-Session": "browser" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  }).then(parse);
}
const bp = (path = "") => "boards/" + board + (path ? "/" + path : "");
let outbox;
let disconnectLive;
function storeLocal() {
  if (initialized && board) {
    try {
      localStorage.setItem(
        "mirro-offline-" + user.id + "-" + board,
        JSON.stringify({ objects: [...confirmed.values()], queue, cursor }),
      );
    } catch {
      toast("Local storage full. Keep this tab open until synced.");
    }
  }
}
function status(text, good = true) {
  $("#status").innerHTML =
    '<span class="syncDot" style="background:' +
    (good ? "#44b88c" : "#e3a542") +
    '"></span> ' +
    esc(text);
}
let frame;
const timer = document.createElement("button");
timer.id = "timer";
timer.title = "Personal timer · click to start or pause, right-click to reset";
timer.innerHTML =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="14" r="8"/><path d="M10 2h4m-2 4V2m6 6 2-2m-8 8 3-4"/></svg><span>05:00</span>';
$("#notify").before(timer);
let remaining = 300,
  deadline = 0,
  timerInterval;
function displayTime() {
  timer.lastElementChild.textContent = [
    Math.floor(remaining / 60),
    remaining % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  timer.classList.toggle("running", !!deadline);
}
function pauseTimer() {
  clearInterval(timerInterval);
  deadline = 0;
  displayTime();
}
timer.oncontextmenu = (e) => {
  e.preventDefault();
  remaining = 300;
  pauseTimer();
};
timer.onclick = () => {
  if (deadline) return pauseTimer();
  if (!remaining) remaining = 300;
  deadline = Date.now() + remaining * 1000;
  displayTime();
  timerInterval = setInterval(() => {
    remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    displayTime();
    if (!remaining) {
      pauseTimer();
      toast("Time’s up!");
    }
  }, 250);
};
function scheduleRender() {
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = null;
      render();
    });
}
function updateCamera() {
  world.style.transform =
    "translate(" + camera.x + "px," + camera.y + "px) scale(" + camera.z + ")";
  $("#grid").style.backgroundSize =
    22 * camera.z + "px " + 22 * camera.z + "px";
  $("#grid").style.backgroundPosition = camera.x + "px " + camera.y + "px";
  $("#zoom").textContent = Math.round(camera.z * 100) + "%";
  scheduleRender();
}
function pos(e) {
  const r = scene.getBoundingClientRect();
  return {
    x: (e.clientX - r.left - camera.x) / camera.z,
    y: (e.clientY - r.top - camera.y) / camera.z,
  };
}
function zoom(z, p = { x: scene.clientWidth / 2, y: scene.clientHeight / 2 }) {
  z = Math.max(0.15, Math.min(3, z));
  camera.x = p.x - ((p.x - camera.x) * z) / camera.z;
  camera.y = p.y - ((p.y - camera.y) * z) / camera.z;
  camera.z = z;
  updateCamera();
}
function fit() {
  const a = [...objs.values()].filter((o) => !o.deleted);
  if (!a.length) {
    camera = { x: 112, y: 92, z: 1 };
    return updateCamera();
  }
  const minX = Math.min(...a.map((o) => o.x || 0)),
    minY = Math.min(...a.map((o) => o.y || 0)),
    maxX = Math.max(...a.map((o) => (o.x || 0) + Math.abs(o.w || 0))),
    maxY = Math.max(...a.map((o) => (o.y || 0) + Math.abs(o.h || 0)));
  const left = innerWidth < 600 ? 64 : 96;
  const w =
      scene.clientWidth -
      left -
      ($("#assistant").classList.contains("hidden") ? 14 : 356),
    h = scene.clientHeight - 128;
  camera.z = Math.max(
    0.05,
    Math.min(1.2, w / (maxX - minX + 50), h / (maxY - minY + 50)),
  );
  camera.x = left + (w - (maxX - minX) * camera.z) / 2 - minX * camera.z;
  camera.y = 59 + (h - (maxY - minY) * camera.z) / 2 - minY * camera.z;
  updateCamera();
}
const palette = [
  "#ffea94",
  "#b4eed2",
  "#ffc6be",
  "#c9e7fc",
  "#d9efb5",
  "#ffc8d4",
  "#ded5ff",
  "#ffffff",
  "#eef4ff",
  "#f3f5fa",
];
function endpoints(o) {
  const a = objs.get(o.from),
    b = objs.get(o.to);
  /** @returns {[number, number]} */
  const center = (n, x, y) =>
    n && !n.deleted ? [n.x + n.w / 2, n.y + n.h / 2] : [x, y];
  const start = center(a, o.x, o.y),
    end = center(b, o.x + o.w, o.y + o.h);
  function boundary(node, [x, y], [tx, ty]) {
    if (!node || node.deleted) return [x, y];
    const dx = tx - x,
      dy = ty - y,
      rx = Math.abs(dx) / Math.max(1, node.w / 2),
      ry = Math.abs(dy) / Math.max(1, node.h / 2);
    const scale =
      node.type === "ellipse" ? Math.hypot(rx, ry) : Math.max(rx, ry);
    return scale ? [x + dx / scale, y + dy / scale] : [x, y];
  }
  return [...boundary(a, start, end), ...boundary(b, end, start)];
}
window.addEventListener("mirro:ready", scheduleRender);
function render() {
  const arr = [...objs.values()].filter((o) => !o.deleted),
    W = scene.clientWidth,
    H = scene.clientHeight;
  $("#objectCount").textContent = arr.length;
  $("#selectionBar").classList.toggle("hidden", !selected.size || !canEdit());
  const nodes = new Map([...layer.children].map((el) => [el.dataset.id, el]));
  let visible = new Set();
  let edgeHtml = "";
  for (const o of arr) {
    if (o.type === "connector") {
      const [x1, y1, x2, y2] = endpoints(o);
      edgeHtml +=
        '<path data-id="' +
        esc(o.id) +
        '" d="M' +
        x1 +
        " " +
        y1 +
        " L" +
        x2 +
        " " +
        y2 +
        '" fill="none" stroke="' +
        (selected.has(o.id) ? "#6657e5" : "#66738d") +
        '" stroke-width="2" marker-end="url(#arrow)" style="pointer-events:stroke;cursor:pointer"/>';
      continue;
    }
    const x = o.x || 0,
      y = o.y || 0,
      w = o.w || 180,
      h = o.h || 100;
    if (
      x * camera.z + camera.x > W + 200 ||
      y * camera.z + camera.y > H + 200 ||
      (x + w) * camera.z + camera.x < -200 ||
      (y + h) * camera.z + camera.y < -200
    )
      continue;
    visible.add(o.id);
    let el = nodes.get(o.id);
    if (!el) {
      el = document.createElement("div");
      el.dataset.id = o.id;
      el.tabIndex = 0;
      el.setAttribute("role", "group");
      layer.append(el);
    }
    if (editing === o.id) continue;
    const key = [
      x,
      y,
      w,
      h,
      o.type,
      o.color,
      o.z,
      selected.has(o.id),
      canEdit(),
      o.text,
    ].join("|");
    if (el.renderKey === key) continue;
    el.renderKey = key;
    el.setAttribute(
      "aria-label",
      o.type + " " + (o.text || "") + (canEdit() ? ", Enter to edit" : ""),
    );
    el.className = "object " + o.type + (selected.has(o.id) ? " selected" : "");
    Object.assign(el.style, {
      left: x + "px",
      top: y + "px",
      width: Math.max(18, w) + "px",
      height: Math.max(18, h) + "px",
      background:
        o.color ||
        (o.type === "sticky"
          ? "#ffe38f"
          : o.type === "frame"
            ? "#f3f5fa"
            : "#eef4ff"),
      zIndex: o.type === "frame" ? 0 : 2 + Math.max(0, o.z || 0),
    });
    if (o.type === "text" && o.color === "transparent")
      el.classList.add(w >= 600 ? "headline" : "topic");
    el.textContent = o.text || "";
    if (selected.has(o.id) && canEdit()) {
      const h = document.createElement("span");
      h.className = "handle";
      el.append(h);
    }
  }
  for (const el of [...layer.children])
    if (!visible.has(el.dataset.id) && editing !== el.dataset.id) el.remove();
  window.dispatchEvent(
    new CustomEvent("mirro:render", {
      detail: {
        shapes: arr
          .filter(
            (o) => visible.has(o.id) && !["frame", "text"].includes(o.type),
          )
          .sort((a, b) => (a.z || 0) - (b.z || 0)),
        camera: { ...camera },
        width: W,
        height: H,
      },
    }),
  );
  edges.innerHTML =
    '<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke="#66738d" stroke-width="1.5"/></marker></defs>' +
    edgeHtml;
  updateButtons();
}
function updateButtons() {
  const hint = $('[data-ai="cluster"] small');
  const count = [...selected].filter(
    (id) => objs.get(id)?.type === "sticky" && !objs.get(id).deleted,
  ).length;
  const scope = !selected.size
    ? "Group all notes by theme"
    : count
      ? "Group " +
        count +
        " selected " +
        (count === 1 ? "note" : "notes") +
        " by theme"
      : "Select notes or clear your selection";
  if (hint.textContent !== scope) hint.textContent = scope;

  if (controls)
    return controls.update({
      tool,
      role,
      busy: pendingAI,
      undo: !!undoStack.length,
      redo: !!redoStack.length,
    });
  $("#undo").disabled = pendingAI || !canEdit() || !undoStack.length;
  $("#redo").disabled = pendingAI || !canEdit() || !redoStack.length;
  $$("[data-tool]").forEach((b) => {
    b.classList.toggle("active", b.dataset.tool === tool);
    b.disabled =
      (!canEdit() && !["select", "pan", "comment"].includes(b.dataset.tool)) ||
      (role === "viewer" && b.dataset.tool === "comment");
  });
  $$("[data-ai],#generate,#voice").forEach(
    (b) => (b.disabled = pendingAI || !canEdit()),
  );
}
function updateLocal(edits) {
  for (const e of edits) {
    const old = objs.get(e.id) || { id: e.id };
    objs.set(e.id, { ...old, ...e.patch });
  }
}
function transact(edits, record = true) {
  if (!canEdit()) return toast("This board is read-only");
  if (!edits.length) return;
  if (record) {
    const before = edits.map((e) => ({
      id: e.id,
      patch: objs.has(e.id)
        ? Object.fromEntries(
            Object.keys(e.patch).map((k) => [
              k,
              objs.get(e.id)[k] ?? (k === "deleted" ? false : ""),
            ]),
          )
        : { deleted: true },
    }));
    undoStack.push({
      before,
      after: edits.map((e) => ({
        id: e.id,
        patch: { ...e.patch, ...(!objs.has(e.id) ? { deleted: false } : {}) },
      })),
    });
    redoStack = [];
  }
  const stamped = edits.map((e) => ({
    ...e,
    op: random(),
    clock: (clock = Math.max(clock + 1, Date.now() * 1000)),
  }));
  updateLocal(stamped);
  queue.push(...stamped);
  outbox?.add(stamped);
  storeLocal();
  render();
  syncNow();
}
function undo() {
  if (pendingAI || !canEdit() || !undoStack.length) return;
  const e = undoStack.pop();
  redoStack.push(e);
  transact(e.before, false);
  toast("Undid your last edit");
}
function redo() {
  if (pendingAI || !canEdit() || !redoStack.length) return;
  const e = redoStack.pop();
  undoStack.push(e);
  transact(e.after, false);
  toast("Redid your edit");
}
function merge(update) {
  clock = Math.max(clock, Number(update.stamp.split(":")[0]));
  let o = confirmed.get(update.id) || { id: update.id, _stamps: {} };
  o._stamps ??= {};
  for (const [k, v] of Object.entries(update.patch)) {
    if (!o._stamps[k] || update.stamp > o._stamps[k]) {
      o[k] = v;
      o._stamps[k] = update.stamp;
    }
  }
  confirmed.set(o.id, o);
}
async function syncNow() {
  if (
    (document.hidden && !queue.length) ||
    syncBusy ||
    !initialized ||
    !board ||
    drag
  )
    return;
  syncBusy = true;
  const thisBoard = board;
  try {
    if (queue.length && canEdit()) {
      const batch = queue.slice(0, 60);
      await api(bp("sync"), "POST", { edits: batch });
      if (board !== thisBoard) return;
      outbox?.ack(batch);
      queue.splice(0, batch.length);
      storeLocal();
    }
    const replica = window.mirroReplica;
    const data = await api(
      bp("sync") + "?since=" + cursor + (replica ? "&format=yjs" : ""),
    );
    if (board !== thisBoard || drag) return;
    const changed = data.reset || data.delta || data.updates?.length;
    if (data.reset) {
      replica?.reset();
      confirmed = new Map(data.objects.map((o) => [o.id, o]));
    } else if (data.delta) {
      clock = Math.max(clock, replica.apply(data.delta, confirmed));
    } else for (const update of data.updates || []) merge(update);
    cursor = data.cursor;
    if (changed) {
      objs = new Map(confirmed);
      updateLocal(queue);
    }
    if (changed && !drag) render();
    if (changed || queue.length) storeLocal();
    status(queue.length ? "Syncing…" : "All changes saved");
  } catch (e) {
    status(
      e.status === 401
        ? "Session expired · sign in"
        : e.status
          ? "Sync failed · " + e.message
          : "Offline · changes pending",
      false,
    );
  } finally {
    syncBusy = false;
  }
}
let postingPresence = false,
  sentPosition = null,
  lastPresence = 0;
async function presence() {
  if (!initialized || !navigator.onLine || document.hidden || postingPresence)
    return;
  if (lastMouse === sentPosition && Date.now() - lastPresence < 2000) return;
  const currentBoard = board;
  sentPosition = lastMouse;
  lastPresence = Date.now();
  postingPresence = true;
  try {
    const p = await api(bp("presence"), "POST", {
      client,
      color,
      x: lastMouse.x,
      y: lastMouse.y,
    });
    if (currentBoard !== board) return;
    const people = p.users.filter((x) => x.client !== client);
    $("#avatars").innerHTML = people
      .slice(0, 5)
      .map(
        (x) =>
          '<div class="avatar" style="background:' +
          esc(x.color) +
          "22;color:" +
          esc(x.color) +
          '" title="' +
          esc(x.name) +
          '">' +
          esc(x.name[0]?.toUpperCase()) +
          "</div>",
      )
      .join("");
    cursors.innerHTML = people
      .map(
        (x) =>
          '<div class="remote-cursor" style="left:' +
          x.x +
          "px;top:" +
          x.y +
          "px;color:" +
          esc(x.color) +
          '">' +
          icon("cursor") +
          '<span style="background:' +
          esc(x.color) +
          '">' +
          esc(x.name) +
          "</span></div>",
      )
      .join("");
  } catch {
  } finally {
    postingPresence = false;
  }
}
const hints = {
  sticky: "Click to place a note. Double-click it to write.",
  text: "Click to add a label. Double-click to edit it.",
  rect: "Click to place a rectangle. Double-click to name it.",
  ellipse: "Click to place an ellipse. Drag its corner to resize.",
  frame: "Click to add a frame. Resize it around related ideas.",
  connector: "Click the starting shape, then the destination. Esc cancels.",
  comment: "Click an object to read or add comments.",
  pan: "Drag the board to move around. Press V to select again.",
};
function setTool(t) {
  connectorStart = null;
  if (!canEdit() && !["select", "pan", "comment"].includes(t))
    return toast("Only editors and owners can add objects.");
  if (hints[t]) toast(hints[t]);
  else if (hints[tool] && $("#toast").textContent === hints[tool])
    $("#toast").classList.add("hidden");

  tool = t;
  scene.style.cursor =
    t === "pan" ? "grab" : t === "select" ? "default" : "crosshair";
  updateButtons();
}
function newObject(type, p, extra = {}) {
  const id = random(),
    defaults = {
      sticky: [148, 148, "New idea", palette[0]],
      rect: [175, 85, "Shape", "#eef4ff"],
      ellipse: [135, 100, "", "#e4efff"],
      text: [230, 85, "Text", "#ffffff"],
      frame: [320, 250, "New frame", "#f3f5fa"],
      connector: [100, 50, "", "transparent"],
    };
  const [w, h, text, color] = defaults[type];
  transact([
    {
      id,
      patch: {
        type,
        z: Math.min(
          1e7,
          1 + Math.max(0, ...[...objs.values()].map((o) => o.z || 0)),
        ),
        x: Math.round(p.x),
        y: Math.round(p.y),
        w,
        h,
        text,
        color,
        deleted: false,
        ...extra,
      },
    },
  ]);
  selected = new Set([id]);
  setTool("select");
  render();
  return id;
}
function editText(id) {
  if (!canEdit()) return;
  const o = objs.get(id),
    el = layer.querySelector('[data-id="' + CSS.escape(id) + '"]');
  if (!o || !el) return;
  editing = id;
  el.renderKey = null;
  el.innerHTML = "";
  const t = document.createElement("textarea");
  t.setAttribute("aria-label", "Object text");
  t.value = o.text || "";
  el.append(t);
  t.focus();
  t.select();
  const finish = () => {
    if (editing !== id) return;
    editing = null;
    if (t.value !== o.text) transact([{ id, patch: { text: t.value } }]);
    render();
  };
  t.addEventListener("blur", finish);
  t.addEventListener("keydown", (e) => {
    if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      t.blur();
      el.focus();
    }
  });
}
let connectorStart = null;
scene.addEventListener("pointerdown", (e) => {
  if (e.target.closest("button,.panel,.board-tag,.selection-bar,textarea"))
    return;
  const p = pos(e),
    target = e.target.closest("[data-id]"),
    id = target?.dataset.id;
  if (e.button === 1 || tool === "pan" || e.altKey) {
    drag = {
      kind: "pan",
      sx: e.clientX,
      sy: e.clientY,
      x: camera.x,
      y: camera.y,
    };
    scene.setPointerCapture(e.pointerId);
    return;
  }
  if (tool === "comment") {
    if (id) {
      selected = new Set([id]);
      showComments(id);
    }
    return;
  }
  if (tool === "connector" && canEdit()) {
    if (!connectorStart) {
      connectorStart = { p, id };
      toast("Click the destination");
    } else {
      const a = connectorStart;
      newObject("connector", a.p, {
        w: p.x - a.p.x,
        h: p.y - a.p.y,
        from: a.id || "",
        to: id || "",
      });
      connectorStart = null;
    }
    return;
  }
  if (tool !== "select" && canEdit()) {
    newObject(tool, p);
    return;
  }
  if (!id) {
    if (!e.shiftKey) selected.clear();
    drag = { kind: "marquee", sx: p.x, sy: p.y, base: new Set(selected) };
    scene.setPointerCapture(e.pointerId);
    render();
    return;
  }
  if (e.shiftKey) {
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
  } else if (!selected.has(id)) selected = new Set([id]);
  render();
  if (!canEdit()) return;
  const originals = [...selected].map((id) => ({ ...objs.get(id) }));
  drag = {
    kind: e.target.classList.contains("handle") ? "resize" : "move",
    sx: p.x,
    sy: p.y,
    originals,
    id,
  };
  scene.setPointerCapture(e.pointerId);
});
const marquee = document.createElement("div");
marquee.className = "marquee";
world.append(marquee);
marquee.hidden = true;
scene.addEventListener("pointermove", (e) => {
  lastMouse = pos(e);
  if (!drag) return;
  if (drag.kind === "pan") {
    camera.x = drag.x + e.clientX - drag.sx;
    camera.y = drag.y + e.clientY - drag.sy;
    updateCamera();
    return;
  }
  const p = pos(e),
    dx = p.x - drag.sx,
    dy = p.y - drag.sy;
  if (drag.kind === "marquee") {
    const x = Math.min(p.x, drag.sx),
      y = Math.min(p.y, drag.sy),
      w = Math.abs(dx),
      h = Math.abs(dy);
    marquee.hidden = false;
    Object.assign(marquee.style, {
      left: x + "px",
      top: y + "px",
      width: w + "px",
      height: h + "px",
    });
    selected = new Set(drag.base);
    for (const o of objs.values()) {
      if (
        !o.deleted &&
        o.type !== "connector" &&
        o.x < x + w &&
        o.x + o.w > x &&
        o.y < y + h &&
        o.y + o.h > y &&
        (o.type !== "frame" ||
          (o.x >= x && o.y >= y && o.x + o.w <= x + w && o.y + o.h <= y + h))
      )
        selected.add(o.id);
    }
    scheduleRender();
    return;
  }
  for (const o of drag.originals) {
    if (drag.kind === "resize" && o.id === drag.id)
      objs.set(o.id, {
        ...o,
        w: Math.max(25, o.w + dx),
        h: Math.max(25, o.h + dy),
      });
    else if (drag.kind === "move")
      objs.set(o.id, { ...o, x: o.x + dx, y: o.y + dy });
  }
  scheduleRender();
});
scene.addEventListener("pointercancel", () => {
  marquee.hidden = true;
  for (const o of drag?.originals ?? []) objs.set(o.id, o);
  drag = null;
  scheduleRender();
});
scene.addEventListener("pointerup", () => {
  if (!drag) return;
  const d = drag;
  drag = null;
  if (d.kind === "marquee") {
    marquee.hidden = true;
    return;
  }
  if (d.kind === "pan") return;
  const edits = [];
  for (const old of d.originals) {
    const o = objs.get(old.id),
      patch = {};
    for (const k of ["x", "y", "w", "h"]) if (o[k] !== old[k]) patch[k] = o[k];
    if (Object.keys(patch).length) {
      edits.push({ id: o.id, patch });
      objs.set(o.id, old);
    }
  }
  if (edits.length) transact(edits);
  else render();
});
scene.addEventListener("dblclick", (e) => {
  const id = e.target.closest("[data-id]")?.dataset.id;
  if (id) editText(id);
});
scene.addEventListener(
  "wheel",
  (e) => {
    if (e.target.closest(".panel")) return;
    e.preventDefault();
    const r = scene.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey)
      zoom(camera.z * Math.exp(-e.deltaY * 0.008), {
        x: e.clientX - r.left,
        y: e.clientY - r.top,
      });
    else {
      camera.x -= e.deltaX;
      camera.y -= e.deltaY;
      updateCamera();
    }
  },
  { passive: false },
);
$$("[data-tool]").forEach(
  (b) =>
    (action(b).onclick = () => {
      setTool(b.dataset.tool);
    }),
);
action($("#plus")).onclick = () => zoom(camera.z * 1.2);
action($("#minus")).onclick = () => zoom(camera.z / 1.2);
action($("#fit")).onclick = action($("#zoom")).onclick = fit;
action($("#undo")).onclick = undo;
action($("#redo")).onclick = redo;
function del() {
  transact([...selected].map((id) => ({ id, patch: { deleted: true } })));
  selected.clear();
  render();
}
action($("#deleteSelected")).onclick = del;
action($("#duplicate")).onclick = () => {
  const edits = [...selected].map((id) => ({
    id: random(),
    patch: {
      ...objs.get(id),
      x: objs.get(id).x + 24,
      y: objs.get(id).y + 24,
      deleted: false,
    },
  }));
  transact(edits);
  selected = new Set(edits.map((e) => e.id));
  render();
};
let modalTrigger;
function modal(title, html, props = {}) {
  if ($("#modal").classList.contains("hidden"))
    modalTrigger = document.activeElement;
  $("#modalTitle").textContent = title;
  if (controls) controls.dialog(title, props);
  else $("#modalBody").innerHTML = html();
  $("#modal").classList.remove("hidden");
  (
    $("#modalBody input, #modalBody textarea, #modalBody button") ||
    $("#modalClose")
  ).focus();
}
function closeModal() {
  $("#modal").classList.add("hidden");
  modalTrigger?.focus?.();
  modalTrigger = null;
}
$("#modal").onkeydown = (e) => {
  if (e.key === "Escape") closeModal();
  if (e.key !== "Tab") return;
  const controls = $$(
    "#modal button:enabled,#modal input:enabled,#modal select:enabled,#modal textarea:enabled,#modal a[href]",
  ).filter((el) => el.getClientRects().length);
  const first = controls[0],
    last = controls.at(-1);
  if (document.activeElement === (e.shiftKey ? first : last)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }
};
action($("#modalClose")).onclick = closeModal;
$("#modal").onclick = (e) => {
  if (e.target === $("#modal")) closeModal();
};
action($("#color")).onclick = () => {
  modal(
    "Fill color",
    () =>
      '<div class="swatches">' +
      palette
        .map(
          (c) =>
            '<button style="background:' +
            c +
            '" data-color="' +
            c +
            '" title="' +
            c +
            '"></button>',
        )
        .join("") +
      "</div>",
    { palette },
  );
  $$("[data-color]").forEach(
    (b) =>
      (action(b).onclick = () => {
        transact(
          [...selected].map((id) => ({
            id,
            patch: { color: b.dataset.color },
          })),
        );
        closeModal();
      }),
  );
};
document.addEventListener("keydown", (e) => {
  if (
    !(e.target instanceof Element) ||
    e.target.matches("input,textarea,select") ||
    !$("#modal").classList.contains("hidden")
  )
    return;
  const key = e.key.toLowerCase();
  if (key === "enter" && canEdit() && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const target = e.target.closest(".object");
    if (target instanceof HTMLElement) {
      e.preventDefault();
      selected = new Set([target.dataset.id]);
      editText(target.dataset.id);
      return;
    }
    if (
      ["sticky", "text", "rect", "ellipse", "frame"].includes(tool) &&
      !e.target.closest("button,a")
    ) {
      e.preventDefault();
      const id = newObject(tool, {
        x: (scene.clientWidth / 2 - camera.x) / camera.z,
        y: (scene.clientHeight / 2 - camera.y) / camera.z,
      });
      editText(id);
      return;
    }
  }
  if ((e.ctrlKey || e.metaKey) && key === "z") {
    e.preventDefault();
    e.shiftKey ? redo() : undo();
  } else if ((e.ctrlKey || e.metaKey) && key === "y") {
    e.preventDefault();
    redo();
  } else if (key === "delete" || key === "backspace") {
    if (canEdit()) del();
  } else if (key === "escape") {
    selected.clear();
    setTool("select");
    render();
  } else if (
    {
      v: "select",
      h: "pan",
      n: "sticky",
      r: "rect",
      o: "ellipse",
      t: "text",
      c: "connector",
      f: "frame",
    }[key]
  )
    setTool(
      {
        v: "select",
        h: "pan",
        n: "sticky",
        r: "rect",
        o: "ellipse",
        t: "text",
        c: "connector",
        f: "frame",
      }[key],
    );
});
function side(title, sub, html, props) {
  $("#assistant").classList.add("hidden");
  $("#openPanel").classList.add("hidden");
  $("#sidePanel").classList.remove("hidden");
  $("#sideTitle").textContent = title;
  $("#sideSub").textContent = sub;
  if (controls) controls.panel(title, props);
  else $("#sideContent").innerHTML = html();
}
action($("#closePanel")).onclick = () => {
  $("#assistant").classList.add("hidden");
  $("#openPanel").classList.remove("hidden");
  if (initialized) fit();
};
action($("#openPanel")).onclick = () => {
  $("#assistant").classList.remove("hidden");
  if (innerWidth >= 760) fit();
  $("#openPanel").classList.add("hidden");
};
action($("#sideClose")).onclick = () => {
  sideMode = "";
  $("#sidePanel").classList.add("hidden");
  $("#openPanel").classList.remove("hidden");
};
async function showComments(id) {
  if (!id) return toast("Select an object first");
  replyTo = null;
  sideMode = "comments";
  const result = await api(bp("comments"));
  const comments = result.comments.filter((c) => c.object === id);
  side(
    "Comments",
    objs.get(id)?.text?.slice(0, 60) || "Selected object",
    () =>
      comments
        .map(
          (c) =>
            '<div class="item" style="padding-left:' +
            (c.parent ? 15 : 0) +
            'px"><b>' +
            esc(c.name) +
            (c.resolved ? " · Resolved" : "") +
            '</b><div class="comment-text">' +
            esc(c.text) +
            "</div><small>" +
            new Date(c.created).toLocaleString() +
            "</small>" +
            (role !== "viewer"
              ? '<div class="row"><button data-reply="' +
                esc(c.id) +
                '">Reply</button> <button data-resolve="' +
                esc(c.id) +
                '">' +
                (c.resolved ? "Reopen" : "Resolve") +
                "</button></div>"
              : "") +
            "</div>",
        )
        .join("") +
      (comments.length ? "" : '<div class="empty">No comments yet.</div>') +
      (role !== "viewer"
        ? '<div class="comment-form"><label id="replyLabel">Add comment</label><textarea id="commentText" placeholder="Use @name to mention someone"></textarea><button id="sendComment" class="primary full">Post comment</button></div>'
        : ""),
    { comments, role },
  );
  $$("[data-reply]").forEach(
    (b) =>
      (action(b).onclick = () => {
        replyTo = b.dataset.reply;
        $("#replyLabel").textContent = "Reply to thread";
        $("#commentText").focus();
      }),
  );
  $$("[data-resolve]").forEach(
    (b) =>
      (action(b).onclick = async () => {
        await api(bp("comments/" + b.dataset.resolve), "PATCH", {
          resolved: !comments.find((c) => c.id === b.dataset.resolve).resolved,
        });
        showComments(id);
      }),
  );
  if ($("#sendComment"))
    action($("#sendComment")).onclick = async () => {
      const text = $("#commentText").value.trim();
      if (!text) return;
      await api(bp("comments"), "POST", { object: id, text, parent: replyTo });
      replyTo = null;
      showComments(id);
    };
}
action($("#commentSelect")).onclick = () => showComments([...selected][0]);
action($("#notify")).onclick = async () => {
  const r = await api("notifications");
  side(
    "Notifications",
    "Mentions and updates",
    () =>
      r.notifications
        .map(
          (n) =>
            '<div class="item ' +
            (!n.read ? "unread" : "") +
            '">' +
            esc(n.text) +
            "<small>" +
            new Date(n.created).toLocaleString() +
            "</small></div>",
        )
        .join("") || '<div class="empty">You are all caught up.</div>',
    { items: r.notifications },
  );
  await api("notifications", "POST", {});
};
action($("#history")).onclick = async () => {
  const r = await api(bp("versions"));
  side(
    "Version history",
    "Saved checkpoints",
    () =>
      (canEdit()
        ? '<input id="checkpointName" placeholder="Checkpoint name"><button id="saveVersion" class="primary full">Save checkpoint</button>'
        : "") +
      r.versions
        .map(
          (v) =>
            '<div class="item"><b>' +
            esc(v.name) +
            "</b><small>" +
            new Date(v.created).toLocaleString() +
            "</small>" +
            (canEdit()
              ? '<button data-restore="' +
                esc(v.id) +
                '">Restore version</button>'
              : "") +
            "</div>",
        )
        .join("") +
      (r.versions.length ? "" : '<div class="empty">No checkpoints yet.</div>'),
    { versions: r.versions, editable: canEdit() },
  );
  if ($("#saveVersion"))
    action($("#saveVersion")).onclick = async () => {
      await api(bp("versions"), "POST", { name: $("#checkpointName").value });
      toast("Checkpoint saved");
      $("#history").click();
    };
  $$("[data-restore]").forEach(
    (b) =>
      (action(b).onclick = async () => {
        if (
          confirm(
            "Restore this version? A checkpoint of the current board will be saved.",
          )
        ) {
          await api(bp("versions/" + b.dataset.restore), "POST", {});
          cursor = 0;
          await syncNow();
          toast("Version restored");
        }
      }),
  );
};
action($("#share")).onclick = async () => {
  if (role !== "owner") return toast("Only the owner can create invite links");
  const r = await api(bp("members"));
  modal(
    "Share board",
    () =>
      "<p>People with access</p>" +
      r.members
        .map(
          (m) =>
            '<div class="row-between"><b>' +
            esc(m.name) +
            "</b><span>" +
            esc(m.role) +
            "</span></div>",
        )
        .join("") +
      (role === "owner"
        ? '<hr><label>Invite with a link</label><select id="inviteRole"><option value="editor">Can edit</option><option value="commenter">Can comment</option><option value="viewer">Can view</option></select><button class="primary full" id="createInvite">Create invite link</button><input id="inviteLink" readonly placeholder="Invite link appears here">'
        : ""),
    { members: r.members },
  );
  if ($("#createInvite"))
    action($("#createInvite")).onclick = async () => {
      const r = await api(bp("share"), "POST", {
        role: $("#inviteRole").value,
      });
      $("#inviteLink").value = r.url;
      try {
        await navigator.clipboard.writeText(r.url);
        toast("Invite link copied");
      } catch {
        $("#inviteLink").select();
      }
    };
};
async function runAI(kind) {
  if (!canEdit()) return;
  if (
    kind === "cluster" &&
    ![...objs.values()].some(
      (o) =>
        !o.deleted &&
        o.type === "sticky" &&
        (!selected.size || selected.has(o.id)),
    )
  )
    return toast("Select sticky notes to organize");
  if (kind === "diagram" && !$("#prompt").value.trim()) {
    $("#prompt").focus();
    return toast("Describe a diagram first");
  }
  if (
    kind === "critique" &&
    ![...objs.values()].some(
      (o) => !o.deleted && ["rect", "ellipse"].includes(o.type),
    )
  )
    return toast("Add a rectangle or ellipse, or generate a diagram first.");
  if (pendingAI) return;
  pendingAI = true;
  updateButtons();
  const jobBoard = board;
  const p = $("#progress"),
    result = $("#aiResult");
  result.classList.remove("hidden");
  p.value = 5;
  $("#progressText").textContent = "Queued…";
  $("#resultText").textContent = "";
  $("#reviewLinks").replaceChildren();
  result.scrollIntoView({ block: "nearest" });
  try {
    const { id } = await api(bp("ai"), "POST", {
      kind,
      prompt: $("#prompt").value,
      ids: [...selected],
    });
    for (let i = 0; i < 250; i++) {
      await new Promise((r) => setTimeout(r, 500));
      if (board !== jobBoard) return;
      const j = await api(bp("ai/" + id));
      if (board !== jobBoard) return;
      p.value = j.progress;
      $("#progressText").textContent =
        j.status === "done"
          ? "Complete"
          : j.status === "failed"
            ? "Failed"
            : "Facilitating… " + j.progress + "%";
      if (j.status === "done") {
        const r = j.result;
        $("#resultText").textContent = r.summary + "\n\n" + r.provider;
        if (r.edits.length) {
          undoStack.push({ before: r.before, after: r.edits });
          redoStack = [];
          updateButtons();
        }
        await syncNow();
        if (board !== jobBoard) return;
        fit();
        for (const comment of r.comments || []) {
          const id = comment.object;
          const button = document.createElement("button");
          button.textContent =
            "View thread · " + (objs.get(id)?.text || "Unnamed shape");
          button.onclick = () => {
            const shape = objs.get(id);
            if (!shape || shape.deleted)
              return toast("This shape was removed.");
            selected = new Set([id]);
            setTool("select");
            camera = {
              z: 1,
              x: (scene.clientWidth - shape.w) / 2 - shape.x,
              y: (scene.clientHeight - shape.h) / 2 - shape.y,
            };
            updateCamera();
            showComments(id).catch((e) => toast(e.message));
          };
          $("#reviewLinks").append(button);
        }
        result.scrollIntoView({ block: "nearest" });
        return;
      }
      if (j.status === "failed")
        throw Error(j.result?.error || "Facilitator failed");
    }
    throw Error("Job still running. Check the board shortly.");
  } catch (e) {
    $("#progressText").textContent = e.message;
    toast(e.message);
  } finally {
    pendingAI = false;
    updateButtons();
  }
}
$$("[data-ai]").forEach(
  (b) =>
    (action(b).onclick = () => {
      if (b.dataset.ai === "diagram") $("#prompt").focus();
      else runAI(b.dataset.ai);
    }),
);
action($("#generate")).onclick = () => runAI("diagram");
action($("#voice")).onclick = () => {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R) return toast("Speech recognition unavailable in this browser");
  const r = new R();
  r.lang = "en-IN";
  r.onresult = (e) =>
    newObject("sticky", lastMouse, { text: e.results[0][0].transcript });
  r.onerror = () => toast("Microphone unavailable");
  r.start();
  toast("Listening…");
};
function exportSVG() {
  const list = [...objs.values()].filter((o) => !o.deleted);
  const width = Math.max(800, ...list.map((o) => o.x + o.w)) + 80,
    height = Math.max(600, ...list.map((o) => o.y + o.h)) + 80,
    minX = Math.min(0, ...list.map((o) => o.x)) - 20,
    minY = Math.min(0, ...list.map((o) => o.y)) - 20;
  const measure = document.createElement("canvas").getContext("2d");
  function label(o) {
    const heading = o.type === "text" && o.color === "transparent";
    const centered = heading || !["frame", "text"].includes(o.type);
    let size = heading ? (o.w >= 600 ? 44 : 23) : 16;
    const x = o.x + (centered ? o.w / 2 : 12);
    let lines;
    do {
      measure.font = (heading ? "bold " : "") + size + "px sans-serif";
      lines = [];
      for (const paragraph of (o.text || "").split("\n")) {
        let line = "";
        for (const word of paragraph.split(/\s+/)) {
          const next = line ? line + " " + word : word;
          if (line && measure.measureText(next).width > o.w - 22) {
            lines.push(line);
            line = word;
          } else line = next;
        }
        lines.push(line);
      }
      if (lines.length * size * 1.3 <= o.h - 10 || size <= 9) break;
      size--;
    } while (true);
    const y =
      o.y + (centered ? (o.h - lines.length * size * 1.3) / 2 : 10) + size;
    return `<text font-family="sans-serif" font-size="${size}" font-weight="${heading ? 700 : 400}" fill="#25253a" text-anchor="${centered ? "middle" : "start"}">${lines.map((t, i) => `<tspan x="${x}" y="${y + i * size * 1.3}">${esc(t)}</tspan>`).join("")}</text>`;
  }
  const markup = list
    .sort(
      (a, b) => (a.type === "frame" ? -1 : 0) - (b.type === "frame" ? -1 : 0),
    )
    .map((o) => {
      if (o.type === "connector") {
        const [x, y, x2, y2] = endpoints(o);
        return (
          '<line x1="' +
          x +
          '" y1="' +
          y +
          '" x2="' +
          x2 +
          '" y2="' +
          y2 +
          '" stroke="#66738d" stroke-width="2" marker-end="url(#tip)"/>'
        );
      }
      const shape =
        o.type === "ellipse"
          ? '<ellipse cx="' +
            (o.x + o.w / 2) +
            '" cy="' +
            (o.y + o.h / 2) +
            '" rx="' +
            o.w / 2 +
            '" ry="' +
            o.h / 2 +
            '" fill="' +
            esc(o.color || "#fff") +
            '"/>'
          : '<rect x="' +
            o.x +
            '" y="' +
            o.y +
            '" width="' +
            Math.max(1, o.w) +
            '" height="' +
            Math.max(1, o.h) +
            '" fill="' +
            esc(o.color || "#fff") +
            '" stroke="#ddd" rx="5"/>';
      return (
        (o.type === "text" && o.color === "transparent" ? "" : shape) + label(o)
      );
    })
    .join("");
  return {
    xml:
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      (width - minX) +
      '" height="' +
      (height - minY) +
      '" viewBox="' +
      minX +
      " " +
      minY +
      " " +
      (width - minX) +
      " " +
      (height - minY) +
      '"><defs><marker id="tip" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6" fill="none" stroke="#66738d"/></marker></defs><rect x="' +
      minX +
      '" y="' +
      minY +
      '" width="100%" height="100%" fill="#fff"/>' +
      markup +
      "</svg>",
    width: width - minX,
    height: height - minY,
  };
}
function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
action($("#export")).onclick = () => {
  modal(
    "Export board",
    () =>
      '<button class="primary full" id="exportSVG">SVG vector</button><button class="primary full" id="exportPNG">PNG image</button><button class="primary full" id="exportPDF">PDF / print</button>',
    {},
  );
  action($("#exportSVG")).onclick = () =>
    download(
      new Blob([exportSVG().xml], { type: "image/svg+xml" }),
      "mirro-board.svg",
    );
  action($("#exportPNG")).onclick = () => {
    const s = exportSVG(),
      img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      const scale = Math.min(1, 8000 / s.width, 8000 / s.height);
      c.width = Math.max(1, Math.round(s.width * scale));
      c.height = Math.max(1, Math.round(s.height * scale));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) =>
        b ? download(b, "mirro-board.png") : toast("PNG export failed"),
      );
    };
    img.onerror = () => toast("PNG export failed");
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s.xml);
  };
  action($("#exportPDF")).onclick = () => {
    const win = window.open("", "_blank");
    if (win) {
      win.document.write(exportSVG().xml);
      win.document.close();
      win.print();
    }
  };
};
const shortcuts = [
  "N then Enter — Add a note at the center",
  "Tab then Enter — Edit a focused object",
  "V — Select or drag around a group",
  "Shift — Add to selection",
  "H — Pan",
  "N — Sticky note",
  "R — Rectangle",
  "O — Ellipse",
  "T — Text",
  "C — Connector",
  "F — Frame",
  "Ctrl / Cmd + Z — Undo",
  "Ctrl / Cmd + Shift + Z — Redo",
  "Delete — Delete selected",
  "Shift + click — Multi-select",
  "Ctrl + scroll — Zoom",
  "Double-click — Edit text",
];
action($("#help")).onclick = () => {
  const guide = [
    [
      "Your access · " + role,
      {
        owner:
          "You can edit, restore versions and invite teammates. Share creates a link for the role you choose.",
        editor: "You can change the canvas, run the facilitator and comment.",
        commenter:
          "Select Comment, then click an object to start a thread or reply. You can move around without changing the canvas.",
        viewer:
          "Drag with the hand tool to explore. Click the zoom percentage to see the whole board. Ask the owner for an editor link to make changes.",
      }[role],
    ],
    [
      "Start a brainstorm",
      "Choose Sticky note and click the board. Double-click to write. In supported browsers, the microphone turns one spoken idea into a shared sticky.",
    ],
    [
      "Organize ideas",
      "Drag across empty space to select a group. Shift-click to add more. Cluster stickies moves the selected notes into labeled frames. Clear the selection to group every note.",
    ],
    [
      "Draw a system",
      "Name two shapes, then use Connector to click the source and destination. The arrow follows when you move either shape. Or enter Client → API → Database in the diagram prompt and choose Generate diagram.",
    ],
    [
      "Review and discuss",
      "Critique design adds questions to shapes. Open a thread from the result, reply or type @ followed by a member’s display name. Check the bell for mentions.",
    ],
    [
      "Keep a record",
      "Summarize board adds an editable recap. Save a checkpoint in Version history before a big change. Restore affects everyone. Undo and Redo apply to your own canvas edits.",
    ],
    [
      "Work offline",
      "Keep the board open while disconnected. Edits wait in this browser and sync when you reconnect. Wait for the saved status before leaving.",
    ],
  ];
  modal(
    "Board guide & shortcuts",
    () =>
      guide
        .map(
          ([title, body], i) =>
            '<details class="guide" ' +
            (i === 0 ? "open" : "") +
            "><summary>" +
            esc(title) +
            "</summary><p>" +
            esc(body) +
            "</p></details>",
        )
        .join("") +
      "<h3>Keyboard shortcuts</h3>" +
      shortcuts.map((t) => '<div class="item">' + esc(t) + "</div>").join(""),
    { guide, shortcuts },
  );
};
const moreTools = document.createElement("div");
moreTools.id = "moreTools";
moreTools.popover = "auto";
document.body.append(moreTools);
for (const [id, label] of [
  ["notify", "Notifications"],
  ["history", "Version history"],
  ["export", "Export board"],
  ["help", "Board guide & shortcuts"],
]) {
  const item = document.createElement("button");
  item.textContent = label;
  item.onclick = () => {
    moreTools.hidePopover();
    $("#" + id).click();
  };
  moreTools.append(item);
}
$("#more").setAttribute("popovertarget", "moreTools");

async function loadBoard(id) {
  window.mirroReplica?.reset();
  disconnectLive?.();
  outbox?.close();
  outbox = undefined;
  if (innerWidth < 760) $("#closePanel").click();
  initialized = false;
  board = id;
  cursor = 0;
  queue = [];
  confirmed.clear();
  objs.clear();
  undoStack = [];
  redoStack = [];
  selected.clear();
  meta = await api(bp() + "?initial=1");
  user = meta.user;
  role = meta.role;
  $("#aiResult").classList.add("hidden");
  $("#reviewLinks").replaceChildren();
  $(".ai-foot").textContent = canEdit()
    ? "Everyone sees the results. Undo reverses canvas edits. Review comments stay in their threads."
    : "Only editors and owners can run the facilitator. Ask the board owner for an editor link.";
  $("#boardTitle").innerHTML = esc(meta.name) + ' <span class="chev">⌄</span>';
  $("#roleLabel").textContent = role[0].toUpperCase() + role.slice(1);
  $("#profile").textContent = user.name[0].toUpperCase();
  localStorage.setItem("mirro-board", board);
  history.replaceState({}, "", "/board/" + board);
  try {
    const saved = JSON.parse(
      localStorage.getItem("mirro-offline-" + user.id + "-" + board) || "null",
    );
    if (saved) {
      confirmed = new Map(saved.objects.map((o) => [o.id, o]));
      objs = new Map(confirmed);
      queue = saved.queue || [];
      updateLocal(queue);
      cursor = saved.cursor || 0;
      render();
    }
  } catch {}
  if (window.mirroOutbox) {
    try {
      const box = await window.mirroOutbox(
        "mirro-pending-" + user.id + "-" + id,
      );
      if (board !== id) {
        box?.close();
        return;
      }
      if (box) {
        outbox = box;
        box.add(queue);
        queue = box.pending();
        updateLocal(queue);
      }
    } catch {
      /* Local storage remains available when IndexedDB is disabled. */
    }
  }
  if (meta.initial) {
    for (const o of meta.initial.objects) {
      const stamp = meta.initial.stamps[o._base];
      delete o._base;
      o._stamps ??= {};
      for (const key of Object.keys(o))
        if (key !== "id" && key !== "_stamps") o._stamps[key] ??= stamp;
    }
    confirmed = new Map(meta.initial.objects.map((o) => [o.id, o]));
    cursor = meta.initial.cursor;
    objs = new Map(confirmed);
    updateLocal(queue);
    delete meta.initial;
  }
  initialized = true;
  disconnectLive = window.mirroLive?.(board, token, syncNow);
  status(queue.length ? "Syncing…" : "All changes saved");
  if (queue.length) syncNow();
  fit();
  presence();
  updateButtons();
  closeModal();
}
async function boardsModal() {
  const [r, ws] = await Promise.all([api("boards"), api("workspaces")]);
  modal(
    "Your boards",
    () =>
      '<div class="workspace-label">WORKSPACES & BOARDS</div>' +
      r.boards
        .map(
          (b) =>
            '<button class="board-item" data-board="' +
            esc(b.id) +
            '">' +
            icon("frame") +
            "<span>" +
            esc(b.name) +
            "<small> · " +
            esc(b.workspace_name) +
            "</small></span><small>" +
            esc(b.role) +
            "</small></button>",
        )
        .join("") +
      '<label>Workspace</label><select id="workspace">' +
      ws.workspaces
        .map(
          (w) =>
            '<option value="' + esc(w.id) + '">' + esc(w.name) + "</option>",
        )
        .join("") +
      '<option value="">Create workspace…</option></select><input id="workspaceName" placeholder="Workspace name" ' +
      (ws.workspaces.length ? "hidden" : "") +
      '><label>New board</label><input id="newName" placeholder="Board name"><select id="template"><option value="">Blank canvas</option><option value="demo">Sprint 24 Retro</option><option value="journey">User journey</option><option value="retro">Retrospective</option></select><button id="createBoard" class="primary full">Create board</button>',
    { boards: r.boards, workspaces: ws.workspaces },
  );
  $$("[data-board]").forEach(
    (b) => (action(b).onclick = () => loadBoard(b.dataset.board)),
  );
  $("#workspace").onchange = () =>
    ($("#workspaceName").hidden = !!$("#workspace").value);
  action($("#createBoard")).onclick = async () => {
    const workspace =
      $("#workspace").value ||
      (await api("workspaces", "POST", { name: $("#workspaceName").value })).id;
    const r = await api("boards", "POST", {
      workspace,
      name: $("#newName").value || "Untitled board",
      template: $("#template").value,
    });
    loadBoard(r.id);
  };
}
action($("#home")).onclick = boardsModal;
action($("#boardTitle")).onclick = () => {
  if (role !== "owner") return boardsModal();
  modal(
    "Board settings",
    () =>
      '<input id="rename" value="' +
      esc(meta.name) +
      '"><button id="renameSave" class="primary full">Rename board</button><button id="allBoards" class="full">All boards</button>',
    { name: meta.name },
  );
  action($("#renameSave")).onclick = async () => {
    await api(bp(), "PATCH", { name: $("#rename").value });
    meta.name = $("#rename").value;
    $("#boardTitle").innerHTML =
      esc(meta.name) + ' <span class="chev">⌄</span>';
    closeModal();
  };
  action($("#allBoards")).onclick = boardsModal;
};
action($("#profile")).onclick = () => {
  modal(
    "Account",
    () =>
      "<p>Signed in as <b>" +
      esc(user?.name) +
      '</b></p><label for="authName">Name (for new account)</label><input id="authName" placeholder="Your name"><label for="email">Email</label><input id="email" type="email"><label for="password">Password</label><input id="password" type="password"><div class="row"><button id="login" class="primary">Sign in</button><button id="register" class="primary">Register and keep boards</button></div><button id="signout" class="full">Sign out</button>',
    { user },
  );
  const registered = !!user?.email;
  $("#register").hidden = registered;
  const recovery = controls ? $("#recovery") : document.createElement("button");
  recovery.className = "full";
  recovery.textContent = registered
    ? "Create recovery code"
    : "Reset password with code";
  if (!controls) $("#modalBody").append(recovery);
  action(recovery).onclick = () => {
    modal(
      registered ? "Create recovery code" : "Reset password",
      () =>
        (registered
          ? "<p>This replaces your previous code.</p>"
          : '<label for="recoveryCode">Recovery code</label><input id="recoveryCode" autocomplete="off">') +
        '<label for="recoveryPassword">' +
        (registered ? "Current" : "New") +
        ' password</label><input id="recoveryPassword" type="password"><button class="primary full" id="submitRecovery">Continue</button>',
      { registered },
    );
    const submit = $("#submitRecovery");
    action(submit).onclick = async () => {
      submit.disabled = true;
      try {
        const result = await api(
          registered ? "auth/recovery-code" : "auth/recover",
          "POST",
          {
            password: $("#recoveryPassword").value,
            code: $("#recoveryCode")?.value.trim(),
          },
        );
        if (registered)
          modal(
            "Save your one-time code",
            () =>
              '<p>Store this privately. You will only see it once.</p><input aria-label="Recovery code" readonly value="' +
              esc(result.code) +
              '">',
            { code: result.code },
          );
        else {
          closeModal();
          toast("Password reset. Sign in with your new password.");
        }
      } catch (e) {
        submit.disabled = false;
        toast(e.message);
      }
    };
  };
  const authenticate = async (route) => {
    if (queue.length)
      return toast("Wait for your edits to sync before switching accounts.");
    const buttons = [$("#login"), $("#register")];
    buttons.forEach((b) => (b.disabled = true));
    try {
      const r = await api("auth/" + route, "POST", {
        keepGuest: route === "register" && !!user && !user.email,
        name: $("#authName").value,
        email: $("#email").value,
        password: $("#password").value,
      });
      localStorage.setItem("mirro-token", r.token);
      localStorage.removeItem("mirro-board");
      location.href = "/";
    } catch (e) {
      buttons.forEach((b) => (b.disabled = false));
      toast(e.message);
    }
  };
  action($("#login")).onclick = () => authenticate("login");
  action($("#register")).onclick = () => authenticate("register");
  action($("#signout")).onclick = async () => {
    if (queue.length)
      return toast("Wait for your edits to sync before signing out.");
    try {
      await api("auth/logout", "POST");
    } catch (e) {
      if (e.status !== 401) return toast("Sign out failed. Please retry.");
    }
    outbox?.close();
    disconnectLive?.();
    initialized = false;
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("mirro-offline-" + user.id + "-")) {
        try {
          if (!JSON.parse(localStorage.getItem(key)).queue?.length)
            localStorage.removeItem(key);
        } catch {}
      }
    }
    localStorage.removeItem("mirro-token");
    localStorage.removeItem("mirro-board");
    location.href = "/";
  };
};
async function init() {
  try {
    if (qs.get("token") || qs.get("access_token"))
      localStorage.setItem("mirro-token", token);
    if (!token) {
      const r = await api("auth/guest", "POST", {
        name: "Designer " + Math.floor(Math.random() * 900 + 100),
      });
      token = r.token;
      localStorage.setItem("mirro-token", token);
      user = r.user;
    } else if (!board || qs.get("invite")) {
      try {
        user = await api("me");
      } catch (e) {
        if (e.status !== 401) throw e;
        localStorage.removeItem("mirro-token");
        token = null;
        return init();
      }
    }
    if (qs.get("invite")) {
      const r = await api("invite/" + qs.get("invite"), "POST", {});
      board = r.board_id;
    }
    if (board) {
      try {
        await loadBoard(board);
        return;
      } catch (e) {
        if (e.status === 401) {
          localStorage.removeItem("mirro-token");
          token = null;
          board = null;
          return init();
        }
        if (e.status !== 403) throw e;
        board = null;
      }
    }
    const bs = await api("boards");
    if (bs.boards.length) await loadBoard(bs.boards[0].id);
    else {
      const r = await api("boards", "POST", {
        name: "Sprint 24 Retro",
        template: "demo",
      });
      await loadBoard(r.id);
    }
  } catch (e) {
    status("Connection unavailable", false);
    toast(e.message);
  }
}
window.addEventListener("storage", (e) => {
  if (e.key === "mirro-token" && e.newValue !== token) {
    initialized = false;
    status("Account changed in another tab. Reload to continue.", false);
    scene.inert = true;
  }
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) syncNow();
});
let idleTicks = 0;
setInterval(() => {
  if (
    queue.length ||
    document.documentElement.dataset.live !== "connected" ||
    ++idleTicks >= 7
  ) {
    idleTicks = 0;
    syncNow();
  }
}, 650);
setInterval(presence, 500);
window.addEventListener("resize", render);
window.addEventListener("online", () => (initialized ? syncNow() : init()));
window.addEventListener("offline", () =>
  status("Offline · saved locally", false),
);
window.addEventListener("beforeunload", storeLocal);
init();
export {};
