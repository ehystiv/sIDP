import {
  parseCorsOrigin,
  parseSwaggerEnabled,
  parseTrustProxy,
} from './configuration';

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

  describe('parseSwaggerEnabled', () => {
    it.each([
      [undefined, undefined, true],
      [undefined, 'development', true],
      [undefined, 'production', false],
      ['true', 'production', true],
      ['false', 'development', false],
    ])('SWAGGER_ENABLED=%p, NODE_ENV=%p gives %p', (value, env, expected) => {
      expect(parseSwaggerEnabled(value, env)).toBe(expected);
    });
  });
});
