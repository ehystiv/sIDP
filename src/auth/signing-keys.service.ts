import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  KeyObject,
} from 'crypto';
import { readFileSync } from 'fs';

export type SigningAlgorithm = 'ES256' | 'RS256';

/** A public key in JWK form, as published at the JWKS endpoint. */
export interface PublicJwk {
  kty: string;
  kid: string;
  use: 'sig';
  alg: SigningAlgorithm;
  [member: string]: string;
}

/**
 * Turns a PEM from an env var into real text: `.env` files and CI secrets
 * often store it on one line with literal `\n` sequences.
 */
export function normalizePem(value: string): string {
  return value.includes('\\n') ? value.replace(/\\n/g, '\n') : value;
}

export function algorithmFor(key: KeyObject): SigningAlgorithm {
  if (
    key.asymmetricKeyType === 'ec' &&
    key.asymmetricKeyDetails?.namedCurve === 'prime256v1'
  ) {
    return 'ES256';
  }
  if (
    key.asymmetricKeyType === 'rsa' &&
    (key.asymmetricKeyDetails?.modulusLength ?? 0) >= 2048
  ) {
    return 'RS256';
  }
  throw new Error(
    'JWT_PRIVATE_KEY must be an EC P-256 key (ES256) or an RSA key of at least 2048 bits (RS256). ' +
      'Generate one with: openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256',
  );
}

/** RFC 7638 JWK thumbprint, used as the key id (`kid`). */
export function jwkThumbprint(jwk: Record<string, string>): string {
  const members =
    jwk.kty === 'EC'
      ? { crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y }
      : { e: jwk.e, kty: jwk.kty, n: jwk.n };
  return createHash('sha256')
    .update(JSON.stringify(members))
    .digest('base64url');
}

/**
 * Holds the asymmetric key that signs access tokens. Relying parties verify
 * them with the public key from `GET /api/.well-known/jwks.json` and cannot
 * mint tokens themselves, unlike with a shared HMAC secret.
 */
@Injectable()
export class SigningKeysService {
  readonly privateKey: KeyObject;
  readonly publicKeyPem: string;
  readonly algorithm: SigningAlgorithm;
  readonly kid: string;
  readonly issuer: string;
  readonly audience: string;
  private readonly jwk: PublicJwk;

  constructor(config: ConfigService) {
    const inline = config.get<string>('jwt.privateKey');
    const file = config.get<string>('jwt.privateKeyFile');
    const pem = inline ? normalizePem(inline) : readFileSync(file!, 'utf8');

    this.privateKey = createPrivateKey(pem);
    this.algorithm = algorithmFor(this.privateKey);

    const publicKey = createPublicKey(this.privateKey);
    this.publicKeyPem = publicKey.export({
      type: 'spki',
      format: 'pem',
    }) as string;
    const jwk = publicKey.export({ format: 'jwk' }) as Record<string, string>;
    this.kid = jwkThumbprint(jwk);
    this.jwk = {
      ...jwk,
      kid: this.kid,
      use: 'sig',
      alg: this.algorithm,
    } as PublicJwk;

    this.issuer = config.getOrThrow<string>('jwt.issuer');
    this.audience = config.getOrThrow<string>('jwt.audience');
  }

  /** JSON Web Key Set with the current public key. */
  jwks(): { keys: PublicJwk[] } {
    return { keys: [this.jwk] };
  }
}
