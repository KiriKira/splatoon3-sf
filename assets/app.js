/* 斯普拉遁随武+随机任务 —— 随机逻辑与渲染 */
(function () {
  "use strict";

  const MODES = window.SPL_MODE || [];
  const MAPS = window.SPL_MAP || [];
  const WEAPONS = window.SPL_WPN || [];
  const TASKS = window.SPL_TASK || [];

  const WPN_IMG_BASE = "assets/weapons/";
  const WPN_IMG_EXT = ".webp";

  const grid = document.getElementById("grid");
  const modeName = document.getElementById("modeName");
  const mapName = document.getElementById("mapName");
  const mapImg = document.getElementById("mapImg");
  const modeSlot = document.getElementById("modeSlot");
  const modeIcon = document.getElementById("modeIcon");
  const rerollBtn = document.getElementById("reroll");

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // 这类任务抽到后要"当场再抽两条"：任务文本以冒号结尾
  const EXTRA_TASK_PREFIX = "恭喜你踩到狗屎了：";
  const isExtraTask = (t) => t.indexOf(EXTRA_TASK_PREFIX) === 0;

  // 把任务渲染成最终文本：若是"额外任务"，当场再抽两条（排除自身）拼在冒号后面
  function taskText(t, exclude) {
    if (!isExtraTask(t)) return t;
    const pool = TASKS.filter((x) => !isExtraTask(x) && x !== t && (!exclude || !exclude.includes(x)));
    const two = pickUnique(pool, 2);
    return t + two.join("；");
  }

  // 从池中随机取 n 个不重复元素；池不足时尽量不重复
  function pickUnique(pool, n) {
    if (n >= pool.length) return pool.slice();
    const out = [];
    const used = new Set();
    let guard = 0;
    while (out.length < n && guard < n * 40) {
      guard++;
      const i = Math.floor(Math.random() * pool.length);
      if (used.has(i)) continue;
      used.add(i);
      out.push(pool[i]);
    }
    // 极端情况下补足
    let j = 0;
    while (out.length < n) {
      out.push(pool[j % pool.length]);
      j++;
    }
    return out;
  }

  // 8 格：每把武器配一条任务，尽量不重复
  function rollCells(prev) {
    // 尽量让本次 8 把武器与上一次不同
    let wpns = pickUnique(WEAPONS, 8);
    if (prev && prev.wpns) {
      const prevSet = new Set(prev.wpns.map((w) => w.id));
      let guard = 0;
      while (wpns.filter((w) => prevSet.has(w.id)).length > 0 && guard < 12) {
        wpns = pickUnique(WEAPONS, 8);
        guard++;
      }
    }
    const taskPool = prev && prev.tasks
      ? TASKS.filter((t) => !prev.tasks.includes(t))
      : TASKS;
    const chosen = pickUnique(taskPool, 8);
    const tasks = chosen.slice();
    if (tasks.length < 8) {
      // 任务池不足时用全库补（去重后仍不足则允许重复）
      for (const t of TASKS) {
        if (tasks.length >= 8) break;
        if (!tasks.includes(t)) tasks.push(t);
      }
      while (tasks.length < 8) tasks.push(pick(TASKS));
    }
    return { wpns, tasks };
  }

  function buildCells() {
    grid.innerHTML = "";
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 8; i++) {
      const cell = document.createElement("div");
      cell.className = "cell";
      cell.innerHTML =
        '<div class="weapon-media"><img alt="" draggable="false" loading="lazy" /></div>' +
        '<div class="weapon-name"></div>' +
        '<div class="weapon-task"></div>';
      frag.appendChild(cell);
    }
    grid.appendChild(frag);
  }

  let prev = null;

  function render() {
    const ms = pick(MODES);
    const mp = pick(MAPS);
    modeName.textContent = ms.name;
    modeSlot.dataset.mode = ms.name;
    if (modeIcon && ms.icon) modeIcon.src = ms.icon;
    if (modeIcon) modeIcon.alt = ms.name + "图标";
    mapName.textContent = mp.name;
    mapImg.src = mp.img;
    mapImg.alt = mp.name;

    const rolled = rollCells(prev);
    prev = rolled;

    const cells = grid.children;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const w = rolled.wpns[i];
      const img = cell.querySelector(".weapon-media img");
      img.src = WPN_IMG_BASE + w.id + WPN_IMG_EXT;
      img.alt = w.name;
      cell.querySelector(".weapon-name").textContent = w.name;
      const t = cell.querySelector(".weapon-task");
      const txt = taskText(rolled.tasks[i], rolled.tasks);
      t.textContent = "🎯 " + txt;
      t.title = txt;
      t.classList.toggle("extra", isExtraTask(rolled.tasks[i]));
    }
  }

  buildCells();
  render();

  rerollBtn.addEventListener("click", render);
  // 点格子也可以单独重随那一个（武器+任务）
  grid.addEventListener("click", (e) => {
    const cell = e.target.closest(".cell");
    if (!cell) return;
    const i = Array.prototype.indexOf.call(grid.children, cell);
    const w = pick(WEAPONS);
    const t = pick(TASKS);
    const img = cell.querySelector(".weapon-media img");
    img.src = WPN_IMG_BASE + w.id + WPN_IMG_EXT;
    img.alt = w.name;
    cell.querySelector(".weapon-name").textContent = w.name;
    const tn = cell.querySelector(".weapon-task");
    const ttxt = taskText(t, prev ? prev.tasks : null);
    tn.textContent = "🎯 " + ttxt;
    tn.title = ttxt;
    tn.classList.toggle("extra", isExtraTask(t));
    if (prev) {
      prev.wpns[i] = w;
      prev.tasks[i] = t;
    }
  });
})();
