import { Locator, Page, expect } from '@playwright/test';

import { TIMEOUTS } from '../utils/config';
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
    // The toggle renders before the shell wires its handler, so an early click opens nothing.
    await expect(async () => {
      if (!(await this.navigationMenu.isVisible())) await this.navigationMenuBtn.click();
      await expect(this.navigationMenu).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: TIMEOUTS.expect });
    await this.navigationMenuFinOpsForCloud.click();
  }
}
