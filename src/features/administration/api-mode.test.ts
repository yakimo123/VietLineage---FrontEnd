import { expect, it } from 'vitest';
import { createAdministrationRepository } from './repository';

it('does not silently use local administration data in API mode', async () => {
  const repository = createAdministrationRepository({ load: () => null, save: () => true }, false);
  await expect(repository.read()).rejects.toThrow('Chưa có hợp đồng API quản trị dòng họ');
  await expect(repository.review('YC-2026-001', 'approved', '', true)).rejects.toThrow(
    'Chưa có hợp đồng API quản trị dòng họ',
  );
});
