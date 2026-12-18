# 书签标题同步

基于 [Plasmo](https://github.com/PlasmoHQ/plasmo) 的 Chrome Manifest V3 扩展：访问已收藏网页时，如果网页标题和书签标题不一致，就同步书签标题。

## 功能

- 仅在网页 URL 与书签 URL 完全一致时匹配书签。
- 多个书签指向同一 URL 时，会一起更新标题，只发一次通知。
- 标题变化会先防抖 500ms，稳定后再同步；如果标题在 2s 内仍未停止变化，则放弃本次同步和通知，直到页面重新加载或地址变化。
- 标题变化后通过系统通知提示，通知包含旧标题和新标题。
- popup 提供“标题更新时通知”开关，默认开启；关闭后仍同步标题，但不发通知。
- 只更新书签标题，不改变 URL、所在文件夹或其他书签属性。

## 通知权限

本扩展通过 Chrome 的系统通知提示标题更新。如果标题同步成功但看不到通知，请按下面顺序检查：

1. **Chrome 扩展权限**
   - 打开 `chrome://extensions`，找到“书签标题同步”，确认已启用。
   - 点击“详情”，确认“通知”权限处于允许状态。若被撤销，重新开启扩展或重新加载扩展。

2. **Chrome 网站通知权限**
   - 打开 `chrome://settings/content/notifications`，确认通知设置为“网站可以请求发送通知”，且没有在“不允许发送通知”列表中屏蔽扩展。
   - 也可在 Windows 的“设置 → 应用 → 已安装的应用 → Google Chrome → 高级选项”中检查通知权限。

3. **Windows 系统通知**
   - 打开“设置 → 系统 → 通知”，确认通知已开启。
   - 在应用列表中找到 Google Chrome，确认其通知开关已打开。
   - 关闭“专注助手”或“勿扰模式”，否则通知可能被静默拦截。

4. **扩展内开关**
   - 点击扩展图标，确认 popup 中的“标题更新时通知”开关已打开。开关关闭时会继续同步标题，但不会发送通知。

## 开发

```bash
npm install
npm run dev
```

在 Chrome 的 `chrome://extensions` 打开开发者模式，加载 `build/chrome-mv3-dev` 作为已解压的扩展。

## 生产构建

```bash
npm run build
```

产物位于 `build/chrome-mv3-prod`，可在 Chrome 扩展页面选择“加载已解压的扩展程序”进行加载。

## 测试

```bash
npm run test:install
npm run test:e2e
```

测试会先构建生产版本，再用 Playwright 的 Chromium 持久化上下文加载扩展，覆盖 popup 开关、标题同步、精确 URL 匹配、关闭通知、动态标题更新、防抖以及标题持续变化超过 2s 时放弃同步。

## 实现说明

- 后台 service worker 监听 `chrome.tabs.onUpdated`，按标签页对标题变化做 500ms 防抖；同一轮变化从首次标题更新起 2s 内仍未稳定（防抖未触发）时，标记该标签页本轮不再同步和通知，导航（`loading` / URL 变化）或标签页关闭时重置。
- 防抖触发后通过 `chrome.bookmarks.search` 查找精确 URL 的书签并调用 `chrome.bookmarks.update`。
- 通知开关保存在 `chrome.storage.sync`。
- 清单权限：`bookmarks`、`tabs`、`storage`、`notifications`，没有网页注入或主机权限。
- `package.json` 的 `overrides` 将 `@mischnic/json-sourcemap` 固定为 `0.1.0`，以兼容 Plasmo 0.90.5 使用的旧版 Parcel/Lezer 解析器。
