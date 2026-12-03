import { Page } from '@playwright/test';

import { PlatformPage } from './platform-page';

export class HomePage extends PlatformPage {
  constructor(page: Page) {
    super(page, '/');
  }
}
