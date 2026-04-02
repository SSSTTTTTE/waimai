const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT === undefined ? 3000 : Number(process.env.PORT);
const DATA_FILE = process.env.DATA_FILE
  ? path.resolve(process.env.DATA_FILE)
  : path.join(__dirname, "data", "store.json");
const PUBLIC_DIR = path.join(__dirname, "public");
const VALID_PAYMENT_METHODS = new Set(["cod", "online"]);
const ACTIVE_ORDER_STATUSES = new Set(["pending", "preparing", "ready_delivery", "delivering"]);
const DELIVERY_PREP_MS = 60 * 1000;
const DELIVERY_TRANSIT_MS = 2 * 60 * 1000;

const ROLE_HOME = {
  customer: "/",
  merchant: "/merchant/orders",
  admin: "/admin",
};

app.use(express.json());
app.use(express.static(PUBLIC_DIR));

app.get("/favicon.ico", (_req, res) => {
  res.status(204).end();
});

function readStore() {
  return ensureStoreShape(JSON.parse(fs.readFileSync(DATA_FILE, "utf8")));
}

function writeStore(store) {
  fs.writeFileSync(DATA_FILE, `${JSON.stringify(store, null, 2)}\n`);
}

function nowIso() {
  return new Date().toISOString();
}

function makeToken() {
  return crypto.randomBytes(24).toString("hex");
}

