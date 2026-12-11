import { Locator, Page } from '@playwright/test';

import { PlatformPage } from './platform-page';

export class Header extends PlatformPage {
  readonly header: Locator;
  readonly navigationMenuBtn: Locator;
  readonly navigationMenu: Locator;
  readonly navigationMenuFinOpsForCloud: Locator;

  readonly tenantName: Locator;

  constructor(page: Page) {
    super(page, '/');
    this.header = this.page.locator('header').first();
    this.navigationMenuBtn = this.header.getByTestId('navigation-menu-toggle');
    this.navigationMenu = this.header.getByTestId('navigation-menu');
    this.navigationMenuFinOpsForCloud = this.navigationMenu.getByText('FinOps for Cloud', { exact: true });

    this.tenantName = this.header.getByTestId('tenant-name');
  }

  /** Single `portal.root` plug; Organizations/Entitlements live inside it (see ExtensionPage.openNavTab). */
  async openFinOpsForCloud(): Promise<void> {
    await this.openNavigationMenu();
    await this.navigationMenuFinOpsForCloud.click();
  }

  /**
   * The menu button appears before the portal makes it clickable, so early clicks do nothing.
   * Waits until the menu opens or `timeout` runs out.
   */
  private async openNavigationMenu(timeout = 10000): Promise<void> {
    if (await this.navigationMenu.isVisible()) return;

    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      await this.navigationMenuBtn.click();
      const menuOpened = await this.navigationMenu.waitFor({ timeout: 1000 }).then(
        () => true,
        () => false
      );
      if (menuOpened) return;
    }
    throw new Error(`Navigation menu did not open within ${timeout}ms`);
  }
}
