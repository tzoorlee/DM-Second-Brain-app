import { expect, test } from 'vitest';
import { LOCAL_HOST } from '../next.config';
import { scripts } from '../package.json';

test('the app listens on this computer only', () => {
  expect(scripts.dev).toBe('next dev -H 127.0.0.1');
  expect(scripts.start).toBe('next start -H 127.0.0.1');
});

// Next tests the whole value: ^…$
const local = (host: string) => new RegExp(`^${LOCAL_HOST}$`).test(host);

test.each(['localhost', 'localhost:3000', '127.0.0.1:3100', '[::1]:3000'])('%s is this computer', host => {
  expect(local(host)).toBe(true);
});

test.each(['192.168.1.20:3000', 'evil.example', 'localhost.evil.example:3000', 'evil-localhost', '127.0.0.1.evil.example', '127a0b0c1', ''])('"%s" is not', host => {
  expect(local(host)).toBe(false);
});
