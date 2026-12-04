import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { MONOPOLY_ROOM_EXTENSION } from '../core/extensions/monopoly.extension';
import { MonopolyAdminExtension } from './monopoly/monopoly-admin.extension';

/**
 * Registers all supreme admin extensions across PlayBox.
 * Remove this single provider from app.config.ts to build a 100% vanilla version.
 */
export function provideAdminFeatures(): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: MONOPOLY_ROOM_EXTENSION,
      useFactory: () => new MonopolyAdminExtension(),
    },
  ]);
}
