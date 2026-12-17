import { expect, test } from "./fixtures"

test.describe("popup", () => {
  test("switch defaults on and persists", async ({ context, extensionId }) => {
    const popup = await context.newPage()
    await popup.goto(`chrome-extension://${extensionId}/popup.html`)

    const toggle = popup.getByRole("switch", { name: "标题更新时通知" })
    await expect(toggle).toBeChecked()

    await toggle.uncheck()
    await expect(toggle).not.toBeChecked()
    await popup.close()

    const reopened = await context.newPage()
    await reopened.goto(`chrome-extension://${extensionId}/popup.html`)
    await expect(
      reopened.getByRole("switch", { name: "标题更新时通知" })
    ).not.toBeChecked()
  })
})
