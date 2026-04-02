(() => {
const { apiFetch, ensureRole, escapeHtml, formatCurrency, logoutAndRedirect } = window.WaimaiApp;

document.addEventListener("DOMContentLoaded", async () => {
  const user = await ensureRole("customer");
  if (!user) {
    return;
  }

  let paymentMethod = "cod";

  const addressTag = document.getElementById("address-tag");
  const addressDetail = document.getElementById("address-detail");
  const addressContact = document.getElementById("address-contact");
  const addressEdit = document.getElementById("address-edit");
  const itemsContainer = document.getElementById("cart-items");
  const subtotalNode = document.getElementById("summary-subtotal");
  const packagingNode = document.getElementById("summary-packaging");
  const deliveryNode = document.getElementById("summary-delivery");
  const totalNode = document.getElementById("summary-total");
  const totalLargeNode = document.getElementById("summary-total-large");
  const paymentOptions = document.querySelectorAll("[data-payment]");
  const confirmButton = document.getElementById("place-order");
  const headerAvatarButton = document.getElementById("cart-avatar-button");
  const inlineMsg = document.getElementById("cart-inline-msg");
  let isSubmittingOrder = false;
  let addressEditing = null;

  function showInlineMsg(text, isError) {
    if (!inlineMsg) { return; }
    inlineMsg.textContent = text;
    inlineMsg.className = `text-sm text-center font-medium mt-2 mb-4 px-4 py-2 rounded-lg ${isError ? "bg-red-50 text-red-600 border border-red-200" : "bg-green-50 text-green-700 border border-green-200"}`;
    inlineMsg.classList.remove("hidden");
    if (isError) {
      setTimeout(() => inlineMsg.classList.add("hidden"), 3000);
    }
  }

  function getButtonQuantity(button) {
    const quantityNode = button.parentElement?.children?.[1];
    const currentQuantity = Number(quantityNode?.textContent || 0);
    return Number.isFinite(currentQuantity) ? currentQuantity : 0;
  }

  function setButtonBusy(button, busy) {
    if (!button) {
      return;
    }
    button.disabled = busy;
  }

  function setAddressEditing(editing) {
    addressTag.contentEditable = editing ? "true" : "false";
    addressDetail.contentEditable = editing ? "true" : "false";
    addressTag.spellcheck = false;
    addressDetail.spellcheck = false;
    const textNode = addressEdit.querySelector("span");
    if (textNode) {
      textNode.textContent = editing ? "保存" : "修改";
    }
    const iconNode = addressEdit.querySelector(".material-symbols-outlined");
    if (iconNode) {
      iconNode.textContent = editing ? "check" : "chevron_right";
    }
  }

  function restoreAddressDraft() {
    if (!addressEditing) {
      return;
    }
    addressTag.textContent = addressEditing.tag;
    addressDetail.textContent = addressEditing.detail;
    addressEditing = null;
    setAddressEditing(false);
  }

  async function loadCart() {
    const payload = await apiFetch("/api/customer/cart", { method: "GET", headers: {} });
    if (!addressEditing) {
      addressTag.textContent = payload.address.tag;
      addressDetail.textContent = payload.address.detail;
      setAddressEditing(false);
    }
    addressContact.textContent = `${payload.address.contactName} | ${payload.address.contactPhone}`;

    subtotalNode.textContent = formatCurrency(payload.summary.subtotal);
    packagingNode.textContent = formatCurrency(payload.summary.packagingFee);
    deliveryNode.textContent =
      payload.summary.deliveryFee > 0 ? formatCurrency(payload.summary.deliveryFee) : "免运费";
    totalNode.textContent = formatCurrency(payload.summary.total);
    totalLargeNode.textContent = formatCurrency(payload.summary.total);

    if (!payload.items.length) {
      itemsContainer.innerHTML = `
        <div class="p-10 text-center">
          <p class="text-lg font-bold">购物车空空如也</p>
          <p class="mt-2 text-sm text-slate-500">去首页选几道菜再回来吧。</p>
          <button id="back-home" class="mt-4 rounded-full bg-primary text-white px-6 py-2 font-bold">返回首页</button>
        </div>
      `;
      document.getElementById("back-home")?.addEventListener("click", () => {
        window.location.href = "/";
      });
      confirmButton.disabled = true;
      confirmButton.classList.add("opacity-50");
      return;
    }

    confirmButton.disabled = false;
    confirmButton.classList.remove("opacity-50");

    itemsContainer.innerHTML = payload.items
      .map(
        (item) => `
          <div class="flex items-center justify-between gap-4 p-6">
            <div class="flex items-center gap-4">
              <div class="size-20 shrink-0 rounded-lg bg-center bg-no-repeat bg-cover border border-primary/5" style="background-image: url('${escapeHtml(item.image)}');"></div>
              <div class="flex flex-col gap-1">
                <p class="text-base font-bold">${escapeHtml(item.name)}</p>
                <p class="text-sm text-slate-500">${escapeHtml(item.spec)}</p>
                <p class="text-lg font-bold text-primary">${formatCurrency(item.price)}</p>
              </div>
            </div>
            <div class="flex items-center gap-3 rounded-full border border-primary/10 bg-slate-50 dark:bg-slate-800/50 p-1">
              <button data-change="-1" data-dish-id="${item.dishId}" class="change-qty flex size-8 items-center justify-center rounded-full bg-white dark:bg-slate-700 shadow-sm hover:bg-primary/10 hover:text-primary transition-colors">
                <span class="material-symbols-outlined text-lg">remove</span>
              </button>
              <span class="w-6 text-center font-bold">${item.quantity}</span>
              <button data-change="1" data-dish-id="${item.dishId}" class="change-qty flex size-8 items-center justify-center rounded-full bg-white dark:bg-slate-700 shadow-sm hover:bg-primary/10 hover:text-primary transition-colors">
                <span class="material-symbols-outlined text-lg">add</span>
              </button>
            </div>
          </div>
        `,
      )
      .join("");

    itemsContainer.querySelectorAll(".change-qty").forEach((button) => {
      button.addEventListener("click", async () => {
        if (button.disabled) {
          return;
        }

        const dishId = button.dataset.dishId;
        const current = getButtonQuantity(button);
        const next = current + Number(button.dataset.change);
        setButtonBusy(button, true);
        try {
          await apiFetch(`/api/customer/cart/${dishId}`, {
            method: "PATCH",
            body: JSON.stringify({ quantity: next }),
          });
          await loadCart();
        } catch (error) {
          showInlineMsg(error.message, true);
        } finally {
          setButtonBusy(button, false);
        }
      });
    });
  }

  paymentOptions.forEach((option) => {
    option.addEventListener("click", () => {
      paymentMethod = option.dataset.payment;
      paymentOptions.forEach((node) => {
        node.classList.toggle("opacity-60", node.dataset.payment !== paymentMethod);
        node.classList.toggle("border-primary/10", node.dataset.payment === paymentMethod);
      });
    });
  });

  addressEdit?.addEventListener("click", async () => {
    if (!addressEditing) {
      addressEditing = {
        tag: addressTag.textContent.trim(),
        detail: addressDetail.textContent.trim(),
      };
      setAddressEditing(true);
      addressDetail.focus();
      return;
    }

    const tag = addressTag.textContent.trim();
    const detail = addressDetail.textContent.trim();
    if (!tag || !detail) {
      showInlineMsg("地址标签和详细地址都不能为空。", true);
      return;
    }

    try {
      await apiFetch("/api/customer/address", {
        method: "PATCH",
        body: JSON.stringify({ detail, tag }),
      });
      addressEditing = null;
      setAddressEditing(false);
      await loadCart();
    } catch (error) {
      showInlineMsg(error.message, true);
    }
  });

  [addressTag, addressDetail].forEach((node) => {
    node?.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        restoreAddressDraft();
      }
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        addressEdit.click();
      }
    });
  });

  confirmButton?.addEventListener("click", async () => {
    if (isSubmittingOrder) {
      return;
    }

    isSubmittingOrder = true;
    setButtonBusy(confirmButton, true);
    try {
      const payload = await apiFetch("/api/customer/checkout", {
        method: "POST",
        body: JSON.stringify({ paymentMethod }),
      });
      showInlineMsg(payload.message || "下单成功！正在跳转…", false);
      setTimeout(() => { window.location.href = "/"; }, 1500);
    } catch (error) {
      showInlineMsg(error.message, true);
    } finally {
      isSubmittingOrder = false;
      setButtonBusy(confirmButton, false);
    }
  });

  headerAvatarButton?.addEventListener("click", logoutAndRedirect);

  await loadCart();
});
})();
