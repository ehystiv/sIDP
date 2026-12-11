import { NestFactory } from '@nestjs/core';
import { isStrongPassword } from 'class-validator';
import * as argon2 from 'argon2';
import { createInterface } from 'readline';
import { Writable } from 'stream';
import { AppModule } from 'src/app.module';
import { UsersService } from 'src/users/users.service';
import { RolesService } from 'src/roles/roles.service';
import {
  PASSWORD_MAX_LENGTH,
  STRONG_PASSWORD,
  STRONG_PASSWORD_DESCRIPTION,
} from 'src/common/dto/validation.constants';

const ADMIN_ROLE_NAME = 'admin';

const USAGE =
  'Usage: pnpm run seed:admin -- --username=<username> [--name=<name>] [--email=<email>] [--reset-password]\n' +
  'The password is read from ADMIN_PASSWORD, or asked interactively.\n' +
  '(--password=<password> still works but leaves the password in the shell history.)';

function readArg(flag: string): string | undefined {
  const prefix = `--${flag}=`;
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg?.slice(prefix.length);
}

function hasFlag(flag: string): boolean {
  return process.argv.includes(`--${flag}`);
}

/** Reads a line from the terminal without echoing it. */
function promptHidden(question: string): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      if (!muted) process.stdout.write(chunk);
      callback();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

async function readPassword(): Promise<string | undefined> {
  const fromArg = readArg('password');
  if (fromArg !== undefined) {
    console.warn(
      'Warning: --password leaves the password in the shell history and in the process list. Prefer ADMIN_PASSWORD or the interactive prompt.',
    );
    return fromArg;
  }
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  if (process.stdin.isTTY) return promptHidden('Admin password: ');
  return undefined;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function bootstrap() {
  const username = readArg('username') ?? process.env.ADMIN_USERNAME;
  const name = readArg('name') ?? process.env.ADMIN_NAME ?? 'Admin';
  const email = readArg('email') ?? process.env.ADMIN_EMAIL;
  const resetPassword = hasFlag('reset-password');

  if (!username) fail(USAGE);

  const password = await readPassword();
  if (!password) fail(USAGE);
  if (
    password.length > PASSWORD_MAX_LENGTH ||
    !isStrongPassword(password, STRONG_PASSWORD)
  ) {
    fail(`Weak password. ${STRONG_PASSWORD_DESCRIPTION}.`);
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const usersService = app.get(UsersService);
    const rolesService = app.get(RolesService);

    let role = await rolesService.findByName(ADMIN_ROLE_NAME);
    if (!role) {
      role = await rolesService.create({ name: ADMIN_ROLE_NAME });
      console.log(`Created role "${ADMIN_ROLE_NAME}"`);
    }

    const userExists = await usersService.existsUsername(username);
    let userId: string;
    if (userExists) {
      const existing = await usersService.findByUsername(username, {
        withDeleted: true,
      });
      userId = existing.id;

      // Signup is public: anyone may have registered this username first.
      // Promote the account only if the operator proves they own it (same
      // password), or explicitly takes it over with --reset-password, which
      // also logs out whoever was using it.
      const ownsAccount = await argon2
        .verify(existing.password, password)
        .catch(() => false);
      if (!ownsAccount) {
        if (!resetPassword) {
          fail(
            `User "${username}" already exists and the password does not match. ` +
              'Someone else may have registered this username. Check the account, ' +
              'then re-run with --reset-password to take it over and set this password.',
          );
        }
        if (existing.deletedAt) await usersService.restore(userId);
        await usersService.resetPassword(userId, password);
        console.log(`User "${username}" already existed: password reset`);
      } else if (existing.deletedAt) {
        await usersService.restore(userId);
        console.log(`User "${username}" was soft-deleted, restored it`);
      } else {
        console.log(`User "${username}" already exists, reusing it`);
      }
    } else {
      const created = await usersService.register({
        name,
        username,
        email,
        password,
      });
      userId = created.id;
      console.log(`Created user "${username}"`);
    }

    await rolesService.assignToUser(userId, role.id);
    console.log(`Assigned role "${ADMIN_ROLE_NAME}" to "${username}"`);
  } finally {
    await app.close();
  }
}

bootstrap().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
