# waimai

一个基于 Node.js + Express 的外卖系统毕设项目，包含用户端、商家端和管理员端三类角色页面，支持菜品浏览、购物车、下单结算、订单流转、商家经营和平台管理等核心流程。

## 项目简介

本项目用于演示一个简化版外卖平台的完整业务闭环。前端采用静态页面配合原生 JavaScript 实现交互，后端使用 Express 提供接口服务，并通过本地 JSON 文件模拟数据存储，适合课程设计、毕业设计展示和基础全栈练习。

## 功能模块

- 用户端：首页浏览菜品、加入购物车、结算下单、查看订单
- 商家端：查看订单、处理订单、管理菜品上下架与库存
- 管理员端：查看平台数据、商家状态与基础运营信息
- 登录鉴权：基于 token 的登录态校验和角色权限控制
- 订单流转：支持待处理、制作中、配送中、已送达等状态变化
- 数据持久化：使用 `data/store.json` 保存用户、菜品、订单与购物车数据

## 技术栈

- Node.js
- Express
- HTML / CSS / JavaScript
- Node.js 内置 `node:test`

## 项目结构

```text
.
├── data/                # 模拟数据库
├── public/              # 前端页面与脚本
│   ├── js/              # 页面交互逻辑
│   ├── index.html       # 用户端首页
│   ├── cart.html        # 购物车页面
│   ├── login.html       # 登录页
│   ├── merchant-*.html  # 商家端页面
│   └── admin.html       # 管理员端页面
├── tests/               # 接口与业务流程测试
├── server.js            # Express 服务入口
└── package.json
```

## 本地运行

```bash
npm install
npm run dev
```

启动后访问：

- 用户端：[http://localhost:3000/](http://localhost:3000/)
- 登录页：[http://localhost:3000/login.html](http://localhost:3000/login.html)
- 管理员页：[http://localhost:3000/admin](http://localhost:3000/admin)

## 测试账号

默认示例数据位于 `data/store.json`，可直接使用以下账号登录：

| 角色 | 账号/手机号 | 密码 |
| --- | --- | --- |
| 用户 | `13800000001` | `123456` |
| 商家 | `13800000002` | `123456` |
| 管理员 | `13800000003` | `123456` |

## 测试命令

```bash
npm test
```

## 项目说明

- 本项目以教学和毕设展示为目标，重点体现外卖平台的核心业务流程与多角色联动逻辑
- 当前数据层使用本地 JSON 文件，便于演示与调试，不依赖额外数据库环境
- 如需继续扩展，可进一步接入 MySQL、Redis、JWT、文件上传和地图配送等能力
