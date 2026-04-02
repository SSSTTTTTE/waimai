(() => {
const { apiFetch, ensureRole, escapeHtml, formatCurrency, logoutAndRedirect } = window.WaimaiApp;

document.addEventListener("DOMContentLoaded", async () => {
  const user = await ensureRole("customer");
  if (!user) {
    return;
  }

  const state = {
    category: "全部",
    keyword: "",
  };

  const searchInput = document.getElementById("home-search-input");
  const searchButton = document.getElementById("home-search-button");
  const categoryContainer = document.getElementById("category-container");
  const dishContainer = document.getElementById("dish-container");
  const cartCount = document.getElementById("cart-count");
  const cartTotal = document.getElementById("cart-total");
  const cartFee = document.getElementById("cart-fee");
  const checkoutButton = document.getElementById("checkout-button");
  const headerAvatarButton = document.getElementById("home-avatar-button");
  const notificationButton = document.querySelector("header button:not(#home-avatar-button)");
  const discoverButton = document.getElementById("discover-button");
  const ordersButton = document.getElementById("orders-button");
  const profileButton = document.getElementById("profile-button");
  const couponButton = document.getElementById("coupon-button");
  const homeTabButton = document.querySelector("nav button:not(#discover-button):not(#orders-button):not(#profile-button)");
  const viewAllLink = document.querySelector('main a[href="#"]');
  const inlineMsg = document.getElementById("home-inline-msg");

  function showInlineMsg(text, isError) {
    if (!inlineMsg) { return; }
    inlineMsg.textContent = text;
    inlineMsg.className = `text-sm font-medium px-4 py-2 rounded-lg ${isError ? "bg-red-50 text-red-600 border border-red-200" : "bg-green-50 text-green-700 border border-green-200"} fixed bottom-20 left-1/2 -translate-x-1/2 z-50 shadow-md`;
    inlineMsg.classList.remove("hidden");
    setTimeout(() => inlineMsg.classList.add("hidden"), 3000);
  }

  function setButtonBusy(button, busy) {
    if (!button) {
      return;
    }
    button.disabled = busy;
  }

  async function runWithLock(button, task) {
    if (button?.disabled) {
      return;
    }

    setButtonBusy(button, true);
    try {
      await task();
    } finally {
      setButtonBusy(button, false);
    }
  }

  async function loadHome() {
    const payload = await apiFetch(
      `/api/customer/home?category=${encodeURIComponent(state.category)}&q=${encodeURIComponent(state.keyword)}`,
      { method: "GET", headers: {} },
    );
    const itemCount = Number.isInteger(payload.cart.itemCount) && payload.cart.itemCount > 0
      ? payload.cart.itemCount
      : 0;
    const total = Number.isFinite(payload.cart.total) && payload.cart.total > 0 ? payload.cart.total : 0;
    const deliveryFee = Number.isFinite(payload.cart.deliveryFee) && payload.cart.deliveryFee > 0
      ? payload.cart.deliveryFee
      : 0;

    renderCategories(payload.categories, payload.activeCategory);
    renderDishes(payload.dishes);
    cartCount.textContent = itemCount;
    cartTotal.textContent = formatCurrency(total);
    cartFee.textContent =
      deliveryFee > 0 ? `预估配送费 ${formatCurrency(deliveryFee)}` : "本单免配送费";
    checkoutButton.disabled = itemCount === 0;
    checkoutButton.classList.toggle("opacity-50", itemCount === 0);
  }

  const ordersPanel = document.getElementById("orders-panel");
  const profilePanel = document.getElementById("profile-panel");
  document.getElementById("profile-logout-btn")?.addEventListener("click", logoutAndRedirect);

  function showInlinePanel(panel) {
    if (!panel) {
      return;
    }
    const isVisible = !panel.classList.contains("hidden");
    document.querySelectorAll(".inline-panel").forEach((p) => p.classList.add("hidden"));
    if (!isVisible) {
      panel.classList.remove("hidden");
      panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  async function renderOrdersPanel() {
    const contentEl = document.getElementById("orders-panel-content");
    if (!ordersPanel || !contentEl) {
      return;
    }
    contentEl.innerHTML = `<p class="text-sm text-slate-400 py-2">加载中...</p>`;
    try {
      const payload = await apiFetch("/api/customer/orders", { method: "GET", headers: {} });
      if (!payload.orders.length) {
        contentEl.innerHTML = `<p class="text-sm text-slate-500 py-2 text-center">暂无历史订单，先去点餐吧。</p>`;
        return;
      }
      contentEl.innerHTML = payload.orders
        .slice(0, 5)
        .map(
          (order) => `
          <div class="flex items-center justify-between py-2 border-b border-primary/5 last:border-0">
            <div>
              <p class="text-sm font-semibold">#${escapeHtml(String(order.displayId))} ${escapeHtml(order.merchantName)}</p>
              <p class="text-xs text-slate-500">${escapeHtml(order.statusLabel)}</p>
            </div>
            <span class="text-sm font-bold text-primary">${formatCurrency(order.total)}</span>
          </div>
        `,
        )
        .join("");
    } catch (error) {
      contentEl.innerHTML = `<p class="text-sm text-red-500 py-2">${escapeHtml(error.message)}</p>`;
    }
  }

  function renderCategories(categories, activeCategory) {
    const iconMap = {
      全部: "restaurant_menu",
      中餐: "ramen_dining",
      快餐: "fastfood",
      甜品: "cake",
      日料: "set_meal",
      火锅: "soup_kitchen",
      饮品: "local_bar",
    };

    categoryContainer.innerHTML = categories
      .map((category) => {
        const active = category === activeCategory;
        return `
          <button data-category="${escapeHtml(category)}" class="flex flex-col items-center gap-2 shrink-0 group cursor-pointer">
            <div class="size-14 rounded-2xl ${active ? "bg-primary text-white shadow-lg shadow-primary/20" : "bg-white dark:bg-slate-800 text-primary border border-primary/10 hover:border-primary"} flex items-center justify-center transition-all">
              <span class="material-symbols-outlined">${iconMap[category] || "restaurant"}</span>
            </div>
            <p class="${active ? "text-slate-900 dark:text-slate-100" : "text-slate-600 dark:text-slate-400"} text-sm font-medium">${escapeHtml(category)}</p>
          </button>
        `;
      })
      .join("");

    categoryContainer.querySelectorAll("[data-category]").forEach((button) => {
      button.addEventListener("click", async () => {
        state.category = button.dataset.category;
        await loadHome();
      });
    });
  }

  function renderDishes(dishes) {
    if (!dishes.length) {
      dishContainer.innerHTML = `
        <div class="rounded-2xl bg-white dark:bg-slate-800 p-10 text-center border border-primary/10">
          <p class="text-lg font-bold">暂时没有匹配的菜品</p>
          <p class="mt-2 text-sm text-slate-500">换个关键词或分类试试看。</p>
        </div>
      `;
      return;
    }

    dishContainer.innerHTML = dishes
      .map(
        (dish) => `
          <div class="group flex items-stretch gap-4 rounded-2xl bg-white dark:bg-slate-800 p-3 shadow-sm hover:shadow-md transition-shadow border border-primary/5">
            <div class="w-32 h-32 md:w-40 md:h-40 shrink-0 bg-center bg-no-repeat bg-cover rounded-xl" style="background-image: url('${escapeHtml(dish.image)}');"></div>
            <div class="flex flex-1 flex-col justify-between py-1">
              <div class="flex flex-col gap-1">
                <div class="flex items-center gap-1.5 mb-1">
                  <span class="material-symbols-outlined text-xs text-primary">store</span>
                  <p class="text-slate-500 dark:text-slate-400 text-xs font-medium">${escapeHtml(dish.merchantName)} · ${dish.rating}分</p>
                </div>
                <h3 class="text-slate-900 dark:text-slate-100 text-lg font-bold leading-tight">${escapeHtml(dish.name)}</h3>
                <p class="text-slate-500 dark:text-slate-400 text-sm line-clamp-1">${escapeHtml(dish.description)}</p>
              </div>
              <div class="flex items-center justify-between">
                <div class="flex items-baseline gap-1">
                  <span class="text-primary text-lg font-bold">${formatCurrency(dish.price)}</span>
                  ${dish.originalPrice ? `<span class="text-slate-400 text-xs line-through">${formatCurrency(dish.originalPrice)}</span>` : ""}
                </div>
                <button data-dish-id="${dish.id}" class="add-to-cart flex size-9 items-center justify-center rounded-full bg-primary text-white shadow-lg shadow-primary/30 hover:scale-105 transition-transform">
                  <span class="material-symbols-outlined">add</span>
                </button>
              </div>
            </div>
          </div>
        `,
      )
      .join("");

    dishContainer.querySelectorAll(".add-to-cart").forEach((button) => {
      button.addEventListener("click", async () => {
        await runWithLock(button, async () => {
          await apiFetch("/api/customer/cart", {
            method: "POST",
            body: JSON.stringify({ dishId: button.dataset.dishId, quantity: 1 }),
          });
          await loadHome();
        }).catch((error) => {
          showInlineMsg(error.message, true);
        });
      });
    });
  }

  searchButton?.addEventListener("click", async () => {
    state.keyword = searchInput?.value?.trim() || "";
    await loadHome();
  });

  searchInput?.addEventListener("keydown", async (event) => {
    if (event.key === "Enter") {
      state.keyword = searchInput.value.trim();
      await loadHome();
    }
  });

  checkoutButton?.addEventListener("click", () => {
    window.location.href = "/cart";
  });

  headerAvatarButton?.addEventListener("click", logoutAndRedirect);

  discoverButton?.addEventListener("click", async () => {
    state.category = "全部";
    state.keyword = "";
    searchInput.value = "";
    await loadHome();
    searchInput.focus();
  });

  notificationButton?.addEventListener("click", async () => {
    await renderOrdersPanel();
    showInlinePanel(ordersPanel);
  });

  couponButton?.addEventListener("click", () => {
    couponButton.textContent = "已领取 ✓";
    couponButton.disabled = true;
  });

  ordersButton?.addEventListener("click", async () => {
    await renderOrdersPanel();
    showInlinePanel(ordersPanel);
  });
  profileButton?.addEventListener("click", () => {
    if (profilePanel) {
      profilePanel.querySelector("[data-profile-name]")?.textContent && null;
      const nameEl = profilePanel.querySelector("[data-profile-name]");
      const phoneEl = profilePanel.querySelector("[data-profile-phone]");
      if (nameEl) {
        nameEl.textContent = user.account || user.name;
      }
      if (phoneEl) {
        phoneEl.textContent = user.phone;
      }
    }
    showInlinePanel(profilePanel);
  });
  homeTabButton?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  viewAllLink?.addEventListener("click", async (event) => {
    event.preventDefault();
    state.category = "全部";
    state.keyword = "";
    searchInput.value = "";
    await loadHome();
    dishContainer.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  await loadHome();
});
})();
