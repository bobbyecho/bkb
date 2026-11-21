import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';
export async function verifyNativeRenderSource(agent, directory) {
  const button = agent.page.getByRole('button', { name: 'Open component source', exact: true });
  if (!(await button.count())) {
    await expect(
      agent.page.getByText(/Source unavailable. Enable the development inspector/),
    ).toBeVisible();
    return 'unavailable';
  }
  const output = join(directory, 'editor-arguments.txt'),
    executable = join(directory, 'test-editor.sh');
  await writeFile(executable, '#!/bin/sh\noutput=$1\nshift\nprintf "%s\\n" "$@" > "$output"\n', {
    mode: 0o700,
  });
  await agent.page.evaluate(
    ({ executable, output }) =>
      window.bkb.getNavigationSettings().then((settings) =>
        window.bkb.saveNavigationSettings({
          ...settings.preferences,
          editor: {
            kind: 'custom',
            executable,
            arguments: [output, '{file}', '{line}', '{column}'],
          },
        }),
      ),
    { executable, output },
  );
  await button.click();
  await expect
    .poll(async () => readFile(output, 'utf8').catch(() => ''))
    .toMatch(/Cases\.js\n\d+\n\d+\n/);
  const fields = (await readFile(output, 'utf8')).trim().split('\n');
  const source = await readFile(fields[0], 'utf8');
  assert(source.split('\n')[Number(fields[1]) - 1]);
  return { file: fields[0], line: Number(fields[1]), column: Number(fields[2]) };
}