function makeId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString("hex")}`;
}

function money(value) {
  return Number(value.toFixed(2));
}

function defaultAvatar(role) {
  return {
    customer: "https://lh3.googleusercontent.com/aida-public/AB6AXuCni9BNz1Ko9y5-WDMybd_fIFmHRgYa9eghuuCoGSEcAauekjas2Mh-B1CSN7u8uYBf_uItLQhw_l-mpJF5cgbKL_ayc2KupDiCnPmr_AGMhu2TSv6VVCEUhuISKlDE8V9bYUsCP7C9uO2TEhUCTILiOj0IXSPbYvTe1sRa2sQR_VF1axHBKS4SbunQw1t9XPvhaIi0wK17L102I8uCSl4cyNVvPeOuqEfeeaqeZjHOgsrchnBpu0fPEUdg6r34fJUUpdrr0hoocyM",
    merchant: "https://lh3.googleusercontent.com/aida-public/AB6AXuAobkgWc_CgkLwB6_Bc-42Y_t9YNKACXaqG_Z4lxDFfxGFmiBkxdCfC9OIoiznAz5P1F8ampcoBGkCbEIFXjkBTvtXOQgwk1h82PO4F2TW-sYil8jB0iak59VP5-Oy4oBVVJI5nnjGKUrI2tDyJBLIOCwOjMY5Xyw8EQEYjaD7C90oIiaAoHuELvo1Ap2sScmknCfSdMyidsVG9f6gUdeOJ7VeKMJ5wNw62JSH3THWKjBhR-6dpFpi0nT2lftvsoZ9x-KXaHM4IMhI",
    admin: "https://lh3.googleusercontent.com/aida-public/AB6AXuC-EUUpQqG6ALnGynsKlxO0CHzH0upW3C_Tor-9QzqZePyMNnHrbpUHH9Tcc_IgsOQfWeXajeIOEJr5dYtkRMHDhnCDHySAxfOOq1gnzv3GHNu6LTgFzPcUx-Cyy7ZNHIKarlhLDxFSLuzxoBKr9Z6JsFsE1AuXT0lIi1rtP9Anm9wCIhaU3uJA7P7bdpG8gVNvS8wczjxpa9i9V3quLk5Op9lB80qWsGGOTahfUcG0jX70snJlQm9Iwpt96XfLWPSmCYWITtHRBUU",
  }[role] || "";
}

function trimText(value) {
  return String(value ?? "").trim();
}

function parsePositiveInteger(value) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function parseNonNegativeInteger(value) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return null;
  }
  return parsed;
}

function parsePrice(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return money(parsed);
}

function maskPhone(phone) {
  const normalized = trimText(phone);
  if (normalized.length < 7) {
    return normalized;
  }
  return `${normalized.slice(0, 3)}****${normalized.slice(-4)}`;
}

function ensureUserShape(user) {
  const account = trimText(user.account || user.name || user.phone);
  const phone = trimText(user.phone);
  user.account = account;
  user.name = trimText(user.name || account || "新用户");
  user.phone = phone;
  user.maskedPhone = user.maskedPhone || maskPhone(phone);
  user.password = trimText(user.password);
  user.avatar = user.avatar || defaultAvatar(user.role);
  user.isActive = user.isActive !== false;
  user.address = user.address || {};
  user.address.tag = trimText(user.address.tag || "家");
  user.address.contactName = trimText(user.address.contactName || user.name);
  user.address.contactPhone = trimText(user.address.contactPhone || user.maskedPhone);
  user.address.detail = trimText(user.address.detail || "深圳市南山区科技园北区");
  return user;
}

function ensureMerchantShape(store, merchant) {
  const merchantUser = store.users.find(
    (user) => user.role === "merchant" && user.merchantId === merchant.id,
  );
  merchant.name = trimText(merchant.name || merchantUser?.name || "默认商家");
  merchant.phone = trimText(merchant.phone || merchantUser?.phone || "13800000000");
  merchant.address = trimText(merchant.address || "深圳市南山区科技园北区");
  merchant.isOpen = merchant.isOpen !== false && merchant.state !== "slate";
  merchant.statusLabel = merchant.isOpen ? "营业中" : "休息中";
  merchant.state = merchant.isOpen ? "green" : "slate";
  merchant.avatar = merchant.avatar || defaultAvatar("merchant");
  return merchant;
}

function ensureDishShape(dish, store) {
  const merchant = store.merchants.find((entry) => entry.id === dish.merchantId);
  dish.name = trimText(dish.name || "未命名菜品");
  dish.category = trimText(dish.category || "中餐");
  dish.price = parsePrice(dish.price) || 1;
  dish.image = trimText(dish.image || defaultAvatar("merchant"));
  dish.description = trimText(dish.description || `${dish.category} 热门菜品`);
  dish.stock = parseNonNegativeInteger(dish.stock) ?? 0;
  dish.isOnSale = dish.isOnSale !== false;
  dish.merchantName = trimText(dish.merchantName || merchant?.name || "默认商家");
  dish.spec = trimText(dish.spec || "标准份");
  dish.sales = parseNonNegativeInteger(dish.sales) ?? 0;
  return dish;
}

function ensureOrderShape(order) {
  if (order.status === "completed") {
    order.status = "delivered";
  }
  order.status = trimText(order.status || "pending");
  order.createdAt = order.createdAt || nowIso();
  order.updatedAt = order.updatedAt || order.createdAt;
  order.items = Array.isArray(order.items) ? order.items : [];
  order.paymentMethod = VALID_PAYMENT_METHODS.has(order.paymentMethod) ? order.paymentMethod : "cod";
  order.address = order.address || {};
  order.address.tag = trimText(order.address.tag || "家");
  order.address.contactName = trimText(order.address.contactName || order.contactName || "用户");
  order.address.contactPhone = trimText(order.address.contactPhone || order.contactPhone || "");
  order.address.detail = trimText(order.address.detail || "深圳市南山区科技园北区");
  order.contactName = trimText(order.contactName || order.address.contactName);
  order.contactPhone = trimText(order.contactPhone || order.address.contactPhone);
  order.note = trimText(order.note);
  order.isUrgent = order.status === "pending" ? order.isUrgent !== false : false;
  return order;
}

function ensureStoreShape(store) {
  store.users = Array.isArray(store.users) ? store.users.map(ensureUserShape) : [];
  store.merchants = Array.isArray(store.merchants)
    ? store.merchants.map((merchant) => ensureMerchantShape(store, merchant))
    : [];
  store.dishes = Array.isArray(store.dishes)
    ? store.dishes.map((dish) => ensureDishShape(dish, store))
    : [];
  store.orders = Array.isArray(store.orders) ? store.orders.map(ensureOrderShape) : [];
  store.carts = store.carts || {};
  store.activities = Array.isArray(store.activities) ? store.activities : [];
  store.sessions = store.sessions || {};
  store.platformMetrics = store.platformMetrics || {
    activeUsers: 0,
    activeUsersTrend: "+0%",
    merchantCount: 0,
    merchantTrend: "+0%",
    todayOrders: 0,
    todayOrdersTrend: "+0%",
    gmv: 0,
    gmvTrend: "+0%",
    cityDistribution: [],
  };

  store.users.forEach((user) => {
    if (!store.carts[user.id] && user.role === "customer") {
      store.carts[user.id] = [];
    }
  });
  store.platformMetrics.activeUsers = store.users.filter(
    (user) => user.role === "customer" && user.isActive,
  ).length;
  store.platformMetrics.merchantCount = store.merchants.length;
  return store;
}

function getTodayKey(date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
  }).format(date);
}

function getAuthToken(req) {
  const header = req.get("authorization") || "";
  return header.startsWith("Bearer ") ? header.slice(7) : "";
}

function getUserByToken(store, token) {
  if (!token) {
    return null;
  }

  const session = store.sessions[token];
  if (!session) {
    return null;
  }

  return store.users.find((user) => user.id === session.userId) || null;
}

function auth(req, res, next) {
  const store = readStore();
  const token = getAuthToken(req);
  const user = getUserByToken(store, token);

  if (!user) {
    res.status(401).json({ message: "请先登录后再继续。" });
    return;
  }

  req.store = store;
  req.token = token;
  req.user = user;
  if (syncDeliveryStates(store)) {
    writeStore(store);
  }
  next();
}

function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) {
      res.status(403).json({ message: "当前账号无权限访问该内容。" });
      return;
    }
    next();
  };
}

function getCustomerCart(store, userId) {
  return store.carts[userId] || [];
}

function getDishStatus(dish) {
  if (dish.stock <= 0) {
    return "soldout";
  }
  return dish.isOnSale ? "selling" : "offline";
}

function getDishById(store, dishId) {
  return store.dishes.find((dish) => dish.id === dishId);
}

function getCartMerchantIds(store, userId) {
  return [...new Set(
    sanitizeCart(store, userId)
      .map((entry) => getDishById(store, entry.dishId)?.merchantId)
      .filter(Boolean),
  )];
}

function sanitizeCart(store, userId) {
  const cart = getCustomerCart(store, userId).filter((entry) => {
    const quantity = parsePositiveInteger(entry.quantity);
    return Boolean(quantity && getDishById(store, entry.dishId));
  });
  store.carts[userId] = cart;
  return cart;
}

function removeDishFromCarts(store, dishId) {
  Object.keys(store.carts).forEach((userId) => {
    store.carts[userId] = getCustomerCart(store, userId).filter((entry) => entry.dishId !== dishId);
  });
}

function restockOrderItems(store, order) {
  order.items.forEach((item) => {
    const dish = getDishById(store, item.dishId);
    if (!dish) {
      return;
    }
    dish.stock += item.quantity;
    dish.sales = Math.max(0, dish.sales - item.quantity);
  });
}

function getOrderNextStatus(order, action) {
  const stateTransitions = {
    pending: {
      accept: "preparing",
      reject: "rejected",
    },
    preparing: {
      complete: "ready_delivery",
    },
  };

  return stateTransitions[order.status]?.[action] || null;
}

function syncDeliveryStates(store) {
  let changed = false;
  const now = Date.now();

  store.orders.forEach((order) => {
    const updatedAt = new Date(order.updatedAt || order.createdAt).getTime();
    if (order.status === "ready_delivery" && now - updatedAt >= DELIVERY_PREP_MS) {
      order.status = "delivering";
      order.updatedAt = nowIso();
      appendActivity(store, {
        icon: "local_shipping",
        tone: "primary",
        title: "配送状态更新",
        content: `订单 #${order.displayId} 已进入配送中。`,
        timeLabel: "刚刚",
      });
      changed = true;
      return;
    }

    if (order.status === "delivering" && now - updatedAt >= DELIVERY_TRANSIT_MS) {
      order.status = "delivered";
      order.updatedAt = nowIso();
      appendActivity(store, {
        icon: "task_alt",
        tone: "green",
        title: "订单已送达",
        content: `订单 #${order.displayId} 已完成送达。`,
        timeLabel: "刚刚",
      });
      changed = true;
    }
  });

  return changed;
}

