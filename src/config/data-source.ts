import { config } from 'dotenv';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from './configuration';

config({ quiet: true });

export default new DataSource({
  ...buildDataSourceOptions(process.env),
  // The CLI must never auto-sync or auto-run migrations on connect.
  synchronize: false,
  migrationsRun: false,
});
