import { NestFactory } from '@nestjs/core';
import { AppModule } from 'src/app.module';
import { UsersService } from 'src/users/users.service';
import { RolesService } from 'src/roles/roles.service';

const ADMIN_ROLE_NAME = 'admin';

function readArg(flag: string): string | undefined {
  const prefix = `--${flag}=`;
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg?.slice(prefix.length);
}

async function bootstrap() {
  const username = readArg('username') ?? process.env.ADMIN_USERNAME;
  const password = readArg('password') ?? process.env.ADMIN_PASSWORD;
  const name = readArg('name') ?? process.env.ADMIN_NAME ?? 'Admin';
  const email = readArg('email') ?? process.env.ADMIN_EMAIL;

  if (!username || !password) {
    console.error(
      'Usage: pnpm run seed:admin -- --username=<username> --password=<password> [--name=<name>] [--email=<email>]\n' +
        '(or set ADMIN_USERNAME / ADMIN_PASSWORD / ADMIN_NAME / ADMIN_EMAIL env vars)',
    );
    process.exit(1);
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
      if (existing.deletedAt) {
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