function validateDishPayload(payload, { partial = false } = {}) {
  const next = {};

  if (!partial || payload.name !== undefined) {
    const name = trimText(payload.name);
    if (!name) {
      return { error: "菜品名称不能为空。" };
    }
    next.name = name;
  }

  if (!partial || payload.category !== undefined) {
    const category = trimText(payload.category);
    if (!category) {
      return { error: "菜品分类不能为空。" };
    }
    next.category = category;
  }

  if (!partial || payload.price !== undefined) {
    const price = parsePrice(payload.price);
    if (price === null) {
      return { error: "菜品价格必须是大于 0 的有效数字。" };
    }
    next.price = price;
  }

  if (!partial || payload.stock !== undefined) {
    const stock = parseNonNegativeInteger(payload.stock);
    if (stock === null) {
      return { error: "库存必须是大于等于 0 的整数。" };
    }
    next.stock = stock;
  }

  return { value: next };
}

function buildCartDetail(store, userId) {
  const user = store.users.find((item) => item.id === userId);
  const cart = sanitizeCart(store, userId);

  const items = cart
    .map((entry) => {
      const dish = getDishById(store, entry.dishId);
      if (!dish) {
        return null;
      }

      return {
        dishId: dish.id,
        name: dish.name,
        image: dish.image,
        merchantName: dish.merchantName,
        spec: dish.spec,
        price: dish.price,
        quantity: entry.quantity,
        lineTotal: money(dish.price * entry.quantity),
      };
    })
    .filter(Boolean);

  const subtotal = money(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const packagingFee = items.length ? 4 : 0;
  const deliveryFee = !items.length ? 0 : subtotal >= 80 ? 0 : 5;
  const total = money(subtotal + packagingFee + deliveryFee);

  return {
    address: user.address,
    items,
    summary: {
      itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
      subtotal,
      packagingFee,
      deliveryFee,
      total,
    },
  };
}

function getUserStatusMeta(user) {
  return user.isActive
    ? { label: "正常", tone: "green" }
    : { label: "停用", tone: "slate" };
}

function appendActivity(store, entry) {
  store.activities.unshift({
    id: makeId("activity"),
    time: nowIso(),
    ...entry,
  });
  store.activities = store.activities.slice(0, 10);
}

function sanitizeQuery(value) {
  return String(value || "").trim().toLowerCase();
}

function buildMerchantStats(store, merchantId) {
  const today = getTodayKey();
  const orders = store.orders.filter((order) => order.merchantId === merchantId);
  const todayOrders = orders.filter((order) => getTodayKey(new Date(order.createdAt)) === today);
  const todayRevenue = money(
    todayOrders
      .filter((order) => order.status !== "rejected")
      .reduce((sum, order) => sum + order.total, 0),
  );
  const pending = orders.filter((order) => order.status === "pending");
  const completedToday = todayOrders.filter((order) => order.status === "delivered").length;

  return {
    todayRevenue,
    pendingCount: pending.length,
    urgentCount: pending.filter((order) => order.isUrgent).length,
    completedToday,
  };
}

function orderStatusMeta(status) {
  return {
    pending: { label: "待接单", color: "red" },
    preparing: { label: "制作中", color: "blue" },
    ready_delivery: { label: "待配送", color: "orange" },
    delivering: { label: "配送中", color: "primary" },
    delivered: { label: "已送达", color: "green" },
    rejected: { label: "已拒单", color: "slate" },
  }[status] || { label: "未知状态", color: "slate" };
}

function shapeMerchantOrder(order, store) {
  const customer = store.users.find((user) => user.id === order.customerId);
  const meta = orderStatusMeta(order.status);
  const mainItem = order.items[0];

  return {
    id: order.id,
    displayId: order.displayId,
    title: `${mainItem.name}${order.items.length > 1 ? ` +${order.items.length - 1}` : ""}`,
    total: order.total,
    status: order.status,
    statusLabel: meta.label,
    badgeColor: meta.color,
    createdAt: order.createdAt,
    customerName: customer?.name || order.contactName,
    customerPhone: customer?.maskedPhone || order.contactPhone,
    addressLine: order.address.detail,
    note: order.note,
    itemSummary: order.items.map((item) => `${item.name} x${item.quantity}`).join("，"),
    isUrgent: order.isUrgent,
  };
}

function shapeCustomerOrder(order) {
  return {
    id: order.id,
    displayId: order.displayId,
    merchantName: order.merchantName,
    total: order.total,
    createdAt: order.createdAt,
    status: order.status,
    statusLabel: orderStatusMeta(order.status).label,
    items: order.items.map((item) => `${item.name} x${item.quantity}`),
  };
}

function buildAdminOverview(store, tab, keyword) {
  const metrics = store.platformMetrics;
  const q = sanitizeQuery(keyword);

  const tabs = {
    users: {
      label: "用户列表",
      columns: ["用户", "账号", "手机号", "收货地址", "状态", "操作"],
      rows: store.users
        .filter((user) => user.role === "customer")
        .filter((user) => {
          if (!q) {
            return true;
          }
          return [user.name, user.phone, user.account, user.address.detail].join(" ").toLowerCase().includes(q);
        })
        .map((user) => ({
          id: user.id,
          rowType: "user",
          primary: user.name,
          secondary: `账号: ${user.account}`,
          avatar: user.avatar,
          cells: [
            { type: "user" },
            { type: "text", text: user.account },
            { type: "text", text: user.phone },
            { type: "text", text: user.address.detail },
            { type: "status", text: getUserStatusMeta(user).label, tone: getUserStatusMeta(user).tone },
            { type: "action", text: user.isActive ? "block" : "check_circle", action: user.isActive ? "disable" : "enable" },
          ],
        })),
    },
    merchants: {
      label: "商家列表",
      columns: ["商家", "电话", "地址", "营业状态", "状态", "操作"],
      rows: store.merchants
        .filter((merchant) => {
          if (!q) {
            return true;
          }
          return [merchant.name, merchant.phone, merchant.address].join(" ").toLowerCase().includes(q);
        })
        .map((merchant) => ({
          id: merchant.id,
          rowType: "merchant",
          primary: merchant.name,
          secondary: `电话: ${merchant.phone}`,
          avatar: merchant.avatar,
          cells: [
            { type: "user" },
            { type: "text", text: merchant.phone },
            { type: "text", text: merchant.address },
            { type: "text", text: merchant.statusLabel },
            { type: "status", text: merchant.isOpen ? "营业中" : "休息中", tone: merchant.isOpen ? "green" : "slate" },
            { type: "action", text: merchant.isOpen ? "pause_circle" : "play_circle", action: "toggle_open" },
          ],
        })),
    },
    orders: {
      label: "全平台订单",
      columns: ["订单", "用户 / 商家", "下单时间", "金额", "状态", "操作"],
      rows: store.orders
        .filter((order) => {
          if (!q) {
            return true;
          }
          return [order.displayId, order.contactName, order.merchantName, order.status].join(" ").toLowerCase().includes(q);
        })
        .slice(0, 12)
        .map((order) => ({
          id: order.id,
          rowType: "order",
          primary: `#${order.displayId}`,
          secondary: order.items.map((item) => item.name).join(" / "),
          avatar: null,
          cells: [
            { type: "stack" },
            { type: "text", text: `${order.contactName} / ${order.merchantName}` },
            { type: "text", text: new Date(order.createdAt).toLocaleString("zh-CN", { hour12: false }) },
            { type: "text", text: `¥${order.total.toFixed(2)}` },
            { type: "status", text: orderStatusMeta(order.status).label, tone: order.status === "delivered" ? "green" : order.status === "pending" ? "primary" : "slate" },
            { type: "action", text: "visibility", action: "detail" },
          ],
        })),
    },
  };

  return {
    metrics,
    activeTab: tabs[tab] ? tab : "users",
    table: tabs[tab] ? tabs[tab] : tabs.users,
    activities: store.activities.slice(0, 5),
    cityDistribution: metrics.cityDistribution,
  };
}

function updateSessionToken(store, user) {
  const token = makeToken();
  store.sessions[token] = {
    userId: user.id,
    role: user.role,
    createdAt: nowIso(),
  };
  return token;
}

function serializeSessionUser(user) {
  return {
    id: user.id,
    name: user.name,
    account: user.account,
    role: user.role,
    phone: user.phone,
    homePath: ROLE_HOME[user.role],
  };
}

function createOrder(store, customer, merchantId, items, paymentMethod) {
  const subtotal = money(items.reduce((sum, item) => sum + item.price * item.quantity, 0));
  const packagingFee = items.length ? 4 : 0;
  const deliveryFee = subtotal >= 80 ? 0 : 5;
  const total = money(subtotal + packagingFee + deliveryFee);

  return {
    id: makeId("order"),
    displayId: 1000 + store.orders.length + 1,
    customerId: customer.id,
    merchantId,
    merchantName: store.merchants.find((merchant) => merchant.id === merchantId)?.name || "默认商家",
    items: items.map((item) => ({
      dishId: item.dishId,
      name: item.name,
      quantity: item.quantity,
      price: item.price,
    })),
    subtotal,
    packagingFee,
    deliveryFee,
    total,
    paymentMethod,
    status: "pending",
    isUrgent: true,
    note: paymentMethod === "online" ? "模拟支付成功，等待商家接单。" : "货到付款，请备齐零钱。",
    createdAt: nowIso(),
    updatedAt: nowIso(),
    address: { ...customer.address },
    contactName: customer.name,
    contactPhone: customer.maskedPhone,
  };
}

app.get("/login", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "login.html"));
});

