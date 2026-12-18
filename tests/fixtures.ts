import { test as base } from "@playwright/test"
import { chromium, type BrowserContext } from "@playwright/test"
import http from "node:http"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const extensionPath = path.resolve("build/chrome-mv3-prod")

export const test = base.extend<{
  context: BrowserContext
  extensionId: string
  testServer: { url: string; close: () => Promise<void> }
}>({
  context: async ({}, use) => {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "bts-"))
    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`
      ]
    })

    await use(context)
    await context.close()
    fs.rmSync(userDataDir, { recursive: true, force: true })
  },
  extensionId: async ({ context }, use) => {
    let [serviceWorker] = context.serviceWorkers()
    if (!serviceWorker) {
      serviceWorker = await context.waitForEvent("serviceworker")
    }
    await use(serviceWorker.url().split("/")[2]!)
  },
  testServer: async ({}, use) => {
    const server = http.createServer((request, response) => {
      const pathname = new URL(request.url ?? "/", "http://localhost").pathname
      const title = pathname === "/" ? "首页" : `页面 ${pathname}`
      const scripts: Record<string, string> = {
        "/dynamic": "<script>setTimeout(() => { document.title = '动态标题' }, 200)</script>",
        "/flicker":
          "<script>setTimeout(() => { document.title = '加载中' }, 100); setTimeout(() => { document.title = '稳定标题' }, 250)</script>",
        "/unstable":
          "<script>let count = 0; const timer = setInterval(() => { count += 1; document.title = `持续变化 ${count}`; if (count >= 18) { clearInterval(timer); window.__titleDone = true } }, 150)</script>"
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" })
      response.end(
        `<!doctype html><title>${title}</title><body><h1>${title}</h1>${scripts[pathname] ?? ""}</body>`
      )
    })
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    const address = server.address()
    if (!address || typeof address === "string") throw new Error("server failed")
    await use({
      url: `http://127.0.0.1:${address.port}`,
      close: () =>
        new Promise<void>((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve()))
        )
    })
  }
})

export { expect } from "@playwright/test"
