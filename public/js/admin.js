(() => {
const { apiFetch, ensureRole, escapeHtml, logoutAndRedirect } = window.WaimaiApp;

document.addEventListener("DOMContentLoaded", async () => {
  const user = await ensureRole("admin");
  if (!user) {
    return;
  }

  const state = {
    tab: "users",
    keyword: "",
  };

  const searchInput = document.getElementById("admin-search");
  const statsUsers = document.getElementById("admin-metric-users");
  const statsUsersTrend = document.getElementById("admin-metric-users-trend");
  const statsMerchants = document.getElementById("admin-metric-merchants");
  const statsMerchantsTrend = document.getElementById("admin-metric-merchants-trend");
  const statsOrders = document.getElementById("admin-metric-orders");
  const statsOrdersTrend = document.getElementById("admin-metric-orders-trend");
  const statsGmv = document.getElementById("admin-metric-gmv");
  const statsGmvTrend = document.getElementById("admin-metric-gmv-trend");
  const tabs = document.querySelectorAll("[data-admin-tab]");
  const tableHead = document.getElementById("admin-table-head");
  const tableBody = document.getElementById("admin-table-body");
  const activityList = document.getElementById("admin-activity-list");
  const cityList = document.getElementById("admin-city-list");
  const headerAvatarButton = document.getElementById("admin-avatar-button");

  function toneClass(tone) {
    return {
      primary: "bg-primary/10 text-primary",
      slate: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400",
      green: "text-green-600",
      orange: "text-orange-600",
    }[tone] || "text-slate-600";
  }

  async function loadOverview() {
    const payload = await apiFetch(
      `/api/admin/overview?tab=${encodeURIComponent(state.tab)}&q=${encodeURIComponent(state.keyword)}`,
      { method: "GET", headers: {} },
    );

    statsUsers.textContent = payload.metrics.activeUsers.toLocaleString("zh-CN");
    statsUsersTrend.textContent = payload.metrics.activeUsersTrend;
    statsMerchants.textContent = payload.metrics.merchantCount.toLocaleString("zh-CN");
    statsMerchantsTrend.textContent = payload.metrics.merchantTrend;
    statsOrders.textContent = payload.metrics.todayOrders.toLocaleString("zh-CN");
    statsOrdersTrend.textContent = payload.metrics.todayOrdersTrend;
    statsGmv.textContent = `¥${payload.metrics.gmv.toLocaleString("zh-CN")}`;
    statsGmvTrend.textContent = payload.metrics.gmvTrend;

    tabs.forEach((button) => {
      const active = button.dataset.adminTab === payload.activeTab;
      button.className = active
        ? "pb-4 text-sm font-bold text-primary border-b-2 border-primary"
        : "pb-4 text-sm font-medium text-slate-500 hover:text-primary transition-colors border-b-2 border-transparent";
    });

    tableHead.innerHTML = payload.table.columns.map((column) => `<th class="px-6 py-4">${escapeHtml(column)}</th>`).join("");
    tableBody.innerHTML = payload.table.rows
      .map((row) => {
        return `
          <tr class="hover:bg-primary/5 transition-colors group">
            ${row.cells
              .map((cell, index) => {
                if (cell.type === "user") {
                  return `
                    <td class="px-6 py-4">
                      <div class="flex items-center gap-3">
                        <div class="w-9 h-9 rounded-full bg-primary/10 overflow-hidden">
                          ${row.avatar ? `<img alt="Avatar" class="w-full h-full object-cover" src="${escapeHtml(row.avatar)}"/>` : ""}
                        </div>
                        <div>
                          <p class="font-semibold text-sm">${escapeHtml(row.primary)}</p>
                          <p class="text-xs text-slate-500">${escapeHtml(row.secondary)}</p>
                        </div>
                      </div>
                    </td>
                  `;
                }

                if (cell.type === "stack") {
                  return `
                    <td class="px-6 py-4">
                      <div>
                        <p class="font-semibold text-sm">${escapeHtml(row.primary)}</p>
                        <p class="text-xs text-slate-500">${escapeHtml(row.secondary)}</p>
                      </div>
                    </td>
                  `;
                }

                if (cell.type === "badge") {
                  return `<td class="px-6 py-4"><span class="text-xs font-medium ${toneClass(cell.tone)} px-2 py-0.5 rounded">${escapeHtml(cell.text)}</span></td>`;
                }

                if (cell.type === "status") {
                  const dotClass = cell.tone === "green" ? "bg-green-500" : cell.tone === "primary" ? "bg-primary" : "bg-slate-300";
                  const textClass = cell.tone === "green" ? "text-green-600" : cell.tone === "primary" ? "text-primary" : "text-slate-500";
                  return `
                    <td class="px-6 py-4">
                      <div class="flex items-center gap-1.5">
                        <span class="w-2 h-2 ${dotClass} rounded-full"></span>
                        <span class="text-xs font-medium ${textClass}">${escapeHtml(cell.text)}</span>
                      </div>
                    </td>
                  `;
                }

                if (cell.type === "action") {
                  return `
                    <td class="px-6 py-4 text-right">
                      <button class="p-1 rounded hover:bg-primary/10 text-slate-400 group-hover:text-primary transition-colors">
                        <span class="material-symbols-outlined text-lg">${escapeHtml(cell.text)}</span>
                      </button>
                    </td>
                  `;
                }

                return `<td class="px-6 py-4 text-sm text-slate-600 dark:text-slate-400">${escapeHtml(cell.text)}</td>`;
              })
              .join("")}
          </tr>
        `;
      })
      .join("");

    activityList.innerHTML = payload.activities
      .map(
        (activity) => `
          <div class="flex gap-4">
            <div class="w-10 h-10 rounded-full ${activity.tone === "green" ? "bg-green-100" : activity.tone === "orange" ? "bg-orange-100" : "bg-primary/10"} flex items-center justify-center shrink-0">
              <span class="material-symbols-outlined ${activity.tone === "green" ? "text-green-600" : activity.tone === "orange" ? "text-orange-600" : "text-primary"} text-xl">${escapeHtml(activity.icon)}</span>
            </div>
            <div class="flex-1">
              <p class="text-sm"><span class="font-bold">${escapeHtml(activity.title)}:</span> ${escapeHtml(activity.content)}</p>
              <p class="text-xs text-slate-500 mt-1">${escapeHtml(activity.timeLabel)}</p>
            </div>
          </div>
        `,
      )
      .join("");

    cityList.innerHTML = payload.cityDistribution
      .map(
        (city) => `
          <div>
            <div class="flex justify-between text-xs font-bold mb-1">
              <span>${escapeHtml(city.city)}</span>
              <span>${city.share}%</span>
            </div>
            <div class="h-1.5 w-full bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
              <div class="h-full bg-primary" style="width: ${city.share}%"></div>
            </div>
          </div>
        `,
      )
      .join("");
  }

  tabs.forEach((button) => {
    button.addEventListener("click", async () => {
      state.tab = button.dataset.adminTab;
      await loadOverview();
    });
  });

  searchInput?.addEventListener("keydown", async (event) => {
    if (event.key === "Enter") {
      state.keyword = searchInput.value.trim();
      await loadOverview();
    }
  });

  document.getElementById("admin-create-action")?.addEventListener("click", () => {
    window.alert(`当前登录管理员：${user.name}`);
  });

  headerAvatarButton?.addEventListener("click", logoutAndRedirect);

  await loadOverview();
});
})();
