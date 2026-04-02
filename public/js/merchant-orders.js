(() => {
const { apiFetch, ensureRole, escapeHtml, formatCurrency, logoutAndRedirect } = window.WaimaiApp;

document.addEventListener("DOMContentLoaded", async () => {
  const user = await ensureRole("merchant");
  if (!user) {
    return;
  }

  const state = {
    status: "pending",
    keyword: "",
  };

  const statsRevenue = document.getElementById("merchant-stats-revenue");
  const statsPending = document.getElementById("merchant-stats-pending");
  const statsPendingHint = document.getElementById("merchant-stats-pending-hint");
  const statsCompleted = document.getElementById("merchant-stats-completed");
  const lastUpdated = document.getElementById("merchant-last-updated");
  const ordersContainer = document.getElementById("merchant-orders-list");
  const filterButtons = document.querySelectorAll("[data-status-filter]");
  const refreshButton = document.getElementById("merchant-refresh");
  const searchInput = document.getElementById("merchant-search");
  const headerAvatarButton = document.getElementById("merchant-avatar-button");
  const headerButtons = document.querySelectorAll("header .flex.gap-2 button");
  const noticeButton = headerButtons[0];
  const settingsButton = headerButtons[1];
  const dashboardLink = document.querySelector('aside nav a[href="#"]');
  const storeSettingsLink = document.querySelectorAll('aside nav a[href="#"]')[2];
  const paginationButtons = document.querySelectorAll("main .mt-8 button");
  const inlineMsg = document.getElementById("merchant-orders-inline-msg");

  function showInlineMsg(text, isError) {
    if (!inlineMsg) { return; }
    inlineMsg.textContent = text;
    inlineMsg.className = `text-sm font-medium px-4 py-2 rounded-lg ${isError ? "bg-red-50 text-red-600 border border-red-200" : "bg-green-50 text-green-700 border border-green-200"} fixed bottom-4 left-1/2 -translate-x-1/2 z-50 shadow-md`;
    inlineMsg.classList.remove("hidden");
    setTimeout(() => inlineMsg.classList.add("hidden"), 3000);
  }

  filterButtons.forEach((button) => {
    if (button.dataset.statusFilter === "preparing") {
      button.textContent = "制作中";
    }
    if (button.dataset.statusFilter === "completed") {
      button.textContent = "配送进度";
    }
  });

  async function loadOrders() {
    const payload = await apiFetch(
      `/api/merchant/orders?status=${encodeURIComponent(state.status)}&q=${encodeURIComponent(state.keyword)}`,
      { method: "GET", headers: {} },
    );

    statsRevenue.textContent = formatCurrency(payload.stats.todayRevenue);
    statsPending.textContent = payload.stats.pendingCount;
    statsPendingHint.textContent = `${payload.stats.urgentCount} 个紧急待处理`;
    statsCompleted.textContent = payload.stats.completedToday;
    lastUpdated.textContent = `最后更新: ${payload.lastUpdated}`;

    if (!payload.orders.length) {
      ordersContainer.innerHTML = `
        <div class="rounded-xl bg-white dark:bg-slate-800/40 border border-primary/10 p-10 text-center">
          <p class="text-lg font-bold">当前筛选下暂无订单</p>
          <p class="mt-2 text-sm text-slate-500">换个状态或搜索词试试看。</p>
        </div>
      `;
      return;
    }

    ordersContainer.innerHTML = payload.orders
      .map((order) => {
        const badgeClass =
          order.badgeColor === "red"
            ? "bg-red-500 text-white"
            : order.badgeColor === "blue"
              ? "bg-blue-500 text-white"
              : order.badgeColor === "orange"
                ? "bg-orange-500 text-white"
                : order.badgeColor === "primary"
                  ? "bg-primary text-white"
              : order.badgeColor === "green"
                ? "bg-green-500 text-white"
                : "bg-slate-400 text-white";

        const isPending = order.status === "pending";
        const isPreparing = order.status === "preparing";

        return `
          <div class="bg-white dark:bg-slate-800/40 ${order.isUrgent ? "border-2 border-primary/40 shadow-lg shadow-primary/5" : "border border-primary/10"} rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-shadow">
            <div class="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-primary/5 ${order.isUrgent ? "bg-primary/10" : "bg-primary/5"}">
              <div class="flex flex-wrap items-center gap-3">
                <span class="${badgeClass} text-xs font-bold px-2.5 py-1 rounded">${order.isUrgent ? "新订单" : "#" + order.displayId}</span>
                <span class="font-bold text-lg">${escapeHtml(order.title)}</span>
                <span class="text-slate-500 text-sm">下单时间: ${new Date(order.createdAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</span>
              </div>
              <div class="text-lg font-bold text-primary">${formatCurrency(order.total)}</div>
            </div>
            <div class="p-5 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div class="flex flex-col gap-1">
                <div class="flex items-center gap-2 text-sm">
                  <span class="material-symbols-outlined text-primary text-lg">person</span>
                  <span class="font-medium">${escapeHtml(order.customerName)} ${escapeHtml(order.customerPhone)}</span>
                </div>
                <div class="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
                  <span class="material-symbols-outlined text-primary text-lg">location_on</span>
                  <span>${escapeHtml(order.addressLine)}</span>
                </div>
                <div class="mt-2 text-sm font-medium ${order.note ? "text-primary" : "text-slate-400"} bg-primary/5 w-fit px-2 py-0.5 rounded">
                  ${escapeHtml(order.note || order.itemSummary)}
                </div>
              </div>
              <div class="flex gap-3 shrink-0">
                ${isPending ? `
                  <button data-action="reject" data-id="${order.id}" class="order-action px-5 py-2.5 rounded-lg border-2 border-slate-200 dark:border-slate-700 font-bold text-sm text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">拒单</button>
                  <button data-action="accept" data-id="${order.id}" class="order-action px-8 py-2.5 rounded-lg bg-primary text-white font-bold text-sm hover:bg-primary/90 transition-colors shadow-lg shadow-primary/20">接单</button>
                ` : ""}
                ${isPreparing ? `
                  <button data-action="complete" data-id="${order.id}" class="order-action px-8 py-2.5 rounded-lg bg-primary/10 text-primary border-2 border-primary/20 font-bold text-sm hover:bg-primary hover:text-white transition-all">完成制作</button>
                ` : ""}
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    ordersContainer.querySelectorAll(".order-action").forEach((button) => {
      button.addEventListener("click", async () => {
        try {
          await apiFetch(`/api/merchant/orders/${button.dataset.id}`, {
            method: "PATCH",
            body: JSON.stringify({ action: button.dataset.action }),
          });
          await loadOrders();
        } catch (error) {
          showInlineMsg(error.message, true);
        }
      });
    });
  }

  filterButtons.forEach((button) => {
    button.addEventListener("click", async () => {
      state.status = button.dataset.statusFilter;
      filterButtons.forEach((node) => {
        const active = node.dataset.statusFilter === state.status;
        node.className = active
          ? "px-6 py-2 rounded-lg bg-primary text-white font-bold text-sm transition-all shadow-sm"
          : "px-6 py-2 rounded-lg text-slate-600 dark:text-slate-400 font-bold text-sm hover:text-primary transition-all";
      });
      await loadOrders();
    });
  });

  searchInput?.addEventListener("keydown", async (event) => {
    if (event.key === "Enter") {
      state.keyword = searchInput.value.trim();
      await loadOrders();
    }
  });

  refreshButton?.addEventListener("click", loadOrders);

  document.getElementById("merchant-nav-orders")?.setAttribute("href", "/merchant/orders");
  document.getElementById("merchant-nav-dishes")?.setAttribute("href", "/merchant/dishes");

  // Fix active sidebar highlight based on current path
  const activeNavClass = "flex items-center gap-3 px-3 py-2.5 rounded-lg bg-primary text-white shadow-md shadow-primary/20";
  const inactiveNavClass = "flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-primary/10 hover:text-primary transition-all";
  const currentPath = window.location.pathname;
  document.querySelectorAll("aside nav a").forEach((link) => {
    const href = link.getAttribute("href");
    link.className = (href && href !== "#" && currentPath.startsWith(href)) ? activeNavClass : inactiveNavClass;
  });

  document.getElementById("merchant-nav-settings")?.addEventListener("click", (event) => {
    event.preventDefault();
  });
  dashboardLink?.addEventListener("click", async (event) => {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: "smooth" });
    await loadOrders();
  });
  storeSettingsLink?.addEventListener("click", (event) => {
    event.preventDefault();
  });
  noticeButton?.addEventListener("click", () => {
    statsPending.closest(".rounded-xl")?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  settingsButton?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  paginationButtons.forEach((button) => {
    button.addEventListener("click", loadOrders);
  });

  headerAvatarButton?.addEventListener("click", logoutAndRedirect);

  await loadOrders();
});
})();
