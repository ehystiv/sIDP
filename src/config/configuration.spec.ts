import { parseCorsOrigin, parseTrustProxy } from './configuration';

describe('configuration', () => {
  describe('parseCorsOrigin', () => {
    it.each([undefined, '', ' , '])('disables CORS for %p', (value) => {
      expect(parseCorsOrigin(value)).toBe(false);
    });

    it('splits a comma-separated list', () => {
      expect(
        parseCorsOrigin('http://localhost:5173, https://admin.example.com'),
      ).toEqual(['http://localhost:5173', 'https://admin.example.com']);
    });
  });

  describe('parseTrustProxy', () => {
    it.each([
      [undefined, false],
      ['', false],
      ['false', false],
      ['true', true],
      ['1', 1],
      ['loopback', 'loopback'],
    ])('parses %p as %p', (value, expected) => {
      expect(parseTrustProxy(value)).toBe(expected);
    });
  });
});
