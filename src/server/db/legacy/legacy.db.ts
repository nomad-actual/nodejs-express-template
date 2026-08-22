import { DataSource } from "typeorm"
import { loadConfig, isLocal } from "../../../utils/config.ts"
import logger from "../../../utils/logger.ts"
import { PinoTypeOrmLogger } from "../db.logger.ts"
import { UserEntitySchema } from "./entities/User.entity.ts"
import { CreateUsersTable1787400000000 } from "./migrations/1787400000000-CreateUsersTable.ts"

let legacyDbDataSource: DataSource

export function getLegacyDb() {
    if (!legacyDbDataSource) {
        const { legacy } = loadConfig().databases

        legacyDbDataSource = new DataSource({
            ...legacy,
            type: isLocal() ? 'better-sqlite3' : 'mysql',
            synchronize: false,
            logging: true,
            logger: new PinoTypeOrmLogger(logger),
            entities: [UserEntitySchema],
            subscribers: [],
            migrations: [CreateUsersTable1787400000000],
            migrationsRun: true,
        })
    }

    return legacyDbDataSource
}