app.get("/", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.get("/cart", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "cart.html"));
});

app.get("/merchant/orders", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "merchant-orders.html"));
});

app.get("/merchant/dishes", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "merchant-dishes.html"));
});

app.get("/admin", (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "admin.html"));
});

app.post("/api/login", (req, res) => {
  const { account, phone, login, password } = req.body || {};
  const identifier = trimText(account || phone || login);
  const store = readStore();
  const user = store.users.find((item) => {
    return [item.account, item.phone, item.name, item.id]
      .filter(Boolean)
      .includes(identifier) && item.password === password;
  });

  if (!user) {
    res.status(401).json({ message: "账号或密码不正确。" });
    return;
  }

  const token = updateSessionToken(store, user);
  writeStore(store);

  res.json({ token, user: serializeSessionUser(user) });
});

app.post("/api/register", (req, res) => {
  const { account, phone, password, address } = req.body || {};
  const store = readStore();
  const normalizedAccount = trimText(account);
  const normalizedPhone = trimText(phone);
  const normalizedPassword = trimText(password);
  const normalizedAddress = trimText(address);

  if (!normalizedAccount || !normalizedPhone || !normalizedPassword || !normalizedAddress) {
    res.status(400).json({ message: "账号、手机号、密码和收货地址都不能为空。" });
    return;
  }

  if (store.users.some((user) => user.phone === normalizedPhone)) {
    res.status(409).json({ message: "该手机号已经注册过了。" });
    return;
  }
  if (store.users.some((user) => user.account === normalizedAccount)) {
    res.status(409).json({ message: "该账号已经存在。" });
    return;
  }

  const user = {
    id: makeId("user"),
    role: "customer",
    account: normalizedAccount,
    name: normalizedAccount,
    phone: normalizedPhone,
    maskedPhone: maskPhone(normalizedPhone),
    password: normalizedPassword,
    isActive: true,
    avatar: defaultAvatar("customer"),
    address: {
      tag: "家",
      contactName: normalizedAccount,
      contactPhone: maskPhone(normalizedPhone),
      detail: normalizedAddress,
    },
  };

  store.users.push(user);
  store.carts[user.id] = [];
  store.platformMetrics.activeUsers += 1;
  appendActivity(store, {
    icon: "account_circle",
    tone: "primary",
    title: "新用户注册",
    content: `${normalizedAccount} 已完成注册并加入平台。`,
    timeLabel: "刚刚",
  });

  const token = updateSessionToken(store, user);
  writeStore(store);

  res.status(201).json({ token, user: serializeSessionUser(user) });
});

