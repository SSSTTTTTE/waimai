const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, "data", "store.json");
const PUBLIC_DIR = path.join(__dirname, "public");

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
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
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

function buildCartDetail(store, userId) {
  const user = store.users.find((item) => item.id === userId);
  const cart = getCustomerCart(store, userId);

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
  const completedToday = todayOrders.filter((order) => order.status === "completed").length;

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
    completed: { label: "已完成", color: "green" },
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

function buildAdminOverview(store, tab, keyword) {
  const metrics = store.platformMetrics;
  const q = sanitizeQuery(keyword);

  const tabs = {
    users: {
      label: "用户列表",
      columns: ["用户", "账号等级", "注册日期", "最后在线", "状态", "操作"],
      rows: store.users
        .filter((user) => user.role === "customer")
        .filter((user) => {
          if (!q) {
            return true;
          }
          return [user.name, user.phone, user.membership].join(" ").toLowerCase().includes(q);
        })
        .map((user) => ({
          primary: user.name,
          secondary: `ID: ${user.internalCode}`,
          avatar: user.avatar,
          cells: [
            { type: "user" },
            { type: "badge", text: user.membership, tone: user.membership === "普通用户" ? "slate" : "primary" },
            { type: "text", text: user.registeredAt },
            { type: "text", text: user.lastSeen },
            { type: "status", text: user.stateLabel, tone: user.state },
            { type: "action", text: "edit_square" },
          ],
        })),
    },
    merchants: {
      label: "商家列表",
      columns: ["商家", "主营品类", "入驻日期", "近7日订单", "状态", "操作"],
      rows: store.merchants
        .filter((merchant) => {
          if (!q) {
            return true;
          }
          return [merchant.name, merchant.category].join(" ").toLowerCase().includes(q);
        })
        .map((merchant) => ({
          primary: merchant.name,
          secondary: `ID: ${merchant.internalCode}`,
          avatar: merchant.avatar,
          cells: [
            { type: "user" },
            { type: "text", text: merchant.category },
            { type: "text", text: merchant.joinedAt },
            { type: "text", text: `${merchant.weeklyOrders}` },
            { type: "status", text: merchant.statusLabel, tone: merchant.state },
            { type: "action", text: "edit_square" },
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
          return [order.displayId, order.contactName, order.merchantName].join(" ").toLowerCase().includes(q);
        })
        .slice(0, 12)
        .map((order) => ({
          primary: `#${order.displayId}`,
          secondary: order.items.map((item) => item.name).join(" / "),
          avatar: null,
          cells: [
            { type: "stack" },
            { type: "text", text: `${order.contactName} / ${order.merchantName}` },
            { type: "text", text: new Date(order.createdAt).toLocaleString("zh-CN", { hour12: false }) },
            { type: "text", text: `¥${order.total.toFixed(2)}` },
            { type: "status", text: orderStatusMeta(order.status).label, tone: order.status === "completed" ? "green" : order.status === "pending" ? "primary" : "slate" },
            { type: "action", text: "visibility" },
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
  const { phone, password } = req.body || {};
  const store = readStore();
  const user = store.users.find((item) => item.phone === phone && item.password === password);

  if (!user) {
    res.status(401).json({ message: "手机号或密码不正确。" });
    return;
  }

  const token = updateSessionToken(store, user);
  writeStore(store);

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      role: user.role,
      phone: user.phone,
      homePath: ROLE_HOME[user.role],
    },
  });
});

app.post("/api/register", (req, res) => {
  const { name, phone, password } = req.body || {};
  const store = readStore();

  if (!name || !phone || !password) {
    res.status(400).json({ message: "姓名、手机号和密码都不能为空。" });
    return;
  }

  if (store.users.some((user) => user.phone === phone)) {
    res.status(409).json({ message: "该手机号已经注册过了。" });
    return;
  }

  const user = {
    id: makeId("user"),
    role: "customer",
    name,
    phone,
    maskedPhone: `${phone.slice(0, 3)}****${phone.slice(-4)}`,
    password,
    membership: "普通用户",
    state: "green",
    stateLabel: "活跃中",
    registeredAt: getTodayKey(),
    lastSeen: "刚刚",
    internalCode: String(880000 + store.users.length),
    avatar: "https://lh3.googleusercontent.com/aida-public/AB6AXuCni9BNz1Ko9y5-WDMybd_fIFmHRgYa9eghuuCoGSEcAauekjas2Mh-B1CSN7u8uYBf_uItLQhw_l-mpJF5cgbKL_ayc2KupDiCnPmr_AGMhu2TSv6VVCEUhuISKlDE8V9bYUsCP7C9uO2TEhUCTILiOj0IXSPbYvTe1sRa2sQR_VF1axHBKS4SbunQw1t9XPvhaIi0wK17L102I8uCSl4cyNVvPeOuqEfeeaqeZjHOgsrchnBpu0fPEUdg6r34fJUUpdrr0hoocyM",
    address: {
      tag: "家",
      contactName: name,
      contactPhone: `${phone.slice(0, 3)}****${phone.slice(-4)}`,
      detail: "深圳市南山区科技园北区",
    },
  };

  store.users.push(user);
  store.carts[user.id] = [];
  store.platformMetrics.activeUsers += 1;
  appendActivity(store, {
    icon: "account_circle",
    tone: "primary",
    title: "新用户注册",
    content: `${name} 已完成注册并加入平台。`,
    timeLabel: "刚刚",
  });

  const token = updateSessionToken(store, user);
  writeStore(store);

  res.status(201).json({
    token,
    user: {
      id: user.id,
      name: user.name,
      role: user.role,
      phone: user.phone,
      homePath: ROLE_HOME[user.role],
    },
  });
});

app.post("/api/logout", auth, (req, res) => {
  delete req.store.sessions[req.token];
  writeStore(req.store);
  res.json({ ok: true });
});

app.get("/api/me", auth, (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      name: req.user.name,
      role: req.user.role,
      phone: req.user.phone,
      homePath: ROLE_HOME[req.user.role],
    },
  });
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

  const cart = getCustomerCart(req.store, req.user.id);
  const existing = cart.find((item) => item.dishId === dishId);
  const nextQuantity = (existing?.quantity || 0) + Number(quantity);

  if (nextQuantity > dish.stock) {
    res.status(400).json({ message: "库存不足，无法继续添加。" });
    return;
  }

  if (existing) {
    existing.quantity = nextQuantity;
  } else {
    cart.push({ dishId, quantity: Number(quantity) });
  }

  req.store.carts[req.user.id] = cart;
  writeStore(req.store);
  res.status(201).json(buildCartDetail(req.store, req.user.id));
});

app.patch("/api/customer/cart/:dishId", auth, requireRole("customer"), (req, res) => {
  const { quantity } = req.body || {};
  const cart = getCustomerCart(req.store, req.user.id);
  const item = cart.find((entry) => entry.dishId === req.params.dishId);

  if (!item) {
    res.status(404).json({ message: "购物车里没有这个菜品。" });
    return;
  }

  const nextQuantity = Number(quantity);
  if (Number.isNaN(nextQuantity) || nextQuantity < 0) {
    res.status(400).json({ message: "数量参数无效。" });
    return;
  }

  if (nextQuantity === 0) {
    req.store.carts[req.user.id] = cart.filter((entry) => entry.dishId !== req.params.dishId);
  } else {
    const dish = getDishById(req.store, req.params.dishId);
    if (!dish || nextQuantity > dish.stock) {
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

app.post("/api/customer/checkout", auth, requireRole("customer"), (req, res) => {
  const { paymentMethod = "cod" } = req.body || {};
  const detail = buildCartDetail(req.store, req.user.id);

  if (!detail.items.length) {
    res.status(400).json({ message: "购物车还是空的，先选一些好吃的吧。" });
    return;
  }

  for (const item of detail.items) {
    const dish = getDishById(req.store, item.dishId);
    if (!dish || item.quantity > dish.stock) {
      res.status(400).json({ message: `${item.name} 库存发生变化，请刷新后重试。` });
      return;
    }
  }

  const merchantId = req.store.dishes[0].merchantId;
  const order = {
    id: makeId("order"),
    displayId: 1000 + req.store.orders.length + 1,
    customerId: req.user.id,
    merchantId,
    merchantName: req.store.merchants.find((merchant) => merchant.id === merchantId)?.name || "默认商家",
    items: detail.items.map((item) => ({
      dishId: item.dishId,
      name: item.name,
      quantity: item.quantity,
      price: item.price,
    })),
    subtotal: detail.summary.subtotal,
    packagingFee: detail.summary.packagingFee,
    deliveryFee: detail.summary.deliveryFee,
    total: detail.summary.total,
    paymentMethod,
    status: "pending",
    isUrgent: true,
    note: paymentMethod === "online" ? "在线支付订单，请优先处理。" : "货到付款，请备齐零钱。",
    createdAt: nowIso(),
    address: req.user.address,
    contactName: req.user.name,
    contactPhone: req.user.maskedPhone,
  };

  req.store.orders.unshift(order);
  req.store.carts[req.user.id] = [];

  for (const item of detail.items) {
    const dish = getDishById(req.store, item.dishId);
    dish.stock -= item.quantity;
    dish.sales += item.quantity;
  }

  req.store.platformMetrics.todayOrders += 1;
  req.store.platformMetrics.gmv = money(req.store.platformMetrics.gmv + order.total);
  appendActivity(req.store, {
    icon: "receipt_long",
    tone: "primary",
    title: "新订单进入系统",
    content: `订单 #${order.displayId} 已由 ${req.user.name} 提交，等待商家接单。`,
    timeLabel: "刚刚",
  });

  writeStore(req.store);
  res.status(201).json({
    message: "下单成功，商家马上为你处理。",
    orderId: order.id,
  });
});

app.get("/api/merchant/orders", auth, requireRole("merchant"), (req, res) => {
  const status = req.query.status || "pending";
  const q = sanitizeQuery(req.query.q);
  const orders = req.store.orders
    .filter((order) => order.merchantId === req.user.merchantId)
    .filter((order) => (status === "all" ? true : order.status === status))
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

  const transitions = {
    accept: "preparing",
    reject: "rejected",
    complete: "completed",
  };

  if (!transitions[action]) {
    res.status(400).json({ message: "不支持的订单操作。" });
    return;
  }

  order.status = transitions[action];
  order.updatedAt = nowIso();
  order.isUrgent = false;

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
  const { name, category, price, stock } = req.body || {};
  if (!name || !category || !price) {
    res.status(400).json({ message: "菜品名称、分类和价格不能为空。" });
    return;
  }

  const dish = {
    id: makeId("dish"),
    merchantId: req.user.merchantId,
    merchantName: req.store.merchants.find((merchant) => merchant.id === req.user.merchantId)?.name || "默认商家",
    name,
    category,
    price: money(Number(price)),
    originalPrice: null,
    rating: 4.8,
    description: `${category} 热门菜品`,
    spec: "标准份",
    image: "https://lh3.googleusercontent.com/aida-public/AB6AXuBNPTa2YtalIX602P85h8EPQVf0uGaCkcszZFmI10SCQO8oPE4i4yVfQL671L_hfR8XHkTVD3sLoH4Dkxpn-ro1TdRtkFs8xVn0Nlp9rFYYQ8dGyJWdeWjIlAkFwbQNgsF8k-sNrdNvxSHELPfiAXpg9SlivPrtJr7OAsNPWaG6aE2oeE10B4qYhSN3z2VlOsTGAWPDfH00neWjnqWaB4nRkm16cjPFuVTjPjAfk7pKKZBJVpTOMa_HWv72S6K0KVW0AY5Fc2o6n64",
    stock: Number(stock) || 20,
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

  const { name, category, price, stock, action } = req.body || {};
  if (name) {
    dish.name = name;
  }
  if (category) {
    dish.category = category;
  }
  if (price) {
    dish.price = money(Number(price));
  }
  if (stock !== undefined && stock !== null && stock !== "") {
    dish.stock = Number(stock);
  }
  if (action === "toggle") {
    dish.isOnSale = !dish.isOnSale;
  }

  writeStore(req.store);
  res.json({ dish });
});

app.delete("/api/merchant/dishes/:id", auth, requireRole("merchant"), (req, res) => {
  const next = req.store.dishes.filter(
    (entry) => !(entry.id === req.params.id && entry.merchantId === req.user.merchantId),
  );
  if (next.length === req.store.dishes.length) {
    res.status(404).json({ message: "菜品不存在。" });
    return;
  }
  req.store.dishes = next;
  writeStore(req.store);
  res.json({ ok: true });
});

app.get("/api/admin/overview", auth, requireRole("admin"), (req, res) => {
  const tab = req.query.tab || "users";
  const q = req.query.q || "";
  res.json(buildAdminOverview(req.store, tab, q));
});

app.listen(PORT, () => {
  console.log(`Waimai app listening at http://localhost:${PORT}`);
});
