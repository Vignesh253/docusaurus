/**
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {spawn} from 'node:child_process';
import {pathExists, readJSON} from '@docusaurus/fs';
import {logger} from '@docusaurus/logger';
import {notifyUpdate} from '../updateNotifier';

vi.mock('node:child_process', () => ({
  spawn: vi.fn(() => ({unref: vi.fn()})),
}));
vi.mock('@docusaurus/fs', () => ({
  pathExists: vi.fn(),
  readJSON: vi.fn(),
}));
vi.mock('@docusaurus/logger', () => ({
  logger: {
    info: vi.fn(),
    dim: vi.fn((text: string) => text),
    green: vi.fn((text: string) => text),
    newLine: vi.fn(),
  },
}));
vi.mock('@docusaurus/utils', () => ({DOCUSAURUS_VERSION: '3.10.0'}));

describe('notifyUpdate', () => {
  const stdoutTTYDescriptor = Object.getOwnPropertyDescriptor(
    process.stdout,
    'isTTY',
  );

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('CI', undefined);
    vi.stubEnv('NO_UPDATE_NOTIFIER', undefined);
    Object.defineProperty(process.stdout, 'isTTY', {
      configurable: true,
      value: true,
    });
    vi.mocked(pathExists).mockResolvedValue(false);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    if (stdoutTTYDescriptor) {
      Object.defineProperty(process.stdout, 'isTTY', stdoutTTYDescriptor);
    } else {
      Reflect.deleteProperty(process.stdout, 'isTTY');
    }
  });

  it('skips the cache and background check when explicitly disabled', async () => {
    vi.stubEnv('NO_UPDATE_NOTIFIER', '1');

    await notifyUpdate({});

    expect(readJSON).not.toHaveBeenCalled();
    expect(spawn).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('uses a fresh cached version to suggest updating Docusaurus packages', async () => {
    vi.mocked(readJSON).mockResolvedValue({
      lastCheck: Date.now(),
      latestVersion: '3.10.1',
    });

    await notifyUpdate({
      dependencies: {'@docusaurus/core': '3.10.0', react: '19.0.0'},
      devDependencies: {'@docusaurus/types': '3.10.0'},
    });

    expect(logger.info).toHaveBeenCalledWith(
      expect.any(Array),
      '3.10.0',
      '3.10.1',
      'npm i @docusaurus/core@latest @docusaurus/types@latest',
    );
    expect(spawn).not.toHaveBeenCalled();
  });

  it.each(['3.9.0', '3.10.0'])(
    'stays silent when the fresh cached version is %s',
    async (latestVersion) => {
      vi.mocked(readJSON).mockResolvedValue({
        lastCheck: Date.now(),
        latestVersion,
      });

      await notifyUpdate({});

      expect(logger.info).not.toHaveBeenCalled();
      expect(spawn).not.toHaveBeenCalled();
    },
  );

  it('starts a detached update check when the cache cannot be read', async () => {
    vi.mocked(readJSON).mockRejectedValue(new Error('Cache unavailable'));

    await notifyUpdate({});

    expect(spawn).toHaveBeenCalledWith(
      process.execPath,
      [expect.stringMatching(/updateNotifierCheck\.js$/), expect.any(String)],
      {detached: true, stdio: 'ignore'},
    );
    expect(logger.info).not.toHaveBeenCalled();
  });
});