app.post("/api/logout", auth, (req, res) => {
  delete req.store.sessions[req.token];
  writeStore(req.store);
  res.json({ ok: true });
});

app.get("/api/me", auth, (req, res) => {
  res.json({ user: serializeSessionUser(req.user) });
});

app.get("/api/customer/home", auth, requireRole("customer"), (req, res) => {
  const q = sanitizeQuery(req.query.q);
  const category = req.query.category || "全部";
  const categories = ["全部", "中餐", "快餐", "甜品", "日料", "火锅", "饮品"];
  const dishes = req.store.dishes
    .filter((dish) => getDishStatus(dish) === "selling")
    .filter((dish) => (category === "全部" ? true : dish.category === category))
    .filter((dish) => {
      if (!q) {
        return true;
      }
      return [dish.name, dish.merchantName, dish.description].join(" ").toLowerCase().includes(q);
    });

  const cart = buildCartDetail(req.store, req.user.id);

  res.json({
    user: {
      name: req.user.name,
    },
    categories,
    activeCategory: category,
    dishes,
    cart: cart.summary,
  });
});

app.get("/api/customer/cart", auth, requireRole("customer"), (req, res) => {
  res.json(buildCartDetail(req.store, req.user.id));
});

app.post("/api/customer/cart", auth, requireRole("customer"), (req, res) => {
  const { dishId, quantity = 1 } = req.body || {};
  const dish = getDishById(req.store, dishId);
  if (!dish || getDishStatus(dish) !== "selling") {
    res.status(400).json({ message: "该菜品当前不可下单。" });
    return;
  }

  const nextQuantityDelta = parsePositiveInteger(quantity);
  if (nextQuantityDelta === null) {
    res.status(400).json({ message: "加购数量必须是大于 0 的整数。" });
    return;
  }

  const cart = sanitizeCart(req.store, req.user.id);
  const existing = cart.find((item) => item.dishId === dishId);
  const nextQuantity = (existing?.quantity || 0) + nextQuantityDelta;

  if (nextQuantity > dish.stock) {
    res.status(400).json({ message: "库存不足，无法继续添加。" });
    return;
  }

  if (existing) {
    existing.quantity = nextQuantity;
  } else {
    cart.push({ dishId, quantity: nextQuantityDelta });
  }

  req.store.carts[req.user.id] = cart;
  writeStore(req.store);
  res.status(201).json(buildCartDetail(req.store, req.user.id));
});

