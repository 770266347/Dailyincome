(function () {
  const STORAGE_KEY = "daily-income-records-v1";
  const currency = new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency: "CNY",
    maximumFractionDigits: 2,
  });

  const monthTitle = document.getElementById("month-title");
  const monthTotal = document.getElementById("month-total");
  const dayGrid = document.getElementById("day-grid");
  const prevMonth = document.getElementById("prev-month");
  const nextMonth = document.getElementById("next-month");
  const todayButton = document.getElementById("today-button");
  const exportBackup = document.getElementById("export-backup");
  const importBackup = document.getElementById("import-backup");
  const backupFile = document.getElementById("backup-file");
  const dialog = document.getElementById("entry-dialog");
  const entryForm = document.querySelector(".entry-form");
  const dialogDate = document.getElementById("dialog-date");
  const dayTotal = document.getElementById("day-total");
  const amountInput = document.getElementById("amount-input");
  const entryList = document.getElementById("entry-list");
  const deleteEntry = document.getElementById("delete-entry");
  const closeDialog = document.getElementById("close-dialog");

  const today = startOfDay(new Date());
  let visibleMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  let selectedDateKey = toDateKey(today);
  let records = loadRecords();

  render();

  prevMonth.addEventListener("click", () => changeMonth(-1));
  nextMonth.addEventListener("click", () => changeMonth(1));
  todayButton.addEventListener("click", goToday);
  exportBackup.addEventListener("click", exportRecords);
  importBackup.addEventListener("click", () => backupFile.click());
  backupFile.addEventListener("change", importRecords);
  entryForm.addEventListener("submit", saveSelectedEntry);
  deleteEntry.addEventListener("click", deleteSelectedEntry);
  entryList.addEventListener("click", deleteOneEntry);
  closeDialog.addEventListener("click", closeEntryDialog);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeEntryDialog();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !dialog.hidden) closeEntryDialog();
  });

  document.querySelectorAll("[data-add]").forEach((button) => {
    button.addEventListener("click", () => {
      const currentValue = Number(amountInput.value || 0);
      const addValue = Number(button.dataset.add || 0);
      amountInput.value = formatInputNumber(currentValue + addValue);
      amountInput.focus();
    });
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }

  function render() {
    monthTitle.textContent = `${visibleMonth.getFullYear()}年${visibleMonth.getMonth() + 1}月`;
    monthTotal.textContent = formatMoney(getMonthTotal(visibleMonth));
    renderCalendar();
  }

  function renderCalendar() {
    dayGrid.innerHTML = "";

    const firstOfMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
    const startDate = new Date(firstOfMonth);
    startDate.setDate(firstOfMonth.getDate() - firstOfMonth.getDay());

    for (let i = 0; i < 42; i += 1) {
      const date = new Date(startDate);
      date.setDate(startDate.getDate() + i);
      const key = toDateKey(date);
      const amount = getDayTotal(key);
      const button = document.createElement("button");
      const number = document.createElement("span");
      const amountText = document.createElement("span");
      const isVisibleMonth = date.getMonth() === visibleMonth.getMonth();

      button.type = "button";
      button.className = "day-button";
      button.setAttribute("aria-label", `${formatDateLabel(date)}，收入${amount ? formatMoney(amount) : "0元"}`);
      button.dataset.date = key;

      if (!isVisibleMonth) button.classList.add("outside-month");
      if (key === toDateKey(today)) button.classList.add("is-today");
      if (key === selectedDateKey) button.classList.add("selected-day");
      if (amount > 0) button.classList.add("has-income");

      number.className = "day-number";
      number.textContent = date.getDate();

      amountText.className = "day-amount";
      amountText.textContent = amount > 0 ? formatCompactMoney(amount) : "";

      button.append(number, amountText);
      button.addEventListener("click", () => openEntryDialog(key));
      dayGrid.append(button);
    }
  }

  function openEntryDialog(dateKey) {
    selectedDateKey = dateKey;
    const date = fromDateKey(dateKey);

    visibleMonth = new Date(date.getFullYear(), date.getMonth(), 1);
    dialogDate.textContent = formatDateLabel(date);
    amountInput.value = "";

    render();
    renderEntryList();
    openEntryLayer();
    window.setTimeout(() => amountInput.focus(), 80);
  }

  function saveSelectedEntry(event) {
    event.preventDefault();
    const normalizedAmount = normalizeAmount(amountInput.value);

    if (normalizedAmount <= 0) {
      amountInput.focus();
      return;
    }

    const entries = getEntries(selectedDateKey);
    entries.push({
      id: createEntryId(),
      amount: normalizedAmount,
      createdAt: new Date().toISOString(),
    });
    records[selectedDateKey] = entries;

    persistRecords();
    closeEntryDialog();
    render();
  }

  function deleteSelectedEntry() {
    delete records[selectedDateKey];
    amountInput.value = "";
    persistRecords();
    render();
    renderEntryList();
  }

  function deleteOneEntry(event) {
    const button = event.target.closest("[data-delete-id]");
    if (!button) return;

    const deleteId = button.dataset.deleteId;
    const entries = getEntries(selectedDateKey).filter((entry) => entry.id !== deleteId);

    if (entries.length > 0) {
      records[selectedDateKey] = entries;
    } else {
      delete records[selectedDateKey];
    }

    persistRecords();
    render();
    renderEntryList();
  }

  function renderEntryList() {
    const entries = getEntries(selectedDateKey);
    dayTotal.textContent = formatMoney(getDayTotal(selectedDateKey));
    entryList.innerHTML = "";

    if (entries.length === 0) {
      const emptyItem = document.createElement("li");
      emptyItem.className = "empty-entry";
      emptyItem.textContent = "今天还没有记录";
      entryList.append(emptyItem);
      return;
    }

    entries
      .slice()
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .forEach((entry) => {
        const item = document.createElement("li");
        const text = document.createElement("div");
        const amount = document.createElement("span");
        const time = document.createElement("span");
        const deleteButton = document.createElement("button");

        amount.className = "entry-amount";
        amount.textContent = formatMoney(entry.amount);
        time.className = "entry-time";
        time.textContent = formatEntryTime(entry.createdAt);
        text.append(amount, time);

        deleteButton.className = "delete-one-button";
        deleteButton.type = "button";
        deleteButton.dataset.deleteId = entry.id;
        deleteButton.textContent = "删除";

        item.append(text, deleteButton);
        entryList.append(item);
      });
  }

  function openEntryLayer() {
    dialog.hidden = false;
    document.body.classList.add("modal-open");
  }

  function closeEntryDialog() {
    dialog.hidden = true;
    document.body.classList.remove("modal-open");
  }

  function changeMonth(direction) {
    visibleMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + direction, 1);
    render();
  }

  function goToday() {
    selectedDateKey = toDateKey(today);
    visibleMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    render();
  }

  function loadRecords() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return Object.fromEntries(
        Object.entries(parsed)
          .map(([key, value]) => [key, normalizeEntries(value)])
          .filter(([key, entries]) => /^\d{4}-\d{2}-\d{2}$/.test(key) && entries.length > 0)
      );
    } catch {
      return {};
    }
  }

  function persistRecords() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  }

  async function exportRecords() {
    const now = new Date();
    const fileName = `每日收入备份-${toDateKey(now)}.json`;
    const backup = {
      app: "daily-income",
      version: 2,
      exportedAt: now.toISOString(),
      records,
    };
    const json = JSON.stringify(backup, null, 2);
    const file = new File([json], fileName, { type: "application/json" });

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: "每日收入备份",
          text: "请把这个备份文件保存到“文件”或发给自己保存。",
          files: [file],
        });
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
      }
    }

    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    window.alert("备份文件已导出，请保存好这个 JSON 文件。");
  }

  function importRecords() {
    const file = backupFile.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        const incomingRecords = normalizeBackupRecords(parsed);
        const importedCount = countEntries(incomingRecords);

        if (importedCount === 0) {
          window.alert("没有找到可导入的收入记录。");
          return;
        }

        records = mergeRecords(records, incomingRecords);
        persistRecords();
        render();
        window.alert(`导入完成，共读取 ${importedCount} 笔记录。`);
      } catch {
        window.alert("导入失败，请选择之前导出的备份 JSON 文件。");
      } finally {
        backupFile.value = "";
      }
    };
    reader.readAsText(file);
  }

  function normalizeBackupRecords(parsed) {
    const rawRecords = parsed.records || parsed;
    return Object.fromEntries(
      Object.entries(rawRecords)
        .map(([key, value]) => [key, normalizeEntries(value)])
        .filter(([key, entries]) => /^\d{4}-\d{2}-\d{2}$/.test(key) && entries.length > 0)
    );
  }

  function mergeRecords(currentRecords, incomingRecords) {
    const merged = { ...currentRecords };

    Object.entries(incomingRecords).forEach(([dateKey, incomingEntries]) => {
      const existingEntries = currentRecords[dateKey] || [];
      const seenIds = new Set(existingEntries.map((entry) => entry.id));
      const nextEntries = existingEntries.slice();

      incomingEntries.forEach((entry) => {
        if (!seenIds.has(entry.id)) {
          nextEntries.push(entry);
          seenIds.add(entry.id);
        }
      });

      merged[dateKey] = nextEntries;
    });

    return merged;
  }

  function countEntries(recordMap) {
    return Object.values(recordMap).reduce((sum, entries) => sum + entries.length, 0);
  }

  function getMonthTotal(monthDate) {
    const prefix = `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, "0")}-`;
    return Object.entries(records).reduce((sum, [key]) => {
      return key.startsWith(prefix) ? sum + getDayTotal(key) : sum;
    }, 0);
  }

  function getEntries(dateKey) {
    return records[dateKey] || [];
  }

  function getDayTotal(dateKey) {
    return getEntries(dateKey).reduce((sum, entry) => sum + entry.amount, 0);
  }

  function normalizeEntries(value) {
    if (Array.isArray(value)) {
      return value
        .map((entry) => ({
          id: String(entry.id || createEntryId()),
          amount: normalizeAmount(entry.amount),
          createdAt: validDateString(entry.createdAt) || new Date().toISOString(),
        }))
        .filter((entry) => entry.amount > 0);
    }

    const oldAmount = normalizeAmount(value);
    if (oldAmount <= 0) return [];

    return [
      {
        id: createEntryId(),
        amount: oldAmount,
        createdAt: new Date().toISOString(),
      },
    ];
  }

  function normalizeAmount(value) {
    const amount = Number(String(value).replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    return Math.round(amount * 100) / 100;
  }

  function formatMoney(value) {
    return currency.format(value).replace("CN¥", "¥");
  }

  function formatCompactMoney(value) {
    if (value >= 10000) return `${formatInputNumber(value / 10000)}万`;
    return formatMoney(value).replace(".00", "");
  }

  function formatInputNumber(value) {
    return Number(value.toFixed(2)).toString();
  }

  function formatEntryTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "已记录";

    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }

  function validDateString(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toISOString();
  }

  function createEntryId() {
    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function formatDateLabel(date) {
    const weekNames = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 ${weekNames[date.getDay()]}`;
  }

  function toDateKey(date) {
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
  }

  function fromDateKey(key) {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }
})();
