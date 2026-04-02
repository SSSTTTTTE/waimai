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
    dishes: [],
    counts: { all: 0, selling: 0, offline: 0 },
    editingId: null,
    draftDish: null,
    deleteConfirmId: null,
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
  const noticeButton = document.querySelector("header .flex.items-center.gap-3 button:not(#merchant-avatar-button)");
  const paginationButtons = document.querySelectorAll(".flex.items-center.gap-2 button");

  function setButtonBusy(button, busy) {
    if (!button) {
      return;
    }
    button.disabled = busy;
  }

  function trimValue(value) {
    return String(value ?? "").trim();
  }

  function parseMoneyInput(value) {
    const normalized = trimValue(value).replace(/^￥/, "");
    const parsed = Number(normalized);
    if (!normalized || !Number.isFinite(parsed) || parsed <= 0) {
      return null;
    }
    return Number(parsed.toFixed(2));
  }

  function parseStockInput(value) {
    const normalized = trimValue(value).replace(/[^\d-]/g, "");
    const parsed = Number(normalized);
    if (!normalized || !Number.isInteger(parsed) || parsed < 0) {
      return null;
    }
    return parsed;
  }

  function getCurrentRows() {
    const rows = [...state.dishes];
    if (state.draftDish) {
      rows.unshift(state.draftDish);
    }
    return rows;
  }

  function getStatusBadge(status) {
    return status === "selling"
      ? '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400"><span class="w-1.5 h-1.5 rounded-full bg-green-500 mr-2"></span>销售中</span>'
      : status === "offline"
        ? '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400"><span class="w-1.5 h-1.5 rounded-full bg-orange-500 mr-2"></span>已下架</span>'
        : '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"><span class="w-1.5 h-1.5 rounded-full bg-slate-400 mr-2"></span>已售罄</span>';
  }

  function getDishStatus(dish) {
    if (dish.stock <= 0) {
      return "soldout";
    }
    return dish.isOnSale ? "selling" : "offline";
  }

  function renderDishes() {
    const rows = getCurrentRows();
    countAll.textContent = state.counts.all;
    countSelling.textContent = state.counts.selling;
    countOffline.textContent = state.counts.offline;
    paginationSummary.textContent = `显示 1 到 ${rows.length} 共 ${state.counts.all} 条记录`;

    tableBody.innerHTML = rows
      .map((dish) => {
        const editing = state.editingId === dish.id;
        const status = getDishStatus(dish);
        const isDraft = dish.id === "__draft__";

        return `
          <tr class="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors" data-dish-id="${dish.id}">
            <td class="px-6 py-4">
              <div class="bg-center bg-no-repeat aspect-square bg-cover rounded-lg w-16 h-16 shadow-sm border border-slate-200 dark:border-slate-700" style="background-image: url('${escapeHtml(dish.image)}');"></div>
            </td>
            <td class="px-6 py-4">
              <div class="flex flex-col">
                <span data-field="name" contenteditable="${editing}" class="text-slate-900 dark:text-slate-100 font-bold">${escapeHtml(dish.name)}</span>
                <span class="text-xs text-slate-500 dark:text-slate-400">
                  分类：<span data-field="category" contenteditable="${editing}">${escapeHtml(dish.category)}</span>${isDraft ? "" : ` | ID: ${escapeHtml(dish.internalCode)}`}
                </span>
              </div>
            </td>
            <td class="px-6 py-4 font-medium text-primary"><span data-field="price" contenteditable="${editing}">${formatCurrency(dish.price)}</span></td>
            <td class="px-6 py-4 ${dish.stock <= 0 ? "text-red-500 font-bold" : "text-slate-600 dark:text-slate-300"}"><span data-field="stock" contenteditable="${editing}">${dish.stock} 份</span></td>
            <td class="px-6 py-4">${getStatusBadge(status)}</td>
            <td class="px-6 py-4 text-right">
              <div class="flex justify-end gap-3 text-sm">
                <button data-action="${editing ? "save" : "edit"}" data-id="${dish.id}" class="dish-action text-primary hover:underline font-semibold flex items-center gap-1">
                  <span class="material-symbols-outlined text-sm">${editing ? "save" : "edit"}</span> ${editing ? "保存" : "编辑"}
                </button>
                <button data-action="${editing ? "cancel" : "toggle"}" data-id="${dish.id}" class="dish-action text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 font-semibold flex items-center gap-1">
                  <span class="material-symbols-outlined text-sm">${editing ? "close" : status === "selling" ? "arrow_downward" : "arrow_upward"}</span> ${editing ? "取消" : status === "selling" ? "下架" : "上架"}
                </button>
                <button data-action="${editing ? "reset" : "delete"}" data-id="${dish.id}" class="dish-action text-red-500 hover:text-red-700 font-semibold flex items-center gap-1">
                  <span class="material-symbols-outlined text-sm">${editing ? "restart_alt" : state.deleteConfirmId === dish.id ? "warning" : "delete"}</span> ${editing ? "重置" : state.deleteConfirmId === dish.id ? "确认删除" : "删除"}
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    tableBody.querySelectorAll("[contenteditable='true']").forEach((node) => {
      node.spellcheck = false;
      node.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
        }
      });
    });

    tableBody.querySelectorAll(".dish-action").forEach((button) => {
      button.addEventListener("click", async () => {
        const { action, id } = button.dataset;
        const row = button.closest("tr");
        const targetDish = getCurrentRows().find((dish) => dish.id === id);

        if (action === "edit") {
          state.editingId = id;
          state.deleteConfirmId = null;
          renderDishes();
          row?.querySelector("[data-field='name']")?.focus();
          return;
        }

        if (action === "cancel") {
          state.editingId = null;
          if (id === "__draft__") {
            state.draftDish = null;
          }
          renderDishes();
          return;
        }

        if (action === "reset") {
          if (id === "__draft__") {
            state.draftDish = {
              id: "__draft__",
              image: state.draftDish.image,
              name: "新菜品",
              category: "中餐",
              price: 38,
              stock: 20,
              isOnSale: true,
            };
          }
          renderDishes();
          return;
        }

        if (action === "delete") {
          if (state.deleteConfirmId !== id) {
            state.deleteConfirmId = id;
            renderDishes();
            return;
          }

          await apiFetch(`/api/merchant/dishes/${id}`, { method: "DELETE", body: JSON.stringify({}) });
          state.deleteConfirmId = null;
          state.editingId = null;
          await loadDishes();
          return;
        }

        if (action === "toggle") {
          await apiFetch(`/api/merchant/dishes/${id}`, {
            method: "PATCH",
            body: JSON.stringify({ action: "toggle" }),
          });
          await loadDishes();
          return;
        }

        if (action === "save" && row) {
          const name = trimValue(row.querySelector("[data-field='name']")?.textContent);
          const category = trimValue(row.querySelector("[data-field='category']")?.textContent);
          const price = parseMoneyInput(row.querySelector("[data-field='price']")?.textContent);
          const stock = parseStockInput(row.querySelector("[data-field='stock']")?.textContent);

          if (!name || !category || price === null || stock === null) {
            const errorCell = row.querySelector("td:last-child");
            const existingError = row.querySelector(".save-error");
            if (!existingError && errorCell) {
              const errNode = document.createElement("p");
              errNode.className = "save-error text-xs text-red-500 mt-1 text-right";
              errNode.textContent = "请完整填写名称、分类、价格和库存。";
              errorCell.appendChild(errNode);
              setTimeout(() => errNode.remove(), 3000);
            }
            return;
          }

          if (id === "__draft__") {
            await apiFetch("/api/merchant/dishes", {
              method: "POST",
              body: JSON.stringify({ name, category, price, stock }),
            });
            state.draftDish = null;
          } else if (targetDish) {
            await apiFetch(`/api/merchant/dishes/${id}`, {
              method: "PATCH",
              body: JSON.stringify({ name, category, price, stock }),
            });
          }

          state.editingId = null;
          state.deleteConfirmId = null;
          await loadDishes();
        }
      });
    });
  }

  async function loadDishes() {
    const payload = await apiFetch(
      `/api/merchant/dishes?status=${encodeURIComponent(state.status)}&q=${encodeURIComponent(state.keyword)}`,
      { method: "GET", headers: {} },
    );

    state.dishes = payload.dishes;
    state.counts = payload.counts;
    renderDishes();
  }

  addButton?.addEventListener("click", () => {
    if (state.draftDish) {
      state.editingId = "__draft__";
      renderDishes();
      return;
    }

    state.draftDish = {
      id: "__draft__",
      image: "https://lh3.googleusercontent.com/aida-public/AB6AXuBNPTa2YtalIX602P85h8EPQVf0uGaCkcszZFmI10SCQO8oPE4i4yVfQL671L_hfR8XHkTVD3sLoH4Dkxpn-ro1TdRtkFs8xVn0Nlp9rFYYQ8dGyJWdeWjIlAkFwbQNgsF8k-sNrdNvxSHELPfiAXpg9SlivPrtJr7OAsNPWaG6aE2oeE10B4qYhSN3z2VlOsTGAWPDfH00neWjnqWaB4nRkm16cjPFuVTjPjAfk7pKKZBJVpTOMa_HWv72S6K0KVW0AY5Fc2o6n64",
      name: "新菜品",
      category: "中餐",
      price: 38,
      stock: 20,
      isOnSale: true,
    };
    state.editingId = "__draft__";
    renderDishes();
  });

  filterButtons.forEach((button) => {
    button.addEventListener("click", async (event) => {
      event.preventDefault();
      state.status = button.dataset.dishFilter;
      filterButtons.forEach((node) => {
        const active = node.dataset.dishFilter === state.status;
        node.className = active
          ? "flex items-center border-b-2 border-primary text-primary pb-4 px-2 font-bold whitespace-nowrap"
          : "flex items-center border-b-2 border-transparent text-slate-500 dark:text-slate-400 pb-4 px-2 font-medium hover:text-slate-700 dark:hover:text-slate-200 transition-colors whitespace-nowrap";
      });
      await loadDishes();
    });
  });

  searchInput?.addEventListener("keydown", async (event) => {
    if (event.key === "Enter") {
      state.keyword = searchInput.value.trim();
      await loadDishes();
    }
  });

  noticeButton?.addEventListener("click", () => {
    countSelling.closest(".rounded-xl, [class*='rounded']")?.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  paginationButtons.forEach((button) => {
    button.addEventListener("click", loadDishes);
  });

  // Fix active sidebar highlight based on current path
  const activeNavClass = "flex items-center gap-3 px-3 py-2.5 rounded-lg bg-primary text-white shadow-md shadow-primary/20";
  const inactiveNavClass = "flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-primary/10 hover:text-primary transition-all";
  const currentPath = window.location.pathname;
  document.querySelectorAll("aside nav a").forEach((link) => {
    const href = link.getAttribute("href");
    link.className = (href && href !== "#" && currentPath.startsWith(href)) ? activeNavClass : inactiveNavClass;
  });
  document.getElementById("merchant-nav-orders")?.setAttribute("href", "/merchant/orders");
  document.getElementById("merchant-nav-dishes")?.setAttribute("href", "/merchant/dishes");
  document.getElementById("merchant-nav-settings")?.addEventListener("click", (event) => {
    event.preventDefault();
  });

  headerAvatarButton?.addEventListener("click", logoutAndRedirect);

  await loadDishes();
});
})();