app.patch("/api/customer/cart/:dishId", auth, requireRole("customer"), (req, res) => {
  const { quantity } = req.body || {};
  const cart = sanitizeCart(req.store, req.user.id);
  const item = cart.find((entry) => entry.dishId === req.params.dishId);

  if (!item) {
    res.status(404).json({ message: "购物车里没有这个菜品。" });
    return;
  }

  const nextQuantity = parseNonNegativeInteger(quantity);
  if (nextQuantity === null) {
    res.status(400).json({ message: "数量参数无效。" });
    return;
  }

  if (nextQuantity === 0) {
    req.store.carts[req.user.id] = cart.filter((entry) => entry.dishId !== req.params.dishId);
  } else {
    const dish = getDishById(req.store, req.params.dishId);
    if (!dish || getDishStatus(dish) !== "selling") {
      req.store.carts[req.user.id] = cart.filter((entry) => entry.dishId !== req.params.dishId);
      writeStore(req.store);
      res.status(400).json({ message: "该菜品已下架或删除，已从购物车移除。" });
      return;
    }
    if (nextQuantity > dish.stock) {
      res.status(400).json({ message: "库存不足，不能调整到该数量。" });
      return;
    }
    item.quantity = nextQuantity;
  }

  writeStore(req.store);
  res.json(buildCartDetail(req.store, req.user.id));
});

app.patch("/api/customer/address", auth, requireRole("customer"), (req, res) => {
  const { tag, detail } = req.body || {};
  const user = req.store.users.find((entry) => entry.id === req.user.id);
  if (!user) {
    res.status(404).json({ message: "用户不存在。" });
    return;
  }

  if (tag) {
    user.address.tag = tag;
  }
  if (detail) {
    user.address.detail = detail;
  }

  writeStore(req.store);
  res.json(buildCartDetail(req.store, req.user.id));
});

app.get("/api/customer/orders", auth, requireRole("customer"), (req, res) => {
  const orders = req.store.orders
    .filter((order) => order.customerId === req.user.id)
    .sort((left, right) => new Date(right.createdAt) - new Date(left.createdAt))
    .map(shapeCustomerOrder);

  res.json({ orders });
});

app.post("/api/customer/checkout", auth, requireRole("customer"), (req, res) => {
  const { paymentMethod = "cod" } = req.body || {};
  if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
    res.status(400).json({ message: "支付方式无效。" });
    return;
  }

  const detail = buildCartDetail(req.store, req.user.id);

  if (!detail.items.length) {
    res.status(400).json({ message: "购物车还是空的，先选一些好吃的吧。" });
    return;
  }

  const itemGroups = new Map();
  for (const item of detail.items) {
    const dish = getDishById(req.store, item.dishId);
    if (!dish || getDishStatus(dish) !== "selling" || item.quantity > dish.stock) {
      res.status(400).json({ message: `${item.name} 库存发生变化，请刷新后重试。` });
      return;
    }
    const items = itemGroups.get(dish.merchantId) || [];
    items.push(item);
    itemGroups.set(dish.merchantId, items);
  }

  const createdOrders = [...itemGroups.entries()].map(([merchantId, items]) =>
    createOrder(req.store, req.user, merchantId, items, paymentMethod),
  );
  req.store.orders.unshift(...createdOrders);
  req.store.carts[req.user.id] = [];

  for (const item of detail.items) {
    const dish = getDishById(req.store, item.dishId);
    dish.stock -= item.quantity;
    dish.sales += item.quantity;
  }

  req.store.platformMetrics.todayOrders += createdOrders.length;
  req.store.platformMetrics.gmv = money(
    req.store.platformMetrics.gmv + createdOrders.reduce((sum, order) => sum + order.total, 0),
  );
  createdOrders.forEach((order) => {
    appendActivity(req.store, {
      icon: "receipt_long",
      tone: "primary",
      title: "新订单进入系统",
      content: `订单 #${order.displayId} 已由 ${req.user.name} 提交，等待商家接单。`,
      timeLabel: "刚刚",
    });
  });

  writeStore(req.store);
  res.status(201).json({
    message: createdOrders.length > 1 ? `下单成功，已拆分为 ${createdOrders.length} 个商家订单。` : "下单成功，商家马上为你处理。",
    orderId: createdOrders[0]?.id || null,
    orderIds: createdOrders.map((order) => order.id),
  });
});

