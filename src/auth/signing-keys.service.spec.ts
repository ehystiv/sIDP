import { ConfigService } from '@nestjs/config';
import { generateKeyPairSync, KeyObject } from 'crypto';
import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { JwtService } from '@nestjs/jwt';
import { SigningKeysService, normalizePem } from './signing-keys.service';

const pemOf = (type: 'ec' | 'rsa', options: object): string =>
  (
    generateKeyPairSync as unknown as (
      t: string,
      o: object,
    ) => { privateKey: KeyObject }
  )(type, options)
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString();

const ecPem = pemOf('ec', { namedCurve: 'prime256v1' });

const configWith = (values: Record<string, string | undefined>) =>
  ({
    get: (key: string) => values[key],
    getOrThrow: (key: string) => values[key] ?? 'sidp',
  }) as unknown as ConfigService;

describe('SigningKeysService', () => {
  it('loads an EC P-256 key as ES256 and publishes its public JWK', () => {
    const keys = new SigningKeysService(
      configWith({ 'jwt.privateKey': ecPem }),
    );

    expect(keys.algorithm).toBe('ES256');
    const [jwk] = keys.jwks().keys;
    expect(jwk).toMatchObject({
      kty: 'EC',
      crv: 'P-256',
      alg: 'ES256',
      use: 'sig',
      kid: keys.kid,
    });
    // Never publish the private part.
    expect(jwk).not.toHaveProperty('d');
  });

  it('loads an RSA key as RS256', () => {
    const rsaPem = pemOf('rsa', { modulusLength: 2048 });
    const keys = new SigningKeysService(
      configWith({ 'jwt.privateKey': rsaPem }),
    );

    expect(keys.algorithm).toBe('RS256');
    expect(keys.jwks().keys[0]).not.toHaveProperty('d');
  });

  it('accepts a one-line PEM with \\n escapes', () => {
    const oneLine = ecPem.replace(/\n/g, '\\n');
    expect(normalizePem(oneLine)).toBe(ecPem);
    expect(
      () => new SigningKeysService(configWith({ 'jwt.privateKey': oneLine })),
    ).not.toThrow();
  });

  it('reads the key from JWT_PRIVATE_KEY_FILE', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'sidp-')), 'key.pem');
    writeFileSync(file, ecPem);

    const keys = new SigningKeysService(
      configWith({ 'jwt.privateKeyFile': file }),
    );

    expect(keys.algorithm).toBe('ES256');
  });

  it('rejects keys of other types', () => {
    const p384 = pemOf('ec', { namedCurve: 'secp384r1' });
    expect(
      () => new SigningKeysService(configWith({ 'jwt.privateKey': p384 })),
    ).toThrow(/P-256/);
  });

  it('signs tokens that verify only with the public key, issuer and audience', async () => {
    const keys = new SigningKeysService(
      configWith({
        'jwt.privateKey': ecPem,
        'jwt.issuer': 'https://idp.example.com',
        'jwt.audience': 'api',
      }),
    );
    const jwt = new JwtService();
    const token = await jwt.signAsync(
      { sub: 'user-id' },
      {
        privateKey: keys.privateKey,
        algorithm: keys.algorithm,
        keyid: keys.kid,
        issuer: keys.issuer,
        audience: keys.audience,
      },
    );

    await expect(
      jwt.verifyAsync(token, {
        publicKey: keys.publicKeyPem,
        algorithms: [keys.algorithm],
        issuer: 'https://idp.example.com',
        audience: 'api',
      }),
    ).resolves.toMatchObject({ sub: 'user-id' });
    await expect(
      jwt.verifyAsync(token, {
        publicKey: keys.publicKeyPem,
        algorithms: [keys.algorithm],
        audience: 'other-api',
      }),
    ).rejects.toThrow();
  });
});
