import { Page } from '@playwright/test';

import { debugLog } from '../utils/debug-logging';
import { PlatformPage } from './platform-page';

export class HomePage extends PlatformPage {
  constructor(page: Page) {
    super(page, '/');
  }

  /**
   * Navigates to the home page and waits for the authorize request that the login flow sends.
   * The auth host differs per environment, so only the `/authorize` path is matched.
   * @param timeout - Maximum time to wait (in milliseconds) before failing.
   * Defaults to `10000`.
   */
  async navigateToURLAndWaitForAuthorize(timeout = 10000): Promise<void> {
    debugLog('Navigating and waiting for authorize response...');
    await Promise.all([this.page.waitForResponse(/\/authorize/, { timeout }), this.navigateToURL()]);
  }
}