app.get("/api/merchant/orders", auth, requireRole("merchant"), (req, res) => {
  const status = req.query.status || "pending";
  const q = sanitizeQuery(req.query.q);
  const orders = req.store.orders
    .filter((order) => order.merchantId === req.user.merchantId)
    .filter((order) => {
      if (status === "all") {
        return true;
      }
      if (status === "completed") {
        return ["ready_delivery", "delivering", "delivered"].includes(order.status);
      }
      return order.status === status;
    })
    .filter((order) => {
      if (!q) {
        return true;
      }
      return [order.displayId, order.contactName, order.contactPhone, order.note]
        .join(" ")
        .toLowerCase()
        .includes(q);
    })
    .map((order) => shapeMerchantOrder(order, req.store));

  res.json({
    stats: buildMerchantStats(req.store, req.user.merchantId),
    lastUpdated: new Date().toLocaleTimeString("zh-CN", { hour12: false }),
    orders,
  });
});

app.patch("/api/merchant/orders/:id", auth, requireRole("merchant"), (req, res) => {
  const { action } = req.body || {};
  const order = req.store.orders.find(
    (entry) => entry.id === req.params.id && entry.merchantId === req.user.merchantId,
  );

  if (!order) {
    res.status(404).json({ message: "订单不存在。" });
    return;
  }

  const nextStatus = getOrderNextStatus(order, action);
  if (!nextStatus) {
    if (!["accept", "reject", "complete"].includes(action)) {
      res.status(400).json({ message: "不支持的订单操作。" });
      return;
    }
    res.status(409).json({ message: `当前状态不允许执行「${action}」操作。` });
    return;
  }

  order.status = nextStatus;
  order.updatedAt = nowIso();
  order.isUrgent = false;

  if (action === "reject") {
    restockOrderItems(req.store, order);
    req.store.platformMetrics.gmv = Math.max(0, money(req.store.platformMetrics.gmv - order.total));
  }

  appendActivity(req.store, {
    icon: action === "reject" ? "report" : "check_circle",
    tone: action === "reject" ? "orange" : "green",
    title: action === "reject" ? "订单状态变更" : "商家处理订单",
    content: `订单 #${order.displayId} 已更新为「${orderStatusMeta(order.status).label}」。`,
    timeLabel: "刚刚",
  });

  writeStore(req.store);
  res.json({ ok: true });
});

app.get("/api/merchant/dishes", auth, requireRole("merchant"), (req, res) => {
  const status = req.query.status || "all";
  const q = sanitizeQuery(req.query.q);
  const dishes = req.store.dishes
    .filter((dish) => dish.merchantId === req.user.merchantId)
    .filter((dish) => (status === "all" ? true : getDishStatus(dish) === status))
    .filter((dish) => {
      if (!q) {
        return true;
      }
      return [dish.name, dish.category, dish.internalCode].join(" ").toLowerCase().includes(q);
    });

  const counts = {
    all: req.store.dishes.filter((dish) => dish.merchantId === req.user.merchantId).length,
    selling: req.store.dishes.filter((dish) => dish.merchantId === req.user.merchantId && getDishStatus(dish) === "selling").length,
    offline: req.store.dishes.filter((dish) => dish.merchantId === req.user.merchantId && getDishStatus(dish) === "offline").length,
  };

  res.json({ dishes, counts });
});

app.post("/api/merchant/dishes", auth, requireRole("merchant"), (req, res) => {
  const { value, error } = validateDishPayload(req.body || {});
  if (error) {
    res.status(400).json({ message: error });
    return;
  }

  const dish = {
    id: makeId("dish"),
    merchantId: req.user.merchantId,
    merchantName: req.store.merchants.find((merchant) => merchant.id === req.user.merchantId)?.name || "默认商家",
    name: value.name,
    category: value.category,
    price: value.price,
    originalPrice: null,
    rating: 4.8,
    description: `${value.category} 热门菜品`,
    spec: "标准份",
    image: "https://lh3.googleusercontent.com/aida-public/AB6AXuBNPTa2YtalIX602P85h8EPQVf0uGaCkcszZFmI10SCQO8oPE4i4yVfQL671L_hfR8XHkTVD3sLoH4Dkxpn-ro1TdRtkFs8xVn0Nlp9rFYYQ8dGyJWdeWjIlAkFwbQNgsF8k-sNrdNvxSHELPfiAXpg9SlivPrtJr7OAsNPWaG6aE2oeE10B4qYhSN3z2VlOsTGAWPDfH00neWjnqWaB4nRkm16cjPFuVTjPjAfk7pKKZBJVpTOMa_HWv72S6K0KVW0AY5Fc2o6n64",
    stock: value.stock,
    isOnSale: true,
    sales: 0,
    internalCode: String(10290 + req.store.dishes.length + 1),
  };

  req.store.dishes.unshift(dish);
  writeStore(req.store);
  res.status(201).json({ dish });
});

