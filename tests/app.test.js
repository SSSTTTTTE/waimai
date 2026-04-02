const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT_DIR = path.join(__dirname, "..");
const SERVER_FILE = path.join(ROOT_DIR, "server.js");
const STORE_FILE = path.join(ROOT_DIR, "data", "store.json");

function formatMoney(value) {
  return Number(value.toFixed(2));
}

function makeTempStore() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "waimai-test-"));
  const tempStore = path.join(tempDir, "store.json");
  fs.copyFileSync(STORE_FILE, tempStore);
  return { tempDir, tempStore };
}

async function waitForServer(baseUrl) {
  const deadline = Date.now() + 8000;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/favicon.ico`);
      if (response.status === 204) {
        return;
      }
    } catch (_error) {
    }

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  throw new Error("Server did not start in time.");
}

async function login(baseUrl, phone, password) {
  const response = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone, password }),
  });

  assert.equal(response.status, 200);
  return response.json();
}

async function withServer(run) {
  const { tempDir, tempStore } = makeTempStore();
  const port = 3200 + Math.floor(Math.random() * 500);
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [SERVER_FILE], {
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      PORT: String(port),
      DATA_FILE: tempStore,
    },
    stdio: "ignore",
  });

  try {
    await waitForServer(baseUrl);
    await run({
      baseUrl,
      readStore() {
        return JSON.parse(fs.readFileSync(tempStore, "utf8"));
      },
      writeStore(store) {
        fs.writeFileSync(tempStore, `${JSON.stringify(store, null, 2)}\n`);
      },
    });
  } finally {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
    await new Promise((resolve) => {
      child.once("exit", resolve);
      setTimeout(resolve, 2000);
    });
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

test("rejects non-positive and fractional cart quantities", async () => {
  await withServer(async ({ baseUrl }) => {
    const customer = await login(baseUrl, "13800000001", "123456");

    for (const quantity of [-1, 1.5]) {
      const response = await fetch(`${baseUrl}/api/customer/cart`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${customer.token}`,
        },
        body: JSON.stringify({ dishId: "dish-13b6c64d", quantity }),
      });

      assert.equal(response.status, 400);
    }
  });
});

test("allows cross-merchant cart additions and splits checkout by merchant", async () => {
  await withServer(async ({ baseUrl, readStore, writeStore }) => {
    const store = readStore();
    store.dishes.push({
      id: "dish-cross-merchant",
      merchantId: "merchant-2",
      merchantName: "鲜果派对",
      name: "跨店测试商品",
      category: "饮品",
      price: 18,
      originalPrice: null,
      rating: 4.6,
      description: "跨商家校验测试",
      spec: "标准份",
      image: "https://example.com/test.png",
      stock: 20,
      isOnSale: true,
      sales: 0,
      internalCode: "T0001",
    });
    writeStore(store);

    const customer = await login(baseUrl, "13800000001", "123456");
    const addFirstMerchant = await fetch(`${baseUrl}/api/customer/cart`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${customer.token}`,
      },
      body: JSON.stringify({ dishId: "dish-13b6c64d", quantity: 1 }),
    });
    assert.equal(addFirstMerchant.status, 201);

    const response = await fetch(`${baseUrl}/api/customer/cart`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${customer.token}`,
      },
      body: JSON.stringify({ dishId: "dish-cross-merchant", quantity: 1 }),
    });

    assert.equal(response.status, 201);

    const checkout = await fetch(`${baseUrl}/api/customer/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${customer.token}`,
      },
      body: JSON.stringify({ paymentMethod: "cod" }),
    });

    assert.equal(checkout.status, 201);
    const payload = await checkout.json();
    assert.equal(payload.orderIds.length, 2);
  });
});

test("rejects invalid payment methods", async () => {
  await withServer(async ({ baseUrl }) => {
    const customer = await login(baseUrl, "13800000001", "123456");
    const response = await fetch(`${baseUrl}/api/customer/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${customer.token}`,
      },
      body: JSON.stringify({ paymentMethod: "bitcoin" }),
    });

    assert.equal(response.status, 400);
  });
});

