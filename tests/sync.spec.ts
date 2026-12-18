import { expect, test } from "./fixtures"
import type { BrowserContext, Worker } from "@playwright/test"

type SyncState = {
  notifications: chrome.notifications.NotificationCreateOptions[]
  updates: Array<{ id: string; title?: string }>
  errors: string[]
}

async function getWorker(context: BrowserContext): Promise<Worker> {
  return context.serviceWorkers()[0] ?? context.waitForEvent("serviceworker")
}

async function setupSpy(context: BrowserContext) {
  const worker = await getWorker(context)
  await worker.evaluate(() => {
    const state: SyncState = { notifications: [], updates: [], errors: [] }
    ;(globalThis as any).__btsState = state
    const originalCreate = chrome.notifications.create.bind(chrome.notifications)
    const originalUpdate = chrome.bookmarks.update.bind(chrome.bookmarks)

    ;(chrome.notifications as any).create = async (
      id: string,
      options: chrome.notifications.NotificationCreateOptions
    ) => {
      try {
        const result = await originalCreate(id, options)
        state.notifications.push(options)
        return result
      } catch (error) {
        state.errors.push(String(error))
        throw error
      }
    }

    ;(chrome.bookmarks as any).update = (
      id: string,
      changes: chrome.bookmarks.UpdateChanges
    ) => {
      state.updates.push({ id, title: changes.title })
      return originalUpdate(id, changes)
    }
  })
  return worker
}

async function state(worker: Worker): Promise<SyncState> {
  return worker.evaluate(() => (globalThis as any).__btsState)
}

async function createBookmark(worker: Worker, title: string, url: string) {
  return worker.evaluate(
    ({ title, url }: { title: string; url: string }) =>
      chrome.bookmarks
        .create({ title, url })
        .then((bookmark: chrome.bookmarks.BookmarkTreeNode) => bookmark.id),
    { title, url }
  )
}

async function bookmarkTitle(worker: Worker, id: string) {
  return worker.evaluate(
    (bookmarkId: string) =>
      chrome.bookmarks
        .get(bookmarkId)
        .then((bookmarks: chrome.bookmarks.BookmarkTreeNode[]) => bookmarks[0]?.title),
    id
  )
}

async function setNotifySetting(worker: Worker, value: boolean) {
  await worker.evaluate(
    (nextValue: boolean) => chrome.storage.sync.set({ notifyOnTitleUpdate: nextValue }),
    value
  )
}

test.describe("bookmark title sync", () => {
  test("syncs bookmark title and creates a notification", async ({
    context,
    testServer
  }) => {
    const worker = await setupSpy(context)
    const url = `${testServer.url}/already-bookmarked`
    const bookmarkId = await createBookmark(worker, "旧标题", url)

    const page = await context.newPage()
    await page.goto(url)

    await expect
      .poll(() => bookmarkTitle(worker, bookmarkId))
      .toBe("页面 /already-bookmarked")
    await expect.poll(async () => (await state(worker)).notifications.length).toBe(1)
    const syncState = await state(worker)
    expect(syncState.errors).toEqual([])
    expect(syncState.notifications[0]).toMatchObject({
      title: "书签标题已同步",
      message: expect.stringContaining("旧标题"),
      requireInteraction: true
    })
    const notificationIds = await worker.evaluate(() =>
      chrome.notifications.getAll().then((notifications) => Object.keys(notifications))
    )
    expect(notificationIds).toHaveLength(1)
  })

  test("syncs title without notification when switch is off", async ({
    context,
    testServer
  }) => {
    const worker = await setupSpy(context)
    await setNotifySetting(worker, false)
    const url = `${testServer.url}/silent`
    const bookmarkId = await createBookmark(worker, "旧标题", url)

    const page = await context.newPage()
    await page.goto(url)

    await expect.poll(() => bookmarkTitle(worker, bookmarkId)).toBe("页面 /silent")
    expect((await state(worker)).notifications).toHaveLength(0)
  })

  test("requires exact URL match and skips unchanged titles", async ({
    context,
    testServer
  }) => {
    const worker = await setupSpy(context)
    const url = `${testServer.url}/exact`
    const bookmarkId = await createBookmark(worker, "旧标题", url)
    const otherId = await createBookmark(worker, "别的书签", `${testServer.url}/other`)
    const unchangedId = await createBookmark(worker, "页面 /exact", url)

    const page = await context.newPage()
    await page.goto(url)

    await expect.poll(() => bookmarkTitle(worker, bookmarkId)).toBe("页面 /exact")
    await expect.poll(() => bookmarkTitle(worker, otherId)).toBe("别的书签")
    await expect.poll(() => bookmarkTitle(worker, unchangedId)).toBe("页面 /exact")
    expect((await state(worker)).updates).toHaveLength(1)
  })

  test("updates when the page title changes after load", async ({
    context,
    testServer
  }) => {
    const worker = await setupSpy(context)
    const url = `${testServer.url}/dynamic`
    const bookmarkId = await createBookmark(worker, "旧标题", url)

    const page = await context.newPage()
    await page.goto(url)

    await expect.poll(() => bookmarkTitle(worker, bookmarkId)).toBe("动态标题")
    await expect.poll(async () => (await state(worker)).notifications.length).toBe(1)
  })

  test("debounces rapid title changes and only syncs the settled title", async ({
    context,
    testServer
  }) => {
    const worker = await setupSpy(context)
    const url = `${testServer.url}/flicker`
    const bookmarkId = await createBookmark(worker, "旧标题", url)

    const page = await context.newPage()
    await page.goto(url)

    await expect.poll(() => bookmarkTitle(worker, bookmarkId)).toBe("稳定标题")
    await page.waitForTimeout(700)
    const syncState = await state(worker)
    expect(syncState.updates).toHaveLength(1)
    expect(syncState.notifications).toHaveLength(1)
    expect(syncState.notifications[0]).toMatchObject({
      message: expect.stringContaining("稳定标题")
    })
  })

  test("skips sync and notification when title keeps changing beyond 2s", async ({
    context,
    testServer
  }) => {
    const worker = await setupSpy(context)
    const url = `${testServer.url}/unstable`
    const bookmarkId = await createBookmark(worker, "旧标题", url)

    const page = await context.newPage()
    await page.goto(url)
    await page.waitForFunction(() => (window as any).__titleDone === true)
    await page.waitForTimeout(800)

    expect(await bookmarkTitle(worker, bookmarkId)).toBe("旧标题")
    const syncState = await state(worker)
    expect(syncState.updates).toHaveLength(0)
    expect(syncState.notifications).toHaveLength(0)
  })
})