app.patch("/api/merchant/dishes/:id", auth, requireRole("merchant"), (req, res) => {
  const dish = req.store.dishes.find(
    (entry) => entry.id === req.params.id && entry.merchantId === req.user.merchantId,
  );
  if (!dish) {
    res.status(404).json({ message: "菜品不存在。" });
    return;
  }

  const { action } = req.body || {};
  if (action !== undefined && action !== "toggle") {
    res.status(400).json({ message: "不支持的菜品操作。" });
    return;
  }

  const hasFieldUpdates = ["name", "category", "price", "stock"].some((key) => req.body?.[key] !== undefined);
  if (hasFieldUpdates) {
    const { value, error } = validateDishPayload(req.body || {}, { partial: true });
    if (error) {
      res.status(400).json({ message: error });
      return;
    }

    if (value.name !== undefined) {
      dish.name = value.name;
    }
    if (value.category !== undefined) {
      dish.category = value.category;
      dish.description = `${value.category} 热门菜品`;
    }
    if (value.price !== undefined) {
      dish.price = value.price;
    }
    if (value.stock !== undefined) {
      dish.stock = value.stock;
    }
  }
  if (action === "toggle") {
    dish.isOnSale = !dish.isOnSale;
  }

  writeStore(req.store);
  res.json({ dish });
});

app.delete("/api/merchant/dishes/:id", auth, requireRole("merchant"), (req, res) => {
  const dish = req.store.dishes.find(
    (entry) => entry.id === req.params.id && entry.merchantId === req.user.merchantId,
  );
  if (!dish) {
    res.status(404).json({ message: "菜品不存在。" });
    return;
  }

  const hasActiveOrders = req.store.orders.some(
    (order) => ["pending", "preparing"].includes(order.status)
      && order.merchantId === req.user.merchantId
      && order.items.some((item) => item.dishId === dish.id),
  );
  if (hasActiveOrders) {
    res.status(409).json({ message: "该菜品仍有关联的进行中订单，暂时不能删除。" });
    return;
  }

  req.store.dishes = req.store.dishes.filter((entry) => entry.id !== dish.id);
  removeDishFromCarts(req.store, dish.id);
  writeStore(req.store);
  res.json({ ok: true });
});

app.get("/api/admin/overview", auth, requireRole("admin"), (req, res) => {
  const tab = req.query.tab || "users";
  const q = req.query.q || "";
  res.json(buildAdminOverview(req.store, tab, q));
});

app.post("/api/admin/activities", auth, requireRole("admin"), (req, res) => {
  const { tab = "users" } = req.body || {};
  const labels = {
    users: "用户巡检",
    merchants: "商家巡检",
    orders: "订单巡检",
  };

  appendActivity(req.store, {
    icon: "campaign",
    tone: "primary",
    title: "管理员创建活动",
    content: `${labels[tab] || "平台巡检"} 已加入运营看板。`,
    timeLabel: "刚刚",
  });
  writeStore(req.store);
  res.status(201).json({ ok: true });
});

app.patch("/api/admin/users/:id", auth, requireRole("admin"), (req, res) => {
  const { action } = req.body || {};
  const user = req.store.users.find((entry) => entry.id === req.params.id && entry.role === "customer");
  if (!user) {
    res.status(404).json({ message: "用户不存在。" });
    return;
  }

  if (!["enable", "disable"].includes(action)) {
    res.status(400).json({ message: "不支持的用户操作。" });
    return;
  }

  user.isActive = action === "enable";
  appendActivity(req.store, {
    icon: user.isActive ? "person_add" : "person_off",
    tone: user.isActive ? "green" : "orange",
    title: "用户状态更新",
    content: `${user.name} 已${user.isActive ? "恢复" : "暂停"}使用权限。`,
    timeLabel: "刚刚",
  });
  writeStore(req.store);
  res.json({ ok: true });
});

app.patch("/api/admin/merchants/:id", auth, requireRole("admin"), (req, res) => {
  const { action } = req.body || {};
  const merchant = req.store.merchants.find((entry) => entry.id === req.params.id);
  if (!merchant) {
    res.status(404).json({ message: "商家不存在。" });
    return;
  }

  if (action !== "toggle_open") {
    res.status(400).json({ message: "不支持的商家操作。" });
    return;
  }

  merchant.isOpen = !merchant.isOpen;
  merchant.statusLabel = merchant.isOpen ? "营业中" : "休息中";
  merchant.state = merchant.isOpen ? "green" : "slate";
  appendActivity(req.store, {
    icon: merchant.isOpen ? "storefront" : "store_mall_directory",
    tone: merchant.isOpen ? "green" : "orange",
    title: "商家营业状态更新",
    content: `${merchant.name} 已切换为${merchant.statusLabel}。`,
    timeLabel: "刚刚",
  });
  writeStore(req.store);
  res.json({ ok: true });
});

app.get("/api/admin/export", auth, requireRole("admin"), (req, res) => {
  const tab = req.query.tab || "users";
  const payload = buildAdminOverview(req.store, tab, "");
  res.json(payload.table);
});

app.listen(PORT, () => {
  console.log(`Waimai app listening at http://localhost:${PORT}`);
});
