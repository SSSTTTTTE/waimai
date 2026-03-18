(() => {
const { apiFetch, ensureRole, escapeHtml, formatCurrency, logoutAndRedirect } = window.WaimaiApp;

document.addEventListener("DOMContentLoaded", async () => {
  const user = await ensureRole("merchant");
  if (!user) {
    return;
  }

  const state = {
    status: "all",
    keyword: "",
  };

  const searchInput = document.getElementById("dish-search");
  const addButton = document.getElementById("dish-add");
  const filterButtons = document.querySelectorAll("[data-dish-filter]");
  const tableBody = document.getElementById("dish-table-body");
  const countAll = document.getElementById("dish-count-all");
  const countSelling = document.getElementById("dish-count-selling");
  const countOffline = document.getElementById("dish-count-offline");
  const paginationSummary = document.getElementById("dish-pagination-summary");
  const headerAvatarButton = document.getElementById("merchant-avatar-button");

  async function loadDishes() {
    const payload = await apiFetch(
      `/api/merchant/dishes?status=${encodeURIComponent(state.status)}&q=${encodeURIComponent(state.keyword)}`,
      { method: "GET", headers: {} },
    );

    countAll.textContent = payload.counts.all;
    countSelling.textContent = payload.counts.selling;
    countOffline.textContent = payload.counts.offline;
    paginationSummary.textContent = `显示 1 到 ${payload.dishes.length} 共 ${payload.counts.all} 条记录`;

    tableBody.innerHTML = payload.dishes
      .map((dish) => {
        const status = dish.stock <= 0 ? "soldout" : dish.isOnSale ? "selling" : "offline";
        const badge =
          status === "selling"
            ? '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400"><span class="w-1.5 h-1.5 rounded-full bg-green-500 mr-2"></span>销售中</span>'
            : status === "offline"
              ? '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400"><span class="w-1.5 h-1.5 rounded-full bg-orange-500 mr-2"></span>已下架</span>'
              : '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"><span class="w-1.5 h-1.5 rounded-full bg-slate-400 mr-2"></span>已售罄</span>';

        return `
          <tr class="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
            <td class="px-6 py-4">
              <div class="bg-center bg-no-repeat aspect-square bg-cover rounded-lg w-16 h-16 shadow-sm border border-slate-200 dark:border-slate-700" style="background-image: url('${escapeHtml(dish.image)}');"></div>
            </td>
            <td class="px-6 py-4">
              <div class="flex flex-col">
                <span class="text-slate-900 dark:text-slate-100 font-bold">${escapeHtml(dish.name)}</span>
                <span class="text-xs text-slate-500 dark:text-slate-400">分类：${escapeHtml(dish.category)} | ID: ${escapeHtml(dish.internalCode)}</span>
              </div>
            </td>
            <td class="px-6 py-4 font-medium text-primary">${formatCurrency(dish.price)}</td>
            <td class="px-6 py-4 ${dish.stock <= 0 ? "text-red-500 font-bold" : "text-slate-600 dark:text-slate-300"}">${dish.stock} 份</td>
            <td class="px-6 py-4">${badge}</td>
            <td class="px-6 py-4 text-right">
              <div class="flex justify-end gap-3 text-sm">
                <button data-action="edit" data-id="${dish.id}" class="dish-action text-primary hover:underline font-semibold flex items-center gap-1">
                  <span class="material-symbols-outlined text-sm">edit</span> 编辑
                </button>
                <button data-action="toggle" data-id="${dish.id}" class="dish-action text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 font-semibold flex items-center gap-1">
                  <span class="material-symbols-outlined text-sm">${status === "selling" ? "arrow_downward" : "arrow_upward"}</span> ${status === "selling" ? "下架" : "上架"}
                </button>
                <button data-action="delete" data-id="${dish.id}" class="dish-action text-red-500 hover:text-red-700 font-semibold flex items-center gap-1">
                  <span class="material-symbols-outlined text-sm">delete</span> 删除
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    tableBody.querySelectorAll(".dish-action").forEach((button) => {
      button.addEventListener("click", async () => {
        const id = button.dataset.id;
        const action = button.dataset.action;
        try {
          if (action === "delete") {
            const ok = window.confirm("确认删除这个菜品吗？");
            if (!ok) {
              return;
            }
            await apiFetch(`/api/merchant/dishes/${id}`, { method: "DELETE", body: JSON.stringify({}) });
          } else if (action === "toggle") {
            await apiFetch(`/api/merchant/dishes/${id}`, {
              method: "PATCH",
              body: JSON.stringify({ action: "toggle" }),
            });
          } else {
            const name = window.prompt("修改菜品名称", button.closest("tr").querySelector("td:nth-child(2) span").textContent);
            if (!name) {
              return;
            }
            const price = window.prompt("修改菜品价格", "0");
            const stock = window.prompt("修改库存", "20");
            await apiFetch(`/api/merchant/dishes/${id}`, {
              method: "PATCH",
              body: JSON.stringify({ name, price, stock }),
            });
          }
          await loadDishes();
        } catch (error) {
          window.alert(error.message);
        }
      });
    });
  }

  addButton?.addEventListener("click", async () => {
    const name = window.prompt("请输入菜品名称");
    if (!name) {
      return;
    }
    const category = window.prompt("请输入菜品分类", "中餐");
    if (!category) {
      return;
    }
    const price = window.prompt("请输入价格", "38");
    const stock = window.prompt("请输入库存", "30");

    try {
      await apiFetch("/api/merchant/dishes", {
        method: "POST",
        body: JSON.stringify({ name, category, price, stock }),
      });
      await loadDishes();
    } catch (error) {
      window.alert(error.message);
    }
  });

  filterButtons.forEach((button) => {
    button.addEventListener("click", async (event) => {
      event.preventDefault();
      state.status = button.dataset.dishFilter;
      await loadDishes();
      filterButtons.forEach((node) => {
        const active = node.dataset.dishFilter === state.status;
        node.className = active
          ? "flex items-center border-b-2 border-primary text-primary pb-4 px-2 font-bold whitespace-nowrap"
          : "flex items-center border-b-2 border-transparent text-slate-500 dark:text-slate-400 pb-4 px-2 font-medium hover:text-slate-700 dark:hover:text-slate-200 transition-colors whitespace-nowrap";
      });
    });
  });

  searchInput?.addEventListener("keydown", async (event) => {
    if (event.key === "Enter") {
      state.keyword = searchInput.value.trim();
      await loadDishes();
    }
  });

  headerAvatarButton?.addEventListener("click", logoutAndRedirect);

  await loadDishes();
});
})();
