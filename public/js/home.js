(() => {
const { apiFetch, ensureRole, escapeHtml, formatCurrency, clearSession } = window.WaimaiApp;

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
  const logoutButton = document.getElementById("logout-button");
  const discoverButton = document.getElementById("discover-button");
  const ordersButton = document.getElementById("orders-button");
  const profileButton = document.getElementById("profile-button");
  const couponButton = document.getElementById("coupon-button");

  async function loadHome() {
    const payload = await apiFetch(
      `/api/customer/home?category=${encodeURIComponent(state.category)}&q=${encodeURIComponent(state.keyword)}`,
      { method: "GET", headers: {} },
    );

    renderCategories(payload.categories, payload.activeCategory);
    renderDishes(payload.dishes);
    cartCount.textContent = payload.cart.itemCount;
    cartTotal.textContent = formatCurrency(payload.cart.total);
    cartFee.textContent =
      payload.cart.deliveryFee > 0 ? `预估配送费 ${formatCurrency(payload.cart.deliveryFee)}` : "本单免配送费";
    checkoutButton.disabled = payload.cart.itemCount === 0;
    checkoutButton.classList.toggle("opacity-50", payload.cart.itemCount === 0);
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
        try {
          await apiFetch("/api/customer/cart", {
            method: "POST",
            body: JSON.stringify({ dishId: button.dataset.dishId, quantity: 1 }),
          });
          await loadHome();
        } catch (error) {
          window.alert(error.message);
        }
      });
    });
  }

  searchButton?.addEventListener("click", async () => {
    state.keyword = searchInput.value.trim();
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

  logoutButton?.addEventListener("click", async () => {
    try {
      await apiFetch("/api/logout", { method: "POST", body: JSON.stringify({}) });
    } catch (_error) {
    } finally {
      clearSession();
      window.location.href = "/login";
    }
  });

  couponButton?.addEventListener("click", () => {
    window.alert("优惠券已经放入你的账户，结算时会自动使用。");
  });

  discoverButton?.addEventListener("click", () => window.alert("发现页还在补充中，当前先聚焦下单主流程。"));
  ordersButton?.addEventListener("click", () => window.location.href = "/cart");
  profileButton?.addEventListener("click", () => window.alert(`当前登录：${user.name}`));

  await loadHome();
});
})();