test("enforces order transitions and rolls back inventory on reject", async () => {
  await withServer(async ({ baseUrl, readStore }) => {
    const before = readStore();
    const dishBefore = before.dishes.find((dish) => dish.id === "dish-13b6c64d");
    const beforeStock = dishBefore.stock;
    const beforeSales = dishBefore.sales;
    const beforeGmv = before.platformMetrics.gmv;

    const customer = await login(baseUrl, "13800000001", "123456");
    const addToCart = await fetch(`${baseUrl}/api/customer/cart`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${customer.token}`,
      },
      body: JSON.stringify({ dishId: "dish-13b6c64d", quantity: 5 }),
    });
    assert.equal(addToCart.status, 201);

    const checkout = await fetch(`${baseUrl}/api/customer/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${customer.token}`,
      },
      body: JSON.stringify({ paymentMethod: "cod" }),
    });

    assert.equal(checkout.status, 201);
    const { orderId } = await checkout.json();

    const afterCheckout = readStore();
    const order = afterCheckout.orders.find((entry) => entry.id === orderId);
    assert.ok(order);
    assert.equal(
      afterCheckout.dishes.find((dish) => dish.id === "dish-13b6c64d").stock,
      beforeStock - 5,
    );

    const merchant = await login(baseUrl, "13800000002", "123456");
    const reject = await fetch(`${baseUrl}/api/merchant/orders/${orderId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${merchant.token}`,
      },
      body: JSON.stringify({ action: "reject" }),
    });

    assert.equal(reject.status, 200);

    const afterReject = readStore();
    assert.equal(afterReject.orders.find((entry) => entry.id === orderId).status, "rejected");
    assert.equal(afterReject.dishes.find((dish) => dish.id === "dish-13b6c64d").stock, beforeStock);
    assert.equal(afterReject.dishes.find((dish) => dish.id === "dish-13b6c64d").sales, beforeSales);
    assert.equal(afterReject.platformMetrics.gmv, formatMoney(beforeGmv));
  });
});

test("rejects invalid order transitions and invalid dish payloads", async () => {
  await withServer(async ({ baseUrl }) => {
    const merchant = await login(baseUrl, "13800000002", "123456");

    const invalidTransition = await fetch(`${baseUrl}/api/merchant/orders/order-46dd3943`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${merchant.token}`,
      },
      body: JSON.stringify({ action: "accept" }),
    });
    assert.equal(invalidTransition.status, 409);

    const invalidDish = await fetch(`${baseUrl}/api/merchant/dishes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${merchant.token}`,
      },
      body: JSON.stringify({ name: "坏数据菜品", category: "中餐", price: "abc", stock: -5 }),
    });
    assert.equal(invalidDish.status, 400);

    const deleteActiveDish = await fetch(`${baseUrl}/api/merchant/dishes/dish-1`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${merchant.token}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(deleteActiveDish.status, 409);
  });
});

test("moves orders from cooking into delivery flow", async () => {
  await withServer(async ({ baseUrl, readStore, writeStore }) => {
    const customer = await login(baseUrl, "13800000001", "123456");
    const addToCart = await fetch(`${baseUrl}/api/customer/cart`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${customer.token}`,
      },
      body: JSON.stringify({ dishId: "dish-13b6c64d", quantity: 1 }),
    });
    assert.equal(addToCart.status, 201);

    const checkout = await fetch(`${baseUrl}/api/customer/checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${customer.token}`,
      },
      body: JSON.stringify({ paymentMethod: "online" }),
    });
    assert.equal(checkout.status, 201);
    const { orderId } = await checkout.json();

    const merchant = await login(baseUrl, "13800000002", "123456");
    const accept = await fetch(`${baseUrl}/api/merchant/orders/${orderId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${merchant.token}`,
      },
      body: JSON.stringify({ action: "accept" }),
    });
    assert.equal(accept.status, 200);

    const complete = await fetch(`${baseUrl}/api/merchant/orders/${orderId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${merchant.token}`,
      },
      body: JSON.stringify({ action: "complete" }),
    });
    assert.equal(complete.status, 200);

    const afterComplete = readStore();
    const order = afterComplete.orders.find((entry) => entry.id === orderId);
    assert.equal(order.status, "ready_delivery");

    order.updatedAt = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    writeStore(afterComplete);

    const refresh = await fetch(`${baseUrl}/api/customer/orders`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${customer.token}`,
      },
    });
    assert.equal(refresh.status, 200);

    const midStore = readStore();
    const midOrder = midStore.orders.find((entry) => entry.id === orderId);
    assert.equal(midOrder.status, "delivering");
    midOrder.updatedAt = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    writeStore(midStore);

    const finalRefresh = await fetch(`${baseUrl}/api/customer/orders`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${customer.token}`,
      },
    });
    assert.equal(finalRefresh.status, 200);

    const deliveredStore = readStore();
    assert.equal(
      deliveredStore.orders.find((entry) => entry.id === orderId).status,
      "delivered",
    );
  });
});
